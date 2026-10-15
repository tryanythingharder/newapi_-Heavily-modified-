package service

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// fakeCanvas 是一个最小可用的创作服务后台：它按画布的信封格式响应设置读写与
// 容量统计，并记录每次请求，供断言转发行为。
type fakeCanvas struct {
	settings   map[string]any
	lastMethod string
	lastPath   string
	lastHeader http.Header
	lastBody   map[string]any
	requests   int
}

func (f *fakeCanvas) handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.requests++
		f.lastMethod = r.Method
		f.lastPath = r.URL.Path
		f.lastHeader = r.Header.Clone()
		if r.Body != nil {
			_ = json.NewDecoder(r.Body).Decode(&f.lastBody)
		}
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodGet && r.URL.Path == infiniteCanvasAdminPath(infiniteCanvasAdminSettingsPath):
			_ = json.NewEncoder(w).Encode(map[string]any{"code": 0, "msg": "", "data": f.settings})
		case r.Method == http.MethodPost && r.URL.Path == infiniteCanvasAdminPath(infiniteCanvasAdminSettingsPath):
			if private, ok := f.lastBody["private"].(map[string]any); ok {
				f.settings["private"] = private
			}
			if public, ok := f.lastBody["public"].(map[string]any); ok {
				f.settings["public"] = public
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"code": 0, "msg": "", "data": f.settings})
		case r.URL.Path == infiniteCanvasAdminPath(infiniteCanvasStorageMeasurePath):
			_ = json.NewEncoder(w).Encode(map[string]any{"code": 0, "msg": "", "data": map[string]any{
				"bytes": 1024, "limitBytes": 2048, "overLimit": false,
				"checkedAt": "2026-01-01T00:00:00Z", "providerName": "bucket-a",
			}})
		default:
			_ = json.NewEncoder(w).Encode(map[string]any{"code": 1, "msg": "not found", "data": nil})
		}
	})
}

func newFakeCanvas(t *testing.T, settings map[string]any) (*fakeCanvas, InfiniteCanvasOperator) {
	t.Helper()
	canvas := &fakeCanvas{settings: settings}
	server := httptest.NewServer(canvas.handler())
	t.Cleanup(server.Close)
	t.Setenv(common.InfiniteCanvasUpstreamEnv, server.URL)
	t.Setenv(common.InfiniteCanvasGatewaySecretEnv, "test-secret")
	return canvas, InfiniteCanvasOperator{UserID: "42", Username: "root user"}
}

func TestInfiniteCanvasAdminRequestSignsRealOperator(t *testing.T) {
	canvas, operator := newFakeCanvas(t, map[string]any{"public": map[string]any{}, "private": map[string]any{}})

	_, err := FetchInfiniteCanvasStorage(context.Background(), operator)
	require.NoError(t, err)

	headers := canvas.lastHeader
	assert.Equal(t, "42", headers.Get("X-Canvas-User-Id"))
	assert.Equal(t, "root+user", headers.Get("X-Canvas-Username"))
	assert.Equal(t, "admin", headers.Get("X-Canvas-Role"))

	expected := common.SignInfiniteCanvasIdentity("test-secret",
		"42", "root+user", "admin", headers.Get("X-Canvas-Ts"))
	assert.Equal(t, expected, headers.Get("X-Canvas-Sign"))
}

func TestInfiniteCanvasAdminPathIncludesBasePath(t *testing.T) {
	// 画布以 basePath 运行；漏掉前缀会打到前端 404 页面，而不是管理接口。
	assert.Equal(t, "/canvas/api/admin/settings", infiniteCanvasAdminPath(infiniteCanvasAdminSettingsPath))
	assert.Equal(t, "/canvas/api/admin/storage/measure", infiniteCanvasAdminPath(infiniteCanvasStorageMeasurePath))
}

func TestFetchInfiniteCanvasStorageReadsPrivateStorage(t *testing.T) {
	canvas, operator := newFakeCanvas(t, map[string]any{
		"public": map[string]any{"siteName": "demo"},
		"private": map[string]any{"storage": map[string]any{
			"mode":                    "server_sqlite_s3",
			"allowUserGlobalProvider": true,
			"capacityLimitBytes":      float64(9 * 1024 * 1024 * 1024),
			"providers": []any{map[string]any{
				"id": "p1", "name": "bucket-a", "type": "s3", "endpoint": "https://s3.example.com",
				"bucket": "canvas", "secretAccessKey": "secret-value", "enabled": true,
			}},
		}},
	})

	storage, err := FetchInfiniteCanvasStorage(context.Background(), operator)
	require.NoError(t, err)
	assert.Equal(t, "server_sqlite_s3", storage.Mode)
	assert.True(t, storage.AllowUserGlobalProvider)
	require.Len(t, storage.Providers, 1)
	assert.Equal(t, "secret-value", storage.Providers[0].SecretAccessKey)
	assert.Equal(t, http.MethodGet, canvas.lastMethod)
}

