package model

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"time"

	"github.com/QuantumNous/new-api/common"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// 检测结论取值
const (
	DetectionStatusPass     = "pass"     // 不降智
	DetectionStatusDegraded = "degraded" // 已降智
	DetectionStatusError    = "error"    // 请求失败
)

// 检测记录来源
const (
	DetectionSourceManual  = "manual"
	DetectionSourcePush    = "push"
	DetectionSourcePull    = "pull"
	DetectionSourceBuiltin = "builtin"
)

// 检测方式
const DetectionCheckModeBuiltin = "builtin"

func IsDetectionStatusValid(status string) bool {
	switch status {
	case DetectionStatusPass, DetectionStatusDegraded, DetectionStatusError:
		return true
	}
	return false
}

// DetectionTarget 降智检测目标：一个对外展示的检测系列（如某个渠道/模型组合）。
// 管理员为其指定展示名称、用户分组标签与宣称描述；可绑定外部检测源定时拉取。
type DetectionTarget struct {
	Id          int    `json:"id" gorm:"primaryKey"`
	Name        string `json:"name" gorm:"size:128;not null;uniqueIndex"`
	Group       string `json:"group" gorm:"column:group;size:64;index;default:''"`
	Claim       string `json:"claim" gorm:"size:128;default:''"`
	Description string `json:"description" gorm:"size:512;default:''"`
	Sort        int    `json:"sort" gorm:"default:0"`
	Enabled     bool   `json:"enabled"`
	SourceType  string `json:"source_type" gorm:"size:32;default:''"`
	SourceUrl   string `json:"source_url" gorm:"size:512;default:''"`
	// SourceImageBaseUrl 外站相对图片路径的前缀，如 https://aiccxx.cn/downgrade-check-full/
	SourceImageBaseUrl string `json:"source_image_base_url" gorm:"size:512;default:''"`
	AutoPull           bool   `json:"auto_pull"`
	LastPullAt         int64  `json:"last_pull_at" gorm:"default:0"`
	// 内置检测：直接调用本站中转（指定令牌的分组与模型）生成动画 HTML 并做结构判定
	CheckMode         string `json:"check_mode" gorm:"size:16;default:''"`
	CheckTokenId      int    `json:"check_token_id" gorm:"default:0"`
	CheckModel        string `json:"check_model" gorm:"size:128;default:''"`
	CheckPrompt       string `json:"check_prompt" gorm:"type:text"`
	CheckAutoRun      bool   `json:"check_auto_run"`
	CheckRunningSince int64  `json:"check_running_since" gorm:"default:0"`
	CreatedTime       int64  `json:"created_time" gorm:"bigint"`
	UpdatedTime       int64  `json:"updated_time" gorm:"bigint"`
}

// DetectionRecord 降智检测记录：一次检测的判定结果与明细
type DetectionRecord struct {
	Id             int       `json:"id" gorm:"primaryKey"`
	TargetId       int       `json:"target_id" gorm:"uniqueIndex:uk_detection_target_source,priority:1;index;not null"`
	Status         string    `json:"status" gorm:"size:16;index;not null"`
	ModelName      string    `json:"model_name" gorm:"size:128;default:''"`
	ElapsedSeconds int       `json:"elapsed_seconds" gorm:"default:0"`
	CheckedAt      time.Time `json:"checked_at" gorm:"index"`
	VerdictText    string    `json:"verdict_text" gorm:"size:1024;default:''"`
	Images         JSONValue `json:"images" gorm:"type:json"`
	Detail         JSONValue `json:"detail" gorm:"type:json"`
	Source         string    `json:"source" gorm:"size:16;default:''"`
	// SourceId 记录去重键：拉取时为外站记录 id，推送时可为调用方提供，留空则自动生成
	SourceId    string `json:"source_id" gorm:"size:64;default:'';uniqueIndex:uk_detection_target_source,priority:2"`
	CreatedTime int64  `json:"created_time" gorm:"bigint"`
	// ReportHtml 内置检测生成的动画 HTML 报告，经独立只读路由提供给公开页内嵌展示
	ReportHtml string `json:"-" gorm:"type:text"`
	// HasReport 由查询计算（report_html <> ''），避免列表接口携带整份 HTML
	HasReport bool `json:"has_report" gorm:"->"`
}

