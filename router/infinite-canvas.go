/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
package router

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

// infiniteCanvasPrefix is the same-origin path the embedded infinite canvas
// (无限画布) is served under. It deliberately differs from the frontend SPA
// route (/infinite-canvas) so a proxied request can never shadow the page.
const infiniteCanvasPrefix = "/canvas"

// Header names carrying the gateway identity. Every inbound copy is stripped
// before proxying so a client can never forge an identity; the proxy re-injects
// them from the identity it resolved itself.
const (
	infiniteCanvasHeaderUserID    = "X-Canvas-User-Id"
	infiniteCanvasHeaderUsername  = "X-Canvas-Username"
	infiniteCanvasHeaderRole      = "X-Canvas-Role"
	infiniteCanvasHeaderTimestamp = "X-Canvas-Ts"
	infiniteCanvasHeaderSignature = "X-Canvas-Sign"
	// Relay configuration: the canvas app calls this site's relay directly, so
	// the base URL is fixed and the key is the caller's own token.
	infiniteCanvasHeaderRelayURL = "X-Canvas-Relay-Url"
	infiniteCanvasHeaderRelayKey = "X-Canvas-Relay-Key"
)

// infiniteCanvasIdentityCookie carries the same identity as the headers, scoped
// to the /canvas subtree.
//
// The headers alone are not enough: only the browser's *navigation* and API
// requests reach this proxy, and those authenticate with the session cookie
// rather than an Authorization header. The dashboard refresh cookie cannot be
// used either — it is deliberately scoped to /api/user/auth, so the browser
// never sends it here. Instead the frontend primes this cookie once with its
// access token (see the frame component), after which every request the iframe
// makes is attributable without the canvas app changing at all.
const infiniteCanvasIdentityCookie = "new_api_canvas_identity"

// infiniteCanvasIdentityTTL bounds how long a primed cookie is trusted. It is
// short so a role change or a ban takes effect without a server-side lookup on
// every proxied request; the frame re-primes well within it.
const infiniteCanvasIdentityTTL = 30 * time.Minute

// infiniteCanvasOwnedHeaders are written by this proxy and never trusted from a
// client: every inbound copy is dropped before proxying, so a client can never
// forge an identity or repoint the relay.
var infiniteCanvasOwnedHeaders = []string{
	infiniteCanvasHeaderUserID,
	infiniteCanvasHeaderUsername,
	infiniteCanvasHeaderRole,
	infiniteCanvasHeaderTimestamp,
	infiniteCanvasHeaderSignature,
	infiniteCanvasHeaderRelayURL,
	infiniteCanvasHeaderRelayKey,
}

// infiniteCanvasIdentity is the resolved caller identity forwarded upstream.
type infiniteCanvasIdentity struct {
	userID   string
	username string
	role     string
}

// infiniteCanvasProxyHandler returns a NoRoute-chain handler that proxies
// requests under infiniteCanvasPrefix to the configured upstream. Like the
// image playground it is chain middleware rather than a registered route, so
// gin's trailing-slash redirect cannot hijack the bare prefix.
//
// Unlike the image playground, the prefix is NOT trimmed: the canvas app is a
// Next.js server built with basePath=/canvas, so it expects to receive the
// prefix intact and emits basePath-prefixed asset and API URLs itself.
func infiniteCanvasProxyHandler() gin.HandlerFunc {
	proxy := newInfiniteCanvasReverseProxy()

	return func(c *gin.Context) {
		path := c.Request.URL.Path
		if path != infiniteCanvasPrefix && !strings.HasPrefix(path, infiniteCanvasPrefix+"/") {
			c.Next()
			return
		}
		if proxy == nil {
			c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{
				"error": "Infinite canvas upstream is not configured or invalid (check " + common.InfiniteCanvasUpstreamEnv + ")",
			})
			return
		}
		applyInfiniteCanvasGatewayIdentity(c)
		proxy.ServeHTTP(c.Writer, c.Request)
		// Stop the NoRoute chain: the SPA fallback further down would otherwise
		// append the frontend index page to the proxied response body.
		c.Abort()
	}
}

