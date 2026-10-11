package middleware

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/tigerowo/infinite-canvas/handler"
	"github.com/tigerowo/infinite-canvas/service"
)

// embeddedDeniedPaths 是内置模式下必须拒绝的本地推理与执行入口。它们要么直连本地
// 渠道，要么把渠道地址与密钥交给浏览器，都会绕开网关的计费、限流与会话控制。
// 用方法和精确路径匹配，保留任务、设备和素材的读取与删除接口。
var embeddedDeniedPaths = map[string]struct{}{
	"POST /api/ai/direct-request":                           {},
	"POST /api/ai/autodl/workflows":                         {},
	"POST /api/v1/images/generations":                       {},
	"POST /api/v1/images/edits":                             {},
	"POST /api/v1/responses":                                {},
	"POST /api/v1/chat/completions":                         {},
	"POST /api/v1/audio/speech":                             {},
	"GET /api/v1/tts/voices":                                {},
	"POST /api/v1/videos":                                   {},
	"POST /api/v1/canvas/image-tasks":                       {},
	"POST /api/v1/canvas/audio-tasks":                       {},
	"POST /api/v1/workflow-tasks":                           {},
	"POST /api/v1/workflows/agent-draft":                    {},
	"POST /api/v1/workflow-providers/runninghub/inspect":    {},
	"POST /api/v1/comfy-bridges":                            {},
	"POST /api/v1/comfy-bridges/inspect":                    {},
	"POST /api/admin/settings/channel-models":               {},
	"POST /api/admin/settings/channel-test":                 {},
	"POST /api/admin/workflow-providers/runninghub/inspect": {},
	"POST /api/admin/comfy-bridges":                         {},
	"POST /api/admin/comfy-bridges/inspect":                 {},
	// Bridge 轮询会领取旧的本地执行任务，不能仅禁止创建新任务。
	"GET /api/bridge/comfy/poll":   {},
	"POST /api/bridge/comfy/lease": {},
	// 本地渠道配置含密钥，内置模式下不可用，也不再接受写入。
	"POST /api/v1/user-config/model": {},
}

// embeddedDeniedPrefixes 是需要整段拒绝的路径前缀。匿名存储会话会创建不受主站
// 账号约束的身份并允许未登录上传，内置模式下必须关闭。
var embeddedDeniedPrefixes = []string{"/api/anonymous/files"}

// EmbeddedModeGuard 在内置模式下拦截本地推理、本地执行与匿名存储入口，返回明确的
// 拒绝提示而不是让请求走到本地渠道。独立运行时是直通中间件。
func EmbeddedModeGuard(embedded bool) gin.HandlerFunc {
	if !embedded {
		return func(c *gin.Context) { c.Next() }
	}
	return func(c *gin.Context) {
		path := c.Request.URL.Path
		if _, denied := embeddedDeniedPaths[c.Request.Method+" "+path]; denied || hasDeniedPrefix(path) {
			handler.FailWithStatus(c.Writer, http.StatusForbidden, service.EmbeddedInferenceUnsupported)
			c.Abort()
			return
		}
		c.Next()
	}
}

func hasDeniedPrefix(path string) bool {
	for _, prefix := range embeddedDeniedPrefixes {
		if path == prefix || strings.HasPrefix(path, prefix+"/") {
			return true
		}
	}
	return false
}
