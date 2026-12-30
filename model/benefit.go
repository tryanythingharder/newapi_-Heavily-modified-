package model

import (
	"errors"
	"math"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	appSetting "github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/bytedance/gopkg/util/gopool"
	"gorm.io/gorm"
)

const (
	// BenefitTypeSpecialGroup 特殊分组领取记录类型
	BenefitTypeSpecialGroup = "special_group"

	// UserSubscriptionStatusActive 生效中的订阅状态
	UserSubscriptionStatusActive = "active"
)

// BenefitClaim 权益领取记录
// 唯一索引 (user_id, benefit_type) 是幂等性的唯一保证。
type BenefitClaim struct {
	Id          int    `json:"id" gorm:"primaryKey;autoIncrement"`
	UserId      int    `json:"user_id" gorm:"not null;uniqueIndex:idx_user_benefit"`
	BenefitType string `json:"benefit_type" gorm:"type:varchar(32);not null;uniqueIndex:idx_user_benefit"`
	TargetGroup string `json:"target_group" gorm:"type:varchar(64);not null"`
	CreatedAt   int64  `json:"created_at" gorm:"bigint"`
	NotifiedAt  int64  `json:"notified_at" gorm:"bigint;default:0"`
}

func (BenefitClaim) TableName() string {
	return "benefit_claims"
}

// BenefitCheckinStatus 签到权益状态
type BenefitCheckinStatus struct {
	Enabled             bool    `json:"enabled"`
	MinRewardAmount     float64 `json:"min_reward_amount"`
	MaxRewardAmount     float64 `json:"max_reward_amount"`
	StreakDays          int     `json:"streak_days"`
	StreakBonusEnabled  bool    `json:"streak_bonus_enabled"`
	StreakBonusDays     int     `json:"streak_bonus_days"`
	StreakBonusAmount   float64 `json:"streak_bonus_amount"`
	StreakBonusActive   bool    `json:"streak_bonus_active"`
	TotalTopupCNY       float64 `json:"total_topup_cny"`
	MinTopupCNY         float64 `json:"min_topup_cny"`
	TodayConsumedCNY    float64 `json:"today_consumed_cny"`
	MinDailyConsumeCNY  float64 `json:"min_daily_consume_cny"`
	TopupOK             bool    `json:"topup_ok"`
	ConsumeOK           bool    `json:"consume_ok"`
	CheckedInToday      bool    `json:"checked_in_today"`
	Eligible            bool    `json:"eligible"`
}

// BenefitGroupRateItem 目标用户分组下某个具体渠道分组的专属倍率明细
type BenefitGroupRateItem struct {
	Group        string  `json:"group"`
	Desc         string  `json:"desc,omitempty"`
	BaseRatio    float64 `json:"base_ratio"`
	SpecialRatio float64 `json:"special_ratio"`
	Exclusive    bool    `json:"exclusive,omitempty"`
}

// BenefitGroupClaimStatus 特殊分组权益状态
type BenefitGroupClaimStatus struct {
	Enabled               bool                   `json:"enabled"`
	AutoGrant             bool                   `json:"auto_grant"`
	Claimed               bool                   `json:"claimed"`
	ClaimedAt             int64                  `json:"claimed_at,omitempty"`
	Unnotified            bool                   `json:"unnotified"`
	ProtectedGroup        bool                   `json:"protected_group,omitempty"`
	TargetGroup           string                 `json:"target_group"`
	TargetRatio           float64                `json:"target_ratio"`
	TargetGroupRates      []BenefitGroupRateItem `json:"target_group_rates,omitempty"`
	TotalTopupCNY         float64                `json:"total_topup_cny"`
	MinTopupCNY           float64                `json:"min_topup_cny"`
	TopupOK               bool                   `json:"topup_ok"`
	TotalConsumedCNY      float64                `json:"total_consumed_cny"`
	MinConsumeCNY         float64                `json:"min_consume_cny"`
	ConsumeOK             bool                   `json:"consume_ok"`
	Eligible              bool                   `json:"eligible"`
	BlockedBySubscription bool                   `json:"blocked_by_subscription"`
}

// BenefitStatus 权益领取总状态
type BenefitStatus struct {
	ConsumeLogEnabled bool                    `json:"consume_log_enabled"`
	Checkin           BenefitCheckinStatus    `json:"checkin"`
	GroupClaim        BenefitGroupClaimStatus `json:"group_claim"`
}

