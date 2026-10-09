package common

import (
	"os"
	"strings"
)

// InfiniteCanvasUpstreamEnv names the environment variable holding the base URL
// of the embedded infinite canvas (无限画布) upstream.
const InfiniteCanvasUpstreamEnv = "INFINITE_CANVAS_UPSTREAM"

// GetInfiniteCanvasUpstream returns the configured infinite canvas upstream base
// URL, or an empty string when the integration is not deployed.
func GetInfiniteCanvasUpstream() string {
	return strings.TrimSpace(os.Getenv(InfiniteCanvasUpstreamEnv))
}

// InfiniteCanvasEnabled reports whether the infinite canvas upstream is
// configured, deciding the visibility of the header nav entry.
func InfiniteCanvasEnabled() bool {
	return GetInfiniteCanvasUpstream() != ""
}

// InfiniteCanvasGatewaySecretEnv names the environment variable holding the
// shared secret used to sign the identity headers forwarded to the infinite
// canvas upstream. When unset, no identity is forwarded and the canvas app
// falls back to its own login.
const InfiniteCanvasGatewaySecretEnv = "CANVAS_GATEWAY_SECRET"

// GetInfiniteCanvasGatewaySecret returns the configured gateway shared secret,
// or an empty string when identity forwarding is disabled.
func GetInfiniteCanvasGatewaySecret() string {
	return strings.TrimSpace(os.Getenv(InfiniteCanvasGatewaySecretEnv))
}

// EmbeddedAppRelayBaseURL is the relay endpoint every embedded app (image
// playground, infinite canvas) must call. It is deliberately fixed rather than
// derived from ServerAddress: these apps ship as zero-configuration modules and
// their users must not be able to repoint them at another endpoint.
const EmbeddedAppRelayBaseURL = "https://relaycat.best/v1"
