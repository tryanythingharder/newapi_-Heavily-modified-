package service

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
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
	archiveMaxImagesPerResponse = 4
	archiveMaxBytes             = 64 << 20
	archiveDownloadTimeout      = 60 * time.Second
)

// imageURLFieldPattern 匹配 JSON 里的 "url":"https://…" 字段。
var imageURLFieldPattern = regexp.MustCompile(`"url"\s*:\s*"(https?://[^"\\\s]+)"`)

// imageMarkdownPattern 匹配 markdown 图片语法里的 URL。聊天与 Responses 响应里，
// 上游常把图片写成 ![alt](https://上游域名/…)，同样会暴露上游域名。
var imageMarkdownPattern = regexp.MustCompile(`!\[[^\]\n]*\]\((https?://[^)\s]+)\)`)

// ArchiveImageURLs 把响应体里指向上游的图片 URL 转存到对象存储并就地替换。
// 未配置对象存储、下载或上传失败时保持原样，不影响正常返回。
func ArchiveImageURLs(ctx context.Context, body []byte) []byte {
	cfg, err := loadObjectStoreConfig()
	if err != nil || len(body) == 0 {
		return body
	}
	candidates := imageArchiveCandidates(body)
	if len(candidates) == 0 {
		return body
	}
	out := body
	archived := 0
	for _, rawURL := range candidates {
		if archived >= archiveMaxImagesPerResponse {
			break
		}
		newURL, err := archiveOneImage(ctx, cfg, rawURL)
		if err != nil || newURL == "" || newURL == rawURL {
			continue
		}
		out = bytes.ReplaceAll(out, []byte(rawURL), []byte(newURL))
		archived++
	}
	return out
}

// imageArchiveCandidates 收集响应体里需要转存的图片 URL，按出现顺序去重。
func imageArchiveCandidates(body []byte) []string {
	seen := make(map[string]struct{})
	var urls []string
	for _, pattern := range []*regexp.Regexp{imageURLFieldPattern, imageMarkdownPattern} {
		for _, match := range pattern.FindAllSubmatch(body, -1) {
			rawURL := string(match[1])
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

// ArchiveImageURLsForRequest 是 ArchiveImageURLs 的带日志包装，供 relay 层调用。
func ArchiveImageURLsForRequest(c *gin.Context, body []byte) []byte {
	out := ArchiveImageURLs(c.Request.Context(), body)
	if !bytes.Equal(out, body) && c != nil {
		logger.LogInfo(c, "image archive: upstream image url rewritten to own object store")
	}
	return out
}