// roundCNY 统一保留两位小数，避免浮点误差影响门槛比较
func roundCNY(v float64) float64 {
	return math.Round(v*100) / 100
}

// GetUserTotalTopupCNY 累计充值金额（人民币元）
//
// 本部署的用户靠兑换码充值，因此累计充值由两部分构成：
//  1. 兑换码核销：redemptions 表中 status=used 且 used_user_id=该用户的额度，按额度折算人民币。
//  2. 在线充值：topups 表中 status=success 的订单实付金额。
//     Stripe 的 money 为美元，需乘汇率；其余渠道 money 本身即人民币；
//     money <= 0 的历史订单回退为 amount（美元）× 汇率。
//
// 注意：订阅购买也会往 topups 写一条 success 记录（model/subscription.go）。
// 本部署未启用订阅；若将来开启，需要重新确认订阅消费是否应计入「累计充值」。
func GetUserTotalTopupCNY(userId int) (float64, error) {
	if userId <= 0 {
		return 0, errors.New("invalid user id")
	}
	type topupRow struct {
		Amount          int64
		Money           float64
		PaymentProvider string
	}
	var rows []topupRow
	err := DB.Model(&TopUp{}).
		Select("amount", "money", "payment_provider").
		Where("user_id = ? AND status = ?", userId, common.TopUpStatusSuccess).
		Find(&rows).Error
	if err != nil {
		return 0, err
	}

	rate := operation_setting.USDExchangeRate
	if rate <= 0 {
		rate = 1
	}

	total := 0.0
	for _, row := range rows {
		if row.Money > 0 {
			if row.PaymentProvider == PaymentProviderStripe {
				total += row.Money * rate
			} else {
				total += row.Money
			}
			continue
		}
		// 历史订单缺少实付金额，按到账美元数折算
		total += float64(row.Amount) * rate
	}

	// 兑换码核销：本部署的主要充值方式
	redemptionQuota, err := GetUserRedeemedQuota(userId)
	if err != nil {
		return 0, err
	}
	total += QuotaToCNY(redemptionQuota)

	return total, nil
}

// GetUserRedeemedQuota 用户已核销兑换码的额度合计
func GetUserRedeemedQuota(userId int) (int64, error) {
	if userId <= 0 {
		return 0, errors.New("invalid user id")
	}
	var quotaSum int64
	// Routine cleanup soft-deletes used codes without reversing the credited quota.
	err := DB.Unscoped().Model(&Redemption{}).
		Where("used_user_id = ? AND status = ?", userId, common.RedemptionCodeStatusUsed).
		Select("COALESCE(SUM(quota), 0)").
		Scan(&quotaSum).Error
	if err != nil {
		return 0, err
	}
	return quotaSum, nil
}

// GetUserConsumedCNY 指定时间区间内的消费金额（人民币元）
// 区间为左闭右开 [startTs, endTs)
func GetUserConsumedCNY(userId int, startTs, endTs int64) (float64, error) {
	if userId <= 0 {
		return 0, errors.New("invalid user id")
	}
	var quotaSum int64
	err := LOG_DB.Table("logs").
		Where("user_id = ? AND type = ? AND created_at >= ? AND created_at < ?",
			userId, LogTypeConsume, startTs, endTs).
		Select("COALESCE(SUM(quota), 0)").
		Scan(&quotaSum).Error
	if err != nil {
		return 0, err
	}
	return QuotaToCNY(quotaSum), nil
}

// QuotaToCNY 把额度换算成人民币元
func QuotaToCNY(quota int64) float64 {
	perUnit := common.QuotaPerUnit
	if perUnit <= 0 {
		return 0
	}
	rate := operation_setting.USDExchangeRate
	if rate <= 0 {
		rate = 1
	}
	return float64(quota) / perUnit * rate
}

// AmountCNYToQuota 把人民币金额换算成额度，用于按元配置的奖励发放
func AmountCNYToQuota(amount float64) int {
	if amount <= 0 {
		return 0
	}
	rate := operation_setting.USDExchangeRate
	if rate <= 0 {
		rate = 1
	}
	return common.QuotaRound(amount / rate * common.QuotaPerUnit)
}

// localDayRange 返回本地时区今日的自然日起止时间戳（左闭右开）
func localDayRange(now time.Time) (int64, int64) {
	start := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	return start.Unix(), start.AddDate(0, 0, 1).Unix()
}

