package handler_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"

	"github.com/tigerowo/infinite-canvas/config"
	"github.com/tigerowo/infinite-canvas/model"
	"github.com/tigerowo/infinite-canvas/repository"
	"github.com/tigerowo/infinite-canvas/router"
	"github.com/tigerowo/infinite-canvas/service"
)

func TestCanvasProjectCloudDisabled(t *testing.T) {
	// Isolate repository.DB's sync.Once. No real config or server is needed.
	const marker = "CANVAS_LOCAL_ONLY_TEST_CHILD"
	if os.Getenv(marker) != "1" {
		cmd := exec.Command(os.Args[0], "-test.run=^TestCanvasProjectCloudDisabled$", "-test.timeout=30s")
		cmd.Env = append(os.Environ(), marker+"=1")
		if output, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("%v\n%s", err, output)
		}
		return
	}
	config.Cfg = config.Config{StorageDriver: "sqlite", DatabaseDSN: ":memory:", JWTSecret: "local-only-test-secret"}
	db, err := repository.DB()
	if err != nil {
		t.Fatal(err)
	}
	conn, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	conn.SetMaxOpenConns(1)
	defer conn.Close()

	legacy := []model.CanvasProject{
		{UserID: "one", ID: "a", ProjectData: `{"id":"a","title":"original"}`, Revision: 7},
		{UserID: "one", ID: "old", ProjectData: `{"id":"old"}`, DeletedAt: "2000-01-01T00:00:00Z"},
	}
	if err := db.Create(&legacy).Error; err != nil {
		t.Fatal(err)
	}
	service.StartCanvasProjectCleanupScheduler()
	owner := model.User{ID: "one", Username: "owner", Role: model.UserRoleUser, Status: model.UserStatusActive}
	if err := db.Create(&owner).Error; err != nil {
		t.Fatal(err)
	}
	token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, service.TokenClaims{
		UserID: owner.ID, Username: owner.Username, Role: owner.Role,
		RegisteredClaims: jwt.RegisteredClaims{Subject: owner.ID, ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Hour))},
	}).SignedString([]byte(config.Cfg.JWTSecret))
	if err != nil {
		t.Fatal(err)
	}
	gin.SetMode(gin.TestMode)
	routes := router.New()
	for _, tc := range []struct{ method, path, body string }{
		{http.MethodGet, "/api/v1/canvas/projects", ""},
		{http.MethodPost, "/api/v1/canvas/projects", `{"data":{"id":"a","revision":7,"createdAt":"2025","updatedAt":"2026"}}`},
		{http.MethodPost, "/api/v1/canvas/projects/sync", `{"projects":[{"id":"b","createdAt":"2025","updatedAt":"2026"}]}`},
		{http.MethodPost, "/api/v1/canvas/projects/delete", `{"ids":["a"],"revisions":{"a":7}}`},
		{http.MethodPost, "/api/v1/canvas/projects", "invalid"},
		{http.MethodPost, "/api/v1/canvas/projects/sync", "invalid"},
		{http.MethodPost, "/api/v1/canvas/projects/delete", "invalid"},
	} {
		r := httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body))
		w := httptest.NewRecorder()
		routes.ServeHTTP(w, r)
		if w.Code != http.StatusUnauthorized {
			t.Errorf("anonymous %s: got %d, want 401", tc.path, w.Code)
		}
		r = httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body))
		r.Header.Set("Authorization", "Bearer "+token)
		w = httptest.NewRecorder()
		routes.ServeHTTP(w, r)
		var payload struct {
			Code int
			Data any
			Msg  string
		}
		if err := json.Unmarshal(w.Body.Bytes(), &payload); err != nil || w.Code != http.StatusGone || payload.Code == 0 || payload.Data != nil || payload.Msg == "" {
			t.Errorf("%s: expected 410 without project data, got %d %s", tc.path, w.Code, w.Body)
		}
	}
	assets := httptest.NewRequest(http.MethodGet, "/api/v1/user-data/assets", nil)
	assets.Header.Set("Authorization", "Bearer "+token)
	w := httptest.NewRecorder()
	routes.ServeHTTP(w, assets)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"code":0`) {
		t.Errorf("asset lookup: %d %s", w.Code, w.Body)
	}

	// 即使其他调用方绕开路由，服务层也不能取回或改写旧项目。
	ctx := service.WithUser(t.Context(), model.PublicUser(owner))
	project := json.RawMessage(`{"id":"a","revision":7,"createdAt":"2025","updatedAt":"2026"}`)
	if rows, err := service.CurrentUserCanvasProjects(ctx); err != service.ErrCanvasProjectsLocalOnly || rows != nil {
		t.Fatalf("list: %v %v", rows, err)
	}
	if row, err := service.SaveCurrentUserCanvasProject(ctx, project); err != service.ErrCanvasProjectsLocalOnly || row != nil {
		t.Fatalf("save: %v %v", row, err)
	}
	if rows, err := service.SyncCurrentUserCanvasProjects(ctx, []json.RawMessage{project}); err != service.ErrCanvasProjectsLocalOnly || rows != nil {
		t.Fatalf("sync: %v %v", rows, err)
	}
	if err := service.DeleteCurrentUserCanvasProjects(ctx, []string{"a"}, map[string]*uint64{"a": &legacy[0].Revision}); err != service.ErrCanvasProjectsLocalOnly {
		t.Fatalf("delete: %v", err)
	}
	var got []model.CanvasProject
	if err := db.Order("id").Find(&got).Error; err != nil || len(got) != 2 || got[0] != legacy[0] || got[1] != legacy[1] {
		t.Errorf("stored projects changed: %+v err=%v", got, err)
	}
}
