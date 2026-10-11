package middleware

import (
	"net/http"
	"strings"

	"github.com/tigerowo/infinite-canvas/handler"
	"github.com/tigerowo/infinite-canvas/model"
	"github.com/tigerowo/infinite-canvas/service"
	"github.com/gin-gonic/gin"
)

func AdminAuth(c *gin.Context) {
	user, ok := authUser(c)
	if !ok || user.Role != model.UserRoleAdmin {
		handler.FailWithStatus(c.Writer, http.StatusUnauthorized, "未登录或权限不足")
		c.Abort()
		return
	}
	c.Request = c.Request.WithContext(service.WithUser(c.Request.Context(), user))
	c.Next()
}

func UserAuth(c *gin.Context) {
	user, ok := authUser(c)
	if !ok || user.Role == model.UserRoleGuest {
		handler.FailWithStatus(c.Writer, http.StatusUnauthorized, "未登录或权限不足")
		c.Abort()
		return
	}
	c.Request = c.Request.WithContext(service.WithUser(c.Request.Context(), user))
	c.Next()
}

func OptionalAuth(c *gin.Context) {
	if user, ok := authUser(c); ok {
		c.Request = c.Request.WithContext(service.WithUser(c.Request.Context(), user))
	}
	c.Next()
}

func NotFoundJSON(c *gin.Context) {
	c.JSON(http.StatusNotFound, gin.H{"code": 1, "data": nil, "msg": "接口不存在"})
}

// authUser 解析当前请求的用户。内置模式下只接受受信网关注入的签名身份：本应用
// 自己的 Bearer 令牌一律不认，否则用户能用画布本地令牌绕过网关的会话、封禁与
// 降权控制。独立运行时保持原有行为，先按本应用令牌解析，再退回网关注入身份。
func authUser(c *gin.Context) (model.AuthUser, bool) {
	if service.GatewayEmbedded() {
		return service.CurrentGatewayUser(c.Request)
	}
	token := strings.TrimPrefix(c.GetHeader("Authorization"), "Bearer ")
	if strings.TrimSpace(token) != "" {
		if user, ok := service.CurrentAuthUser(token); ok {
			return user, true
		}
	}
	return service.CurrentGatewayUser(c.Request)
}
