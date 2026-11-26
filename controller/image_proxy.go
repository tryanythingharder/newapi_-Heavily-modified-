package controller

import (
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

// ServeImageProxy 提供签名图片代理：响应体里不出现上游域名时，客户端从这里取图。
func ServeImageProxy(c *gin.Context) {
	service.ServeImageProxy(c)
}
