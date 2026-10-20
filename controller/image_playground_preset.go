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

	"github.com/QuantumNous/new-api/common"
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
	// StreamImages asks for SSE image responses. The gateway answers with SSE
	// headers immediately and keeps them alive while the upstream draws, which
	// is what stops a Cloudflare-proxied deployment from turning every slow
	// generation into a 524. It stays a user-adjustable preference on the
	// client, so this only changes the default.
	StreamImages bool `json:"streamImages,omitempty"`
}

type imagePlaygroundPresetConfig struct {
	Profiles []imagePlaygroundPresetProfile `json:"profiles"`
}

// GetImagePlaygroundPreset serves the locked preset config consumed by the
// embedded image playground, whose deploy script downloads this URL at
// container startup (hence the .json suffix) and bakes it in as the preset.
// With LOCK_PRESET_CONFIG_PARAMS enabled the deployment fields below (base URL
// in particular) are forced on the client, while apiKey and model stay
// user-selectable. The response is the raw playground config JSON, not the
// standard API success wrapper.
func GetImagePlaygroundPreset(c *gin.Context) {
	preset := imagePlaygroundPresetConfig{
		Profiles: []imagePlaygroundPresetProfile{
			{
				ID:           "newapi-site",
				Name:         "本站图像接口",
				Provider:     "openai",
				BaseURL:      common.EmbeddedAppRelayBaseURL,
				APIMode:      "images",
				IsDefault:    true,
				StreamImages: true,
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
