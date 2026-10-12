package service

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"path"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/detection_setting"
)

// DetectionPushPayload 检测脚本推送/管理员手动录入共用的一条记录载荷
type DetectionPushPayload struct {
	TargetId   int64  `json:"target_id"`
	TargetName string `json:"target_name"`
	Status     string `json:"status"`
	ModelName  string `json:"model"`
	// ElapsedSeconds 允许小数（外部源为浮点秒），入库取整
	ElapsedSeconds float64        `json:"elapsed_seconds"`
	CheckedAt      string         `json:"checked_at"`
	VerdictText    string         `json:"verdict"`
	Tags           []DetectionTag `json:"tags"`
	Images         []string       `json:"images"`
	SourceId       string         `json:"source_id"`
	Detail         map[string]any `json:"detail"`
}

// DetectionTag 画面/维度判定标签，如 {主体, true}
type DetectionTag struct {
	Name string `json:"name"`
	OK   bool   `json:"ok"`
}

const (
	detectionMaxVerdictLen    = 1024
	detectionMaxImageCount    = 20
	detectionMaxImageLen      = 512
	detectionMaxTagCount      = 10
	detectionMaxTagLen        = 64
	detectionMaxDetailBytes   = 32 * 1024
	detectionMaxSourceIdLen   = 64
	detectionMaxModelNameLen  = 128
	detectionMaxTargetNameLen = 128
)

// Validate 校验推送载荷的字段与上限
func (p *DetectionPushPayload) Validate() error {
	if !model.IsDetectionStatusValid(p.Status) {
		return errors.New("Invalid detection status, must be pass, degraded or error")
	}
	if p.TargetId == 0 && strings.TrimSpace(p.TargetName) == "" {
		return errors.New("target_id or target_name is required")
	}
	if len(p.TargetName) > detectionMaxTargetNameLen {
		return errors.New("target_name is too long")
	}
	if len(p.ModelName) > detectionMaxModelNameLen {
		return errors.New("model name is too long")
	}
	if len(p.VerdictText) > detectionMaxVerdictLen {
		return fmt.Errorf("verdict text must be within %d characters", detectionMaxVerdictLen)
	}
	if len(p.Tags) > detectionMaxTagCount {
		return fmt.Errorf("tags must be within %d entries", detectionMaxTagCount)
	}
	for _, tag := range p.Tags {
		if strings.TrimSpace(tag.Name) == "" {
			return errors.New("tag name is required")
		}
		if len(tag.Name) > detectionMaxTagLen {
			return fmt.Errorf("tag name must be within %d characters", detectionMaxTagLen)
		}
	}
	if len(p.Images) > detectionMaxImageCount {
		return fmt.Errorf("images must be within %d urls", detectionMaxImageCount)
	}
	for _, image := range p.Images {
		if err := validateDetectionImageUrl(image); err != nil {
			return err
		}
	}
	if len(p.SourceId) > detectionMaxSourceIdLen {
		return fmt.Errorf("source_id must be within %d characters", detectionMaxSourceIdLen)
	}
	if p.Detail != nil {
		raw, err := common.Marshal(p.Detail)
		if err != nil {
			return errors.New("detail must be a JSON object")
		}
		if len(raw) > detectionMaxDetailBytes {
			return fmt.Errorf("detail must be within %d bytes", detectionMaxDetailBytes)
		}
	}
	return nil
}

func validateDetectionImageUrl(image string) error {
	if image == "" {
		return errors.New("image url cannot be empty")
	}
	if len(image) > detectionMaxImageLen {
		return fmt.Errorf("image url must be within %d characters", detectionMaxImageLen)
	}
	parsed, err := url.Parse(image)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return errors.New("image url must be an absolute http(s) url")
	}
	return nil
}

// ResolveTarget 依据 target_id 或 target_name 定位已存在的检测目标，不自动创建
func (p *DetectionPushPayload) ResolveTarget() (*model.DetectionTarget, error) {
	if p.TargetId > 0 {
		return model.GetDetectionTargetByID(int(p.TargetId))
	}
	return model.GetDetectionTargetByName(strings.TrimSpace(p.TargetName))
}

// CheckedTime 解析检测时间，缺省为当前时间
func (p *DetectionPushPayload) CheckedTime() time.Time {
	checkedAt := strings.TrimSpace(p.CheckedAt)
	if checkedAt != "" {
		parsed, err := time.Parse(time.RFC3339, checkedAt)
		if err == nil {
			return parsed
		}
	}
	return time.Now()
}

