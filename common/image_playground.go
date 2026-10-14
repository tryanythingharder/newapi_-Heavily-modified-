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
package common

import (
	"os"
	"strings"
)

// ImagePlaygroundUpstreamEnv names the environment variable holding the base
// URL of the embedded image playground (gpt_image_playground) upstream.
const ImagePlaygroundUpstreamEnv = "IMAGE_PLAYGROUND_UPSTREAM"

// GetImagePlaygroundUpstream returns the configured image playground upstream
// base URL, or an empty string when the integration is not deployed.
func GetImagePlaygroundUpstream() string {
	return strings.TrimSpace(os.Getenv(ImagePlaygroundUpstreamEnv))
}

// ImagePlaygroundEnabled reports whether the image playground upstream is
// configured, deciding the visibility of the header nav entry.
func ImagePlaygroundEnabled() bool {
	return GetImagePlaygroundUpstream() != ""
}

// ImagePlaygroundSyncEnabledEnv names the environment variable that turns the
// per-user favorites/task-metadata sync on or off. Defaults to enabled: the
// feature only stores small JSON metadata and the client degrades silently when
// the endpoints are unavailable.
const ImagePlaygroundSyncEnabledEnv = "IMAGE_PLAYGROUND_SYNC_ENABLED"

// ImagePlaygroundSyncEnabled reports whether the playground may sync its
// per-user favorites and task metadata to this gateway.
func ImagePlaygroundSyncEnabled() bool {
	raw := strings.TrimSpace(os.Getenv(ImagePlaygroundSyncEnabledEnv))
	if raw == "" {
		return true
	}
	return !strings.EqualFold(raw, "false") && raw != "0"
}
