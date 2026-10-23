package controller

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/QuantumNous/new-api/setting/system_setting"
)

// TestTaskMediaRedirectFollowsPresignedRedirectRoundTrip drives the real
// redirect client through an actual HTTP round trip: the content endpoint
// answers 307 to a different host whose authorization lives in the query
// string, and the bytes must still reach the caller with the channel
// credential stripped on the way.
//
// Both servers are local, so SSRF protection is relaxed for the duration of
// this test only; the sibling test pins the default SSRF behaviour.
func TestTaskMediaRedirectFollowsPresignedRedirectRoundTrip(t *testing.T) {
	gin.SetMode(gin.TestMode)

	previous := *system_setting.GetFetchSetting()
	t.Cleanup(func() { *system_setting.GetFetchSetting() = previous })
	// httptest 监听随机端口，因此放开端口与私网限制；SSRF 的默认行为由
	// TestTaskMediaRedirectFollowsPresignedCrossOrigin 覆盖。
	system_setting.GetFetchSetting().AllowPrivateIp = true
	system_setting.GetFetchSetting().AllowedPorts = []string{"1-65535"}

	video := []byte("\x00\x00\x00\x18ftypmp42-prompt-hubs-video-bytes")
	storage := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Empty(t, r.Header.Get("Authorization"), "channel credential must not reach the storage host")
		assert.Equal(t, "bytes=0-0", r.Header.Get("Range"), "client Range must survive the hop")
		assert.Equal(t, "abc", r.URL.Query().Get("signature"))
		w.Header().Set("Content-Type", "video/mp4")
		w.WriteHeader(http.StatusPartialContent)
		_, _ = w.Write(video)
	}))
	t.Cleanup(storage.Close)

	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "Bearer sk-test", r.Header.Get("Authorization"))
		http.Redirect(w, r, storage.URL+"/objects/v.mp4?download=0&expires=1&signature=abc", http.StatusTemporaryRedirect)
	}))
	t.Cleanup(upstream.Close)

	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodGet, "/v1/videos/task_x/content", nil)
	c.Request.Host = "relay.example.test"

	client := taskMediaRedirectClient(http.DefaultClient, "", c, map[string]string{"Range": "bytes=0-0"}, false)
	req, err := http.NewRequest(http.MethodGet, upstream.URL+"/v1/videos/task_x/content", nil)
	require.NoError(t, err)
	req.Header.Set("Authorization", "Bearer sk-test")
	req.Header.Set("Range", "bytes=0-0")

	resp, err := client.Do(req)
	require.NoError(t, err)
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	require.NoError(t, err)
	assert.Equal(t, http.StatusPartialContent, resp.StatusCode)
	assert.Equal(t, video, body)
	assert.Equal(t, "video/mp4", resp.Header.Get("Content-Type"))
	assert.True(t, strings.HasPrefix(string(body), "\x00\x00\x00\x18ftyp"))
}

// TestTaskMediaRedirectRejectsPlainCrossOriginRoundTrip keeps the original
// protection: a cross-origin hop that carries no signature of its own must not
// receive the channel credential, so the request fails instead of leaking it.
func TestTaskMediaRedirectRejectsPlainCrossOriginRoundTrip(t *testing.T) {
	gin.SetMode(gin.TestMode)

	previous := *system_setting.GetFetchSetting()
	t.Cleanup(func() { *system_setting.GetFetchSetting() = previous })
	// httptest 监听随机端口，因此放开端口与私网限制；SSRF 的默认行为由
	// TestTaskMediaRedirectFollowsPresignedCrossOrigin 覆盖。
	system_setting.GetFetchSetting().AllowPrivateIp = true
	system_setting.GetFetchSetting().AllowedPorts = []string{"1-65535"}

	hit := false
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hit = true
		_, _ = w.Write([]byte("must not be reached"))
	}))
	t.Cleanup(other.Close)

	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, other.URL+"/v.mp4", http.StatusFound)
	}))
	t.Cleanup(upstream.Close)

	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodGet, "/v1/videos/task_x/content", nil)
	c.Request.Host = "relay.example.test"

	client := taskMediaRedirectClient(http.DefaultClient, "", c, nil, false)
	req, err := http.NewRequest(http.MethodGet, upstream.URL+"/v1/videos/task_x/content", nil)
	require.NoError(t, err)
	req.Header.Set("Authorization", "Bearer sk-test")

	_, err = client.Do(req)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "credentialed cross-origin redirect")
	assert.False(t, hit, "the unprotected host must never be contacted")
}
