package model

import (
	"math"
	"math/rand"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"gorm.io/gorm"
)

// Checkin 签到记录
type Checkin struct {
	Id           int    `json:"id" gorm:"primaryKey;autoIncrement"`
	UserId       int    `json:"user_id" gorm:"not null;uniqueIndex:idx_user_checkin_date"`
	CheckinDate  string `json:"checkin_date" gorm:"type:varchar(10);not null;uniqueIndex:idx_user_checkin_date"` // 格式: YYYY-MM-DD
	QuotaAwarded int    `json:"quota_awarded" gorm:"not null"`
	StreakDays   int    `json:"streak_days" gorm:"not null;default:0"` // 含当天的连续签到天数
	BonusQuota   int    `json:"bonus_quota" gorm:"not null;default:0"` // 连续签到额外发放的额度
	CreatedAt    int64  `json:"created_at" gorm:"bigint"`
}

// CheckinRecord 用于API返回的签到记录（不包含敏感字段）
type CheckinRecord struct {
	CheckinDate  string `json:"checkin_date"`
	QuotaAwarded int    `json:"quota_awarded"`
}

func (Checkin) TableName() string {
	return "checkins"
}

// GetUserCheckinRecords 获取用户在指定日期范围内的签到记录
func GetUserCheckinRecords(userId int, startDate, endDate string) ([]Checkin, error) {
	var records []Checkin
	err := DB.Where("user_id = ? AND checkin_date >= ? AND checkin_date <= ?",
		userId, startDate, endDate).
		Order("checkin_date DESC").
		Find(&records).Error
	return records, err
}

// HasCheckedInToday 检查用户今天是否已签到
func HasCheckedInToday(userId int) (bool, error) {
	today := time.Now().Format("2006-01-02")
	var count int64
	err := DB.Model(&Checkin{}).
		Where("user_id = ? AND checkin_date = ?", userId, today).
		Count(&count).Error
	return count > 0, err
}

// UserCheckin 执行用户签到
// MySQL 和 PostgreSQL 使用事务保证原子性
// SQLite 不支持嵌套事务，使用顺序操作 + 手动回滚
func UserCheckin(userId int) (*Checkin, error) {
	setting := operation_setting.GetCheckinSetting()
	if !setting.Enabled {
		return nil, common.NewMessage("Check-in feature is not enabled")
	}

	// 检查今天是否已签到
	hasChecked, err := HasCheckedInToday(userId)
	if err != nil {
		return nil, err
	}
	if hasChecked {
		return nil, common.NewMessage("Already checked in today")
	}

	// 门槛校验：累计充值 + 当日消耗，必须在服务端强制执行
	if err := EnsureCheckinEligible(userId); err != nil {
		return nil, err
	}

	// 奖励按「元」配置，发放时换算成额度；连续签到达到门槛再叠加固定额外奖励
	now := time.Now()
	streakDays, err := computeCheckinStreak(userId, now)
	if err != nil {
		return nil, err
	}
	bonusAmount := 0.0
	if setting.StreakBonusEnabled && setting.StreakBonusDays > 0 && streakDays >= setting.StreakBonusDays {
		bonusAmount = setting.StreakBonusAmount
	}
	bonusQuota := AmountCNYToQuota(bonusAmount)
	quotaAwarded := AmountCNYToQuota(randomRewardAmount(setting)) + bonusQuota

	checkin := &Checkin{
		UserId:       userId,
		CheckinDate:  now.Format("2006-01-02"),
		QuotaAwarded: quotaAwarded,
		StreakDays:   streakDays,
		BonusQuota:   bonusQuota,
		CreatedAt:    now.Unix(),
	}

	// 根据数据库类型选择不同的策略
	if common.UsingMainDatabase(common.DatabaseTypeSQLite) {
		// SQLite 不支持嵌套事务，使用顺序操作 + 手动回滚
		return userCheckinWithoutTransaction(checkin, userId, quotaAwarded)
	}

	// MySQL 和 PostgreSQL 支持事务，使用事务保证原子性
	return userCheckinWithTransaction(checkin, userId, quotaAwarded)
}

// randomRewardAmount 在配置区间内按「分」随机，保证两位小数精度
func randomRewardAmount(setting *operation_setting.CheckinSetting) float64 {
	minAmount := setting.MinRewardAmount
	maxAmount := setting.MaxRewardAmount
	if minAmount < 0 {
		minAmount = 0
	}
	if maxAmount < minAmount {
		maxAmount = minAmount
	}
	minCents := int(math.Round(minAmount * 100))
	maxCents := int(math.Round(maxAmount * 100))
	if maxCents <= minCents {
		return minAmount
	}
	return float64(minCents+rand.Intn(maxCents-minCents+1)) / 100
}

