package detection_setting

import (
	"fmt"
	"os"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/setting/config"
)

// DetectionSetting 降智检测功能配置
type DetectionSetting struct {
	Enabled             bool   `json:"enabled"`                // 是否启用降智检测展示
	PageNotice          string `json:"page_notice"`            // 公开页顶部说明文案
	MaxRecordsPerTarget int    `json:"max_records_per_target"` // 每个检测目标保留的最大记录数
	PullIntervalMinutes int    `json:"pull_interval_minutes"`  // 外部源拉取与内置检测的执行周期（分钟）
	PushSecret          string `json:"push_secret"`            // 脚本推送密钥，留空表示推送未开启
	CheckBaseUrl        string `json:"check_base_url"`         // 内置检测自调用本站的地址，留空则用 http://127.0.0.1:<PORT>
	CheckTimeoutSeconds int    `json:"check_timeout_seconds"`  // 内置检测单次超时（秒）
	CheckMaxTokens      int    `json:"check_max_tokens"`       // 内置检测生成动画 HTML 的最大输出 token
}

var detectionSetting = DetectionSetting{
	Enabled:             false,
	MaxRecordsPerTarget: 200,
	PullIntervalMinutes: 10,
	CheckTimeoutSeconds: 240,
	CheckMaxTokens:      8192,
}

func init() {
	config.GlobalConfig.Register("detection_setting", &detectionSetting)
}

func GetDetectionSetting() *DetectionSetting {
	return &detectionSetting
}

// MaxRecords 返回钳制后的每目标保留条数上限
func (s *DetectionSetting) MaxRecords() int {
	if s.MaxRecordsPerTarget <= 0 {
		return 200
	}
	if s.MaxRecordsPerTarget > 1000 {
		return 1000
	}
	return s.MaxRecordsPerTarget
}

// PullInterval 返回钳制后的拉取周期（分钟），最小 5 分钟避免打爆外部源
func (s *DetectionSetting) PullInterval() int {
	if s.PullIntervalMinutes < 5 {
		return 5
	}
	if s.PullIntervalMinutes > 1440 {
		return 1440
	}
	return s.PullIntervalMinutes
}

// CheckTimeout 返回钳制后的内置检测超时时间
func (s *DetectionSetting) CheckTimeout() int {
	if s.CheckTimeoutSeconds < 30 {
		return 30
	}
	if s.CheckTimeoutSeconds > 900 {
		return 900
	}
	return s.CheckTimeoutSeconds
}

// CheckTokens 返回钳制后的内置检测最大输出 token
func (s *DetectionSetting) CheckTokens() int {
	if s.CheckMaxTokens < 1024 {
		return 1024
	}
	if s.CheckMaxTokens > 64000 {
		return 64000
	}
	return s.CheckMaxTokens
}

// CheckBaseURL 返回内置检测自调用本站的基地址
func (s *DetectionSetting) CheckBaseURL() string {
	if trimmed := strings.TrimSpace(s.CheckBaseUrl); trimmed != "" {
		return strings.TrimSuffix(trimmed, "/")
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = strconv.Itoa(3000)
	}
	return fmt.Sprintf("http://127.0.0.1:%s", port)
}
