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
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
)

const (
	infiniteCanvasPrefix         = common.InfiniteCanvasPathPrefix
	infiniteCanvasIdentityCookie = common.InfiniteCanvasIdentityCookie
	infiniteCanvasIdentityTTL    = 10 * time.Minute
	infiniteCanvasRelayPrefix    = infiniteCanvasPrefix + "/api/gateway/relay"
	infiniteCanvasTokenHeader    = "X-Canvas-Token-Id"
)

var infiniteCanvasOwnedHeaders = []string{
	"X-Canvas-User-Id", "X-Canvas-Username", "X-Canvas-Role", "X-Canvas-Ts", "X-Canvas-Sign",
	"X-Canvas-Relay-Url", "X-Canvas-Relay-Key", "X-Canvas-Relay-State",
}

type infiniteCanvasSession struct {
	Identity  service.AuthIdentity `json:"identity"`
	ExpiresAt int64                `json:"expires_at"`
}

type infiniteCanvasTokenOption struct {
	ID    int    `json:"id"`
	Name  string `json:"name"`
	Group string `json:"group"`
}

type infiniteCanvasConfig struct {
	Embedded      bool                        `json:"embedded"`
	Locked        bool                        `json:"locked"`
	Authenticated bool                        `json:"authenticated"`
	Usable        bool                        `json:"usable"`
	Reason        string                      `json:"reason"`
	UserID        string                      `json:"userId"`
	TokenID       int                         `json:"tokenId"`
	Tokens        []infiniteCanvasTokenOption `json:"tokens"`
	BaseURL       string                      `json:"baseUrl"`
}

// This middleware runs before the API CORS layer. Embedded APIs authenticate
// cookies, unlike the public relay endpoints, and never enable cross-origin use.
func infiniteCanvasProxyHandler(engine *gin.Engine) gin.HandlerFunc {
	proxy := newInfiniteCanvasReverseProxy()
	apiLimit := middleware.GlobalAPIRateLimit()
	return func(c *gin.Context) {
		path := c.Request.URL.Path
		if path != infiniteCanvasPrefix && !strings.HasPrefix(path, infiniteCanvasPrefix+"/") {
			c.Next()
			return
		}
		c.Abort()
		c.Status(http.StatusOK)
		for _, header := range infiniteCanvasOwnedHeaders {
			c.Request.Header.Del(header)
		}
		if proxy == nil || common.GetInfiniteCanvasGatewaySecret() == "" {
			infiniteCanvasError(c, http.StatusServiceUnavailable, "CANVAS_UNAVAILABLE", "创作服务尚未配置完成")
			return
		}
		if path == infiniteCanvasPrefix+"/login" || path == infiniteCanvasPrefix+"/register" || path == infiniteCanvasPrefix+"/admin/login" {
			c.Redirect(http.StatusSeeOther, "/infinite-canvas")
			return
		}
		if !strings.HasPrefix(path, infiniteCanvasPrefix+"/api/") {
			isDocument := (c.Request.Method == http.MethodGet || c.Request.Method == http.MethodHead) && strings.Contains(c.GetHeader("Accept"), "text/html")
			if isDocument && c.GetHeader("Sec-Fetch-Dest") != "iframe" {
				c.Redirect(http.StatusSeeOther, "/infinite-canvas?canvasPath="+url.QueryEscape(c.Request.URL.RequestURI()))
				return
			}
			if c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead {
				infiniteCanvasError(c, http.StatusMethodNotAllowed, "CANVAS_METHOD_UNSUPPORTED", "不支持此创作操作")
				return
			}
			c.Request.Header.Del("Authorization")
			c.Request.Header.Del("Cookie")
			proxy.ServeHTTP(c.Writer, c.Request)
			return
		}
		c.Header("Cache-Control", "private, no-store")
		c.Header("Vary", "Cookie")
		c.Header("X-Content-Type-Options", "nosniff")
		if c.GetHeader("Sec-Fetch-Site") == "cross-site" ||
			(c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead && !middleware.SessionCookieOriginAllowed(c.Request)) {
			infiniteCanvasError(c, http.StatusForbidden, "AUTH_ORIGIN_FORBIDDEN", "请求来源不受信任")
			return
		}
		apiLimit(c)
		if c.Writer.Status() != http.StatusOK {
			return
		}
		if c.Request.Method == http.MethodOptions {
			c.Status(http.StatusNoContent)
			return
		}
		if c.Request.Body != nil {
			limitMB := constant.MaxRequestBodyMB
			if limitMB <= 0 {
				limitMB = 32
			}
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, int64(limitMB)<<20)
		}
		if path == infiniteCanvasPrefix+"/api/gateway/session" {
			if c.Request.Method != http.MethodPost {
				c.Status(http.StatusMethodNotAllowed)
				return
			}
			primeInfiniteCanvasSession(c)
			return
		}

		user, authenticated := infiniteCanvasSessionUser(c)
		if path == infiniteCanvasPrefix+"/api/gateway/config" && c.Request.Method == http.MethodGet {
			writeInfiniteCanvasConfig(c, user, authenticated)
			return
		}
		publicRead := c.Request.Method == http.MethodGet && (path == infiniteCanvasPrefix+"/api/health" || path == infiniteCanvasPrefix+"/api/settings")
		if !authenticated && !publicRead {
			common.ClearInfiniteCanvasIdentityCookie(c)
			infiniteCanvasError(c, http.StatusUnauthorized, "AUTH_SESSION_REQUIRED", "请先登录本站后使用创作功能")
			return
		}
		if strings.HasPrefix(path, infiniteCanvasRelayPrefix+"/") {
			dispatchInfiniteCanvasRelay(c, engine, user)
			return
		}
		if authenticated {
			applyInfiniteCanvasGatewayIdentity(c, user)
		}
		// Dashboard credentials and unrelated parent cookies never enter the
		// canvas service. Its only identity is the gateway's signed assertion.
		c.Request.Header.Del("Authorization")
		c.Request.Header.Del("Cookie")
		proxy.ServeHTTP(c.Writer, c.Request)
	}
}