// GetUserTodayConsumedCNY 今日消费金额（人民币元），按本地时区自然日
func GetUserTodayConsumedCNY(userId int) (float64, error) {
	start, end := localDayRange(time.Now())
	return GetUserConsumedCNY(userId, start, end)
}

// GetUserTotalConsumedCNY 用户历史累计消费金额（人民币元），按 users.used_quota 折算
func GetUserTotalConsumedCNY(userId int) (float64, error) {
	if userId <= 0 {
		return 0, errors.New("invalid user id")
	}
	var usedQuota int64
	err := DB.Model(&User{}).
		Where("id = ?", userId).
		Select("COALESCE(used_quota, 0)").
		Scan(&usedQuota).Error
	if err != nil {
		return 0, err
	}
	return QuotaToCNY(usedQuota), nil
}

// HasActiveSubscriptionWithUpgradeGroup 用户是否有生效中且会改动分组的订阅
// 订阅到期会把分组回落到 prev_user_group，会静默覆盖永久领取的分组。
func HasActiveSubscriptionWithUpgradeGroup(userId int) (bool, error) {
	if userId <= 0 {
		return false, errors.New("invalid user id")
	}
	now := common.GetTimestamp()
	var count int64
	err := DB.Model(&UserSubscription{}).
		Where("user_id = ? AND status = ? AND end_time > ? AND upgrade_group <> ''",
			userId, UserSubscriptionStatusActive, now).
		Count(&count).Error
	if err != nil {
		return false, err
	}
	return count > 0, nil
}

// GetSpecialGroupClaim 获取用户的特殊分组领取记录（未领取返回 nil, nil）
func GetSpecialGroupClaim(userId int) (*BenefitClaim, error) {
	if userId <= 0 {
		return nil, errors.New("invalid user id")
	}
	var claim BenefitClaim
	err := DB.Model(&BenefitClaim{}).
		Where("user_id = ? AND benefit_type = ?", userId, BenefitTypeSpecialGroup).
		First(&claim).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &claim, nil
}

// IsGroupClaimed 用户是否已领取特殊分组
func IsGroupClaimed(userId int) (bool, error) {
	claim, err := GetSpecialGroupClaim(userId)
	if err != nil {
		return false, err
	}
	return claim != nil, nil
}

// isDefaultUserGroup 判断分组是否为可安全自动升级的默认分组
func isDefaultUserGroup(group string) bool {
	trimmed := strings.TrimSpace(group)
	return trimmed == "" || trimmed == "default"
}

// AcknowledgeSpecialGroupNotification 标记特殊分组自动升级弹窗为已读
func AcknowledgeSpecialGroupNotification(userId int) (int64, error) {
	if userId <= 0 {
		return 0, errors.New("invalid user id")
	}
	now := common.GetTimestamp()
	err := DB.Model(&BenefitClaim{}).
		Where("user_id = ? AND benefit_type = ? AND notified_at = 0", userId, BenefitTypeSpecialGroup).
		Update("notified_at", now).Error
	if err != nil {
		return 0, err
	}
	return now, nil
}

