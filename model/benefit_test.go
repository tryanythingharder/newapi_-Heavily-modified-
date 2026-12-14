package model

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func useBenefitTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	previousDB, previousLogDB := DB, LOG_DB
	previousMainType, previousLogType := common.MainDatabaseType(), common.LogDatabaseType()
	common.SetDatabaseTypes(common.DatabaseTypeSQLite, common.DatabaseTypeSQLite)

	dsn := fmt.Sprintf("file:%s?mode=memory&cache=shared", strings.ReplaceAll(t.Name(), "/", "_"))
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{})
	require.NoError(t, err)
	DB, LOG_DB = db, db
	require.NoError(t, db.AutoMigrate(
		&User{}, &TopUp{}, &Log{}, &Checkin{}, &BenefitClaim{}, &UserSubscription{}, &Redemption{},
	))

	t.Cleanup(func() {
		DB, LOG_DB = previousDB, previousLogDB
		common.SetDatabaseTypes(previousMainType, previousLogType)
	})
	return db
}

// withCheckinSetting 临时改写签到配置并在测试结束后恢复
func withCheckinSetting(t *testing.T, mutate func(s *operation_setting.CheckinSetting)) {
	t.Helper()
	setting := operation_setting.GetCheckinSetting()
	snapshot := *setting
	t.Cleanup(func() { *setting = snapshot })
	mutate(setting)
}

// withExchangeRate 临时改写汇率并在测试结束后恢复
func withExchangeRate(t *testing.T, rate float64) {
	t.Helper()
	previous := operation_setting.USDExchangeRate
	operation_setting.USDExchangeRate = rate
	t.Cleanup(func() { operation_setting.USDExchangeRate = previous })
}

func createBenefitUser(t *testing.T, username string) *User {
	t.Helper()
	user := &User{
		Username: username,
		AffCode:  username,
		Password: "unused-password-hash",
		Role:     common.RoleCommonUser,
		Status:   common.UserStatusEnabled,
		Group:    "default",
	}
	require.NoError(t, DB.Create(user).Error)
	return user
}

// redeemedCode 构造一条已核销的兑换码记录
func redeemedCode(t *testing.T, key string, quota int, usedUserId int) {
	t.Helper()
	require.NoError(t, DB.Create(&Redemption{
		UserId:     1,
		Key:        key,
		Name:       key,
		Quota:      quota,
		Status:     common.RedemptionCodeStatusUsed,
		UsedUserId: usedUserId,
	}).Error)
}

func TestGetUserTotalTopupCNY(t *testing.T) {
	useBenefitTestDB(t)
	withExchangeRate(t, 7.3)

	user := createBenefitUser(t, "benefit-topup")

	// 易支付：money 本身即人民币实付
	require.NoError(t, DB.Create(&TopUp{
		UserId: user.Id, Amount: 10, Money: 10, Status: common.TopUpStatusSuccess, TradeNo: "t1",
	}).Error)
	// Stripe：money 为美元，需乘汇率
	require.NoError(t, DB.Create(&TopUp{
		UserId: user.Id, Amount: 2, Money: 2, PaymentProvider: PaymentProviderStripe,
		Status: common.TopUpStatusSuccess, TradeNo: "t2",
	}).Error)
	// 历史订单缺少实付金额：回退为 amount × 汇率
	require.NoError(t, DB.Create(&TopUp{
		UserId: user.Id, Amount: 5, Money: 0, Status: common.TopUpStatusSuccess, TradeNo: "t3",
	}).Error)
	// 未成功的订单不计入
	require.NoError(t, DB.Create(&TopUp{
		UserId: user.Id, Amount: 999, Money: 999, Status: common.TopUpStatusPending, TradeNo: "t4",
	}).Error)

	total, err := GetUserTotalTopupCNY(user.Id)
	require.NoError(t, err)
	// 10 + 2*7.3 + 5*7.3 = 10 + 14.6 + 36.5 = 61.1
	assert.InDelta(t, 61.1, total, 0.001)
}