func TestSaveInfiniteCanvasStorageKeepsOtherSettings(t *testing.T) {
	canvas, operator := newFakeCanvas(t, map[string]any{
		"public": map[string]any{
			"siteName":       "demo",
			"modelChannel":   map[string]any{"default": "gpt"},
		},
		"private": map[string]any{
			"channels": []any{map[string]any{"id": "c1", "apiKey": "channel-key"}},
			"storage": map[string]any{
				"mode": "local_indexeddb",
				"providers": []any{map[string]any{
					"id": "p1", "name": "bucket-a", "type": "s3", "endpoint": "https://s3.example.com",
					"bucket": "canvas", "enabled": true,
					"ownerUserId": "owner-9", "capacityBytes": float64(12345),
					"capacityCheckedAt": "2026-01-02T03:04:05Z", "capacityExceeded": true,
				}},
			},
		},
	})

	err := SaveInfiniteCanvasStorage(context.Background(), operator, InfiniteCanvasStorage{
		Mode:                    "server_sqlite_s3",
		AllowUserGlobalProvider: true,
		Providers: []InfiniteCanvasStorageProvider{{
			ID: "p1", Name: "bucket-a", Type: "s3", Endpoint: "https://s3.example.com",
			Bucket: "canvas", Enabled: true, SecretAccessKey: "",
		}},
	})
	require.NoError(t, err)

	posted := canvas.lastBody
	postedPublic, ok := posted["public"].(map[string]any)
	require.True(t, ok, "public 段必须原样回写")
	assert.Equal(t, "demo", postedPublic["siteName"])
	assert.Equal(t, map[string]any{"default": "gpt"}, postedPublic["modelChannel"])

	postedPrivate, ok := posted["private"].(map[string]any)
	require.True(t, ok)
	require.Contains(t, postedPrivate, "channels", "渠道列表不能被覆盖清空")
	assert.Equal(t, []any{map[string]any{"id": "c1", "apiKey": "channel-key"}}, postedPrivate["channels"])

	postedStorage, ok := postedPrivate["storage"].(map[string]any)
	require.True(t, ok)
	assert.Equal(t, "server_sqlite_s3", postedStorage["mode"])
	postedProviders, ok := postedStorage["providers"].([]any)
	require.True(t, ok)
	require.Len(t, postedProviders, 1)
	provider, ok := postedProviders[0].(map[string]any)
	require.True(t, ok)
	assert.Equal(t, "", provider["secretAccessKey"], "留空密钥应由画布侧回填，主站不代填")
	assert.Equal(t, "owner-9", provider["ownerUserId"], "容量与归属字段必须回填")
	assert.Equal(t, float64(12345), provider["capacityBytes"])
	assert.Equal(t, "2026-01-02T03:04:05Z", provider["capacityCheckedAt"])
	assert.Equal(t, true, provider["capacityExceeded"])
}

func TestInfiniteCanvasCallSurfacesCanvasError(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"code": 1, "msg": "存储类型不支持", "data": nil})
	}))
	t.Cleanup(server.Close)
	t.Setenv(common.InfiniteCanvasUpstreamEnv, server.URL)
	t.Setenv(common.InfiniteCanvasGatewaySecretEnv, "test-secret")

	_, err := FetchInfiniteCanvasStorage(context.Background(), InfiniteCanvasOperator{UserID: "42", Username: "root"})
	require.Error(t, err)
	assert.Contains(t, err.Error(), "存储类型不支持")
}

func TestInfiniteCanvasCallRequiresUpstreamAndSecret(t *testing.T) {
	t.Setenv(common.InfiniteCanvasUpstreamEnv, "")
	_, err := FetchInfiniteCanvasStorage(context.Background(), InfiniteCanvasOperator{UserID: "42"})
	require.Error(t, err)
	assert.Contains(t, err.Error(), common.InfiniteCanvasUpstreamEnv)

	t.Setenv(common.InfiniteCanvasUpstreamEnv, "http://127.0.0.1:1")
	t.Setenv(common.InfiniteCanvasGatewaySecretEnv, "")
	_, err = FetchInfiniteCanvasStorage(context.Background(), InfiniteCanvasOperator{UserID: "42"})
	require.Error(t, err)
	assert.Contains(t, err.Error(), common.InfiniteCanvasGatewaySecretEnv)
}

func TestInfiniteCanvasCallRejectsMissingOperator(t *testing.T) {
	newFakeCanvas(t, map[string]any{"public": map[string]any{}, "private": map[string]any{}})
	_, err := FetchInfiniteCanvasStorage(context.Background(), InfiniteCanvasOperator{})
	require.Error(t, err)
	assert.Contains(t, err.Error(), "操作者身份")
}

func TestMeasureInfiniteCanvasStorageParsesCapacity(t *testing.T) {
	canvas, operator := newFakeCanvas(t, map[string]any{"public": map[string]any{}, "private": map[string]any{}})

	capacity, err := MeasureInfiniteCanvasStorage(context.Background(), operator, 3)
	require.NoError(t, err)
	assert.Equal(t, int64(1024), capacity.Bytes)
	assert.Equal(t, int64(2048), capacity.LimitBytes)
	assert.Equal(t, "bucket-a", capacity.ProviderName)
	assert.Equal(t, infiniteCanvasAdminPath(infiniteCanvasStorageMeasurePath), canvas.lastPath)
	assert.Equal(t, float64(3), canvas.lastBody["index"])
}
