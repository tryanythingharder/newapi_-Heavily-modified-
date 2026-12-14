package model

import (
	"errors"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

// 邀请返利状态
const (
	AffiliateRebateStatusPending  = 1 // 待结算（延迟期内）
	AffiliateRebateStatusSettled  = 2 // 已入账（已加到邀请人 aff_quota）
	AffiliateRebateStatusCanceled = 3 // 已取消
)

// 返利默认参数（可用选项覆盖）
const (
	defaultInviterRebatePercent  = 5.0
	defaultInviterRebateDelaySec = 48 * 60 * 60
	defaultInviterRebateMaxQuota = 2500000 // 单笔最多返 $5（QuotaPerUnit = 500000）
)

// AffiliateRebate 记录一笔由被邀请人兑换码充值触发的返利。
// 兑换码模式下没有支付订单，返利基数是兑换码面值。
type AffiliateRebate struct {
	Id            int     `json:"id" gorm:"primaryKey"`
	InviterId     int     `json:"inviter_id" gorm:"index"`
	InviteeId     int     `json:"invitee_id" gorm:"index"`
	RedemptionId  int     `json:"redemption_id" gorm:"index"`
	BaseQuota     int     `json:"base_quota"`
	Rate          float64 `json:"rate"`
	RebateQuota   int     `json:"rebate_quota"`
	Status        int     `json:"status" gorm:"index"`
	CreatedTime   int64   `json:"created_time"`
	AvailableTime int64   `json:"available_time" gorm:"index"`
	SettledTime   int64   `json:"settled_time"`
}

func (AffiliateRebate) TableName() string {
	return "affiliate_rebates"
}

// GetInviterRebatePercent 返回返利比例（百分比，0 表示关闭）。
func GetInviterRebatePercent() float64 {
	value := common.OptionMap["InviterRedeemRebatePercent"]
	if value == "" {
		return defaultInviterRebatePercent
	}
	percent, err := strconv.ParseFloat(value, 64)
	if err != nil || percent < 0 {
		return defaultInviterRebatePercent
	}
	return percent
}

// CreateInviterRebate 在兑换码核销成功后登记一笔待结算返利。
// 仅对每个被邀请人的首笔兑换生效，避免自邀小号无限套利。
func CreateInviterRebate(tx *gorm.DB, inviteeId int, redemption *Redemption) error {
	percent := GetInviterRebatePercent()
	if percent <= 0 || redemption == nil || redemption.Quota <= 0 {
		return nil
	}

	var invitee User
	if err := tx.Select("id", "inviter_id").First(&invitee, inviteeId).Error; err != nil {
		return nil // 查不到用户就跳过，不影响兑换本身
	}
	inviterId := invitee.InviterId
	if inviterId <= 0 || inviterId == inviteeId {
		return nil
	}

	// 只返首笔兑换
	var count int64
	if err := tx.Model(&AffiliateRebate{}).
		Where("invitee_id = ? AND status <> ?", inviteeId, AffiliateRebateStatusCanceled).
		Count(&count).Error; err != nil {
		return err
	}
	if count > 0 {
		return nil
	}

	rebate := int(float64(redemption.Quota) * percent / 100.0)
	if rebate > defaultInviterRebateMaxQuota {
		rebate = defaultInviterRebateMaxQuota
	}
	if rebate <= 0 {
		return nil
	}

	now := common.GetTimestamp()
	return tx.Create(&AffiliateRebate{
		InviterId:     inviterId,
		InviteeId:     inviteeId,
		RedemptionId:  redemption.Id,
		BaseQuota:     redemption.Quota,
		Rate:          percent,
		RebateQuota:   rebate,
		Status:        AffiliateRebateStatusPending,
		CreatedTime:   now,
		AvailableTime: now + defaultInviterRebateDelaySec,
	}).Error
}

// SettleAffiliateRebates 把某个邀请人已过 48 小时延迟的返利转入 aff_quota。
func SettleAffiliateRebates(inviterId int) error {
	if inviterId <= 0 {
		return nil
	}
	now := common.GetTimestamp()

	var pending []AffiliateRebate
	if err := DB.Where("inviter_id = ? AND status = ? AND available_time <= ?",
		inviterId, AffiliateRebateStatusPending, now).Find(&pending).Error; err != nil {
		return err
	}
	if len(pending) == 0 {
		return nil
	}

	return DB.Transaction(func(tx *gorm.DB) error {
		total := 0
		for _, item := range pending {
			// 用条件更新保证同一笔只结算一次
			result := tx.Model(&AffiliateRebate{}).
				Where("id = ? AND status = ?", item.Id, AffiliateRebateStatusPending).
				Updates(map[string]any{
					"status":       AffiliateRebateStatusSettled,
					"settled_time": now,
				})
			if result.Error != nil {
				return result.Error
			}
			if result.RowsAffected == 0 {
				continue
			}
			total += item.RebateQuota
		}
		if total == 0 {
			return nil
		}
		result := tx.Model(&User{}).Where("id = ?", inviterId).Updates(map[string]any{
			"aff_quota":   gorm.Expr("aff_quota + ?", total),
			"aff_history": gorm.Expr("aff_history + ?", total),
		})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return errors.New("inviter not found")
		}
		return nil
	})
}

// SettleAllAffiliateRebates 供后台定时任务调用，结算所有到期返利。
func SettleAllAffiliateRebates() {
	var inviterIds []int
	if err := DB.Model(&AffiliateRebate{}).
		Where("status = ? AND available_time <= ?", AffiliateRebateStatusPending, common.GetTimestamp()).
		Distinct("inviter_id").Pluck("inviter_id", &inviterIds).Error; err != nil {
		return
	}
	for _, id := range inviterIds {
		_ = SettleAffiliateRebates(id)
	}
}

// GetUserAffiliateRebates 返回某个邀请人的返利明细（新的在前）。
func GetUserAffiliateRebates(inviterId int, limit int) ([]AffiliateRebate, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	var rebates []AffiliateRebate
	err := DB.Where("inviter_id = ?", inviterId).Order("id desc").Limit(limit).Find(&rebates).Error
	return rebates, err
}

// GetPendingAffiliateRebateQuota 返回邀请人待结算（48 小时内）的返利总额。
func GetPendingAffiliateRebateQuota(inviterId int) int {
	var total int64
	_ = DB.Model(&AffiliateRebate{}).
		Where("inviter_id = ? AND status = ?", inviterId, AffiliateRebateStatusPending).
		Select("COALESCE(SUM(rebate_quota),0)").Scan(&total).Error
	return int(total)
}
