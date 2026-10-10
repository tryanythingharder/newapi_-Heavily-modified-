package handler

import (
	"net/http"

	"github.com/tigerowo/infinite-canvas/service"
)

// gatewayConfigResponse 是前端读取的渠道配置。
type gatewayConfigResponse struct {
	Locked  bool   `json:"locked"`
	BaseURL string `json:"baseUrl"`
	APIKey  string `json:"apiKey"`
	// Usable 为 false 表示网关已接管但该用户名下没有可用令牌，Reason 说明原因。
	Usable bool   `json:"usable"`
	Reason string `json:"reason"`
}

// GatewayConfig 返回受信网关（new-api）下发的渠道配置，供嵌入场景锁定上游地址与
// 密钥：用户无需在本应用里填任何渠道信息。
//
// 未通过网关访问时 locked 为 false，前端沿用本地配置；网关已接管但没有可用令牌时
// locked 为 true 而 usable 为 false，前端据此提示用户去站点创建令牌，而不是给出
// 「请先配置渠道」这种在网关模式下无解的提示。
func GatewayConfig(w http.ResponseWriter, r *http.Request) {
	channel := service.CurrentGatewayChannelConfig(r)
	if channel.BaseURL == "" {
		OK(w, gatewayConfigResponse{Locked: false})
		return
	}
	OK(w, gatewayConfigResponse{
		Locked:  true,
		BaseURL: channel.BaseURL,
		APIKey:  channel.APIKey,
		Usable:  channel.State == "ok",
		Reason:  channel.State,
	})
}