// applyInfiniteCanvasGatewayIdentity forwards the caller's dashboard identity to
// the canvas upstream as signed headers, so the embedded app does not ask the
// user to log in a second time.
//
// The identity comes from the primed cookie; a request that instead carries a
// dashboard Authorization header (the frontend's priming call) resolves through
// the normal credential path and refreshes the cookie for the iframe.
func applyInfiniteCanvasGatewayIdentity(c *gin.Context) {
	for _, header := range infiniteCanvasOwnedHeaders {
		c.Request.Header.Del(header)
	}
	secret := common.GetInfiniteCanvasGatewaySecret()
	if secret == "" {
		return
	}

	identity, ok := infiniteCanvasIdentityFromCookie(c, secret)
	if !ok {
		user, found := middleware.CurrentDashboardUser(c)
		if !found || user == nil {
			return
		}
		identity = infiniteCanvasIdentity{
			userID:   strconv.Itoa(user.Id),
			username: user.Username,
			role:     infiniteCanvasGatewayRole(user.Role),
		}
		writeInfiniteCanvasIdentityCookie(c, secret, identity)
	}

	timestamp := strconv.FormatInt(time.Now().Unix(), 10)
	// The username travels percent-encoded so non-ASCII names survive an HTTP
	// header round trip; the signature covers the encoded form.
	encodedUsername := url.QueryEscape(identity.username)
	c.Request.Header.Set(infiniteCanvasHeaderUserID, identity.userID)
	c.Request.Header.Set(infiniteCanvasHeaderUsername, encodedUsername)
	c.Request.Header.Set(infiniteCanvasHeaderRole, identity.role)
	c.Request.Header.Set(infiniteCanvasHeaderTimestamp, timestamp)
	c.Request.Header.Set(infiniteCanvasHeaderSignature,
		signInfiniteCanvasIdentity(secret, identity.userID, encodedUsername, identity.role, timestamp))

	// 中转配置：地址取本次请求的源，密钥用该用户自己的令牌。
	// 不能用固定域名——那会把请求发到别的部署上，令牌在那儿不认，也就扣不到本实例的费。
	c.Request.Header.Set(infiniteCanvasHeaderRelayURL, infiniteCanvasRelayBaseURL(c))
	if key := infiniteCanvasRelayKey(identity.userID); key != "" {
		c.Request.Header.Set(infiniteCanvasHeaderRelayKey, key)
	}
}

// infiniteCanvasRelayBaseURL returns this instance's own relay endpoint as the
// browser reaches it, so the canvas app bills whichever new-api instance serves
// it. Falls back to the shared constant only when the host is unavailable.
func infiniteCanvasRelayBaseURL(c *gin.Context) string {
	host := strings.TrimSpace(c.Request.Host)
	if host == "" {
		return common.EmbeddedAppRelayBaseURL
	}
	scheme := "http"
	if c.Request.TLS != nil {
		scheme = "https"
	} else if proto := strings.TrimSpace(strings.Split(c.GetHeader("X-Forwarded-Proto"), ",")[0]); proto == "https" {
		scheme = "https"
	}
	return scheme + "://" + host + "/v1"
}

// infiniteCanvasRelayKey returns the raw key of the caller's first enabled
// token, which the canvas app uses to call this site's relay. Empty when the
// user has no usable token.
func infiniteCanvasRelayKey(userIDText string) string {
	userID, err := strconv.Atoi(userIDText)
	if err != nil || userID <= 0 {
		return ""
	}
	tokens, err := model.GetAllUserTokens(userID, 0, 10)
	if err != nil {
		return ""
	}
	for _, token := range tokens {
		if token.Status == common.TokenStatusEnabled && strings.TrimSpace(token.Key) != "" {
			// 令牌原文在库里不带 sk- 前缀，中转鉴权需要它。
			key := token.GetFullKey()
			if !strings.HasPrefix(key, "sk-") {
				key = "sk-" + key
			}
			return key
		}
	}
	return ""
}

