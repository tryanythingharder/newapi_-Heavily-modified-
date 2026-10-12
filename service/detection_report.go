package service

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

const (
	detectionReportFetchTimeout  = 20 * time.Second
	detectionReportFetchMaxBytes = 2 << 20
	detectionReportCacheTTL      = 10 * time.Minute
	detectionReportCacheMaxItems = 64
)

// detectionReportHeightScript 让内嵌页面把自身高度上报给父页面，
// 由父页面把 iframe 撑到内容全高，避免 iframe 内部再出现滚动条。
const detectionReportHeightScript = `<script>
(function () {
  function report() {
    try {
      var doc = document.documentElement;
      var body = document.body;
      var height = Math.max(
        doc ? doc.scrollHeight : 0,
        body ? body.scrollHeight : 0
      );
      parent.postMessage({ type: 'detection-report-height', height: height }, '*');
    } catch (err) {}
  }
  window.addEventListener('load', report);
  document.addEventListener('DOMContentLoaded', report);
  window.addEventListener('resize', report);
  setTimeout(report, 200);
  setTimeout(report, 1200);
  var ticks = 0;
  var timer = setInterval(function () {
    report();
    if (++ticks >= 8) clearInterval(timer);
  }, 1500);
})();
</script>`

var (
	detectionReportRemoteScriptRe = regexp.MustCompile(`(?is)<script\b[^>]*\bsrc\s*=[^>]*>.*?</script\s*>`)
	detectionReportRemoteScript2  = regexp.MustCompile(`(?is)<script\b[^>]*\bsrc\s*=[^>]*/?>`)
	detectionReportRemoteLinkRe   = regexp.MustCompile(`(?is)<link\b[^>]*\brel\s*=\s*["']?stylesheet["']?[^>]*>`)
	detectionReportAttrRe         = regexp.MustCompile(`(?i)\b(src|href)\s*=\s*("([^"]*)"|'([^']*)')`)
	detectionReportCssURLRe       = regexp.MustCompile(`(?i)url\(\s*("([^"]*)"|'([^']*)'|([^)'"]*))\s*\)`)
)

// PrepareReportHTML 处理待内嵌的报告页面：
// 去掉外站自带的远程脚本/样式（在沙箱里无法运行，只会 404），
// 把相对链接改写为绝对地址，并注入高度上报脚本。
func PrepareReportHTML(html string, baseUrl string) string {
	prepared := detectionReportRemoteScriptRe.ReplaceAllString(html, "")
	prepared = detectionReportRemoteScript2.ReplaceAllString(prepared, "")
	prepared = detectionReportRemoteLinkRe.ReplaceAllString(prepared, "")

	base := resolveDetectionBaseURL(baseUrl)
	if base != nil {
		prepared = detectionReportAttrRe.ReplaceAllStringFunc(prepared, func(match string) string {
			groups := detectionReportAttrRe.FindStringSubmatch(match)
			if len(groups) < 5 {
				return match
			}
			attr, value, quote := groups[1], groups[3], `"`
			if groups[4] != "" {
				value, quote = groups[4], `'`
			}
			resolved := resolveDetectionReference(base, value)
			if resolved == value {
				return match
			}
			return attr + "=" + quote + resolved + quote
		})
		prepared = detectionReportCssURLRe.ReplaceAllStringFunc(prepared, func(match string) string {
			groups := detectionReportCssURLRe.FindStringSubmatch(match)
			value := groups[2]
			if value == "" {
				value = groups[3]
			}
			if value == "" {
				value = strings.TrimSpace(groups[4])
			}
			resolved := resolveDetectionReference(base, value)
			if resolved == value {
				return match
			}
			return `url("` + resolved + `")`
		})
	}

	if strings.Contains(strings.ToLower(prepared), "</body>") {
		index := strings.LastIndex(strings.ToLower(prepared), "</body>")
		return prepared[:index] + detectionReportHeightScript + prepared[index:]
	}
	return prepared + detectionReportHeightScript
}

func resolveDetectionBaseURL(raw string) *url.URL {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return nil
	}
	return parsed
}

// resolveDetectionReference 把相对引用解析为绝对地址；已绝对或为锚点/内联数据时原样返回
func resolveDetectionReference(base *url.URL, reference string) string {
	trimmed := strings.TrimSpace(reference)
	if trimmed == "" {
		return reference
	}
	lower := strings.ToLower(trimmed)
	if strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://") ||
		strings.HasPrefix(lower, "//") || strings.HasPrefix(lower, "data:") ||
		strings.HasPrefix(lower, "blob:") || strings.HasPrefix(lower, "mailto:") ||
		strings.HasPrefix(lower, "javascript:") || strings.HasPrefix(lower, "#") {
		return reference
	}
	parsed, err := url.Parse(trimmed)
	if err != nil {
		return reference
	}
	return base.ResolveReference(parsed).String()
}

type detectionReportCacheEntry struct {
	html      string
	expiresAt time.Time
}

var (
	detectionReportCacheMu    sync.Mutex
	detectionReportCacheItems = map[string]detectionReportCacheEntry{}
)

// FetchExternalReportHTML 代理抓取外站报告页面（带短时缓存）
func FetchExternalReportHTML(ctx context.Context, rawUrl string) (string, error) {
	parsed := resolveDetectionBaseURL(rawUrl)
	if parsed == nil {
		return "", errors.New("invalid report url")
	}
	cacheKey := parsed.String()

	detectionReportCacheMu.Lock()
	if entry, ok := detectionReportCacheItems[cacheKey]; ok && time.Now().Before(entry.expiresAt) {
		detectionReportCacheMu.Unlock()
		return entry.html, nil
	}
	detectionReportCacheMu.Unlock()

	fetchCtx, cancel := context.WithTimeout(ctx, detectionReportFetchTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(fetchCtx, http.MethodGet, cacheKey, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", "new-api-detection-report/1.0")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("report source returned HTTP %d", resp.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, detectionReportFetchMaxBytes))
	if err != nil {
		return "", err
	}

	detectionReportCacheMu.Lock()
	if len(detectionReportCacheItems) >= detectionReportCacheMaxItems {
		detectionReportCacheItems = map[string]detectionReportCacheEntry{}
	}
	detectionReportCacheItems[cacheKey] = detectionReportCacheEntry{
		html:      string(raw),
		expiresAt: time.Now().Add(detectionReportCacheTTL),
	}
	detectionReportCacheMu.Unlock()

	return string(raw), nil
}
