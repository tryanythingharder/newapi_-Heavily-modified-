package router

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/tigerowo/infinite-canvas/config"
	"github.com/tigerowo/infinite-canvas/model"
	"github.com/tigerowo/infinite-canvas/repository"
	"github.com/tigerowo/infinite-canvas/service"
)

const embeddedTestSecret = "embedded-regression-secret"

func gatewayHeaders(userID string, username string, role string, timestamp int64) map[string]string {
	fields := strings.Join([]string{userID, username, role, strconv.FormatInt(timestamp, 10)}, "\n")
	mac := hmac.New(sha256.New, []byte(embeddedTestSecret))
	mac.Write([]byte(fields))
	return map[string]string{
		"X-Canvas-User-Id":  userID,
		"X-Canvas-Username": username,
		"X-Canvas-Role":     role,
		"X-Canvas-Ts":       strconv.FormatInt(timestamp, 10),
		"X-Canvas-Sign":     hex.EncodeToString(mac.Sum(nil)),
	}
}

func call(router *gin.Engine, method string, path string, headers map[string]string, body ...string) *httptest.ResponseRecorder {
	var reader io.Reader
	if len(body) > 0 {
		reader = strings.NewReader(body[0])
	}
	request := httptest.NewRequest(method, path, reader)
	if reader != nil {
		request.Header.Set("Content-Type", "application/json")
	}
	for key, value := range headers {
		request.Header.Set(key, value)
	}
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	return recorder
}

// Only the fixture server may be contacted, even if an execution guard regresses.
type embeddedTestTransport struct {
	host      string
	transport http.RoundTripper
}

func (transport embeddedTestTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	if request.URL.Host != transport.host {
		return nil, fmt.Errorf("unexpected non-fixture request: %s", request.URL.Host)
	}
	return transport.transport.RoundTrip(request)
}

