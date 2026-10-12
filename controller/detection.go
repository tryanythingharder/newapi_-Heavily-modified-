package controller

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/detection_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const detectionMaxTargetDescriptionLen = 512

// GetDetectionOverview 公开页概览：说明文案 + 检测目标列表（附最新一条记录）。
// 管理员返回全部目标，普通访客只返回已启用的目标；
// 功能未启用时仅管理员可读，便于在管理页先行配置。
func GetDetectionOverview(c *gin.Context) {
	isAdmin := c.GetInt("role") >= common.RoleAdminUser
	if !detection_setting.GetDetectionSetting().Enabled && !isAdmin {
		common.ApiErrorStatus(c, http.StatusForbidden, errors.New("Detection check is disabled"))
		return
	}
	var targets []*model.DetectionTarget
	var err error
	if isAdmin {
		targets, err = model.GetAllDetectionTargets()
	} else {
		targets, err = model.GetEnabledDetectionTargets()
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	items := make([]gin.H, 0, len(targets))
	for _, target := range targets {
		item := detectionTargetItem(target, isAdmin)
		latest, err := model.GetLatestDetectionRecord(target.Id)
		if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			common.ApiError(c, err)
			return
		}
		if latest != nil {
			item["latest_record"] = latest
		}
		items = append(items, item)
	}
	setting := detection_setting.GetDetectionSetting()
	common.ApiSuccess(c, gin.H{
		"notice":  setting.PageNotice,
		"enabled": setting.Enabled,
		"targets": items,
	})
}

func detectionTargetItem(target *model.DetectionTarget, isAdmin bool) gin.H {
	item := gin.H{
		"id":                    target.Id,
		"name":                  target.Name,
		"group":                 target.Group,
		"claim":                 target.Claim,
		"description":           target.Description,
		"sort":                  target.Sort,
		"enabled":               target.Enabled,
		"source_type":           target.SourceType,
		"source_url":            target.SourceUrl,
		"source_image_base_url": target.SourceImageBaseUrl,
		"auto_pull":             target.AutoPull,
		"last_pull_at":          target.LastPullAt,
	}
	if isAdmin {
		item["check_mode"] = target.CheckMode
		item["check_token_id"] = target.CheckTokenId
		item["check_model"] = target.CheckModel
		item["check_prompt"] = target.CheckPrompt
		item["check_auto_run"] = target.CheckAutoRun
		item["check_running_since"] = target.CheckRunningSince
	}
	return item
}

// GetDetectionTargetRecords 公开分页历史；未启用的目标仅管理员可看
func GetDetectionTargetRecords(c *gin.Context) {
	if !detection_setting.GetDetectionSetting().Enabled && c.GetInt("role") < common.RoleAdminUser {
		common.ApiErrorStatus(c, http.StatusForbidden, errors.New("Detection check is disabled"))
		return
	}
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	target, err := model.GetDetectionTargetByID(id)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			common.ApiErrorStatus(c, http.StatusNotFound, errors.New("Detection target not found"))
		} else {
			common.ApiError(c, err)
		}
		return
	}
	if !target.Enabled && c.GetInt("role") < common.RoleAdminUser {
		common.ApiErrorStatus(c, http.StatusNotFound, errors.New("Detection target not found"))
		return
	}
	pageInfo := common.GetPageQuery(c)
	records, total, err := model.GetDetectionRecordsPage(target.Id, pageInfo.GetStartIdx(), pageInfo.GetPageSize())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(records)
	common.ApiSuccess(c, pageInfo)
}

// PushDetectionRecord 检测脚本推送入口，见 middleware.DetectionPushAuth
func PushDetectionRecord(c *gin.Context) {
	handleDetectionRecordUpsert(c, model.DetectionSourcePush)
}

// AddDetectionRecord 管理页手动录入
func AddDetectionRecord(c *gin.Context) {
	handleDetectionRecordUpsert(c, model.DetectionSourceManual)
}

func handleDetectionRecordUpsert(c *gin.Context, source string) {
	payload := service.DetectionPushPayload{}
	if err := common.DecodeJson(c.Request.Body, &payload); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if err := payload.Validate(); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, err)
		return
	}
	if source == model.DetectionSourceManual && payload.TargetId <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	target, err := payload.ResolveTarget()
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			common.ApiErrorStatus(c, http.StatusBadRequest, errors.New("Unknown detection target"))
		} else {
			common.ApiError(c, err)
		}
		return
	}
	record := payload.BuildRecord(source)
	record.TargetId = target.Id
	inserted, err := model.InsertDetectionRecord(record)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if inserted {
		if err := model.PruneDetectionRecords(target.Id, detection_setting.GetDetectionSetting().MaxRecords()); err != nil {
			common.ApiError(c, err)
			return
		}
	}
	common.ApiSuccess(c, gin.H{"inserted": inserted, "record": record})
}