// infiniteCanvasIdentityFromCookie verifies the primed cookie's signature and
// lifetime. The identity is self-contained, so a valid cookie costs no lookup.
func infiniteCanvasIdentityFromCookie(c *gin.Context, secret string) (infiniteCanvasIdentity, bool) {
	raw, err := c.Cookie(infiniteCanvasIdentityCookie)
	if err != nil || raw == "" {
		return infiniteCanvasIdentity{}, false
	}
	fields := strings.Split(raw, ".")
	if len(fields) != 6 || fields[0] != "v1" {
		return infiniteCanvasIdentity{}, false
	}
	userID, username, role, expires := fields[1], fields[2], fields[3], fields[4]
	expiresAt, err := strconv.ParseInt(expires, 10, 64)
	if err != nil || time.Now().Unix() > expiresAt {
		return infiniteCanvasIdentity{}, false
	}
	decodedUsername, err := base64.RawURLEncoding.DecodeString(username)
	if err != nil || userID == "" {
		return infiniteCanvasIdentity{}, false
	}
	expected := signInfiniteCanvasIdentity(secret, "v1", userID, username, role, expires)
	if !hmac.Equal([]byte(expected), []byte(fields[5])) {
		return infiniteCanvasIdentity{}, false
	}
	return infiniteCanvasIdentity{userID: userID, username: string(decodedUsername), role: role}, true
}

func writeInfiniteCanvasIdentityCookie(c *gin.Context, secret string, identity infiniteCanvasIdentity) {
	expiresAt := time.Now().Add(infiniteCanvasIdentityTTL)
	expires := strconv.FormatInt(expiresAt.Unix(), 10)
	encodedUsername := base64.RawURLEncoding.EncodeToString([]byte(identity.username))
	value := strings.Join([]string{
		"v1",
		identity.userID,
		encodedUsername,
		identity.role,
		expires,
		signInfiniteCanvasIdentity(secret, "v1", identity.userID, encodedUsername, identity.role, expires),
	}, ".")
	http.SetCookie(c.Writer, &http.Cookie{
		Name:     infiniteCanvasIdentityCookie,
		Value:    value,
		Path:     infiniteCanvasPrefix,
		MaxAge:   int(infiniteCanvasIdentityTTL / time.Second),
		Expires:  expiresAt,
		HttpOnly: true,
		Secure:   common.SessionCookieSecure,
		SameSite: http.SameSiteStrictMode,
	})
}

// infiniteCanvasGatewayRole maps a new-api role to the canvas app's role
// vocabulary, so the app never has to know new-api's numeric role scale.
func infiniteCanvasGatewayRole(role int) string {
	if role >= common.RoleAdminUser {
		return "admin"
	}
	return "user"
}

// signInfiniteCanvasIdentity signs the identity fields in order. The canvas app
// verifies the same newline-joined payload with the same shared secret.
func signInfiniteCanvasIdentity(secret string, fields ...string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(strings.Join(fields, "\n")))
	return hex.EncodeToString(mac.Sum(nil))
}

func newInfiniteCanvasReverseProxy() *httputil.ReverseProxy {
	upstream := common.GetInfiniteCanvasUpstream()
	if upstream == "" {
		return nil
	}
	target, err := url.Parse(upstream)
	if err != nil || target.Scheme == "" || target.Host == "" {
		return nil
	}
	return &httputil.ReverseProxy{
		Director: func(req *http.Request) {
			// Host is intentionally left as the browser sent it: the Next.js
			// server derives absolute URLs and redirect targets from it, and
			// rewriting it to the container address would leak internal names.
			originalHost := req.Host
			req.URL.Scheme = target.Scheme
			req.URL.Host = target.Host
			if originalHost != "" {
				req.Header.Set("X-Forwarded-Host", originalHost)
			}
			if req.TLS != nil {
				req.Header.Set("X-Forwarded-Proto", "https")
			} else {
				req.Header.Set("X-Forwarded-Proto", "http")
			}
		},
	}
}
