package controller

import (
	"net/http"
	"net/url"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// TestTaskMediaRedirectFollowsPresignedCrossOrigin reproduces the prompt-hubs
// case: the upstream content endpoint answers 307 to an object-storage host
// whose authorization lives in the query string. The guard must follow it after
// stripping the channel credential, while a cross-origin redirect without its
// own authorization must still be rejected.
//
// Hosts are IP literals so the SSRF check needs no DNS and the test stays
// hermetic; every address used here is outside the private/reserved ranges.
func TestTaskMediaRedirectFollowsPresignedCrossOrigin(t *testing.T) {
	gin.SetMode(gin.TestMode)
	c, _ := gin.CreateTestContext(nil)
	c.Request = &http.Request{
		Host:   "93.184.216.34",
		Header: http.Header{},
		URL:    &url.URL{Scheme: "https", Host: "93.184.216.34", Path: "/v1/videos/task_x/content"},
	}

	mustParse := func(raw string) *url.URL {
		parsed, err := url.Parse(raw)
		require.NoError(t, err)
		return parsed
	}
	upstream := mustParse("https://93.184.216.34/v1/videos/task_x/content")
	presigned := mustParse("https://1.1.1.1/objects/new-api/videos/task_x?download=0&expires=1792764313&signature=abc")
	plain := mustParse("https://8.8.8.8/v.mp4")
	via := []*http.Request{{URL: upstream}}

	client := taskMediaRedirectClient(http.DefaultClient, "", c, map[string]string{"Range": "bytes=0-0"}, false)
	require.NotNil(t, client.CheckRedirect)

	// 带凭证 + 跨域，但目标是预签名地址：允许，且请求头被清空。
	redirected := &http.Request{URL: presigned, Header: http.Header{"Authorization": {"Bearer sk-test"}}, Body: http.NoBody}
	require.NoError(t, client.CheckRedirect(redirected, via))
	assert.Empty(t, redirected.Header.Get("Authorization"), "channel credential must not reach the storage host")
	assert.Equal(t, "bytes=0-0", redirected.Header.Get("Range"), "client range must be preserved")

	// 带凭证 + 跨域 + 没有自签名：仍然拒绝。
	rejected := &http.Request{URL: plain, Header: http.Header{"Authorization": {"Bearer sk-test"}}, Body: http.NoBody}
	err := client.CheckRedirect(rejected, via)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "credentialed cross-origin redirect")

	// 无凭证请求（credentialless 插件）本来就允许跨域。
	credentiallessClient := taskMediaRedirectClient(http.DefaultClient, "", c, nil, true)
	require.NoError(t, credentiallessClient.CheckRedirect(
		&http.Request{URL: plain, Header: http.Header{}, Body: http.NoBody}, via))

	// 同源跳转不需要任何放宽。
	sameOrigin := &http.Request{URL: mustParse("https://93.184.216.34/other"), Header: http.Header{}, Body: http.NoBody}
	require.NoError(t, client.CheckRedirect(sameOrigin, via))

	// 回环到自己的代理地址仍然被拒。
	loop := &http.Request{URL: mustParse("https://93.184.216.34/v1/videos/task_x/content"), Header: http.Header{}, Body: http.NoBody}
	err = client.CheckRedirect(loop, via)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "proxy loop")

	// 私有地址的跨域跳转仍然被 SSRF 拦下，签名不能绕过 SSRF。
	privateTarget := mustParse("https://127.0.0.1/objects/x?signature=abc")
	err = client.CheckRedirect(&http.Request{URL: privateTarget, Header: http.Header{}, Body: http.NoBody}, via)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "private IP address not allowed")
}
