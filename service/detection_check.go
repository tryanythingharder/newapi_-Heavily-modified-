package service

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/detection_setting"
)

// defaultDetectionPrompt 内置检测提示词：要求模型产出一个自包含的鹈鹕骑车动画 SVG 页面。
// 与外部检测源的判定口径一致（结构完整 + 有动画 + 主体与自行车齐备）。
const defaultDetectionPrompt = `You are running an AI capability self-check. Produce a single self-contained HTML file.

Requirements:
- Draw a pelican riding a bicycle using inline SVG.
- The scene must be animated (CSS keyframes or SVG SMIL): the wheels and pedals rotate, the legs follow the pedals.
- The pelican must be clearly recognizable (long beak, body, wings) and the bicycle must have two wheels with spokes, a frame, handlebars and a saddle.
- Keep everything in one HTML document with <html>, <head> (styles) and <body>; no external assets, no network requests.

Reply with the complete HTML document only, without explanations and without markdown code fences.`

const (
	detectionReportMaxBytes = 60000
	detectionCheckStaleTime = 15 * time.Minute
)

// DetectionCheckTagNames 内置检测的结构判定项
func detectionCheckTagNames() []string {
	return []string{"html", "svg", "animation", "subject", "bicycle", "complete"}
}

// DetectionCheckPrompt 返回目标自定义提示词，未配置时使用内置提示词
func DetectionCheckPrompt(target *model.DetectionTarget) string {
	if target != nil {
		if trimmed := strings.TrimSpace(target.CheckPrompt); trimmed != "" {
			return trimmed
		}
	}
	return defaultDetectionPrompt
}

// evaluateDetectionHtml 对模型生成的 HTML 做结构判定
func evaluateDetectionHtml(html string) []DetectionTag {
	lower := strings.ToLower(html)
	has := func(needles ...string) bool {
		for _, needle := range needles {
			if strings.Contains(lower, needle) {
				return true
			}
		}
		return false
	}
	hasHtml := has("<html", "<!doctype")
	hasSvg := has("<svg") && has("</svg>")
	return []DetectionTag{
		{Name: "html", OK: hasHtml},
		{Name: "svg", OK: hasSvg},
		{Name: "animation", OK: has("<animate", "@keyframes", "animation:", "animation-")},
		{Name: "subject", OK: has("pelican", "鹈鹕", "beak", "喙")},
		{Name: "bicycle", OK: has("bicycle", "bike", "wheel", "自行车", "车轮")},
		{Name: "complete", OK: hasHtml && has("</html>") && hasSvg && len(html) > 500},
	}
}

type detectionChatResponse struct {
	Model   string `json:"model"`
	Choices []struct {
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
	} `json:"choices"`
	Usage map[string]any `json:"usage"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error"`
	Message string `json:"message"`
}

// callDetectionRelay 通过本站中转发起一次对话补全请求
func callDetectionRelay(ctx context.Context, baseUrl string, tokenKey string, modelName string, prompt string, maxTokens int) (string, string, map[string]any, error) {
	payload := map[string]any{
		"model":       modelName,
		"messages":    []map[string]any{{"role": "user", "content": prompt}},
		"stream":      false,
		"max_tokens":  maxTokens,
		"temperature": 0.7,
	}
	body, err := common.Marshal(payload)
	if err != nil {
		return "", "", nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, baseUrl+"/v1/chat/completions", strings.NewReader(string(body)))
	if err != nil {
		return "", "", nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer sk-"+tokenKey)
	req.Header.Set("User-Agent", "new-api-detection-check/1.0")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", "", nil, err
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, detectionReportMaxBytes+64*1024))
	if err != nil {
		return "", "", nil, err
	}
	var parsed detectionChatResponse
	if err := common.Unmarshal(raw, &parsed); err != nil {
		return "", "", nil, fmt.Errorf("invalid relay response (HTTP %d)", resp.StatusCode)
	}
	if resp.StatusCode != http.StatusOK {
		message := parsed.Message
		if parsed.Error != nil && parsed.Error.Message != "" {
			message = parsed.Error.Message
		}
		if message == "" {
			message = fmt.Sprintf("relay returned HTTP %d", resp.StatusCode)
		}
		return "", "", nil, errors.New(message)
	}
	if len(parsed.Choices) == 0 {
		return "", "", nil, errors.New("relay returned an empty completion")
	}
	return parsed.Choices[0].Message.Content, parsed.Model, parsed.Usage, nil
}

// stripCodeFence 去掉模型输出外层可能包裹的 markdown 代码围栏
func stripCodeFence(content string) string {
	trimmed := strings.TrimSpace(content)
	if !strings.HasPrefix(trimmed, "```") {
		return trimmed
	}
	firstLineEnd := strings.Index(trimmed, "\n")
	if firstLineEnd < 0 {
		return trimmed
	}
	inner := trimmed[firstLineEnd+1:]
	if end := strings.LastIndex(inner, "```"); end >= 0 {
		inner = inner[:end]
	}
	return strings.TrimSpace(inner)
}

