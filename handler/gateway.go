package handler

import (
	"net/http"

	"github.com/tigerowo/infinite-canvas/config"
	"github.com/tigerowo/infinite-canvas/service"
)

// gatewayConfigResponse 是前端在未经过网关（直接访问本应用）时读取的配置。
// 内置模式下真正的渠道与令牌由网关下发，这里只报告状态，绝不返回密钥。
type gatewayConfigResponse struct {
	Embedded      bool   `json:"embedded"`
	Locked        bool   `json:"locked"`
	Authenticated bool   `json:"authenticated"`
	Usable        bool   `json:"usable"`
	Reason        string `json:"reason"`
	BaseURL       string `json:"baseUrl"`
}

// GatewayConfig 在内置模式下返回固定状态：上游地址与密钥由网关下发，本应用
// 不保存也不返回任何密钥。直接访问（未经网关）时令牌列表不可知，因此
// reason=gateway-required，前端据此提示从站点入口进入。
func GatewayConfig(w http.ResponseWriter, r *http.Request) {
	if !service.GatewayEmbedded() {
		OK(w, gatewayConfigResponse{})
		return
	}
	_, authenticated := service.CurrentGatewayUser(r)
	OK(w, gatewayConfigResponse{
		Embedded:      true,
		Locked:        true,
		Authenticated: authenticated,
		Reason:        "gateway-required",
		BaseURL:       config.BrowserPath("/api/gateway/relay/v1"),
	})
}
