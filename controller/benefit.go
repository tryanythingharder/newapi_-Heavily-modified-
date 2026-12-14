package controller

import (
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
)

// GetBenefitStatus 获取当前用户的权益领取状态
func GetBenefitStatus(c *gin.Context) {
	userId := c.GetInt("id")

	status, err := model.GetUserBenefitStatus(userId)
	if err != nil {
		common.ApiError(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    status,
	})
}

// ClaimBenefitGroup 领取特殊分组
func ClaimBenefitGroup(c *gin.Context) {
	userId := c.GetInt("id")

	claim, err := model.ClaimSpecialGroup(userId)
	if err != nil {
		common.ApiError(c, err)
		return
	}

	model.RecordLog(userId, model.LogTypeSystem, common.NewMessage(
		"Claimed special group {{group}}",
		map[string]any{"group": claim.TargetGroup},
	))

	common.ApiSuccessT(c, "Special group claimed", gin.H{
		"target_group": claim.TargetGroup,
		"target_ratio": ratio_setting.GetGroupRatio(claim.TargetGroup),
		"claimed_at":   claim.CreatedAt,
	})
}