func validateDetectionTargetInput(target *model.DetectionTarget) error {
	name := strings.TrimSpace(target.Name)
	if name == "" {
		return errors.New("Target name is required")
	}
	if len(name) > 128 {
		return errors.New("Target name must be within 128 characters")
	}
	target.Name = name
	if !ratio_setting.ContainsGroupRatio(target.Group) {
		return errors.New("Unknown user group")
	}
	if len(target.Claim) > 128 {
		return errors.New("Claim must be within 128 characters")
	}
	if len(target.Description) > detectionMaxTargetDescriptionLen {
		return errors.New("Description must be within 512 characters")
	}
	switch target.SourceType {
	case "", "aiccxx_history_v1":
	default:
		return errors.New("Unknown source type")
	}
	if strings.TrimSpace(target.SourceUrl) != "" {
		parsed, err := url.Parse(target.SourceUrl)
		if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
			return errors.New("Source url must be an absolute http(s) url")
		}
	} else if target.SourceType != "" {
		return errors.New("Source url is required when source type is set")
	}
	if strings.TrimSpace(target.SourceImageBaseUrl) != "" {
		parsed, err := url.Parse(target.SourceImageBaseUrl)
		if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
			return errors.New("Image base url must be an absolute http(s) url")
		}
	}
	if target.AutoPull && (target.SourceType == "" || strings.TrimSpace(target.SourceUrl) == "") {
		return errors.New("Auto pull requires a source url")
	}
	switch target.CheckMode {
	case "", model.DetectionCheckModeBuiltin:
	default:
		return errors.New("Unknown check mode")
	}
	if target.CheckMode == model.DetectionCheckModeBuiltin {
		if strings.TrimSpace(target.CheckModel) == "" {
			return errors.New("Built-in check requires a model")
		}
		if target.CheckTokenId <= 0 {
			return errors.New("Built-in check requires an API token")
		}
	}
	if len(target.CheckPrompt) > 4000 {
		return errors.New("Check prompt must be within 4000 characters")
	}
	if target.Sort < -100000 {
		target.Sort = -100000
	}
	if target.Sort > 100000 {
		target.Sort = 100000
	}
	return nil
}

func CreateDetectionTarget(c *gin.Context) {
	var target model.DetectionTarget
	if err := common.DecodeJson(c.Request.Body, &target); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	target.Id = 0
	if err := validateDetectionTargetInput(&target); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, err)
		return
	}
	if duplicated, err := model.IsDetectionTargetNameDuplicated(0, target.Name); err != nil {
		common.ApiError(c, err)
		return
	} else if duplicated {
		common.ApiErrorT(c, "Target name already exists")
		return
	}
	if err := target.Insert(); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "detection.target.save", map[string]any{"target_id": target.Id, "name": target.Name})
	common.ApiSuccess(c, &target)
}

func UpdateDetectionTarget(c *gin.Context) {
	var target model.DetectionTarget
	if err := common.DecodeJson(c.Request.Body, &target); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if target.Id <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if err := validateDetectionTargetInput(&target); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, err)
		return
	}
	if duplicated, err := model.IsDetectionTargetNameDuplicated(target.Id, target.Name); err != nil {
		common.ApiError(c, err)
		return
	} else if duplicated {
		common.ApiErrorT(c, "Target name already exists")
		return
	}
	if err := target.Update(); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "detection.target.save", map[string]any{"target_id": target.Id, "name": target.Name})
	common.ApiSuccess(c, &target)
}

func DeleteDetectionTarget(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if err := model.DeleteDetectionTarget(id); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "detection.target.delete", map[string]any{"target_id": id})
	common.ApiSuccess(c, nil)
}

// GetAllDetectionRecords 管理页记录列表，可按目标过滤
func GetAllDetectionRecords(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	targetId := 0
	if raw := c.Query("target_id"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed <= 0 {
			common.ApiErrorT(c, "Invalid parameters")
			return
		}
		targetId = parsed
	}
	var records []*model.DetectionRecord
	var total int64
	var err error
	if targetId > 0 {
		records, total, err = model.GetDetectionRecordsPage(targetId, pageInfo.GetStartIdx(), pageInfo.GetPageSize())
	} else {
		records, total, err = model.GetAllDetectionRecordsPage(pageInfo.GetStartIdx(), pageInfo.GetPageSize())
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(records)
	common.ApiSuccess(c, pageInfo)
}

func DeleteDetectionRecord(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if err := model.DeleteDetectionRecordByID(id); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "detection.record.delete", map[string]any{"record_id": id})
	common.ApiSuccess(c, nil)
}