// BuildRecord 构造检测记录；detail 以调用方载荷为主体并附加 tags
func (p *DetectionPushPayload) BuildRecord(source string) *model.DetectionRecord {
	images := make([]string, 0, len(p.Images))
	images = append(images, p.Images...)
	detail := make(map[string]any, len(p.Detail)+1)
	for key, value := range p.Detail {
		detail[key] = value
	}
	if len(p.Tags) > 0 {
		detail["tags"] = p.Tags
	}
	elapsed := int(p.ElapsedSeconds + 0.5)
	if elapsed < 0 {
		elapsed = 0
	}
	return &model.DetectionRecord{
		TargetId:       0, // 由调用方填入
		Status:         p.Status,
		ModelName:      p.ModelName,
		ElapsedSeconds: elapsed,
		CheckedAt:      p.CheckedTime(),
		VerdictText:    p.VerdictText,
		Images:         mustMarshalJSONValue(images),
		Detail:         mustMarshalJSONValue(detail),
		Source:         source,
		SourceId:       p.SourceId,
	}
}

func mustMarshalJSONValue(value any) model.JSONValue {
	raw, err := common.Marshal(value)
	if err != nil {
		return model.JSONValue("null")
	}
	return model.JSONValue(raw)
}

// ---------- 外部源拉取（aiccxx_history_v1） ----------

const (
	detectionPullHTTPTimeout   = 20 * time.Second
	detectionPullMaxBodyBytes  = 4 << 20
	detectionPullMaxRecords    = 1000
	detectionMaxObservationLen = 512
)

// aiccxxHistoryRecord 外部降智检测源的一条历史记录（aiccxx_history_v1 schema）
type aiccxxHistoryRecord struct {
	Id               string                  `json:"id"`
	Status           string                  `json:"status"`
	StartedAt        string                  `json:"started_at"`
	CheckedAt        string                  `json:"checked_at"`
	Model            string                  `json:"model"`
	GroupName        string                  `json:"group_name"`
	DurationSeconds  float64                 `json:"duration_seconds"`
	HttpStatus       int                     `json:"http_status"`
	Attempts         int                     `json:"attempts"`
	AttemptErrors    []string                `json:"attempt_errors"`
	FinishReason     string                  `json:"finish_reason"`
	Error            string                  `json:"error"`
	GenerationStatus string                  `json:"generation_status"`
	Checks           map[string]bool         `json:"checks"`
	HtmlUrl          string                  `json:"html_url"`
	PreviewUrl       string                  `json:"preview_url"`
	VisualAssessment *aiccxxVisualAssessment `json:"visual_assessment"`
}

type aiccxxVisualAssessment struct {
	Version         string            `json:"version"`
	EvaluatorModel  string            `json:"evaluator_model"`
	Verdict         string            `json:"verdict"`
	Criteria        map[string]bool   `json:"criteria"`
	Observations    map[string]string `json:"observations"`
	Summary         string            `json:"summary"`
	DurationSeconds float64           `json:"duration_seconds"`
	FrameUrls       []string          `json:"frame_urls"`
}

// PullDetectionTarget 拉取单个目标的外部源，返回 (新增条数, 更新条数)
func PullDetectionTarget(ctx context.Context, target *model.DetectionTarget) (int, int, error) {
	if target == nil || target.SourceUrl == "" {
		return 0, 0, errors.New("Target has no source url")
	}
	records, err := fetchAiccxxHistory(ctx, target.SourceUrl)
	if err != nil {
		return 0, 0, err
	}
	if len(records) > detectionPullMaxRecords {
		records = records[:detectionPullMaxRecords]
	}
	// 图片基础 URL 留空时，自动使用源地址所在目录
	imageBase := strings.TrimSpace(target.SourceImageBaseUrl)
	if imageBase == "" {
		imageBase = deriveDetectionImageBase(target.SourceUrl)
	}
	// 外站列表新记录在前，保持顺序写入，最新记录先落库
	pending := make([]*model.DetectionRecord, 0, len(records))
	for i := range records {
		record := mapAiccxxRecord(&records[i], imageBase)
		if record != nil {
			pending = append(pending, record)
		}
	}
	sourceIds := make([]string, 0, len(pending))
	for _, record := range pending {
		sourceIds = append(sourceIds, record.SourceId)
	}
	existing, err := model.GetDetectionRecordsBySourceIds(target.Id, sourceIds)
	if err != nil {
		return 0, 0, err
	}
	added := 0
	updated := 0
	for _, record := range pending {
		record.TargetId = target.Id
		if old, ok := existing[record.SourceId]; ok {
			// 外站可能后续补充判定/图片/HTML 报告，内容有变化就刷新
			if detectionRecordNeedsUpdate(old, record) {
				if err := model.UpdateDetectionRecordExternal(old.Id, record); err != nil {
					return added, updated, err
				}
				updated++
			}
			continue
		}
		inserted, err := model.InsertDetectionRecord(record)
		if err != nil {
			return added, updated, err
		}
		if inserted {
			added++
		}
	}
	if err := model.PruneDetectionRecords(target.Id, detection_setting.GetDetectionSetting().MaxRecords()); err != nil {
		return added, updated, err
	}
	return added, updated, nil
}