func newDetectionSourceId() string {
	buf := make([]byte, 12)
	if _, err := rand.Read(buf); err != nil {
		return time.Now().Format("20060102150405") + "000000"
	}
	return hex.EncodeToString(buf)
}

func (t *DetectionTarget) Insert() error {
	now := common.GetTimestamp()
	t.CreatedTime = now
	t.UpdatedTime = now
	return DB.Create(t).Error
}

func (t *DetectionTarget) Update() error {
	t.UpdatedTime = common.GetTimestamp()
	return DB.Save(t).Error
}

func DeleteDetectionTarget(id int) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("target_id = ?", id).Delete(&DetectionRecord{}).Error; err != nil {
			return err
		}
		return tx.Delete(&DetectionTarget{}, id).Error
	})
}

func GetAllDetectionTargets() ([]*DetectionTarget, error) {
	var targets []*DetectionTarget
	err := DB.Order("sort ASC, id ASC").Find(&targets).Error
	return targets, err
}

func GetEnabledDetectionTargets() ([]*DetectionTarget, error) {
	var targets []*DetectionTarget
	err := DB.Where("enabled = ?", true).Order("sort ASC, id ASC").Find(&targets).Error
	return targets, err
}

// GetAutoPullDetectionTargets 返回参与定时拉取的目标（已启用且配置了外部源）
func GetAutoPullDetectionTargets() ([]*DetectionTarget, error) {
	var targets []*DetectionTarget
	err := DB.Where("enabled = ? AND auto_pull = ? AND source_url <> ''", true, true).
		Order("id ASC").Find(&targets).Error
	return targets, err
}

// GetAutoCheckDetectionTargets 返回参与定时内置检测的目标
func GetAutoCheckDetectionTargets() ([]*DetectionTarget, error) {
	var targets []*DetectionTarget
	err := DB.Where("enabled = ? AND check_mode = ? AND check_auto_run = ?",
		true, DetectionCheckModeBuiltin, true).Order("id ASC").Find(&targets).Error
	return targets, err
}

func HasAutoPullDetectionTargets() (bool, error) {
	var cnt int64
	err := DB.Model(&DetectionTarget{}).
		Where("enabled = ? AND auto_pull = ? AND source_url <> ''", true, true).
		Count(&cnt).Error
	return cnt > 0, err
}

func HasAutoCheckDetectionTargets() (bool, error) {
	var cnt int64
	err := DB.Model(&DetectionTarget{}).
		Where("enabled = ? AND check_mode = ? AND check_auto_run = ?",
			true, DetectionCheckModeBuiltin, true).
		Count(&cnt).Error
	return cnt > 0, err
}

// SetDetectionCheckRunning 标记内置检测进行中（since=0 表示已结束）
func SetDetectionCheckRunning(id int, since int64) error {
	return DB.Model(&DetectionTarget{}).Where("id = ?", id).
		Update("check_running_since", since).Error
}

func GetDetectionTargetByID(id int) (*DetectionTarget, error) {
	if id <= 0 {
		return nil, errors.New("invalid detection target id")
	}
	var target DetectionTarget
	err := DB.First(&target, id).Error
	if err != nil {
		return nil, err
	}
	return &target, nil
}

func GetDetectionTargetByName(name string) (*DetectionTarget, error) {
	var target DetectionTarget
	err := DB.Where("name = ?", name).First(&target).Error
	if err != nil {
		return nil, err
	}
	return &target, nil
}

func IsDetectionTargetNameDuplicated(id int, name string) (bool, error) {
	if name == "" {
		return false, nil
	}
	var cnt int64
	err := DB.Model(&DetectionTarget{}).Where("name = ? AND id <> ?", name, id).Count(&cnt).Error
	return cnt > 0, err
}