// PullDetectionTargetNow 立即拉取一次外部源
func PullDetectionTargetNow(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	target, err := model.GetDetectionTargetByID(id)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			common.ApiErrorStatus(c, http.StatusNotFound, errors.New("Detection target not found"))
		} else {
			common.ApiError(c, err)
		}
		return
	}
	added, updated, err := service.PullDetectionTarget(c.Request.Context(), target)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if err := model.DB.Model(&model.DetectionTarget{}).Where("id = ?", target.Id).
		Update("last_pull_at", time.Now().Unix()).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "detection.target.pull", map[string]any{"target_id": target.Id, "added": added, "updated": updated})
	common.ApiSuccess(c, gin.H{"added": added, "updated": updated})
}

// StartDetectionCheck 触发一次内置检测（后台执行，立即返回）
func StartDetectionCheck(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	target, err := model.GetDetectionTargetByID(id)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			common.ApiErrorStatus(c, http.StatusNotFound, errors.New("Detection target not found"))
		} else {
			common.ApiError(c, err)
		}
		return
	}
	if target.CheckMode != model.DetectionCheckModeBuiltin {
		common.ApiErrorStatus(c, http.StatusBadRequest, errors.New("Target does not use the built-in check"))
		return
	}
	if target.CheckTokenId <= 0 || strings.TrimSpace(target.CheckModel) == "" {
		common.ApiErrorStatus(c, http.StatusBadRequest, errors.New("Built-in check requires an API token and a model"))
		return
	}
	if service.DetectionCheckRunning(target) {
		common.ApiErrorStatus(c, http.StatusConflict, errors.New("Detection check is already running"))
		return
	}
	if err := model.SetDetectionCheckRunning(target.Id, time.Now().Unix()); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "detection.target.check", map[string]any{"target_id": target.Id, "model": target.CheckModel})
	go func(checkTarget *model.DetectionTarget) {
		defer func() {
			if r := recover(); r != nil {
				common.SysLog(common.LogText("detection check for target %d panicked: %v", checkTarget.Id, r))
			}
			_ = model.SetDetectionCheckRunning(checkTarget.Id, 0)
		}()
		if _, err := service.ExecuteDetectionCheck(context.Background(), checkTarget); err != nil {
			common.SysLog(common.LogText("detection check for target %d failed: %s", checkTarget.Id, err.Error()))
		}
	}(target)
	common.ApiSuccess(c, gin.H{"started": true})
}

// GetDetectionRecordReport 只读返回报告页面（内置检测自产 HTML 或代理外站报告），
// 供公开页内嵌展示；返回前会去掉外站外壳脚本并注入高度上报脚本。
func GetDetectionRecordReport(c *gin.Context) {
	if !detection_setting.GetDetectionSetting().Enabled {
		common.ApiErrorStatus(c, http.StatusForbidden, errors.New("Detection check is disabled"))
		return
	}
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	record, err := model.GetDetectionRecordByID(id)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			common.ApiErrorStatus(c, http.StatusNotFound, errors.New("Detection record not found"))
		} else {
			common.ApiError(c, err)
		}
		return
	}

	html := record.ReportHtml
	baseUrl := ""
	if html == "" {
		externalUrl := detectionExternalReportUrl(record)
		if externalUrl == "" {
			common.ApiErrorStatus(c, http.StatusNotFound, errors.New("Report not found"))
			return
		}
		fetched, err := service.FetchExternalReportHTML(c.Request.Context(), externalUrl)
		if err != nil {
			common.ApiErrorStatus(c, http.StatusBadGateway, fmt.Errorf("failed to load the external report: %w", err))
			return
		}
		html = fetched
		baseUrl = externalUrl
	}

	c.Header("Content-Type", "text/html; charset=utf-8")
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Content-Security-Policy",
		"default-src 'none'; img-src data: blob: https:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data: https:; media-src data: blob: https:; frame-ancestors 'self'")
	c.Header("Cache-Control", "private, max-age=300")
	c.String(http.StatusOK, service.PrepareReportHTML(html, baseUrl))
}

// detectionExternalReportUrl 读取记录详情里外站报告地址（内置检测不带此字段）
func detectionExternalReportUrl(record *model.DetectionRecord) string {
	if len(record.Detail) == 0 {
		return ""
	}
	var detail map[string]any
	if err := common.UnmarshalJsonStr(string(record.Detail), &detail); err != nil {
		return ""
	}
	value, ok := detail["html_url"].(string)
	if !ok {
		return ""
	}
	return strings.TrimSpace(value)
}

// ResetDetectionPushSecret 生成新的推送密钥，仅在响应中返回一次
func ResetDetectionPushSecret(c *gin.Context) {
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		common.ApiError(c, err)
		return
	}
	secret := hex.EncodeToString(buf)
	if err := model.UpdateOption("detection_setting.push_secret", secret); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "detection.push_secret.reset", nil)
	common.ApiSuccess(c, gin.H{"push_secret": secret})
}