// buildTargetGroupRates 汇总目标用户分组在 GroupGroupRatio 与 GroupSpecialUsableGroup
// 中包含的所有子分组专属倍率与独占通道，供前端向用户清晰展示该用户分组的实际权益。
func buildTargetGroupRates(targetGroup string) []BenefitGroupRateItem {
	if targetGroup == "" {
		return nil
	}
	baseUsable := appSetting.GetUserUsableGroupsCopy()
	groupRatios := ratio_setting.GetGroupGroupRatiosForUserGroup(targetGroup)
	specialUsable := ratio_setting.GetGroupSpecialUsableGroupsForUserGroup(targetGroup)

	removed := make(map[string]bool)
	addedDesc := make(map[string]string)
	for rawKey, desc := range specialUsable {
		if after, ok := strings.CutPrefix(rawKey, "-:"); ok {
			removed[after] = true
		} else if after, ok := strings.CutPrefix(rawKey, "+:"); ok {
			addedDesc[after] = desc
		} else {
			addedDesc[rawKey] = desc
		}
	}

	groupSet := make(map[string]struct{})
	for g := range groupRatios {
		if g == "" || g == "auto" || removed[g] {
			continue
		}
		// 跳过默认占位示例项 "edit_this"（未在全局分组倍率中配置）
		if g == "edit_this" && !ratio_setting.ContainsGroupRatio(g) {
			continue
		}
		groupSet[g] = struct{}{}
	}
	for g := range addedDesc {
		if g == "" || g == "auto" || removed[g] {
			continue
		}
		if _, hasOverride := groupRatios[g]; hasOverride || ratio_setting.ContainsGroupRatio(g) {
			groupSet[g] = struct{}{}
		}
	}

	if len(groupSet) == 0 {
		return nil
	}

	items := make([]BenefitGroupRateItem, 0, len(groupSet))
	for g := range groupSet {
		hasBase := ratio_setting.ContainsGroupRatio(g)
		baseRatio := 0.0
		if hasBase {
			baseRatio = ratio_setting.GetGroupRatio(g)
		}
		specialRatio, hasOverride := groupRatios[g]
		if !hasOverride {
			specialRatio = baseRatio
		}
		if !hasBase {
			baseRatio = specialRatio
		}

		desc := strings.TrimSpace(addedDesc[g])
		if desc == "" {
			if d, ok := baseUsable[g]; ok {
				desc = strings.TrimSpace(d)
			}
		}
		if desc == g {
			desc = ""
		}

		_, inBase := baseUsable[g]
		_, inAdded := addedDesc[g]
		items = append(items, BenefitGroupRateItem{
			Group:        g,
			Desc:         desc,
			BaseRatio:    baseRatio,
			SpecialRatio: specialRatio,
			Exclusive:    inAdded && !inBase,
		})
	}

	sort.Slice(items, func(i, j int) bool {
		if items[i].Exclusive != items[j].Exclusive {
			return items[i].Exclusive
		}
		ratioI := 1.0
		if items[i].BaseRatio > 0 {
			ratioI = items[i].SpecialRatio / items[i].BaseRatio
		}
		ratioJ := 1.0
		if items[j].BaseRatio > 0 {
			ratioJ = items[j].SpecialRatio / items[j].BaseRatio
		}
		if math.Abs(ratioI-ratioJ) > 1e-6 {
			return ratioI < ratioJ
		}
		return items[i].Group < items[j].Group
	})

	return items
}