func primeInfiniteCanvasSession(c *gin.Context) {
	header := strings.Fields(c.GetHeader("Authorization"))
	if len(header) != 2 || !strings.EqualFold(header[0], "Bearer") {
		infiniteCanvasError(c, http.StatusUnauthorized, "AUTH_SESSION_REQUIRED", "请先登录本站")
		return
	}
	identity, internal, err := service.ParseDashboardAccessToken(header[1])
	if err != nil || !internal {
		infiniteCanvasError(c, http.StatusUnauthorized, "AUTH_SESSION_REQUIRED", "需要有效的站点登录会话")
		return
	}
	session, _, err := service.ValidateLoginSession(identity)
	if err != nil {
		infiniteCanvasError(c, http.StatusUnauthorized, "AUTH_SESSION_REQUIRED", "登录已失效，请重新登录")
		return
	}
	expiresAt := min(time.Now().Add(infiniteCanvasIdentityTTL).Unix(), session.ExpiresAt)
	payload, err := common.Marshal(infiniteCanvasSession{Identity: identity, ExpiresAt: expiresAt})
	if err != nil {
		infiniteCanvasError(c, http.StatusInternalServerError, "CANVAS_SESSION_FAILED", "创作会话初始化失败")
		return
	}
	encoded := base64.RawURLEncoding.EncodeToString(payload)
	value := "v2." + encoded + "." + signInfiniteCanvasIdentity(common.SessionSecret, "canvas-session-v2", encoded)
	http.SetCookie(c.Writer, &http.Cookie{
		Name: infiniteCanvasIdentityCookie, Value: value, Path: infiniteCanvasPrefix,
		MaxAge: max(int(expiresAt-time.Now().Unix()), 1), Expires: time.Unix(expiresAt, 0),
		HttpOnly: true, Secure: common.SessionCookieSecure, SameSite: http.SameSiteStrictMode,
	})
	c.JSON(http.StatusOK, gin.H{"code": 0, "data": gin.H{"expiresAt": expiresAt}, "msg": ""})
}

func infiniteCanvasSessionUser(c *gin.Context) (*model.UserBase, bool) {
	raw, err := c.Cookie(infiniteCanvasIdentityCookie)
	if err != nil || len(raw) > 4096 {
		return nil, false
	}
	parts := strings.Split(raw, ".")
	if len(parts) != 3 || parts[0] != "v2" {
		return nil, false
	}
	expected := signInfiniteCanvasIdentity(common.SessionSecret, "canvas-session-v2", parts[1])
	if !hmac.Equal([]byte(expected), []byte(parts[2])) {
		return nil, false
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return nil, false
	}
	var assertion infiniteCanvasSession
	if common.Unmarshal(payload, &assertion) != nil || assertion.ExpiresAt <= time.Now().Unix() || assertion.Identity.SessionID == "" {
		return nil, false
	}
	_, user, err := service.ValidateLoginSession(assertion.Identity)
	return user, err == nil && user != nil
}