func TestEmbeddedModeRegression(t *testing.T) {
	// Isolate the repository/poller sync.Once values and all configuration. Never load .env.
	const marker = "CANVAS_EMBEDDED_REGRESSION_CHILD"
	if os.Getenv(marker) != "1" {
		ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
		defer cancel()
		command := exec.CommandContext(ctx, os.Args[0], "-test.run=^TestEmbeddedModeRegression$", "-test.timeout=40s", "-test.v")
		command.Env = append(os.Environ(), marker+"=1")
		output, err := command.CombinedOutput()
		if err != nil {
			t.Fatalf("isolated embedded regression: %v\n%s", err, output)
		}
		t.Log(string(output))
		return
	}

	gin.SetMode(gin.TestMode)
	driver, dsn := "sqlite", ":memory:"
	if requested := os.Getenv("CANVAS_EMBEDDED_TEST_DRIVER"); requested != "" {
		driver, dsn = requested, os.Getenv("CANVAS_EMBEDDED_TEST_DSN")
		if (driver != "sqlite" && driver != "mysql" && driver != "postgres") || dsn == "" || os.Getenv("CANVAS_EMBEDDED_TEST_ISOLATED") != "1" {
			t.Fatal("external matrix requires an isolated empty database, CANVAS_EMBEDDED_TEST_DRIVER/DSN and CANVAS_EMBEDDED_TEST_ISOLATED=1")
		}
	}
	config.Cfg = config.Config{
		StorageDriver: driver, DatabaseDSN: dsn, AILogDir: t.TempDir(), BasePath: "/canvas",
		GatewayEmbedded: true, GatewayTrusted: true, GatewaySharedSecret: embeddedTestSecret,
		JWTSecret: "embedded-regression-local-jwt-secret",
	}
	db, err := repository.DB()
	if err != nil {
		t.Fatal(err)
	}
	connection, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	connection.SetMaxOpenConns(1)
	t.Cleanup(func() { _ = connection.Close() })
	var databaseVersion string
	versionQuery := "SELECT version()"
	if driver == "sqlite" {
		versionQuery = "SELECT sqlite_version()"
	}
	if err := db.Raw(versionQuery).Scan(&databaseVersion).Error; err != nil {
		t.Fatal(err)
	}
	t.Logf("isolated %s %s", driver, databaseVersion)

	users := []model.User{
		{ID: "local-owner", GatewayUserID: "gw-owner", Username: "owner", AffCode: "OWNER", Role: model.UserRoleUser, Status: model.UserStatusActive},
		{ID: "local-other", GatewayUserID: "gw-other", Username: "other", AffCode: "OTHER", Role: model.UserRoleUser, Status: model.UserStatusActive},
		{ID: "local-admin", GatewayUserID: "gw-admin", Username: "admin", AffCode: "ADMIN", Role: model.UserRoleAdmin, Status: model.UserStatusActive},
	}
	if err := db.Create(&users).Error; err != nil {
		t.Fatal(err)
	}
	owner, other, admin := users[0], users[1], users[2]
	tokens := map[string]string{}
	for _, user := range users {
		token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, service.TokenClaims{
			UserID: user.ID, Username: user.Username, Role: user.Role,
			RegisteredClaims: jwt.RegisteredClaims{Subject: user.ID, ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Hour))},
		}).SignedString([]byte(config.Cfg.JWTSecret))
		if err != nil {
			t.Fatal(err)
		}
		if actual, valid := service.CurrentAuthUser(token); !valid || actual.ID != user.ID {
			t.Fatalf("fixture JWT must be locally valid for %s", user.ID)
		}
		tokens[user.ID] = token
	}
	ownerHeaders := gatewayHeaders(owner.GatewayUserID, url.QueryEscape("画布用户"), "user", time.Now().Unix())
	otherHeaders := gatewayHeaders(other.GatewayUserID, other.Username, "user", time.Now().Unix())
	adminHeaders := gatewayHeaders(admin.GatewayUserID, admin.Username, "admin", time.Now().Unix())
	localHeaders := map[string]string{"Authorization": "Bearer " + tokens[owner.ID]}

	var upstreamCalls atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		upstreamCalls.Add(1)
		switch r.URL.Path {
		case "/v1/models":
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, `{"data":[{"id":"fixture-model"}]}`)
		case "/v1/chat/completions":
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, `{"choices":[{"message":{"content":"fixture response"}}]}`)
		default:
			http.ServeContent(w, r, "fixture.txt", time.Time{}, strings.NewReader("0123456789"))
		}
	}))
	t.Cleanup(upstream.Close)
	upstreamURL, err := url.Parse(upstream.URL)
	if err != nil {
		t.Fatal(err)
	}
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.Proxy = nil
	guardedTransport := embeddedTestTransport{host: upstreamURL.Host, transport: transport}
	previousDefault := http.DefaultTransport
	previousStorage := service.SafeProxyHTTPClient().Transport
	http.DefaultTransport = guardedTransport
	service.SafeProxyHTTPClient().Transport = guardedTransport
	t.Cleanup(func() {
		http.DefaultTransport = previousDefault
		service.SafeProxyHTTPClient().Transport = previousStorage
		transport.CloseIdleConnections()
	})

	channel := model.ModelChannel{ID: "fixture-channel", Name: "fixture", Protocol: "openai", BaseURL: upstream.URL + "/v1", APIKey: "fixture-only-key", Models: []string{"fixture-model"}, Enabled: true, Weight: 1, Timeout: 1}
	if _, err := repository.SaveSettings(model.Settings{Private: model.PrivateSetting{Channels: []model.ModelChannel{channel}}}, time.Now().Format(time.RFC3339)); err != nil {
		t.Fatal(err)
	}
	objects := []model.StorageObject{
		{ID: "68c00176-c02f-4e12-a8d0-cc1db93e8a16", ObjectKey: "owner/private.txt", PublicURL: upstream.URL + "/private", CreatedBy: owner.ID, MimeType: "text/plain", Bytes: 10},
		{ID: "74b37ff0-01b7-49c6-a9c6-ab2abf08dc86", ObjectKey: "owner/public.txt", PublicURL: upstream.URL + "/public", CreatedBy: owner.ID, MimeType: "text/plain", Bytes: 10},
	}
	if err := db.Create(&objects).Error; err != nil {
		t.Fatal(err)
	}
	privatePath := "/api/files/" + objects[0].ID
	publicPath := "/api/files/" + objects[1].ID
	router := New()

	t.Run("local credentials cannot replace gateway identity", func(t *testing.T) {
		for _, path := range []string{"/api/auth/login", "/api/auth/register", "/api/admin/login"} {
			recorder := call(router, http.MethodPost, path, localHeaders, `{"username":"owner","password":"fixture"}`)
			if recorder.Code != http.StatusForbidden || !strings.Contains(recorder.Body.String(), service.EmbeddedAuthUnsupported) {
				t.Fatalf("%s = %d %s", path, recorder.Code, recorder.Body.String())
			}
		}
		tampered := maps.Clone(ownerHeaders)
		tampered["X-Canvas-Role"] = "admin"
		cases := []struct {
			name    string
			headers map[string]string
			status  int
		}{
			{"anonymous", nil, http.StatusUnauthorized},
			{"valid local JWT", localHeaders, http.StatusUnauthorized},
			{"valid signed gateway", ownerHeaders, http.StatusOK},
			{"expired signature", gatewayHeaders(owner.GatewayUserID, owner.Username, "user", time.Now().Add(-time.Hour).Unix()), http.StatusUnauthorized},
			{"future signature", gatewayHeaders(owner.GatewayUserID, owner.Username, "user", time.Now().Add(time.Hour).Unix()), http.StatusUnauthorized},
			{"tampered role", tampered, http.StatusUnauthorized},
		}
		for _, test := range cases {
			recorder := call(router, http.MethodGet, "/api/v1/user-data/assets", test.headers)
			if recorder.Code != test.status {
				t.Errorf("%s = %d %s, want %d", test.name, recorder.Code, recorder.Body.String(), test.status)
			}
		}
		localAdmin := map[string]string{"Authorization": "Bearer " + tokens[admin.ID]}
		if recorder := call(router, http.MethodGet, "/api/admin/assets", localAdmin); recorder.Code != http.StatusUnauthorized {
			t.Errorf("local admin JWT = %d, want 401", recorder.Code)
		}
	})

	t.Run("private metadata content and ranges require ownership", func(t *testing.T) {
		// A user's own asset references do not publish someone else's file.
		if _, err := service.SaveCurrentUserAssetData(service.WithUser(context.Background(), model.PublicUser(other)), json.RawMessage(`{"url":"`+privatePath+`/content"}`)); err != nil {
			t.Fatal(err)
		}
		mixed := maps.Clone(otherHeaders)
		mixed["Authorization"] = localHeaders["Authorization"]
		for _, identity := range []struct {
			name    string
			headers map[string]string
			allowed bool
		}{
			{"anonymous", nil, false},
			{"owner", ownerHeaders, true},
			{"other", otherHeaders, false},
			{"admin is not owner", adminHeaders, false},
			{"owner local JWT", localHeaders, false},
			{"other gateway plus owner JWT", mixed, false},
		} {
			for _, request := range []struct {
				name, suffix, byteRange, body string
				status                        int
			}{
				{"metadata", "", "", "", http.StatusOK},
				{"content", "/content", "", "0123456789", http.StatusOK},
				{"range", "/content", "bytes=2-5", "2345", http.StatusPartialContent},
				{"invalid range", "/content", "bytes=99-100", "", http.StatusRequestedRangeNotSatisfiable},
			} {
				headers := map[string]string{"Range": request.byteRange}
				maps.Copy(headers, identity.headers)
				before := upstreamCalls.Load()
				recorder := call(router, http.MethodGet, privatePath+request.suffix, headers)
				wantStatus := request.status
				wantCalls := int32(0)
				if !identity.allowed {
					wantStatus = http.StatusForbidden
				} else if request.suffix != "" {
					wantCalls = 1
				}
				if recorder.Code != wantStatus || upstreamCalls.Load()-before != wantCalls {
					t.Fatalf("%s/%s = %d %s, upstream delta %d", identity.name, request.name, recorder.Code, recorder.Body.String(), upstreamCalls.Load()-before)
				}
				if recorder.Header().Get("Cache-Control") != "private, no-store" {
					t.Errorf("%s/%s may cache private data", identity.name, request.name)
				}
				if !identity.allowed {
					if strings.Contains(recorder.Body.String(), objects[0].ObjectKey) || !strings.Contains(recorder.Body.String(), service.ErrStorageObjectAccessDenied.Error()) {
						t.Errorf("denial leaked file data: %s", recorder.Body.String())
					}
					continue
				}
				if request.name == "metadata" {
					var payload struct {
						Code int                 `json:"code"`
						Data model.StorageObject `json:"data"`
					}
					if err := json.Unmarshal(recorder.Body.Bytes(), &payload); err != nil || payload.Code != 0 || payload.Data.ID != objects[0].ID || payload.Data.CreatedBy != owner.ID {
						t.Fatalf("owner metadata = %s (%v)", recorder.Body.String(), err)
					}
				} else if request.body != "" && recorder.Body.String() != request.body {
					t.Errorf("%s body = %q, want %q", request.name, recorder.Body.String(), request.body)
				}
				if request.name == "range" && (recorder.Header().Get("Content-Range") != "bytes 2-5/10" || recorder.Header().Get("Content-Length") != "4") {
					t.Errorf("range headers = %v", recorder.Header())
				}
			}
		}
		for _, ctx := range []context.Context{context.Background(), service.WithUser(context.Background(), model.PublicUser(other))} {
			if object, err := service.StorageObjectInfo(ctx, objects[0].ID); !errors.Is(err, service.ErrStorageObjectAccessDenied) || object.ID != "" {
				t.Fatalf("direct service metadata bypass: object=%s err=%v", object.ID, err)
			}
			if download, err := service.DownloadStorageObject(ctx, objects[0].ID, "bytes=0-1"); !errors.Is(err, service.ErrStorageObjectAccessDenied) || download.Stream != nil {
				t.Fatalf("direct service content bypass: %v", err)
			}
		}
		if recorder := call(router, http.MethodGet, "/api/files/missing-file", otherHeaders); recorder.Code != http.StatusForbidden {
			t.Errorf("missing and forbidden files differ: %d", recorder.Code)
		}
	})

	t.Run("explicit public assets and admin management remain available", func(t *testing.T) {
		for _, reference := range []model.Asset{
			{ID: "fixture-asset", Title: "public URL", URL: publicPath + "/content"},
			{ID: "fixture-asset", Title: "public cover", CoverURL: config.BrowserPath(publicPath+"/content") + "?direct=1"},
			{ID: "fixture-asset", Title: "published external URL", URL: objects[1].PublicURL},
		} {
			body, err := json.Marshal(reference)
			if err != nil {
				t.Fatal(err)
			}
			recorder := call(router, http.MethodPost, "/api/admin/assets", adminHeaders, string(body))
			if recorder.Code != http.StatusOK || !strings.Contains(recorder.Body.String(), `"code":0`) {
				t.Fatalf("publish asset = %d %s", recorder.Code, recorder.Body.String())
			}
			for _, headers := range []map[string]string{nil, otherHeaders} {
				if recorder := call(router, http.MethodGet, publicPath, headers); recorder.Code != http.StatusOK || !strings.Contains(recorder.Body.String(), objects[1].ID) {
					t.Fatalf("public metadata = %d %s", recorder.Code, recorder.Body.String())
				}
				rangeHeaders := map[string]string{"Range": "bytes=0-1"}
				maps.Copy(rangeHeaders, headers)
				if recorder := call(router, http.MethodGet, publicPath+"/content", rangeHeaders); recorder.Code != http.StatusPartialContent || recorder.Body.String() != "01" {
					t.Fatalf("public range = %d %s", recorder.Code, recorder.Body.String())
				}
			}
		}
		if recorder := call(router, http.MethodPost, "/api/admin/assets", otherHeaders, `{"id":"fixture-asset","url":"`+privatePath+`/content"}`); recorder.Code != http.StatusUnauthorized {
			t.Fatalf("non-admin publishing = %d", recorder.Code)
		}
		for _, path := range []string{"/api/admin/assets", "/api/admin/comfy-bridges", "/api/v1/canvas/image-tasks", "/api/v1/video-tasks"} {
			if recorder := call(router, http.MethodGet, path, adminHeaders); recorder.Code != http.StatusOK || !strings.Contains(recorder.Body.String(), `"code":0`) {
				t.Errorf("retained read %s = %d %s", path, recorder.Code, recorder.Body.String())
			}
		}
		if recorder := call(router, http.MethodDelete, "/api/admin/assets/fixture-asset", adminHeaders); recorder.Code != http.StatusOK || !strings.Contains(recorder.Body.String(), `"code":0`) {
			t.Fatal("public asset removal failed")
		}
		if recorder := call(router, http.MethodGet, publicPath+"/content", nil); recorder.Code != http.StatusForbidden {
			t.Fatalf("removed public grant still readable: %d", recorder.Code)
		}
	})

	t.Run("admin probes and new execution tasks are denied", func(t *testing.T) {
		before := upstreamCalls.Load()
		body, err := json.Marshal(map[string]any{"channel": channel, "model": "fixture-model", "prompt": "fixture"})
		if err != nil {
			t.Fatal(err)
		}
		for _, path := range []string{
			"/api/v1/images/generations", "/api/v1/images/edits", "/api/v1/chat/completions", "/api/v1/responses", "/api/v1/audio/speech", "/api/v1/videos",
			"/api/v1/canvas/image-tasks", "/api/v1/canvas/audio-tasks", "/api/v1/workflow-tasks", "/api/v1/workflows/agent-draft", "/api/v1/user-config/model",
			"/api/ai/direct-request", "/api/ai/autodl/workflows", "/api/anonymous/files/session", "/api/anonymous/files",
			"/api/admin/settings/channel-models", "/api/admin/settings/channel-test", "/api/admin/workflow-providers/runninghub/inspect", "/api/admin/comfy-bridges", "/api/admin/comfy-bridges/inspect",
			"/api/v1/workflow-providers/runninghub/inspect", "/api/v1/comfy-bridges", "/api/v1/comfy-bridges/inspect", "/api/bridge/comfy/lease",
		} {
			recorder := call(router, http.MethodPost, path, adminHeaders, string(body))
			if recorder.Code != http.StatusForbidden || !strings.Contains(recorder.Body.String(), service.EmbeddedInferenceUnsupported) {
				t.Errorf("%s = %d %s", path, recorder.Code, recorder.Body.String())
			}
		}
		for _, path := range []string{"/api/v1/tts/voices", "/api/bridge/comfy/poll", "/api/bridge/comfy/poll?queue=inspect"} {
			if recorder := call(router, http.MethodGet, path, adminHeaders); recorder.Code != http.StatusForbidden {
				t.Errorf("%s = %d", path, recorder.Code)
			}
		}
		if _, err := service.AdminChannelModels(nil, channel); err == nil || err.Error() != service.EmbeddedInferenceUnsupported {
			t.Errorf("direct channel discovery was not refused: %v", err)
		}
		if _, err := service.AdminTestChannelModel(nil, channel, "fixture-model"); err == nil || err.Error() != service.EmbeddedInferenceUnsupported {
			t.Errorf("direct channel generation test was not refused: %v", err)
		}
		if _, err := service.CreateVideoTask(service.VideoTaskCreateInput{ClientTaskID: "new-local-task", UserID: owner.ID, ChannelID: channel.ID, Model: "fixture-model"}); err == nil || err.Error() != service.EmbeddedInferenceUnsupported {
			t.Errorf("new local background task was not refused: %v", err)
		}
		for _, table := range []any{&model.VideoTask{}, &model.CanvasImageTask{}, &model.CanvasAudioTask{}, &model.ComfyBridgeRequest{}} {
			var count int64
			if err := db.Model(table).Count(&count).Error; err != nil || count != 0 {
				t.Errorf("rejected execution created %T records: count=%d err=%v", table, count, err)
			}
		}
		if upstreamCalls.Load() != before {
			t.Fatal("embedded execution reached the upstream fixture")
		}
	})

	t.Run("startup preserves pending tasks and only cleans finished records", func(t *testing.T) {
		old := time.Now().UTC().Add(-time.Hour)
		videos := []model.VideoTask{
			{ID: "pending-video", UserID: owner.ID, ChannelID: channel.ID, Model: "fixture-model", UpstreamTaskID: "old-upstream", Status: "queued"},
			{ID: "pending-workflow", UserID: owner.ID, Status: "running", WorkflowRef: `{"scope":"system","provider":"runninghub"}`, UpstreamTaskID: "old-workflow"},
			{ID: "finished-video", UserID: owner.ID, Status: "completed", CompletedAt: old.Format(time.RFC3339Nano)},
		}
		images := []model.CanvasImageTask{
			{ID: "pending-image", UserID: owner.ID, Status: "queued"},
			{ID: "finished-image", UserID: owner.ID, Status: "completed", CompletedAt: old.Format(time.RFC3339Nano)},
		}
		bridges := []model.ComfyBridgeRequest{
			{ID: "pending-bridge", Status: "pending", Kind: "image", PayloadJSON: "{}", ExpiresAt: time.Now().Add(time.Hour)},
			{ID: "finished-bridge", Status: "succeeded", Kind: "image", CleanupReadyAt: &old},
		}
		for _, records := range []any{&videos, &images, &bridges} {
			if err := db.Create(records).Error; err != nil {
				t.Fatal(err)
			}
		}
		var polls atomic.Int32
		before := upstreamCalls.Load()
		service.StartVideoTaskPoller(func(context.Context, model.VideoTask) (service.VideoTaskPollUpdate, error) {
			polls.Add(1)
			return service.VideoTaskPollUpdate{}, errors.New("embedded poll callback must not execute")
		})
		service.WakeVideoTaskPoller()
		service.CleanupFinishedLocalTasks()
		for _, test := range []struct {
			table any
			id    string
			want  int64
		}{
			{&model.VideoTask{}, "pending-video", 1}, {&model.VideoTask{}, "pending-workflow", 1}, {&model.VideoTask{}, "finished-video", 0},
			{&model.CanvasImageTask{}, "pending-image", 1}, {&model.CanvasImageTask{}, "finished-image", 0},
			{&model.ComfyBridgeRequest{}, "pending-bridge", 1}, {&model.ComfyBridgeRequest{}, "finished-bridge", 0},
		} {
			var count int64
			if err := db.Model(test.table).Where("id = ?", test.id).Count(&count).Error; err != nil || count != test.want {
				t.Errorf("cleanup %s: count=%d want=%d err=%v", test.id, count, test.want, err)
			}
		}
		if polls.Load() != 0 || upstreamCalls.Load() != before {
			t.Fatal("embedded startup executed pending local tasks")
		}
		if recorder := call(router, http.MethodGet, "/api/v1/videos/pending-video", ownerHeaders); recorder.Code != http.StatusOK || !strings.Contains(recorder.Body.String(), `"status":"queued"`) {
			t.Errorf("stored task read = %d %s", recorder.Code, recorder.Body.String())
		}
	})

	t.Run("standalone keeps local authentication files and probes", func(t *testing.T) {
		config.Cfg.GatewayEmbedded = false
		t.Cleanup(func() { config.Cfg.GatewayEmbedded = true })
		standalone := New()
		for _, path := range []string{"/api/v1/user-data/assets", "/api/v1/images/generations"} {
			method := http.MethodGet
			if strings.Contains(path, "generations") {
				method = http.MethodPost
			}
			if recorder := call(standalone, method, path, nil); recorder.Code != http.StatusUnauthorized {
				t.Errorf("unauthenticated standalone %s = %d", path, recorder.Code)
			}
		}
		if recorder := call(standalone, http.MethodGet, "/api/v1/user-data/assets", localHeaders); recorder.Code != http.StatusOK || !strings.Contains(recorder.Body.String(), `"code":0`) {
			t.Errorf("standalone local JWT = %d %s", recorder.Code, recorder.Body.String())
		}
		if recorder := call(standalone, http.MethodGet, privatePath, nil); recorder.Code != http.StatusOK || !strings.Contains(recorder.Body.String(), objects[0].ID) {
			t.Errorf("standalone anonymous metadata = %d %s", recorder.Code, recorder.Body.String())
		}
		if recorder := call(standalone, http.MethodGet, privatePath+"/content", map[string]string{"Range": "bytes=2-5"}); recorder.Code != http.StatusPartialContent || recorder.Body.String() != "2345" || recorder.Header().Get("Cache-Control") != "public, max-age=31536000, immutable" {
			t.Errorf("standalone content = %d %s", recorder.Code, recorder.Body.String())
		}
		body, err := json.Marshal(map[string]any{"channel": channel, "model": "fixture-model"})
		if err != nil {
			t.Fatal(err)
		}
		localAdmin := map[string]string{"Authorization": "Bearer " + tokens[admin.ID]}
		for _, path := range []string{"/api/admin/settings/channel-models", "/api/admin/settings/channel-test"} {
			before := upstreamCalls.Load()
			recorder := call(standalone, http.MethodPost, path, localAdmin, string(body))
			if recorder.Code != http.StatusOK || !strings.Contains(recorder.Body.String(), `"code":0`) || upstreamCalls.Load()-before != 1 {
				t.Errorf("standalone probe %s = %d %s", path, recorder.Code, recorder.Body.String())
			}
		}
	})
}