// GetUserBenefitStatus 汇总权益领取状态
func GetUserBenefitStatus(userId int) (*BenefitStatus, error) {
	setting := operation_setting.GetCheckinSetting()

	status := &BenefitStatus{
		ConsumeLogEnabled: common.LogConsumeEnabled,
	}

	// 签到权益
	streakDays, err := computeCheckinStreak(userId, time.Now())
	if err != nil {
		return nil, err
	}
	checkin := BenefitCheckinStatus{
		Enabled:            setting.Enabled,
		MinRewardAmount:    setting.MinRewardAmount,
		MaxRewardAmount:    setting.MaxRewardAmount,
		StreakDays:         streakDays,
		StreakBonusEnabled: setting.StreakBonusEnabled,
		StreakBonusDays:    setting.StreakBonusDays,
		StreakBonusAmount:  setting.StreakBonusAmount,
		StreakBonusActive:  setting.StreakBonusEnabled && setting.StreakBonusDays > 0 && streakDays >= setting.StreakBonusDays,
		MinTopupCNY:        setting.MinTopupAmount,
		MinDailyConsumeCNY: setting.MinDailyConsumeAmount,
	}
	totalTopup, err := GetUserTotalTopupCNY(userId)
	if err != nil {
		return nil, err
	}
	checkin.TotalTopupCNY = roundCNY(totalTopup)

	todayConsumed, err := GetUserTodayConsumedCNY(userId)
	if err != nil {
		return nil, err
	}
	checkin.TodayConsumedCNY = roundCNY(todayConsumed)

	checkedIn, err := HasCheckedInToday(userId)
	if err != nil {
		return nil, err
	}
	checkin.CheckedInToday = checkedIn

	checkin.TopupOK = setting.MinTopupAmount <= 0 || totalTopup >= setting.MinTopupAmount
	checkin.ConsumeOK = setting.MinDailyConsumeAmount <= 0 || todayConsumed >= setting.MinDailyConsumeAmount
	checkin.Eligible = setting.Enabled && !checkedIn && checkin.TopupOK && checkin.ConsumeOK &&
		(common.LogConsumeEnabled || setting.MinDailyConsumeAmount <= 0)
	status.Checkin = checkin

	// 分组领取权益
	groupClaim := BenefitGroupClaimStatus{
		Enabled:       operation_setting.IsGroupClaimAvailable(),
		AutoGrant:     operation_setting.IsGroupClaimAvailable(),
		TargetGroup:   operation_setting.GetGroupClaimTargetGroup(),
		MinTopupCNY:   setting.GroupClaimMinTopup,
		MinConsumeCNY: setting.GroupClaimMinConsume,
	}
	if groupClaim.TargetGroup != "" {
		groupClaim.TargetRatio = ratio_setting.GetGroupRatio(groupClaim.TargetGroup)
		groupClaim.TargetGroupRates = buildTargetGroupRates(groupClaim.TargetGroup)
	}
	groupClaim.TotalTopupCNY = roundCNY(totalTopup)

	totalConsumed, err := GetUserTotalConsumedCNY(userId)
	if err != nil {
		return nil, err
	}
	groupClaim.TotalConsumedCNY = roundCNY(totalConsumed)

	claimRecord, err := GetSpecialGroupClaim(userId)
	if err != nil {
		return nil, err
	}
	currentGroup, err := GetUserGroup(userId, true)
	if err != nil {
		return nil, err
	}
	alreadyInTarget := groupClaim.TargetGroup != "" && currentGroup == groupClaim.TargetGroup
	claimed := claimRecord != nil || alreadyInTarget
	groupClaim.Claimed = claimed
	if claimRecord != nil {
		groupClaim.ClaimedAt = claimRecord.CreatedAt
		groupClaim.Unnotified = claimRecord.NotifiedAt == 0
	}
	if !claimed && !isDefaultUserGroup(currentGroup) {
		groupClaim.ProtectedGroup = true
	}

	blocked, err := HasActiveSubscriptionWithUpgradeGroup(userId)
	if err != nil {
		return nil, err
	}
	groupClaim.BlockedBySubscription = blocked

	groupClaim.TopupOK = setting.GroupClaimMinTopup <= 0 || totalTopup >= setting.GroupClaimMinTopup
	groupClaim.ConsumeOK = setting.GroupClaimMinConsume <= 0 || totalConsumed >= setting.GroupClaimMinConsume
	groupClaim.Eligible = groupClaim.Enabled && !claimed && !groupClaim.ProtectedGroup && !blocked && groupClaim.TopupOK && groupClaim.ConsumeOK
	status.GroupClaim = groupClaim

	return status, nil
}

// EnsureCheckinEligible 校验签到门槛，返回可翻译错误
func EnsureCheckinEligible(userId int) error {
	setting := operation_setting.GetCheckinSetting()

	if setting.MinTopupAmount > 0 {
		totalTopup, err := GetUserTotalTopupCNY(userId)
		if err != nil {
			return err
		}
		if totalTopup < setting.MinTopupAmount {
			return common.NewMessage("Check-in requires a cumulative top-up of at least {{amount}}",
				map[string]any{"amount": formatCNY(setting.MinTopupAmount)})
		}
	}

	if setting.MinDailyConsumeAmount > 0 {
		if !common.LogConsumeEnabled {
			return common.NewMessage("Check-in requires at least {{amount}} of consumption today",
				map[string]any{"amount": formatCNY(setting.MinDailyConsumeAmount)})
		}
		todayConsumed, err := GetUserTodayConsumedCNY(userId)
		if err != nil {
			return err
		}
		if todayConsumed < setting.MinDailyConsumeAmount {
			return common.NewMessage("Check-in requires at least {{amount}} of consumption today",
				map[string]any{"amount": formatCNY(setting.MinDailyConsumeAmount)})
		}
	}

	return nil
}

func formatCNY(v float64) string {
	return "¥" + strconv.FormatFloat(math.Round(v*100)/100, 'f', -1, 64)
}

