package service

import (
	"bytes"
	"github.com/QuantumNous/new-api/common"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/logger"
	"github.com/gin-gonic/gin"
)

// 上游生图结果转存到自有对象存储（R2），对外只暴露自己的域名。
//
// 背景：部分上游把生成的图片放在他们自己的域名下（例如 aipro.hk.cn），
// 客户端拿到的直链是陌生域名——既影响信任，也会在上游清理图片后失效。
// 这里在返回响应体之前把这类 URL 换成转存后的自有地址。

const (
	archiveMaxImagesPerResponse = 20
	archiveMaxBytes             = 64 << 20
	archiveDownloadTimeout      = 60 * time.Second
)

// imageURLFieldPattern 匹配 JSON 里的 "url":"https://…" 字段。
var imageURLFieldPattern = regexp.MustCompile(`"url"\s*:\s*"(https?://[^"\\\s]+)"`)

// imageMarkdownPattern 匹配 markdown 图片语法里的 URL。聊天与 Responses 响应里，
// 上游常把图片写成 ![alt](https://上游域名/…)，同样会暴露上游域名。
var imageMarkdownPattern = regexp.MustCompile(`!\[[^\]\n]*\]\((https?://[^)\s]+)\)`)

// imageAnyURLPattern 兜底匹配任意绝对 URL（如 fileUri、image_url 字符串、数组里的裸链接），
// 只要不是自有域名就替换掉，避免任何上游站点泄漏到响应体。
var imageAnyURLPattern = regexp.MustCompile(`https?://[^\s"'\\<>)\]]+`)

// ArchiveImageURLs 把响应体里指向上游的图片 URL 转存到对象存储并就地替换。
// 未配置对象存储、下载或上传失败时保持原样，不影响正常返回。
func ArchiveImageURLs(ctx context.Context, body []byte, aggressive bool) []byte {
	if len(body) == 0 {
		return body
	}
	// 对象存储不可用时也要兜底：用本站签名代理替换，绝不能把上游直链透出去
	cfg, cfgErr := loadObjectStoreConfig()
	// JSON 响应先按结构遍历：上游会把 & 转义成 \u0026，正则匹配会把 URL 截断，
	// 导致替换后残留半截查询串。结构遍历能拿到解码后的完整 URL。
	if aggressive {
		if rewritten, ok := archiveJSONBody(ctx, body, cfg, cfgErr); ok {
			return rewritten
		}
	}
	candidates := imageArchiveCandidates(body, aggressive)
	if len(candidates) == 0 {
		return body
	}
	out := body
	archived := 0
	for _, rawURL := range candidates {
		if archived >= archiveMaxImagesPerResponse {
			break
		}
		var newURL string
		var err error
		if cfgErr == nil && cfg != nil {
			newURL, err = archiveOneImage(ctx, cfg, rawURL)
		}
		if cfgErr != nil || cfg == nil || err != nil || newURL == "" || newURL == rawURL {
			// 转存失败时用本站签名代理兜底，响应体里不能出现上游域名
			newURL = SignImageProxyURL(rawURL)
			if newURL == "" {
				continue
			}
		}
		out = bytes.ReplaceAll(out, []byte(rawURL), []byte(newURL))
		archived++
	}
	return out
}

// imageArchiveCandidates 收集响应体里需要转存的图片 URL，按出现顺序去重。
func imageArchiveCandidates(body []byte, aggressive bool) []string {
	seen := make(map[string]struct{})
	var urls []string
	patterns := []*regexp.Regexp{imageURLFieldPattern, imageMarkdownPattern}
	if aggressive {
		// 只在生图响应里做全量 URL 扫描，避免把聊天正文里的普通链接也改写
		patterns = append(patterns, imageAnyURLPattern)
	}
	for _, pattern := range patterns {
		for _, match := range pattern.FindAllSubmatch(body, -1) {
			idx := 1
			if len(match) < 2 {
				idx = 0
			}
			rawURL := strings.TrimRight(string(match[idx]), ".,;:!?")
			if rawURL == "" || isOwnHostURL(rawURL) {
				continue
			}
			if _, exists := seen[rawURL]; exists {
				continue
			}
			seen[rawURL] = struct{}{}
			urls = append(urls, rawURL)
		}
	}
	return urls
}

// archiveOneImage 下载一张上游图片并转存，返回公开地址。
func archiveOneImage(ctx context.Context, cfg *objectStoreConfig, rawURL string) (string, error) {
	parsed, err := url.Parse(rawURL)
	if err != nil || parsed.Host == "" {
		return "", errors.New("invalid url")
	}
	publicHost := ""
	if base, err := url.Parse(cfg.PublicBase); err == nil {
		publicHost = strings.ToLower(base.Host)
	}
	if publicHost != "" && strings.ToLower(parsed.Host) == publicHost {
		// 已经是自有域名，无需转存
		return "", nil
	}

	reqCtx, cancel := context.WithTimeout(ctx, archiveDownloadTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, rawURL, nil)
	if err != nil {
		return "", err
	}
	resp, err := GetSSRFProtectedHTTPClient().Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("download status %d", resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, archiveMaxBytes))
	if err != nil {
		return "", err
	}
	if len(data) == 0 {
		return "", errors.New("empty body")
	}

	contentType := strings.TrimSpace(resp.Header.Get("Content-Type"))
	if contentType == "" || strings.HasPrefix(contentType, "application/octet-stream") {
		contentType = http.DetectContentType(data)
	}
	ext := archiveExtension(contentType, parsed.Path)

	now := time.Now().UTC()
	key := fmt.Sprintf("%s/%s/%s.%s", cfg.Prefix, now.Format("2006/01/02"), sha256Hex(data)[:32], ext)
	if err := cfg.putObject(ctx, key, data, contentType); err != nil {
		return "", err
	}
	return cfg.PublicBase + "/" + key, nil
}