func applyInfiniteCanvasGatewayIdentity(c *gin.Context, user *model.UserBase) {
	userID := strconv.Itoa(user.Id)
	username := url.QueryEscape(user.Username)
	role := "user"
	if user.Role >= common.RoleAdminUser {
		role = "admin"
	}
	timestamp := strconv.FormatInt(time.Now().Unix(), 10)
	c.Request.Header.Set("X-Canvas-User-Id", userID)
	c.Request.Header.Set("X-Canvas-Username", username)
	c.Request.Header.Set("X-Canvas-Role", role)
	c.Request.Header.Set("X-Canvas-Ts", timestamp)
	c.Request.Header.Set("X-Canvas-Sign", signInfiniteCanvasIdentity(common.GetInfiniteCanvasGatewaySecret(), userID, username, role, timestamp))
}

func writeInfiniteCanvasConfig(c *gin.Context, user *model.UserBase, authenticated bool) {
	config := infiniteCanvasConfig{
		Embedded: true, Locked: true, Authenticated: authenticated, Reason: "login-required",
		Tokens: []infiniteCanvasTokenOption{}, BaseURL: infiniteCanvasRelayPrefix + "/v1",
	}
	if authenticated {
		config.UserID = strconv.Itoa(user.Id)
		tokens, err := infiniteCanvasUserTokens(c, user)
		if err != nil {
			infiniteCanvasError(c, http.StatusServiceUnavailable, "CANVAS_TOKENS_UNAVAILABLE", "暂时无法读取可用令牌，请重试")
			return
		}
		for _, token := range tokens {
			group := token.Group
			if group == "" {
				group = user.Group
			}
			config.Tokens = append(config.Tokens, infiniteCanvasTokenOption{ID: token.Id, Name: token.Name, Group: group})
		}
		config.Reason = "no-token"
		requested := c.GetHeader(infiniteCanvasTokenHeader)
		if requested != "" {
			config.Reason = "token-unavailable"
		}
		for _, token := range tokens {
			if requested == "" || requested == strconv.Itoa(token.Id) {
				config.TokenID, config.Usable, config.Reason = token.Id, true, "ok"
				break
			}
		}
	}
	c.JSON(http.StatusOK, gin.H{"code": 0, "data": config, "msg": ""})
}

func infiniteCanvasUserTokens(c *gin.Context, user *model.UserBase) ([]*model.Token, error) {
	const pageSize = 100
	usable := make([]*model.Token, 0)
	for offset := 0; ; offset += pageSize {
		if err := c.Request.Context().Err(); err != nil {
			return nil, err
		}
		tokens, err := model.GetAllUserTokens(user.Id, offset, pageSize)
		if err != nil {
			return nil, err
		}
		for _, token := range tokens {
			if !infiniteCanvasTokenUsable(token) {
				continue
			}
			if limits := token.GetIpLimits(); len(limits) > 0 && !common.IsIpInCIDRList(net.ParseIP(c.ClientIP()), limits) {
				continue
			}
			if token.Group != "" {
				if _, allowed := service.GetUserUsableGroups(user.Group)[token.Group]; !allowed {
					continue
				}
				if token.Group != "auto" && !ratio_setting.ContainsGroupRatio(token.Group) {
					continue
				}
			}
			usable = append(usable, token)
		}
		if len(tokens) < pageSize {
			return usable, nil
		}
	}
}

func infiniteCanvasTokenUsable(token *model.Token) bool {
	return token != nil && token.Status == common.TokenStatusEnabled && strings.TrimSpace(token.Key) != "" &&
		(token.ExpiredTime == -1 || token.ExpiredTime > time.Now().Unix()) && (token.UnlimitedQuota || token.RemainQuota > 0)
}

