package controller

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

// 本文件把「创作服务（无限画布）对象存储」配置暴露到主站管理员后台。
//
// 背景：画布在嵌入模式下只认网关注入的签名身份，它自己的后台登录被关闭，而主站外壳
// 又把 /canvas/admin/* 列为受限路径。管理员因此无法从 UI 配置对象存储，导致所有带参考
// 素材的视频生成都失败。这里由主站代签身份、代为读写画布的存储配置。
//
// 密钥处理：GET 一律剔除 secretAccessKey / password；PUT 时前端留空即表示"不修改"，
// 由画布侧的 keepPrivateStorageSecrets 回填已存值。

const (
	infiniteCanvasProviderTypeS3     = "s3"
	infiniteCanvasProviderTypeWebDAV = "webdav"

	// infiniteCanvasMaxProviders 限制单次可保存的存储提供商数量。
	infiniteCanvasMaxProviders = 10
)

// infiniteCanvasStorageResponse 是返回给前端的存储配置（密钥已剔除）。
type infiniteCanvasStorageResponse struct {
	Available bool                          `json:"available"`
	Storage   service.InfiniteCanvasStorage `json:"storage"`
}

// infiniteCanvasStorageRequest 是前端提交的存储配置。
type infiniteCanvasStorageRequest struct {
	Storage service.InfiniteCanvasStorage `json:"storage"`
}

// infiniteCanvasOperator 取当前请求已通过 RootAuth 的真实管理员身份。
func infiniteCanvasOperator(c *gin.Context) service.InfiniteCanvasOperator {
	return service.InfiniteCanvasOperator{
		UserID:   fmt.Sprintf("%d", c.GetInt("id")),
		Username: c.GetString("username"),
	}
}

// GetInfiniteCanvasStorage 返回创作服务的对象存储配置。
func GetInfiniteCanvasStorage(c *gin.Context) {
	available := common.InfiniteCanvasEnabled()
	response := infiniteCanvasStorageResponse{Available: available}
	if !available {
		common.ApiSuccess(c, response)
		return
	}
	storage, err := service.FetchInfiniteCanvasStorage(c.Request.Context(), infiniteCanvasOperator(c))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	response.Storage = redactInfiniteCanvasStorage(storage)
	common.ApiSuccess(c, response)
}

// PutInfiniteCanvasStorage 写入创作服务的对象存储配置。
func PutInfiniteCanvasStorage(c *gin.Context) {
	if !common.InfiniteCanvasEnabled() {
		common.ApiErrorMsg(c, "创作服务尚未部署")
		return
	}
	var request infiniteCanvasStorageRequest
	if err := common.DecodeJson(c.Request.Body, &request); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid parameters"))
		return
	}
	if err := validateInfiniteCanvasStorage(request.Storage); err != nil {
		common.ApiErrorMsg(c, err.Error())
		return
	}
	ctx := c.Request.Context()
	operator := infiniteCanvasOperator(c)
	if err := service.SaveInfiniteCanvasStorage(ctx, operator, request.Storage); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "infinite_canvas.storage.update", map[string]any{
		"providers": len(request.Storage.Providers),
	})
	// 保存成功后回读，前端据此确认落库状态（密钥仍被剔除）。回读失败不影响写入
	// 结果，退回本次提交的内容，避免管理员误以为保存失败而重复提交。
	storage, err := service.FetchInfiniteCanvasStorage(ctx, operator)
	if err != nil {
		common.ApiSuccess(c, redactInfiniteCanvasStorage(request.Storage))
		return
	}
	common.ApiSuccess(c, redactInfiniteCanvasStorage(storage))
}

// MeasureInfiniteCanvasStorage 触发创作服务对指定存储配置做容量统计。
func MeasureInfiniteCanvasStorage(c *gin.Context) {
	if !common.InfiniteCanvasEnabled() {
		common.ApiErrorMsg(c, "创作服务尚未部署")
		return
	}
	var request struct {
		Index int `json:"index"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid parameters"))
		return
	}
	if request.Index < 0 {
		common.ApiErrorMsg(c, "存储配置下标不合法")
		return
	}
	capacity, err := service.MeasureInfiniteCanvasStorage(c.Request.Context(), infiniteCanvasOperator(c), request.Index)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, capacity)
}

// validateInfiniteCanvasStorage 在转发前做一次服务端校验。画布侧也会校验，但部分
// 场景允许保存不完整的 provider（例如尚未填密钥的新条目），因此这里只拦明显非法的
// 输入，保证错误尽早返回给管理员。
func validateInfiniteCanvasStorage(storage service.InfiniteCanvasStorage) error {
	if len(storage.Providers) > infiniteCanvasMaxProviders {
		return fmt.Errorf("存储配置最多支持 %d 个提供商", infiniteCanvasMaxProviders)
	}
	if storage.CapacityLimitBytes < 0 {
		return fmt.Errorf("容量上限不能为负数")
	}
	enabledType := ""
	for i := range storage.Providers {
		provider := storage.Providers[i]
		providerType := strings.ToLower(strings.TrimSpace(provider.Type))
		if providerType == "" {
			providerType = infiniteCanvasProviderTypeS3
		}
		if providerType != infiniteCanvasProviderTypeS3 && providerType != infiniteCanvasProviderTypeWebDAV {
			return fmt.Errorf("第 %d 个存储提供商的类型不支持", i+1)
		}
		// 只有启用的提供商才要求地址完整：未启用的条目可能尚未填完，而画布侧
		// 也只在启用时校验其完整性，这里不能拦得比它更严。
		if !provider.Enabled {
			continue
		}
		if strings.TrimSpace(provider.Endpoint) == "" {
			return fmt.Errorf("第 %d 个存储提供商缺少地址", i+1)
		}
		if enabledType == "" {
			enabledType = providerType
			continue
		}
		if enabledType != providerType {
			return fmt.Errorf("S3/R2 与 WebDAV 不能同时启用")
		}
	}
	return nil
}

// redactInfiniteCanvasStorage 返回配置副本并清空全部密钥字段。
func redactInfiniteCanvasStorage(storage service.InfiniteCanvasStorage) service.InfiniteCanvasStorage {
	redacted := storage
	if len(storage.Providers) > 0 {
		redacted.Providers = make([]service.InfiniteCanvasStorageProvider, len(storage.Providers))
		copy(redacted.Providers, storage.Providers)
		for i := range redacted.Providers {
			redacted.Providers[i].SecretAccessKey = ""
			redacted.Providers[i].Password = ""
		}
	}
	return redacted
}
