package controller

import (
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"

	"github.com/gin-gonic/gin"
)

type syncLiandongGoodsResponse struct {
	Synced []setting.LiandongBalanceGood `json:"synced"`
	Links  []setting.LiandongAmountLink  `json:"links"`
}

// SyncLiandongGoods pulls the configured shop's balance-redemption goods
// through its public catalog API and upserts them into LiandongAmountLinks.
// Nothing is persisted when the catalog fetch fails.
func SyncLiandongGoods(c *gin.Context) {
	if !requirePaymentCompliance(c) {
		return
	}
	apiInfo := setting.GetLiandongShopAPIInfo()
	if apiInfo == nil {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "请先配置有效的链动小铺商店链接"})
		return
	}
	goods, err := setting.FetchLiandongBalanceGoods(apiInfo)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": err.Error()})
		return
	}
	if len(goods) == 0 {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "商店里没有找到余额兑换类商品，请确认店铺已上架或在管理端手动添加"})
		return
	}
	merged, err := setting.MergeLiandongAmountLinks(setting.GetLiandongAmountLinks(), goods)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": err.Error()})
		return
	}
	value, err := common.Marshal(merged)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "序列化金额入口失败"})
		return
	}
	if err := model.UpdateOption("LiandongAmountLinks", string(value)); err != nil {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": err.Error()})
		return
	}
	common.ApiSuccess(c, syncLiandongGoodsResponse{
		Synced: goods,
		Links:  merged,
	})
}