// detectionRecordNeedsUpdate 判断外部源拉取到的内容相比已存记录是否有变化
func detectionRecordNeedsUpdate(old *model.DetectionRecord, next *model.DetectionRecord) bool {
	return old.Status != next.Status ||
		old.ModelName != next.ModelName ||
		old.ElapsedSeconds != next.ElapsedSeconds ||
		old.VerdictText != next.VerdictText ||
		string(old.Images) != string(next.Images) ||
		string(old.Detail) != string(next.Detail) ||
		!old.CheckedAt.Equal(next.CheckedAt)
}

func fetchAiccxxHistory(ctx context.Context, sourceUrl string) ([]aiccxxHistoryRecord, error) {
	fetchCtx, cancel := context.WithTimeout(ctx, detectionPullHTTPTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(fetchCtx, http.MethodGet, sourceUrl, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "new-api-detection-pull/1.0")
	req.Header.Set("Accept", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("source returned HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, detectionPullMaxBodyBytes))
	if err != nil {
		return nil, err
	}
	var records []aiccxxHistoryRecord
	if err := common.Unmarshal(body, &records); err != nil {
		return nil, fmt.Errorf("source is not a valid history array: %w", err)
	}
	return records, nil
}

// mapAiccxxRecord 只提取外站的检测结果本身；展示标题、分组、宣称均来自本站目标配置
func mapAiccxxRecord(ext *aiccxxHistoryRecord, imageBase string) *model.DetectionRecord {
	checkedAt := parseDetectionTimestamp(ext.CheckedAt, ext.StartedAt)
	sourceId := strings.TrimSpace(ext.Id)
	if sourceId == "" {
		sourceId = "ts-" + strconv.FormatInt(checkedAt.Unix(), 10)
	}
	status, detail := mapAiccxxVerdict(ext)
	// 内置交互式 HTML 报告（如 Pelican 动画页），同样相对源地址目录
	htmlPath := ext.HtmlUrl
	if strings.TrimSpace(htmlPath) == "" {
		htmlPath = ext.PreviewUrl
	}
	if html := resolveDetectionImageUrl(htmlPath, imageBase); html != "" {
		detail["html_url"] = html
	}
	images := make([]string, 0, 4)
	if ext.VisualAssessment != nil {
		for _, frame := range ext.VisualAssessment.FrameUrls {
			if absolute := resolveDetectionImageUrl(frame, imageBase); absolute != "" {
				images = append(images, absolute)
			}
		}
	}
	return &model.DetectionRecord{
		Status:         status,
		ModelName:      ext.Model,
		ElapsedSeconds: int(ext.DurationSeconds + 0.5),
		CheckedAt:      checkedAt,
		VerdictText:    truncateDetectionText(verdictSummary(ext), detectionMaxVerdictLen),
		Images:         mustMarshalJSONValue(images),
		Detail:         mustMarshalJSONValue(detail),
		Source:         model.DetectionSourcePull,
		SourceId:       sourceId,
	}
}

func mapAiccxxVerdict(ext *aiccxxHistoryRecord) (string, map[string]any) {
	detail := map[string]any{}
	if ext.HttpStatus != 0 {
		detail["http_status"] = ext.HttpStatus
	}
	if ext.Attempts != 0 {
		detail["attempts"] = ext.Attempts
	}
	if len(ext.AttemptErrors) > 0 {
		detail["attempt_errors"] = ext.AttemptErrors
	}
	if ext.FinishReason != "" {
		detail["finish_reason"] = ext.FinishReason
	}
	if ext.GenerationStatus != "" {
		detail["generation_status"] = ext.GenerationStatus
	}
	if ext.Error != "" {
		detail["error"] = ext.Error
	}
	if ext.Status == "error" {
		return model.DetectionStatusError, detail
	}
	assessment := ext.VisualAssessment
	if assessment == nil {
		// 旧格式记录没有视觉判定，回退到结构化 checks
		pass := len(ext.Checks) > 0
		for _, ok := range ext.Checks {
			if !ok {
				pass = false
				break
			}
		}
		if len(ext.Checks) > 0 {
			detail["checks"] = ext.Checks
		}
		if pass {
			return model.DetectionStatusPass, detail
		}
		return model.DetectionStatusDegraded, detail
	}
	if assessment.Version != "" {
		detail["assessment_version"] = assessment.Version
	}
	if assessment.EvaluatorModel != "" {
		detail["evaluator_model"] = assessment.EvaluatorModel
	}
	if assessment.DurationSeconds > 0 {
		detail["assessment_duration_seconds"] = assessment.DurationSeconds
	}
	if len(assessment.Criteria) > 0 {
		detail["tags"] = aiccxxCriteriaTags(assessment.Criteria)
	}
	if len(assessment.Observations) > 0 {
		observations := make(map[string]string, len(assessment.Observations))
		for key, value := range assessment.Observations {
			observations[key] = truncateDetectionText(value, detectionMaxObservationLen)
		}
		detail["observations"] = observations
	}
	if assessment.Verdict == "pass" {
		return model.DetectionStatusPass, detail
	}
	return model.DetectionStatusDegraded, detail
}

func aiccxxCriteriaTags(criteria map[string]bool) []DetectionTag {
	keys := make([]string, 0, len(criteria))
	for key := range criteria {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	tags := make([]DetectionTag, 0, len(keys))
	for _, key := range keys {
		tags = append(tags, DetectionTag{Name: key, OK: criteria[key]})
	}
	return tags
}

func verdictSummary(ext *aiccxxHistoryRecord) string {
	if ext.VisualAssessment != nil && ext.VisualAssessment.Summary != "" {
		return ext.VisualAssessment.Summary
	}
	if ext.Error != "" {
		return ext.Error
	}
	return ""
}

func parseDetectionTimestamp(primary string, fallback string) time.Time {
	for _, value := range []string{primary, fallback} {
		trimmed := strings.TrimSpace(value)
		if trimmed == "" {
			continue
		}
		parsed, err := time.Parse(time.RFC3339, trimmed)
		if err == nil {
			return parsed
		}
	}
	return time.Now()
}

func resolveDetectionImageUrl(frameUrl string, baseUrl string) string {
	frame := strings.TrimSpace(frameUrl)
	if frame == "" {
		return ""
	}
	if strings.Contains(frame, "://") {
		return frame
	}
	base := strings.TrimSpace(baseUrl)
	if base == "" {
		return ""
	}
	return strings.TrimSuffix(base, "/") + "/" + strings.TrimPrefix(frame, "/")
}

// deriveDetectionImageBase 从源地址推导图片目录前缀：
// https://aiccxx.cn/downgrade-check-full/history.json -> https://aiccxx.cn/downgrade-check-full/
func deriveDetectionImageBase(sourceUrl string) string {
	trimmed := strings.TrimSpace(sourceUrl)
	if trimmed == "" {
		return ""
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return ""
	}
	dir, _ := path.Split(parsed.Path)
	if dir == "" || dir == "/" {
		return ""
	}
	return parsed.Scheme + "://" + parsed.Host + dir
}

func truncateDetectionText(text string, limit int) string {
	runes := []rune(strings.TrimSpace(text))
	if len(runes) <= limit {
		return string(runes)
	}
	return string(runes[:limit])
}

// RunDetectionPullOnce 定时任务入口：拉取所有启用了自动拉取的目标
func RunDetectionPullOnce(ctx context.Context) (map[string]any, error) {
	targets, err := model.GetAutoPullDetectionTargets()
	if err != nil {
		return nil, err
	}
	added := 0
	updated := 0
	failed := 0
	for _, target := range targets {
		count, countUpdated, err := PullDetectionTarget(ctx, target)
		if err != nil {
			failed++
			common.SysLog(common.LogText("detection pull for target %d (%s) failed: %s", target.Id, target.Name, err.Error()))
			continue
		}
		added += count
		updated += countUpdated
		if err := model.DB.Model(&model.DetectionTarget{}).Where("id = ?", target.Id).
			Update("last_pull_at", time.Now().Unix()).Error; err != nil {
			common.SysLog(common.LogText("detection pull failed to update last_pull_at for target %d: %s", target.Id, err.Error()))
		}
	}
	return map[string]any{"targets": len(targets), "added": added, "updated": updated, "failed": failed}, nil
}
