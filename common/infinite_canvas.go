package common

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

// SignInfiniteCanvasIdentity returns the HMAC-SHA256 signature the embedded
// infinite canvas expects on its gateway identity assertion, hex encoded.
//
// The field order is a wire contract with the canvas service (its
// gatewayIdentitySignature): the caller must pass the fields in the same order
// it puts them on the wire. Existing callers sign either the session payload
// ("canvas-session-v2", encoded) or the identity tuple
// (userId, username, role, timestamp).
func SignInfiniteCanvasIdentity(secret string, fields ...string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(strings.Join(fields, "\n")))
	return hex.EncodeToString(mac.Sum(nil))
}

// InfiniteCanvasUpstreamEnv names the environment variable holding the base URL
// of the embedded infinite canvas (无限画布) upstream.
const InfiniteCanvasUpstreamEnv = "INFINITE_CANVAS_UPSTREAM"

// InfiniteCanvasExternalURLEnv names an optional standalone public URL for the
// redesigned AI Creative Studio opened in a new browser tab.
const InfiniteCanvasExternalURLEnv = "INFINITE_CANVAS_EXTERNAL_URL"

// GetInfiniteCanvasUpstream returns the configured infinite canvas upstream base
// URL, or an empty string when the integration is not deployed.
func GetInfiniteCanvasUpstream() string {
	return strings.TrimSpace(os.Getenv(InfiniteCanvasUpstreamEnv))
}

// GetInfiniteCanvasExternalURL returns the configured standalone studio URL
// from environment, or empty when unset.
func GetInfiniteCanvasExternalURL() string {
	return strings.TrimSpace(os.Getenv(InfiniteCanvasExternalURLEnv))
}

// InfiniteCanvasEnabled reports whether the infinite canvas upstream or
// external studio URL is configured, deciding the visibility of the nav entry.
func InfiniteCanvasEnabled() bool {
	return GetInfiniteCanvasUpstream() != "" || GetInfiniteCanvasExternalURL() != ""
}

// InfiniteCanvasGatewaySecretEnv names the environment variable holding the
// shared secret used to sign the identity headers forwarded to the infinite
// canvas upstream. Embedded access is unavailable when it is unset.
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
// session-bound assertion, and server-side session revocation is checked on
// every protected canvas request in addition to removing the browser cookie.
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