// 本部署靠兑换码充值：已核销的兑换码额度必须计入累计充值
func TestGetUserTotalTopupCNYIncludesRedemptionCodes(t *testing.T) {
	useBenefitTestDB(t)
	withExchangeRate(t, 7.3)

	user := createBenefitUser(t, "benefit-topup-redemption")
	other := createBenefitUser(t, "benefit-topup-redemption-other")

	// 该用户核销 20548 额度（≈0.3 元）
	redeemedCode(t, "test-redemption-1", 20548, user.Id)
	// Removing a used code from the admin list does not reverse its credit.
	require.NoError(t, DB.Where("used_user_id = ?", user.Id).Delete(&Redemption{}).Error)
	// 未核销的兑换码不计入
	require.NoError(t, DB.Create(&Redemption{
		UserId: 1, Key: "unused-code-key", Name: "unused", Quota: 999999,
		Status: common.RedemptionCodeStatusEnabled,
	}).Error)
	// 别人核销的不计入
	redeemedCode(t, "test-redemption-3", 999999, other.Id)

	total, err := GetUserTotalTopupCNY(user.Id)
	require.NoError(t, err)
	assert.InDelta(t, QuotaToCNY(20548), total, 0.001)
}

// 订阅购买会写入 amount=0 的 success 订单，按产品决定计入累计充值
func TestGetUserTotalTopupCNYIncludesSubscriptionPurchase(t *testing.T) {
	useBenefitTestDB(t)
	withExchangeRate(t, 7.3)

	user := createBenefitUser(t, "benefit-topup-subscription")

	require.NoError(t, DB.Create(&TopUp{
		UserId: user.Id, Amount: 10, Money: 10, Status: common.TopUpStatusSuccess, TradeNo: "s1",
	}).Error)
	require.NoError(t, DB.Create(&TopUp{
		UserId: user.Id, Amount: 0, Money: 90, Status: common.TopUpStatusSuccess, TradeNo: "s2",
	}).Error)

	total, err := GetUserTotalTopupCNY(user.Id)
	require.NoError(t, err)
	assert.InDelta(t, 100.0, total, 0.001)
}

func TestGetUserTodayConsumedCNYOnlyCountsToday(t *testing.T) {
	useBenefitTestDB(t)
	withExchangeRate(t, 7.3)

	user := createBenefitUser(t, "benefit-consume")
	start, _ := localDayRange(time.Now())

	// 今日消费 20548 额度
	require.NoError(t, DB.Create(&Log{
		UserId: user.Id, Type: LogTypeConsume, Quota: 20548, CreatedAt: start + 60,
	}).Error)
	// 昨日消费，不应计入
	require.NoError(t, DB.Create(&Log{
		UserId: user.Id, Type: LogTypeConsume, Quota: 100000, CreatedAt: start - 3600,
	}).Error)
	// 非消费日志，不应计入
	require.NoError(t, DB.Create(&Log{
		UserId: user.Id, Type: LogTypeTopup, Quota: 100000, CreatedAt: start + 60,
	}).Error)

	consumed, err := GetUserTodayConsumedCNY(user.Id)
	require.NoError(t, err)

	assert.InDelta(t, QuotaToCNY(20548), consumed, 0.001)
	assert.InDelta(t, 0.3, consumed, 0.02) // 20548 / 500000 * 7.3 ≈ 0.3
}

func TestEnsureCheckinEligibleTopupThreshold(t *testing.T) {
	useBenefitTestDB(t)
	withExchangeRate(t, 7.3)
	withCheckinSetting(t, func(s *operation_setting.CheckinSetting) {
		s.MinTopupAmount = 10
		s.MinDailyConsumeAmount = 0
	})

	user := createBenefitUser(t, "benefit-gate-topup")

	// 兑换码 9.99 元不达标（9.99 / 7.3 * 500000 ≈ 684246 额度）
	redeemedCode(t, "gate-key-1", 684246, user.Id)
	require.Error(t, EnsureCheckinEligible(user.Id))

	// 补到 10 元达标
	redeemedCode(t, "gate-key-2", 1000, user.Id)
	require.NoError(t, EnsureCheckinEligible(user.Id))
}

