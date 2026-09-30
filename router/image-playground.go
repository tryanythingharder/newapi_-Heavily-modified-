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
package router

import (
	"net/http"
	"net/http/httputil"
	"net/url"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
)

// imagePlaygroundPrefix is the same-origin path the embedded image playground
// is served under; the trailing-slash subtree is reverse-proxied to the
// upstream container. It deliberately shares no prefix with the frontend SPA
// route (/image-playground) so proxied requests can never shadow the page.
const imagePlaygroundPrefix = "/pgp"

// imagePlaygroundProxyHandler returns a NoRoute-chain handler that proxies
// requests under imagePlaygroundPrefix to the configured upstream. It is
// chain middleware instead of a registered route on purpose: a registered
// wildcard route would make Gin redirect the bare prefix path to the
// trailing-slash variant (RedirectTrailingSlash), hijacking the URL that the
// frontend SPA uses for its own embedded-page route. Paths outside the
// subtree fall through to the rest of the chain. When the upstream is not
// configured the subtree answers 503, keeping the frontend contract stable.
func imagePlaygroundProxyHandler() gin.HandlerFunc {
	proxy := newImagePlaygroundReverseProxy()

	return func(c *gin.Context) {
		path := c.Request.URL.Path
		if path != imagePlaygroundPrefix+"/" &&
			!strings.HasPrefix(path, imagePlaygroundPrefix+"/") {
			c.Next()
			return
		}
		if proxy == nil {
			c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{
				"error": "Image playground upstream is not configured or invalid (check " + common.ImagePlaygroundUpstreamEnv + ")",
			})
			return
		}
		// The playground's PWA service worker caches the app shell under this
		// origin and intercepts navigations, which fights the surrounding SPA
		// (its cached shell ends up storing new-api responses, and the scope
		// boundary redirects the bare prefix path away from the SPA page).
		// Embedded usage runs same-origin through this proxy, so the worker
		// has nothing to add: serve 404 so it never registers.
		if strings.HasSuffix(path, "/sw.js") {
			c.AbortWithStatus(http.StatusNotFound)
			return
		}
		proxy.ServeHTTP(c.Writer, c.Request)
		// Stop the NoRoute chain: the SPA fallback further down would otherwise
		// append the frontend index page to the proxied response body.
		c.Abort()
	}
}

func newImagePlaygroundReverseProxy() *httputil.ReverseProxy {
	upstream := common.GetImagePlaygroundUpstream()
	if upstream == "" {
		return nil
	}
	target, err := url.Parse(upstream)
	if err != nil || target.Scheme == "" || target.Host == "" {
		return nil
	}
	return &httputil.ReverseProxy{
		Director: func(req *http.Request) {
			req.URL.Scheme = target.Scheme
			req.URL.Host = target.Host
			req.URL.Path = strings.TrimPrefix(req.URL.Path, imagePlaygroundPrefix)
			if req.URL.Path == "" {
				req.URL.Path = "/"
			}
			req.Host = target.Host
		},
		ModifyResponse: func(resp *http.Response) error {
			// The upstream nginx ships index.html without cache headers, so
			// browsers heuristically cache it for days and keep booting a stale
			// app shell after image upgrades. Hashed /assets/ files are
			// immutable; only the entry document needs revalidation.
			if resp.Request.URL.Path == "/" || strings.HasSuffix(resp.Request.URL.Path, "/index.html") {
				resp.Header.Set("Cache-Control", "no-cache")
			}
			return nil
		},
	}
}