func GetLatestDetectionRecord(targetId int) (*DetectionRecord, error) {
	var record DetectionRecord
	err := DB.Select("*, report_html <> '' AS has_report").
		Where("target_id = ?", targetId).Order("checked_at DESC, id DESC").First(&record).Error
	if err != nil {
		return nil, err
	}
	return &record, nil
}

func GetDetectionRecordByID(id int) (*DetectionRecord, error) {
	if id <= 0 {
		return nil, errors.New("invalid detection record id")
	}
	var record DetectionRecord
	if err := DB.First(&record, id).Error; err != nil {
		return nil, err
	}
	return &record, nil
}

func GetDetectionRecordsPage(targetId int, startIdx int, num int) ([]*DetectionRecord, int64, error) {
	var total int64
	if err := DB.Model(&DetectionRecord{}).Where("target_id = ?", targetId).Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var records []*DetectionRecord
	err := DB.Select("*, report_html <> '' AS has_report").
		Where("target_id = ?", targetId).
		Order("checked_at DESC, id DESC").Limit(num).Offset(startIdx).Find(&records).Error
	return records, total, err
}

func GetAllDetectionRecordsPage(startIdx int, num int) ([]*DetectionRecord, int64, error) {
	var total int64
	if err := DB.Model(&DetectionRecord{}).Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var records []*DetectionRecord
	err := DB.Select("*, report_html <> '' AS has_report").
		Order("checked_at DESC, id DESC").Limit(num).Offset(startIdx).Find(&records).Error
	return records, total, err
}

// GetDetectionRecordsBySourceIds 返回目标下已存在的记录，按去重键索引
func GetDetectionRecordsBySourceIds(targetId int, sourceIds []string) (map[string]*DetectionRecord, error) {
	result := make(map[string]*DetectionRecord, len(sourceIds))
	if len(sourceIds) == 0 {
		return result, nil
	}
	var found []*DetectionRecord
	err := DB.Where("target_id = ? AND source_id IN ?", targetId, sourceIds).Find(&found).Error
	if err != nil {
		return nil, err
	}
	for _, record := range found {
		result[record.SourceId] = record
	}
	return result, nil
}

// UpdateDetectionRecordExternal 用外部源的最新内容刷新已存在的记录
// （外站可能后续补充判定结果、图片或 HTML 报告）
func UpdateDetectionRecordExternal(id int, record *DetectionRecord) error {
	return DB.Model(&DetectionRecord{}).Where("id = ?", id).Updates(map[string]any{
		"status":          record.Status,
		"model_name":      record.ModelName,
		"elapsed_seconds": record.ElapsedSeconds,
		"checked_at":      record.CheckedAt,
		"verdict_text":    record.VerdictText,
		"images":          record.Images,
		"detail":          record.Detail,
	}).Error
}

// InsertDetectionRecord 写入一条检测记录；去重键已存在时跳过（幂等），返回是否实际新增
func InsertDetectionRecord(record *DetectionRecord) (bool, error) {
	if record.SourceId == "" {
		record.SourceId = newDetectionSourceId()
	}
	record.CreatedTime = common.GetTimestamp()
	result := DB.Clauses(clause.OnConflict{DoNothing: true}).Create(record)
	if result.Error != nil {
		return false, result.Error
	}
	return result.RowsAffected > 0, nil
}

func DeleteDetectionRecordByID(id int) error {
	return DB.Delete(&DetectionRecord{}, id).Error
}

// PruneDetectionRecords 每个目标只保留最新的 keep 条记录。
// 两步写法避开 MySQL 不支持 LIMIT 出现在 IN 子查询的限制。
func PruneDetectionRecords(targetId int, keep int) error {
	if keep <= 0 {
		keep = 1
	}
	var keepIds []int
	if err := DB.Model(&DetectionRecord{}).Where("target_id = ?", targetId).
		Order("checked_at DESC, id DESC").Limit(keep).Pluck("id", &keepIds).Error; err != nil {
		return err
	}
	if len(keepIds) == 0 {
		return nil
	}
	return DB.Where("target_id = ? AND id NOT IN ?", targetId, keepIds).Delete(&DetectionRecord{}).Error
}