func TestEnsureCheckinEligibleConsumeThreshold(t *testing.T) {
	useBenefitTestDB(t)
	withExchangeRate(t, 7.3)
	withCheckinSetting(t, func(s *operation_setting.CheckinSetting) {
		s.MinTopupAmount = 0
		s.MinDailyConsumeAmount = 3
	})

	user := createBenefitUser(t, "benefit-gate-consume")
	start, _ := localDayRange(time.Now())

	// 2.99 元：quota = 2.99 / 7.3 * 500000 ≈ 204794
	require.NoError(t, DB.Create(&Log{
		UserId: user.Id, Type: LogTypeConsume, Quota: 204794, CreatedAt: start + 60,
	}).Error)
	require.Error(t, EnsureCheckinEligible(user.Id))

	// 补到 3 元
	require.NoError(t, DB.Create(&Log{
		UserId: user.Id, Type: LogTypeConsume, Quota: 1000, CreatedAt: start + 120,
	}).Error)
	require.NoError(t, EnsureCheckinEligible(user.Id))
}

func TestClaimSpecialGroupIdempotent(t *testing.T) {
	useBenefitTestDB(t)
	withExchangeRate(t, 7.3)
	withCheckinSetting(t, func(s *operation_setting.CheckinSetting) {
		s.GroupClaimEnabled = true
		s.GroupClaimMinTopup = 100
		s.GroupClaimTargetGroup = "vip"
	})

	user := createBenefitUser(t, "benefit-claim")
	// 6849316 是按该汇率达到 ¥100 的最小整数额度。
	redeemedCode(t, "claim-key-1", 6849316, user.Id)

	claim, err := ClaimSpecialGroup(user.Id)
	require.NoError(t, err)
	assert.Equal(t, "vip", claim.TargetGroup)

	var updated User
	require.NoError(t, DB.First(&updated, user.Id).Error)
	assert.Equal(t, "vip", updated.Group)

	// 重复领取被拒，且分组不被二次改写
	_, err = ClaimSpecialGroup(user.Id)
	require.Error(t, err)

	var count int64
	require.NoError(t, DB.Model(&BenefitClaim{}).Where("user_id = ?", user.Id).Count(&count).Error)
	assert.EqualValues(t, 1, count)
}

func TestClaimSpecialGroupRejectsBelowThreshold(t *testing.T) {
	useBenefitTestDB(t)
	withExchangeRate(t, 7.3)
	withCheckinSetting(t, func(s *operation_setting.CheckinSetting) {
		s.GroupClaimEnabled = true
		s.GroupClaimMinTopup = 100
		s.GroupClaimTargetGroup = "vip"
	})

	user := createBenefitUser(t, "benefit-claim-low")
	// 比 ¥100 所需的最小整数额度少 1，不能因显示取整而达标。
	redeemedCode(t, "claim-key-2", 6849315, user.Id)

	_, err := ClaimSpecialGroup(user.Id)
	require.Error(t, err)
}

func TestClaimSpecialGroupBlockedBySubscription(t *testing.T) {
	useBenefitTestDB(t)
	withExchangeRate(t, 7.3)
	withCheckinSetting(t, func(s *operation_setting.CheckinSetting) {
		s.GroupClaimEnabled = true
		s.GroupClaimMinTopup = 100
		s.GroupClaimTargetGroup = "vip"
	})

	user := createBenefitUser(t, "benefit-claim-sub")
	redeemedCode(t, "claim-key-3", 6849316, user.Id)

	now := common.GetTimestamp()
	require.NoError(t, DB.Create(&UserSubscription{
		UserId:       user.Id,
		PlanId:       1,
		Status:       UserSubscriptionStatusActive,
		StartTime:    now - 60,
		EndTime:      now + 86400,
		UpgradeGroup: "pro",
	}).Error)

	_, err := ClaimSpecialGroup(user.Id)
	require.Error(t, err)

	var updated User
	require.NoError(t, DB.First(&updated, user.Id).Error)
	assert.Equal(t, "default", updated.Group)
}