func dispatchInfiniteCanvasRelay(c *gin.Context, engine *gin.Engine, user *model.UserBase) {
	path := strings.TrimPrefix(c.Request.URL.Path, infiniteCanvasRelayPrefix)
	if !infiniteCanvasRelayRouteAllowed(c.Request.Method, path) {
		infiniteCanvasError(c, http.StatusNotFound, "CANVAS_ENDPOINT_UNSUPPORTED", "本站暂不支持此创作接口")
		return
	}
	tokens, err := infiniteCanvasUserTokens(c, user)
	if err != nil {
		infiniteCanvasError(c, http.StatusServiceUnavailable, "CANVAS_TOKENS_UNAVAILABLE", "暂时无法读取可用令牌，请重试")
		return
	}
	requested := c.GetHeader(infiniteCanvasTokenHeader)
	var selected *model.Token
	for _, token := range tokens {
		if requested == "" || requested == strconv.Itoa(token.Id) {
			selected = token
			break
		}
	}
	if selected == nil {
		infiniteCanvasError(c, http.StatusConflict, "CANVAS_TOKEN_UNAVAILABLE", "没有可用令牌，请在本站创建或选择其他令牌")
		return
	}
	request := c.Request.Clone(c.Request.Context())
	request.URL.Path, request.URL.RawPath = path, ""
	// 重入的是本站 router，必须给出 origin-form 请求：一旦 URL 里残留 scheme/host
	// （例如请求构造方式不同或前置代理写入），上游地址拼接就会变成
	// "http://upstreamhttp://host/v1/..." 这类无效 URL。
	request.URL.Scheme, request.URL.Host, request.URL.Opaque = "", "", ""
	query := request.URL.Query()
	query.Del("key")
	query.Del("api_key")
	request.URL.RawQuery = query.Encode()
	request.RequestURI = request.URL.RequestURI()
	for _, header := range []string{"Authorization", "Cookie", "X-Api-Key", "X-Goog-Api-Key", "Mj-Api-Secret", "Sec-WebSocket-Protocol", infiniteCanvasTokenHeader, "X-User-Model-Channel-ID", "X-Model-Channel-ID"} {
		request.Header.Del(header)
	}
	request.Header.Set("Authorization", "Bearer sk-"+strings.TrimPrefix(selected.GetFullKey(), "sk-"))
	// Re-enter the real router, preserving body/stream/IP. TokenAuth, provider
	// routing, request limits and billing are exactly the public relay pipeline.
	engine.ServeHTTP(c.Writer, request)
}

func infiniteCanvasRelayRouteAllowed(method, path string) bool {
	if strings.ContainsAny(path, "\\\x00") || strings.Contains(path, "..") {
		return false
	}
	if method == http.MethodPost {
		switch path {
		case "/v1/images/generations", "/v1/images/edits", "/v1/chat/completions", "/v1/responses", "/v1/responses/compact", "/v1/audio/speech", "/v1/audio/transcriptions", "/v1/audio/translations", "/v1/videos", "/v1/video/generations":
			return true
		}
	}
	if method == http.MethodGet {
		return path == "/v1/models" || strings.HasPrefix(path, "/v1/videos/") || strings.HasPrefix(path, "/v1/video/generations/")
	}
	return false
}

func infiniteCanvasError(c *gin.Context, status int, code, message string) {
	c.Header("Cache-Control", "private, no-store")
	c.JSON(status, gin.H{"code": 1, "data": nil, "msg": message, "error": gin.H{"code": code, "message": message, "type": "canvas_error"}})
}

func signInfiniteCanvasIdentity(secret string, fields ...string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(strings.Join(fields, "\n")))
	return hex.EncodeToString(mac.Sum(nil))
}

func newInfiniteCanvasReverseProxy() *httputil.ReverseProxy {
	target, err := url.Parse(common.GetInfiniteCanvasUpstream())
	if err != nil || (target.Scheme != "http" && target.Scheme != "https") || target.Host == "" {
		return nil
	}
	return &httputil.ReverseProxy{
		Rewrite: func(request *httputil.ProxyRequest) {
			request.Out.URL.Scheme = target.Scheme
			request.Out.URL.Host = target.Host
			request.Out.Host = request.In.Host
			request.SetXForwarded()
			if common.SessionCookieSecure {
				request.Out.Header.Set("X-Forwarded-Proto", "https")
			}
		},
		ModifyResponse: func(response *http.Response) error {
			if strings.HasPrefix(response.Request.URL.Path, infiniteCanvasPrefix+"/api/") {
				response.Header.Set("Cache-Control", "private, no-store")
				response.Header.Del("Access-Control-Allow-Origin")
				response.Header.Del("Access-Control-Allow-Credentials")
			}
			return nil
		},
		ErrorHandler: func(w http.ResponseWriter, _ *http.Request, _ error) {
			w.Header().Set("Cache-Control", "no-store")
			http.Error(w, "创作服务暂时不可用，请稍后重试", http.StatusBadGateway)
		},
	}
}
