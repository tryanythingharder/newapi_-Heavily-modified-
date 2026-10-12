package middleware

import (
	"crypto/subtle"
	"net/http"
	"strings"

	"github.com/QuantumNous/new-api/setting/detection_setting"

	"github.com/gin-gonic/gin"
)

// DetectionPushAuth 校验降智检测推送密钥：Authorization: Bearer <push_secret>。
// 密钥未配置时视为推送未开启。
func DetectionPushAuth() gin.HandlerFunc {
	return func(c *gin.Context) {
		secret := detection_setting.GetDetectionSetting().PushSecret
		if secret == "" {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
				"success": false,
				"message": "Detection push is disabled",
			})
			return
		}
		token, ok := strings.CutPrefix(c.GetHeader("Authorization"), "Bearer ")
		if !ok || subtle.ConstantTimeCompare([]byte(token), []byte(secret)) != 1 {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"success": false,
				"message": "Invalid push token",
			})
			return
		}
		c.Next()
	}
}
