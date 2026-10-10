package common

import (
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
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

// InfiniteCanvasPathPrefix is the same-origin path the embedded infinite canvas
// is served under. It lives here so the reverse proxy and the session teardown
// path can share one definition.
const InfiniteCanvasPathPrefix = "/canvas"

// InfiniteCanvasIdentityCookie carries the gateway identity for the embedded
// canvas. It is scoped to InfiniteCanvasPathPrefix.
const InfiniteCanvasIdentityCookie = "new_api_canvas_identity"

// ClearInfiniteCanvasIdentityCookie expires the canvas identity cookie.
//
// It must be called wherever the login session ends. The cookie is a
// self-contained signed assertion, so without clearing it the canvas keeps
// accepting the identity — and the injected relay key — until the cookie's own
// TTL lapses, i.e. after the user has already logged out.
func ClearInfiniteCanvasIdentityCookie(c *gin.Context) {
	http.SetCookie(c.Writer, &http.Cookie{
		Name:     InfiniteCanvasIdentityCookie,
		Value:    "",
		Path:     InfiniteCanvasPathPrefix,
		MaxAge:   -1,
		Expires:  time.Unix(1, 0),
		HttpOnly: true,
		Secure:   SessionCookieSecure,
		SameSite: http.SameSiteStrictMode,
	})
}