// ClaimSpecialGroup 领取特殊分组
// 单事务：插入领取记录 + 更新用户分组；提交后刷新分组缓存。
func ClaimSpecialGroup(userId int) (*BenefitClaim, error) {
	if userId <= 0 {
		return nil, errors.New("invalid user id")
	}
	setting := operation_setting.GetCheckinSetting()
	if !setting.GroupClaimEnabled {
		return nil, common.NewMessage("Special group is not configured by the administrator")
	}
	target := operation_setting.GetGroupClaimTargetGroup()
	if target == "" {
		return nil, common.NewMessage("Special group is not configured by the administrator")
	}
	if !ratio_setting.ContainsGroupRatio(target) {
		return nil, common.NewMessage("Special group is not configured by the administrator")
	}

	// 已领取
	claimed, err := IsGroupClaimed(userId)
	if err != nil {
		return nil, err
	}
	if claimed {
		return nil, common.NewMessage("Special group has already been claimed")
	}

	// 订阅冲突
	blocked, err := HasActiveSubscriptionWithUpgradeGroup(userId)
	if err != nil {
		return nil, err
	}
	if blocked {
		return nil, common.NewMessage("Cannot claim while a subscription is active")
	}

	// 门槛
	if setting.GroupClaimMinTopup > 0 {
		totalTopup, err := GetUserTotalTopupCNY(userId)
		if err != nil {
			return nil, err
		}
		if totalTopup < setting.GroupClaimMinTopup {
			return nil, common.NewMessage("Special group claim requires a cumulative top-up of at least {{amount}}",
				map[string]any{"amount": formatCNY(setting.GroupClaimMinTopup)})
		}
	}
	if setting.GroupClaimMinConsume > 0 {
		totalConsumed, err := GetUserTotalConsumedCNY(userId)
		if err != nil {
			return nil, err
		}
		if totalConsumed < setting.GroupClaimMinConsume {
			return nil, common.NewMessage("Special group claim requires cumulative consumption of at least {{amount}}",
				map[string]any{"amount": formatCNY(setting.GroupClaimMinConsume)})
		}
	}

	now := common.GetTimestamp()
	claim := &BenefitClaim{
		UserId:      userId,
		BenefitType: BenefitTypeSpecialGroup,
		TargetGroup: target,
		CreatedAt:   now,
		NotifiedAt:  now,
	}

	// 用户已在目标分组（例如管理员手工设置过）：补写领取记录，视为已领取成功
	currentGroup, err := GetUserGroup(userId, true)
	if err != nil {
		return nil, err
	}
	if currentGroup == target {
		if err := DB.Create(claim).Error; err != nil {
			if again, checkErr := IsGroupClaimed(userId); checkErr == nil && again {
				return nil, common.NewMessage("Special group has already been claimed")
			}
			return nil, err
		}
		return claim, nil
	}
	if !isDefaultUserGroup(currentGroup) {
		return nil, common.NewMessage("Your account is already assigned to a custom group")
	}

	err = DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(claim).Error; err != nil {
			return err
		}
		res := tx.Model(&User{}).
			Where("id = ?", userId).
			Where(map[string]any{"group": []string{"", "default"}}).
			Update("group", target)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return common.NewMessage("Your account is already assigned to a custom group")
		}
		return nil
	})
	if err != nil {
		// 并发下唯一索引冲突：视为已领取
		if again, checkErr := IsGroupClaimed(userId); checkErr == nil && again {
			return nil, common.NewMessage("Special group has already been claimed")
		}
		return nil, err
	}

	if err := RefreshUserGroupCache(userId); err != nil {
		common.SysError(common.LogText("failed to refresh user group cache after group claim for user %d: %v", userId, err))
	}

	return claim, nil
}

