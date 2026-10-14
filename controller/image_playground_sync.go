package controller

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
)

// 图像工场（/pgp）的用户数据同步接口。
//
// 该应用把收藏夹和历史任务存在浏览器本地，换设备即丢。这里按用户保存它们的
// **元数据**（不含图片本体），前端启动时拉回、变更时推送。
// 接口同时接受 dashboard 会话（cookie 换来的 JWT）与 sk- 令牌，见路由处使用的
// middleware.TokenOrUserAuth()。

// playgroundSyncMaxItemsPerRequest 限制单次写入的条目数，防止一次请求塞入过多数据。
const playgroundSyncMaxItemsPerRequest = 500

type playgroundSyncItemRequest struct {
	Kind      string          `json:"kind"`
	ItemId    string          `json:"itemId"`
	Payload   json.RawMessage `json:"payload"`
	UpdatedAt int64           `json:"updatedAt"`
	Deleted   bool            `json:"deleted"`
}

type playgroundSyncPutRequest struct {
	Items []playgroundSyncItemRequest `json:"items"`
}

func playgroundSyncDisabled(c *gin.Context) bool {
	if common.ImagePlaygroundSyncEnabled() {
		return false
	}
	// 关闭时按「接口不存在」处理，客户端会静默降级为纯本地。
	c.JSON(http.StatusNotFound, gin.H{"success": false, "message": "image playground sync is disabled"})
	return true
}

// GetImagePlaygroundUserData 返回当前用户全部未删除的同步条目。
func GetImagePlaygroundUserData(c *gin.Context) {
	if playgroundSyncDisabled(c) {
		return
	}
	userId := c.GetInt("id")
	if userId <= 0 {
		common.ApiError(c, errors.New("未获取到有效用户"))
		return
	}
	items, err := model.GetPlaygroundSyncItems(userId)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	out := make([]gin.H, 0, len(items))
	for _, item := range items {
		out = append(out, gin.H{
			"kind":      item.Kind,
			"itemId":    item.ItemId,
			"payload":   item.Payload,
			"updatedAt": item.ClientUpdatedAt,
		})
	}
	common.ApiSuccess(c, gin.H{"items": out})
}

// PutImagePlaygroundUserData 按 (kind, itemId) 写入条目，冲突时以较新的
// updatedAt 为准（last-write-wins）。删除通过 deleted=true 传播。
func PutImagePlaygroundUserData(c *gin.Context) {
	if playgroundSyncDisabled(c) {
		return
	}
	userId := c.GetInt("id")
	if userId <= 0 {
		common.ApiError(c, errors.New("未获取到有效用户"))
		return
	}
	var req playgroundSyncPutRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiError(c, err)
		return
	}
	if len(req.Items) > playgroundSyncMaxItemsPerRequest {
		common.ApiError(c, errors.New("单次同步条目过多"))
		return
	}
	items := make([]model.PlaygroundSyncItem, 0, len(req.Items))
	for _, in := range req.Items {
		// 只接受已知类型，未知 kind 直接忽略，避免脏数据入库。
		if in.Kind != model.PlaygroundSyncKindFavorite && in.Kind != model.PlaygroundSyncKindTask {
			continue
		}
		if in.ItemId == "" {
			continue
		}
		items = append(items, model.PlaygroundSyncItem{
			Kind:      in.Kind,
			ItemId:    in.ItemId,
			Payload:   model.JSONValue(in.Payload),
			ClientUpdatedAt: in.UpdatedAt,
			Deleted:   in.Deleted,
		})
	}
	saved, err := model.UpsertPlaygroundSyncItems(userId, items)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	// 任务条数上限：超出按更新时间淘汰最旧的。清理失败不影响本次写入结果。
	if err := model.PrunePlaygroundSyncTasks(userId, model.PlaygroundSyncMaxTasksPerUser); err != nil {
		common.SysError(common.LogText("failed to prune playground sync tasks (userId=%d): %s", userId, err.Error()))
	}
	common.ApiSuccess(c, gin.H{"saved": saved})
}