func truncateDetectionReport(html string) string {
	if len(html) <= detectionReportMaxBytes {
		return html
	}
	runes := []rune(html)
	if len(runes) <= detectionReportMaxBytes {
		return html
	}
	return string(runes[:detectionReportMaxBytes])
}

// ExecuteDetectionCheck 用本站中转执行一次内置检测，并把结果（含失败）落库
func ExecuteDetectionCheck(ctx context.Context, target *model.DetectionTarget) (*model.DetectionRecord, error) {
	setting := detection_setting.GetDetectionSetting()
	startedAt := time.Now()
	record := &model.DetectionRecord{
		TargetId:  target.Id,
		CheckedAt: startedAt,
		Source:    model.DetectionSourceBuiltin,
		SourceId:  "builtin-" + strconv.FormatInt(startedAt.UnixNano(), 10),
		ModelName: target.CheckModel,
	}

	finish := func(status string, verdict string, detail map[string]any, reportHtml string) (*model.DetectionRecord, error) {
		record.Status = status
		record.VerdictText = truncateDetectionText(verdict, detectionMaxVerdictLen)
		record.ElapsedSeconds = int(time.Since(startedAt).Seconds())
		record.Images = mustMarshalJSONValue([]string{})
		record.Detail = mustMarshalJSONValue(detail)
		record.ReportHtml = truncateDetectionReport(reportHtml)
		if _, err := model.InsertDetectionRecord(record); err != nil {
			return nil, err
		}
		if err := model.PruneDetectionRecords(target.Id, setting.MaxRecords()); err != nil {
			return record, err
		}
		return record, nil
	}
	fail := func(message string) (*model.DetectionRecord, error) {
		detail := map[string]any{"report": "builtin", "error": message, "model": target.CheckModel}
		return finish(model.DetectionStatusError, message, detail, "")
	}

	token, err := model.GetTokenById(target.CheckTokenId)
	if err != nil {
		return fail("检测用的 API 令牌不存在或已被删除")
	}
	if token.Status != common.TokenStatusEnabled {
		return fail("检测用的 API 令牌已被禁用")
	}
	if strings.TrimSpace(target.CheckModel) == "" {
		return fail("未配置检测模型")
	}

	timeout := time.Duration(setting.CheckTimeout()) * time.Second
	checkCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	content, returnedModel, usage, err := callDetectionRelay(
		checkCtx, setting.CheckBaseURL(), token.Key, target.CheckModel,
		DetectionCheckPrompt(target), setting.CheckTokens(),
	)
	if err != nil {
		return fail("调用模型失败：" + err.Error())
	}

	html := stripCodeFence(content)
	tags := evaluateDetectionHtml(html)
	checks := make(map[string]bool, len(tags))
	failed := make([]string, 0, len(tags))
	for _, tag := range tags {
		checks[tag.Name] = tag.OK
		if !tag.OK {
			failed = append(failed, tag.Name)
		}
	}
	detail := map[string]any{
		"report": "builtin",
		"tags":   tags,
		"checks": checks,
		"model":  returnedModel,
	}
	if len(usage) > 0 {
		detail["usage"] = usage
	}
	if len(failed) == 0 {
		return finish(model.DetectionStatusPass, "模型生成了完整的动画 SVG 页面，结构判定全部通过。", detail, html)
	}
	return finish(model.DetectionStatusDegraded, "结构判定未通过："+strings.Join(failed, "、")+"。", detail, html)
}

// RunDetectionChecksOnce 定时任务入口：对开启自动检测的目标逐个执行内置检测
func RunDetectionChecksOnce(ctx context.Context) (map[string]any, error) {
	targets, err := model.GetAutoCheckDetectionTargets()
	if err != nil {
		return nil, err
	}
	executed := 0
	skipped := 0
	failed := 0
	for _, target := range targets {
		if DetectionCheckRunning(target) {
			skipped++
			continue
		}
		_ = model.SetDetectionCheckRunning(target.Id, time.Now().Unix())
		_, err := ExecuteDetectionCheck(ctx, target)
		_ = model.SetDetectionCheckRunning(target.Id, 0)
		if err != nil {
			failed++
			common.SysLog(common.LogText("detection check for target %d (%s) failed: %s", target.Id, target.Name, err.Error()))
			continue
		}
		executed++
	}
	return map[string]any{"targets": len(targets), "executed": executed, "skipped": skipped, "failed": failed}, nil
}

// DetectionCheckRunning 判断目标是否正在检测（超过阈值视为已中断）
func DetectionCheckRunning(target *model.DetectionTarget) bool {
	if target == nil || target.CheckRunningSince <= 0 {
		return false
	}
	return time.Since(time.Unix(target.CheckRunningSince, 0)) < detectionCheckStaleTime
}