// TryAutoClaimSpecialGroup 在用户满足特殊分组门槛时自动升级其分组（仅针对 default 分组的普通用户）。
// 严格保护管理员账户以及已分配定制分组（如 烙铁生图、独享用户、VIP 等）的用户不被覆盖。
// 返回值 granted=true 表示本次调用实际触发了自动升级（notified_at=0，供前端弹窗提示用户）。
func TryAutoClaimSpecialGroup(userId int) (claim *BenefitClaim, granted bool, err error) {
	if userId <= 0 || DB == nil {
		return nil, false, nil
	}
	if !operation_setting.IsGroupClaimAvailable() {
		return nil, false, nil
	}
	target := operation_setting.GetGroupClaimTargetGroup()
	if target == "" || !ratio_setting.ContainsGroupRatio(target) {
		return nil, false, nil
	}

	existing, err := GetSpecialGroupClaim(userId)
	if err != nil {
		return nil, false, err
	}
	if existing != nil {
		return existing, false, nil
	}

	var userRow struct {
		Role  int
		Group string
	}
	if err := DB.Model(&User{}).Select("role", "group").Where("id = ?", userId).First(&userRow).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, false, nil
		}
		return nil, false, err
	}
	// 不自动改动管理员账户
	if userRow.Role >= common.RoleAdminUser {
		return nil, false, nil
	}
	// 严禁覆盖非默认定制分组（如 烙铁生图、独享用户、码少分组、VIP 等）
	if userRow.Group != target && !isDefaultUserGroup(userRow.Group) {
		return nil, false, nil
	}

	blocked, err := HasActiveSubscriptionWithUpgradeGroup(userId)
	if err != nil || blocked {
		return nil, false, err
	}

	setting := operation_setting.GetCheckinSetting()
	if setting.GroupClaimMinTopup > 0 {
		totalTopup, err := GetUserTotalTopupCNY(userId)
		if err != nil {
			return nil, false, err
		}
		if totalTopup < setting.GroupClaimMinTopup {
			return nil, false, nil
		}
	}
	if setting.GroupClaimMinConsume > 0 {
		totalConsumed, err := GetUserTotalConsumedCNY(userId)
		if err != nil {
			return nil, false, err
		}
		if totalConsumed < setting.GroupClaimMinConsume {
			return nil, false, nil
		}
	}

	now := common.GetTimestamp()

	// 用户已在目标分组（例如之前由管理员手工设为 SVIP）：静默补齐领取记录，不弹重复祝贺窗
	if userRow.Group == target {
		silentClaim := &BenefitClaim{
			UserId:      userId,
			BenefitType: BenefitTypeSpecialGroup,
			TargetGroup: target,
			CreatedAt:   now,
			NotifiedAt:  now,
		}
		if err := DB.Create(silentClaim).Error; err != nil {
			if again, checkErr := GetSpecialGroupClaim(userId); checkErr == nil && again != nil {
				return again, false, nil
			}
			return nil, false, err
		}
		return silentClaim, false, nil
	}

	autoClaim := &BenefitClaim{
		UserId:      userId,
		BenefitType: BenefitTypeSpecialGroup,
		TargetGroup: target,
		CreatedAt:   now,
		NotifiedAt:  0,
	}

	updatedRows := int64(0)
	err = DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(autoClaim).Error; err != nil {
			return err
		}
		res := tx.Model(&User{}).
			Where("id = ?", userId).
			Where(map[string]any{"group": []string{"", "default"}}).
			Update("group", target)
		if res.Error != nil {
			return res.Error
		}
		updatedRows = res.RowsAffected
		if updatedRows == 0 {
			return errors.New("user group changed concurrently")
		}
		return nil
	})
	if err != nil {
		if again, checkErr := GetSpecialGroupClaim(userId); checkErr == nil && again != nil {
			return again, false, nil
		}
		if updatedRows == 0 {
			return nil, false, nil
		}
		return nil, false, err
	}

	if err := RefreshUserGroupCache(userId); err != nil {
		common.SysError(common.LogText("failed to refresh user group cache after auto group claim for user %d: %v", userId, err))
	}
	RecordLog(userId, LogTypeSystem, common.NewMessage(
		"Auto-claimed special group {{group}}",
		map[string]any{"group": target},
	))

	return autoClaim, true, nil
}

const autoClaimCheckCooldownSeconds = 60

var autoClaimLastCheck sync.Map // map[int]int64

// MaybeAutoClaimSpecialGroupAsync 在充值或消费记账后异步检查是否达到特殊分组门槛并自动发放。
// force=false 时按用户 60 秒节流且先读分组缓存，对非 default 用户几乎零开销。
func MaybeAutoClaimSpecialGroupAsync(userId int, force bool) {
	if userId <= 0 || DB == nil || !operation_setting.IsGroupClaimAvailable() {
		return
	}
	now := time.Now().Unix()
	if !force {
		if lastRaw, ok := autoClaimLastCheck.Load(userId); ok {
			if lastTs, ok := lastRaw.(int64); ok && now-lastTs < autoClaimCheckCooldownSeconds {
				return
			}
		}
	}
	autoClaimLastCheck.Store(userId, now)

	gopool.Go(func() {
		if !force {
			if grp, err := GetUserGroup(userId, false); err == nil && !isDefaultUserGroup(grp) {
				return
			}
		}
		if _, _, err := TryAutoClaimSpecialGroup(userId); err != nil {
			common.SysError(common.LogText("auto-claim special group check failed for user %d: %v", userId, err))
		}
	})
}
