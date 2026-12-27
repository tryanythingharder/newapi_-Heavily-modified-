package operation_setting

import (
	"strings"

	"github.com/QuantumNous/new-api/setting/config"
)

// CheckinSetting 签到与权益领取配置
type CheckinSetting struct {
	Enabled bool `json:"enabled"` // 是否启用签到功能

	// 签到奖励（单位：人民币元，支持两位小数）
	MinRewardAmount float64 `json:"min_reward_amount"` // 签到最小奖励，默认 0.1 元
	MaxRewardAmount float64 `json:"max_reward_amount"` // 签到最大奖励，默认 0.5 元

	// 签到门槛（单位：人民币元）。<= 0 表示不限制。
	MinTopupAmount        float64 `json:"min_topup_amount"`         // 累计充值门槛，默认 10 元
	MinDailyConsumeAmount float64 `json:"min_daily_consume_amount"` // 当日消耗门槛，默认 3 元

	// 连续签到额外奖励：连续满 N 天起，每天在随机奖励之外固定再加 X 元
	StreakBonusEnabled bool    `json:"streak_bonus_enabled"` // 是否启用连续签到奖励
	StreakBonusDays    int     `json:"streak_bonus_days"`    // 连续天数门槛，默认 3
	StreakBonusAmount  float64 `json:"streak_bonus_amount"`  // 额外奖励金额（元），默认 0.1

	// 特殊分组领取
	GroupClaimEnabled     bool    `json:"group_claim_enabled"`            // 是否启用特殊分组领取
	GroupClaimMinTopup    float64 `json:"group_claim_min_topup_amount"`   // 累计充值门槛，默认 100 元
	GroupClaimMinConsume  float64 `json:"group_claim_min_consume_amount"` // 累计消费门槛（<=0 不限制）
	GroupClaimTargetGroup string  `json:"group_claim_target_group"`       // 目标分组名，空则不可领取
}

// 默认配置
var checkinSetting = CheckinSetting{
	Enabled:         false, // 默认关闭
	MinRewardAmount: 0.1,
	MaxRewardAmount: 0.5,

	MinTopupAmount:        10,
	MinDailyConsumeAmount: 3,

	StreakBonusEnabled: false,
	StreakBonusDays:    3,
	StreakBonusAmount:  0.1,

	GroupClaimEnabled:     false,
	GroupClaimMinTopup:    100,
	GroupClaimMinConsume:  0,
	GroupClaimTargetGroup: "",
}

func init() {
	// 注册到全局配置管理器
	config.GlobalConfig.Register("checkin_setting", &checkinSetting)
}

// GetCheckinSetting 获取签到配置
func GetCheckinSetting() *CheckinSetting {
	return &checkinSetting
}

// IsCheckinEnabled 是否启用签到功能
func IsCheckinEnabled() bool {
	return checkinSetting.Enabled
}

// GetCheckinRewardRange 获取签到奖励区间（单位：元）
func GetCheckinRewardRange() (min, max float64) {
	return checkinSetting.MinRewardAmount, checkinSetting.MaxRewardAmount
}

// GetGroupClaimTargetGroup 返回配置的目标分组名（已去空白）
func GetGroupClaimTargetGroup() string {
	return strings.TrimSpace(checkinSetting.GroupClaimTargetGroup)
}

// IsGroupClaimAvailable 特殊分组领取是否可用（开关打开且已配置目标分组）
func IsGroupClaimAvailable() bool {
	return checkinSetting.GroupClaimEnabled && GetGroupClaimTargetGroup() != ""
}