// computeCheckinStreak 返回含今天在内的连续签到天数；断签重置为 1
func computeCheckinStreak(userId int, now time.Time) (int, error) {
	var dates []string
	err := DB.Model(&Checkin{}).
		Where("user_id = ?", userId).
		Order("checkin_date DESC").
		Limit(400).
		Pluck("checkin_date", &dates).Error
	if err != nil {
		return 0, err
	}
	seen := make(map[string]struct{}, len(dates))
	for _, date := range dates {
		seen[date] = struct{}{}
	}
	streak := 1
	for i := 1; i <= 400; i++ {
		date := now.AddDate(0, 0, -i).Format("2006-01-02")
		if _, ok := seen[date]; !ok {
			break
		}
		streak++
	}
	return streak, nil
}

// userCheckinWithTransaction 使用事务执行签到（适用于 MySQL 和 PostgreSQL）
func userCheckinWithTransaction(checkin *Checkin, userId int, quotaAwarded int) (*Checkin, error) {
	err := DB.Transaction(func(tx *gorm.DB) error {
		// 步骤1: 创建签到记录
		// 数据库有唯一约束 (user_id, checkin_date)，可以防止并发重复签到
		if err := tx.Create(checkin).Error; err != nil {
			return common.NewMessage("Check-in failed, please try again later")
		}

		// 步骤2: 在事务中增加用户额度
		if err := tx.Model(&User{}).Where("id = ?", userId).
			Update("quota", gorm.Expr("quota + ?", quotaAwarded)).Error; err != nil {
			return common.NewMessage("Check-in failed: quota update error")
		}

		return nil
	})

	if err != nil {
		return nil, err
	}

	// 事务成功后，异步更新缓存
	go func() {
		_ = cacheIncrUserQuota(userId, int64(quotaAwarded))
		rearmWalletQuotaReminderIfRecovered(userId)
	}()

	return checkin, nil
}

// userCheckinWithoutTransaction 不使用事务执行签到（适用于 SQLite）
func userCheckinWithoutTransaction(checkin *Checkin, userId int, quotaAwarded int) (*Checkin, error) {
	// 步骤1: 创建签到记录
	// 数据库有唯一约束 (user_id, checkin_date)，可以防止并发重复签到
	if err := DB.Create(checkin).Error; err != nil {
		return nil, common.NewMessage("Check-in failed, please try again later")
	}

	// 步骤2: 增加用户额度
	// 使用 db=true 强制直接写入数据库，不使用批量更新
	if err := IncreaseUserQuota(userId, quotaAwarded, true); err != nil {
		// 如果增加额度失败，需要回滚签到记录
		DB.Delete(checkin)
		return nil, common.NewMessage("Check-in failed: quota update error")
	}
	rearmWalletQuotaReminderIfRecovered(userId)

	return checkin, nil
}

// GetUserCheckinStats 获取用户签到统计信息
func GetUserCheckinStats(userId int, month string) (map[string]any, error) {
	// 获取指定月份的所有签到记录
	startDate := month + "-01"
	endDate := month + "-31"

	records, err := GetUserCheckinRecords(userId, startDate, endDate)
	if err != nil {
		return nil, err
	}

	// 转换为不包含敏感字段的记录
	checkinRecords := make([]CheckinRecord, len(records))
	for i, r := range records {
		checkinRecords[i] = CheckinRecord{
			CheckinDate:  r.CheckinDate,
			QuotaAwarded: r.QuotaAwarded,
		}
	}

	// 检查今天是否已签到
	hasCheckedToday, _ := HasCheckedInToday(userId)

	// 获取用户所有时间的签到统计
	var totalCheckins int64
	var totalQuota int64
	DB.Model(&Checkin{}).Where("user_id = ?", userId).Count(&totalCheckins)
	DB.Model(&Checkin{}).Where("user_id = ?", userId).Select("COALESCE(SUM(quota_awarded), 0)").Scan(&totalQuota)

	return map[string]any{
		"total_quota":      totalQuota,      // 所有时间累计获得的额度
		"total_checkins":   totalCheckins,   // 所有时间累计签到次数
		"checkin_count":    len(records),    // 本月签到次数
		"checked_in_today": hasCheckedToday, // 今天是否已签到
		"records":          checkinRecords,  // 本月签到记录详情（不含id和user_id）
	}, nil
}
