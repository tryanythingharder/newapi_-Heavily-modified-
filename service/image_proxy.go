package service

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
)

// 图片代理兜底：当上游图片无法转存到对象存储时，用本站签名链接代替上游直链，
// 保证响应体里永远不出现上游域名。

const (
	imageProxyTTL        = 7 * 24 * 3600
	imageProxyMaxBytes   = 64 << 20
	imageProxyTimeout    = 90 * time.Second
	imageProxyDefaultURL = "https://relaycat.best"
)

type imageProxyPayload struct {
	URL   string `json:"u"`
	Exp   int64  `json:"e"`
}

func imageProxySecret() []byte {
	if secret := strings.TrimSpace(os.Getenv("SESSION_SECRET")); secret != "" {
		return []byte(secret)
	}
	return []byte(common.SessionSecret)
}

// SignImageProxyURL 为上游图片生成一个本站签名地址（带过期时间）。
func SignImageProxyURL(rawURL string) string {
	payload := imageProxyPayload{URL: rawURL, Exp: time.Now().Unix() + imageProxyTTL}
	body, err := json.Marshal(payload)
	if err != nil {
		return ""
	}
	encoded := base64.RawURLEncoding.EncodeToString(body)
	mac := hmac.New(sha256.New, imageProxySecret())
	mac.Write([]byte(encoded))
	token := encoded + "." + hex.EncodeToString(mac.Sum(nil))

	base := strings.TrimSpace(os.Getenv("IMAGE_PROXY_BASE"))
	if base == "" {
		base = imageProxyDefaultURL
	}
	return strings.TrimSuffix(base, "/") + "/v1/images/proxy/" + token
}

func verifyImageProxyToken(token string) (string, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 2 {
		return "", errors.New("invalid token")
	}
	encoded, sigHex := parts[0], parts[1]
	expected := hmac.New(sha256.New, imageProxySecret())
	expected.Write([]byte(encoded))
	got, err := hex.DecodeString(sigHex)
	if err != nil || !hmac.Equal(got, expected.Sum(nil)) {
		return "", errors.New("invalid signature")
	}
	body, err := base64.RawURLEncoding.DecodeString(encoded)
	if err != nil {
		return "", errors.New("invalid payload")
	}
	var payload imageProxyPayload
	if err := json.Unmarshal(body, &payload); err != nil {
		return "", errors.New("invalid payload")
	}
	if payload.URL == "" || payload.Exp < time.Now().Unix() {
		return "", errors.New("expired")
	}
	parsed, err := url.Parse(payload.URL)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		return "", errors.New("invalid url")
	}
	return payload.URL, nil
}

// ServeImageProxy 按签名地址回源取图并直接转发给客户端。
func ServeImageProxy(c *gin.Context) {
	rawURL, err := verifyImageProxyToken(c.Param("token"))
	if err != nil {
		c.Status(http.StatusForbidden)
		return
	}
	reqCtx, cancel := context.WithTimeout(c.Request.Context(), imageProxyTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, rawURL, nil)
	if err != nil {
		c.Status(http.StatusBadGateway)
		return
	}
	resp, err := GetSSRFProtectedHTTPClient().Do(req)
	if err != nil {
		c.Status(http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		c.Status(http.StatusBadGateway)
		return
	}
	contentType := strings.TrimSpace(resp.Header.Get("Content-Type"))
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	c.Header("Content-Type", contentType)
	c.Header("Cache-Control", "public, max-age=86400")
	c.Status(resp.StatusCode)
	_, _ = io.Copy(c.Writer, io.LimitReader(resp.Body, imageProxyMaxBytes))
}
