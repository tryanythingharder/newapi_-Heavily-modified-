package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupRebateTestDB(t *testing.T) {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&User{}, &Redemption{}, &AffiliateRebate{}))
	previousDB := DB
	DB = db
	if common.OptionMap == nil {
		common.OptionMap = map[string]string{}
	}
	t.Cleanup(func() { DB = previousDB })
}

func TestInviterRebateOnlyFirstRedeemAndSettlesAfterDelay(t *testing.T) {
	setupRebateTestDB(t)

	require.NoError(t, DB.Create(&User{Id: 1, Username: "inviter", AffCode: "aff1"}).Error)
	require.NoError(t, DB.Create(&User{Id: 2, Username: "invitee", InviterId: 1, AffCode: "aff2"}).Error)

	common.OptionMap["InviterRedeemRebatePercent"] = "5"
	t.Cleanup(func() { delete(common.OptionMap, "InviterRedeemRebatePercent") })

	code := &Redemption{Id: 100, Key: "k1", Status: common.RedemptionCodeStatusUsed, Quota: 10000000}
	require.NoError(t, CreateInviterRebate(DB, 2, code))

	var rebates []AffiliateRebate
	require.NoError(t, DB.Find(&rebates).Error)
	require.Len(t, rebates, 1)
	assert.Equal(t, 1, rebates[0].InviterId)
	assert.Equal(t, 500000, rebates[0].RebateQuota) // $10 面值 × 5%
	assert.Equal(t, AffiliateRebateStatusPending, rebates[0].Status)
	assert.Greater(t, rebates[0].AvailableTime-rebates[0].CreatedTime, int64(47*3600))

	// 第二笔兑换不再返利（只返首笔）
	require.NoError(t, CreateInviterRebate(DB, 2, &Redemption{Id: 101, Key: "k2", Quota: 10000000}))
	require.NoError(t, DB.Find(&rebates).Error)
	assert.Len(t, rebates, 1)

	// 未到期不结算
	require.NoError(t, SettleAffiliateRebates(1))
	inviter := User{Id: 1}
	require.NoError(t, DB.First(&inviter, 1).Error)
	assert.Equal(t, 0, inviter.AffQuota)

	// 到期后结算一次
	require.NoError(t, DB.Model(&AffiliateRebate{}).Where("id = ?", rebates[0].Id).
		Update("available_time", common.GetTimestamp()-1).Error)
	require.NoError(t, SettleAffiliateRebates(1))
	require.NoError(t, DB.First(&inviter, 1).Error)
	assert.Equal(t, 500000, inviter.AffQuota)
	assert.Equal(t, 500000, inviter.AffHistoryQuota)

	// 重复结算不重复入账
	require.NoError(t, SettleAffiliateRebates(1))
	require.NoError(t, DB.First(&inviter, 1).Error)
	assert.Equal(t, 500000, inviter.AffQuota)
}

func TestInviterRebateSkipsSelfInviteAndZeroPercent(t *testing.T) {
	setupRebateTestDB(t)

	require.NoError(t, DB.Create(&User{Id: 3, Username: "self", InviterId: 3, AffCode: "aff3"}).Error)
	common.OptionMap["InviterRedeemRebatePercent"] = "5"
	t.Cleanup(func() { delete(common.OptionMap, "InviterRedeemRebatePercent") })
	require.NoError(t, CreateInviterRebate(DB, 3, &Redemption{Id: 200, Quota: 10000000}))

	require.NoError(t, DB.Create(&User{Id: 4, Username: "a", AffCode: "aff4"}).Error)
	require.NoError(t, DB.Create(&User{Id: 5, Username: "b", InviterId: 4, AffCode: "aff5"}).Error)
	common.OptionMap["InviterRedeemRebatePercent"] = "0"
	require.NoError(t, CreateInviterRebate(DB, 5, &Redemption{Id: 201, Quota: 10000000}))

	var count int64
	require.NoError(t, DB.Model(&AffiliateRebate{}).Count(&count).Error)
	assert.Zero(t, count)
}

func TestRedeemHooksInviterRebate(t *testing.T) {
	setupRebateTestDB(t)
	require.NoError(t, DB.AutoMigrate(&Log{}))
	previousLogDB := LOG_DB
	LOG_DB = DB
	t.Cleanup(func() { LOG_DB = previousLogDB })

	require.NoError(t, DB.Create(&User{Id: 11, Username: "inviter2", AffCode: "aff11"}).Error)
	require.NoError(t, DB.Create(&User{Id: 12, Username: "invitee2", InviterId: 11, AffCode: "aff12"}).Error)
	code := &Redemption{Key: "redeemhooktest00000000000000001", Status: common.RedemptionCodeStatusEnabled, Quota: 20000000, CreatedTime: common.GetTimestamp()}
	require.NoError(t, DB.Create(code).Error)

	common.OptionMap["InviterRedeemRebatePercent"] = "5"
	t.Cleanup(func() { delete(common.OptionMap, "InviterRedeemRebatePercent") })

	quota, err := Redeem(code.Key, 12)
	require.NoError(t, err)
	assert.Equal(t, 20000000, quota)

	var rebate AffiliateRebate
	require.NoError(t, DB.Where("invitee_id = ?", 12).First(&rebate).Error)
	assert.Equal(t, 11, rebate.InviterId)
	assert.Equal(t, 1000000, rebate.RebateQuota) // $40 面值 × 5%
	assert.Equal(t, AffiliateRebateStatusPending, rebate.Status)
}