// archiveExtension 依内容类型推断扩展名，回退到原始 URL 的后缀。
func archiveExtension(contentType, sourcePath string) string {
	switch {
	case strings.Contains(contentType, "png"):
		return "png"
	case strings.Contains(contentType, "jpeg"), strings.Contains(contentType, "jpg"):
		return "jpg"
	case strings.Contains(contentType, "webp"):
		return "webp"
	case strings.Contains(contentType, "gif"):
		return "gif"
	case strings.Contains(contentType, "svg"):
		return "svg"
	}
	if idx := strings.LastIndex(sourcePath, "."); idx >= 0 && len(sourcePath)-idx <= 6 {
		ext := strings.ToLower(strings.TrimPrefix(sourcePath[idx:], "."))
		switch ext {
		case "png", "jpg", "jpeg", "webp", "gif":
			return ext
		}
	}
	return "png"
}

// ArchiveImageURLsForRequest 保守模式：只处理 "url" 字段与 markdown 图片，供聊天/Responses 使用。
func ArchiveImageURLsForRequest(c *gin.Context, body []byte) []byte {
	return archiveWithLog(c, body, false)
}

// ArchiveImageURLsAggressive 激进模式：扫描响应体里所有外链，仅供生图接口使用。
func ArchiveImageURLsAggressive(c *gin.Context, body []byte) []byte {
	return archiveWithLog(c, body, true)
}

func archiveWithLog(c *gin.Context, body []byte, aggressive bool) []byte {
	out := ArchiveImageURLs(c.Request.Context(), body, aggressive)
	if !bytes.Equal(out, body) && c != nil {
		logger.LogInfo(c, "image archive: upstream image url rewritten to own object store")
	}
	return out
}

// isOwnHostURL 判断 URL 是否已经指向自有站点（CDN 或 API 域名），这些无需改写。
func isOwnHostURL(rawURL string) bool {
	parsed, err := url.Parse(rawURL)
	if err != nil || parsed.Host == "" {
		return false
	}
	host := strings.ToLower(parsed.Hostname())
	own := []string{"relaycat.best", "cdn.relaycat.best", "localhost", "127.0.0.1"}
	if base := strings.TrimSpace(os.Getenv("R2_PUBLIC_BASE")); base != "" {
		if b, err := url.Parse(base); err == nil && b.Hostname() != "" {
			own = append(own, strings.ToLower(b.Hostname()))
		}
	}
	if extra := strings.TrimSpace(os.Getenv("IMAGE_OWN_HOSTS")); extra != "" {
		for _, item := range strings.Split(extra, ",") {
			if item = strings.TrimSpace(strings.ToLower(item)); item != "" {
				own = append(own, item)
			}
		}
	}
	for _, item := range own {
		if host == item || strings.HasSuffix(host, "."+item) {
			return true
		}
	}
	return false
}

// archiveJSONBody 递归遍历 JSON 里的字符串值，替换其中的上游图片 URL。
// 解析失败时返回 ok=false，调用方回落到正则方案。
func archiveJSONBody(ctx context.Context, body []byte, cfg *objectStoreConfig, cfgErr error) ([]byte, bool) {
	var payload any
	if err := common.Unmarshal(body, &payload); err != nil {
		return body, false
	}
	replaced := 0
	var walk func(node any) any
	walk = func(node any) any {
		switch value := node.(type) {
		case map[string]any:
			for key, item := range value {
				value[key] = walk(item)
			}
			return value
		case []any:
			for index, item := range value {
				value[index] = walk(item)
			}
			return value
		case string:
			if !strings.Contains(value, "http") {
				return value
			}
			return rewriteURLsInString(ctx, value, cfg, cfgErr, &replaced)
		default:
			return node
		}
	}
	result := walk(payload)
	if replaced == 0 {
		return body, true
	}
	out, err := common.Marshal(result)
	if err != nil {
		return body, false
	}
	return out, true
}

func rewriteURLsInString(ctx context.Context, value string, cfg *objectStoreConfig, cfgErr error, replaced *int) string {
	matches := imageAnyURLPattern.FindAllString(value, -1)
	if len(matches) == 0 {
		return value
	}
	out := value
	for _, rawURL := range matches {
		if isOwnHostURL(rawURL) {
			continue
		}
		if *replaced >= archiveMaxImagesPerResponse {
			break
		}
		var newURL string
		var err error
		if cfgErr == nil && cfg != nil {
			newURL, err = archiveOneImage(ctx, cfg, rawURL)
		}
		if cfgErr != nil || cfg == nil || err != nil || newURL == "" || newURL == rawURL {
			newURL = SignImageProxyURL(rawURL)
		}
		if newURL == "" || newURL == rawURL {
			continue
		}
		out = strings.ReplaceAll(out, rawURL, newURL)
		*replaced++
	}
	return out
}
