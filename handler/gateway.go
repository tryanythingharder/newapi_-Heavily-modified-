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
}

// GatewayConfig 返回受信网关（new-api）下发的渠道配置，供嵌入场景锁定上游地址与
// 密钥：用户无需在本应用里填任何渠道信息。未通过网关访问时 locked 为 false，
// 前端沿用本地配置。
func GatewayConfig(w http.ResponseWriter, r *http.Request) {
	channel := service.CurrentGatewayChannelConfig(r)
	if channel.BaseURL == "" || channel.APIKey == "" {
		OK(w, gatewayConfigResponse{Locked: false})
		return
	}
	OK(w, gatewayConfigResponse{Locked: true, BaseURL: channel.BaseURL, APIKey: channel.APIKey})
}