// withStreakSetting 开启签到与连续奖励，奖励金额固定便于断言
func withStreakSetting(t *testing.T, bonusDays int) {
	t.Helper()
	withExchangeRate(t, 7.3)
	withCheckinSetting(t, func(s *operation_setting.CheckinSetting) {
		s.Enabled = true
		s.MinRewardAmount = 0.1
		s.MaxRewardAmount = 0.1
		s.MinTopupAmount = 0
		s.MinDailyConsumeAmount = 0
		s.StreakBonusEnabled = true
		s.StreakBonusDays = bonusDays
		s.StreakBonusAmount = 0.1
	})
}

// seedCheckinDaysAgo 插入历史签到记录
func seedCheckinDaysAgo(t *testing.T, userId int, daysAgo int) {
	t.Helper()
	date := time.Now().AddDate(0, 0, -daysAgo).Format("2006-01-02")
	require.NoError(t, DB.Create(&Checkin{
		UserId:      userId,
		CheckinDate: date,
		CreatedAt:   time.Now().Unix(),
	}).Error)
}

func TestUserCheckinAddsStreakBonus(t *testing.T) {
	useBenefitTestDB(t)
	withStreakSetting(t, 3)

	user := createBenefitUser(t, "streak-bonus")
	seedCheckinDaysAgo(t, user.Id, 1)
	seedCheckinDaysAgo(t, user.Id, 2)

	checkin, err := UserCheckin(user.Id)
	require.NoError(t, err)
	assert.Equal(t, 3, checkin.StreakDays)
	assert.Equal(t, AmountCNYToQuota(0.1), checkin.BonusQuota)
	assert.Equal(t, AmountCNYToQuota(0.1)*2, checkin.QuotaAwarded)
}

func TestUserCheckinNoBonusBelowStreak(t *testing.T) {
	useBenefitTestDB(t)
	withStreakSetting(t, 3)

	user := createBenefitUser(t, "streak-below")
	seedCheckinDaysAgo(t, user.Id, 1)

	checkin, err := UserCheckin(user.Id)
	require.NoError(t, err)
	assert.Equal(t, 2, checkin.StreakDays)
	assert.Equal(t, 0, checkin.BonusQuota)
	assert.Equal(t, AmountCNYToQuota(0.1), checkin.QuotaAwarded)
}

func TestUserCheckinStreakResetsAfterGap(t *testing.T) {
	useBenefitTestDB(t)
	withStreakSetting(t, 3)

	user := createBenefitUser(t, "streak-reset")
	// 断签：只有前天以前有记录，昨天缺失
	seedCheckinDaysAgo(t, user.Id, 3)
	seedCheckinDaysAgo(t, user.Id, 4)

	checkin, err := UserCheckin(user.Id)
	require.NoError(t, err)
	assert.Equal(t, 1, checkin.StreakDays)
	assert.Equal(t, 0, checkin.BonusQuota)
}

func TestClaimSpecialGroupRejectsUnconfigured(t *testing.T) {
	useBenefitTestDB(t)
	withCheckinSetting(t, func(s *operation_setting.CheckinSetting) {
		s.GroupClaimEnabled = true
		s.GroupClaimMinTopup = 0
		s.GroupClaimTargetGroup = ""
	})

	user := createBenefitUser(t, "benefit-claim-unconfigured")
	_, err := ClaimSpecialGroup(user.Id)
	require.Error(t, err)
}
