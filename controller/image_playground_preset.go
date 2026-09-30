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
package controller

import (
	"net/http"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
)

// imagePlaygroundPresetConfig mirrors the preset config file format consumed
// by gpt_image_playground (PresetConfig with OpenAI-compatible profiles).
type imagePlaygroundPresetProfile struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Provider  string `json:"provider"`
	BaseURL   string `json:"baseUrl"`
	APIMode   string `json:"apiMode"`
	IsDefault bool   `json:"isDefault"`
}

type imagePlaygroundPresetConfig struct {
	Profiles []imagePlaygroundPresetProfile `json:"profiles"`
}

// GetImagePlaygroundPreset serves the locked preset config consumed by the
// embedded image playground, whose deploy script downloads this URL at
// container startup (hence the .json suffix) and bakes it in as the preset.
// The base URL follows the configured server address (System Settings ->
// Server Address) so the preset always points at this site's own relay
// endpoint. The response is the raw playground config JSON, not the standard
// API success wrapper.
func GetImagePlaygroundPreset(c *gin.Context) {
	baseURL := strings.TrimSuffix(system_setting.ServerAddress, "/") + "/v1"
	if system_setting.ServerAddress == "" {
		scheme := "http"
		if c.Request.TLS != nil {
			scheme = "https"
		} else if proto := forwardedProto(c); proto != "" {
			scheme = proto
		}
		baseURL = scheme + "://" + c.Request.Host + "/v1"
	}

	preset := imagePlaygroundPresetConfig{
		Profiles: []imagePlaygroundPresetProfile{
			{
				ID:        "newapi-site",
				Name:      "本站图像接口",
				Provider:  "openai",
				BaseURL:   baseURL,
				APIMode:   "images",
				IsDefault: true,
			},
		},
	}
	data, err := common.Marshal(preset)
	if err != nil {
		c.String(http.StatusInternalServerError, "failed to build image playground preset")
		return
	}
	c.Header("Cache-Control", "no-store")
	c.Data(http.StatusOK, "application/json; charset=utf-8", data)
}

func forwardedProto(c *gin.Context) string {
	proto := c.GetHeader("X-Forwarded-Proto")
	if idx := strings.Index(proto, ","); idx >= 0 {
		proto = proto[:idx]
	}
	proto = strings.TrimSpace(proto)
	if proto == "https" || proto == "http" {
		return proto
	}
	return ""
}
