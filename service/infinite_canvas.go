package service

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
)

// 本文件把「内置创作服务（无限画布）」的管理员存储配置转发给它自己的后台接口。
//
// 为什么要转发而不是让管理员直接开画布的后台：内置模式下画布只认网关注入的签名
// 身份，它自己的登录入口被关闭；主站外壳又把 /canvas/admin/* 列为受限路径，管理员
// 从 UI 够不到那个页面。所以由主站代签身份、代为读写。

const (
	// infiniteCanvasAdminTimeout 限制单次管理接口调用的总时长。存储配置读写都是
	// 小请求，超时只说明创作服务不可达。
	infiniteCanvasAdminTimeout = 15 * time.Second

	// infiniteCanvasAdminResponseLimit 是允许读取的最大响应体，防止对端异常时
	// 无界占用内存。
	infiniteCanvasAdminResponseLimit = 4 << 20

	infiniteCanvasStorageMeasurePath = "/api/admin/storage/measure"
	infiniteCanvasAdminSettingsPath  = "/api/admin/settings"
)

// InfiniteCanvasOperator 是发起管理请求的真实管理员身份。画布会把身份头当作可信
// 网关断言使用，因此必须来自已通过 RootAuth 的会话，而不是合成身份：合成身份会让
// 画布建出一个与真实操作者无关的账号，审计也对不上人。
type InfiniteCanvasOperator struct {
	UserID   string
	Username string
}

// InfiniteCanvasStorageProvider 是画布侧 StorageProvider 的镜像。字段名与 JSON
// 标签必须与 infinite-canvas/model/setting.go 保持一致；容量与归属字段虽然由画布
// 自己维护，也必须原样回写，否则每次保存都会把容量统计结果清空。
type InfiniteCanvasStorageProvider struct {
	ID                string `json:"id"`
	Name              string `json:"name"`
	Type              string `json:"type"`
	Endpoint          string `json:"endpoint"`
	Region            string `json:"region"`
	Bucket            string `json:"bucket"`
	AccessKeyID       string `json:"accessKeyId"`
	SecretAccessKey   string `json:"secretAccessKey"`
	PublicBaseURL     string `json:"publicBaseUrl"`
	PathPrefix        string `json:"pathPrefix"`
	Username          string `json:"username"`
	Password          string `json:"password"`
	Weight            int    `json:"weight"`
	Enabled           bool   `json:"enabled"`
	OwnerUserID       string `json:"ownerUserId"`
	CapacityBytes     int64  `json:"capacityBytes"`
	CapacityCheckedAt string `json:"capacityCheckedAt"`
	CapacityExceeded  bool   `json:"capacityExceeded"`
}

// InfiniteCanvasStorageCapacityCheck 对应画布侧容量定时统计配置。
type InfiniteCanvasStorageCapacityCheck struct {
	Enabled *bool  `json:"enabled"`
	Cron    string `json:"cron"`
}

// InfiniteCanvasStorage 是画布侧 PrivateStorageSetting 的镜像。
type InfiniteCanvasStorage struct {
	Mode                    string                             `json:"mode"`
	AllowUserProvider       bool                               `json:"allowUserProvider"`
	AllowUserGlobalProvider bool                               `json:"allowUserGlobalProvider"`
	AutoSyncAllAssets       bool                               `json:"autoSyncAllAssets"`
	Providers               []InfiniteCanvasStorageProvider    `json:"providers"`
	RoundRobinCursor        int                                `json:"roundRobinCursor"`
	CapacityCheck           InfiniteCanvasStorageCapacityCheck `json:"capacityCheck"`
	CapacityLimitBytes      int64                              `json:"capacityLimitBytes"`
}

// InfiniteCanvasCapacity 是容量检测结果，字段与画布侧 StorageCapacityResult 对应。
type InfiniteCanvasCapacity struct {
	Bytes        int64  `json:"bytes"`
	LimitBytes   int64  `json:"limitBytes"`
	OverLimit    bool   `json:"overLimit"`
	CheckedAt    string `json:"checkedAt"`
	ProviderName string `json:"providerName"`
}

// infiniteCanvasSettings 只解码转发需要的字段：整份配置要原样回写，所以用
// map 保留 Public 与 Private 的其余部分，避免因镜像不全而丢字段。
type infiniteCanvasSettings struct {
	Public  map[string]any `json:"public"`
	Private map[string]any `json:"private"`
}

// canvasEnvelope 是画布接口的响应信封。
type canvasEnvelope struct {
	Code int             `json:"code"`
	Data json.RawMessage `json:"data"`
	Msg  string          `json:"msg"`
}

// infiniteCanvasAdminPath 把画布内的接口路径补成对外的完整路径。画布以 basePath
// 运行，管理接口都在 InfiniteCanvasPathPrefix 之下。
func infiniteCanvasAdminPath(path string) string {
	return common.InfiniteCanvasPathPrefix + path
}

// infiniteCanvasAdminRequest 构造一次带网关签名身份的管理员请求。
//
// 签名串是 wire contract，必须与画布侧 service/gateway.go 的
// gatewayIdentitySignature 完全一致：HMAC-SHA256(共享密钥, userId\nusername\nrole\nts)。
// username 必须百分号编码，因为画布侧会 QueryUnescape 后再用。
//
// 画布以 basePath 运行（见主站反代的路径处理），它的接口都在 InfiniteCanvasPathPrefix
// 之下，因此出站路径必须带上该前缀，否则会打到前端的 404 页面。
func infiniteCanvasAdminRequest(ctx context.Context, operator InfiniteCanvasOperator, method, path string, body []byte) (*http.Request, error) {
	upstream := strings.TrimRight(common.GetInfiniteCanvasUpstream(), "/")
	if upstream == "" {
		return nil, fmt.Errorf("创作服务尚未部署（未配置 %s）", common.InfiniteCanvasUpstreamEnv)
	}
	secret := common.GetInfiniteCanvasGatewaySecret()
	if secret == "" {
		return nil, fmt.Errorf("创作服务身份密钥未配置（未配置 %s）", common.InfiniteCanvasGatewaySecretEnv)
	}
	userID := strings.TrimSpace(operator.UserID)
	if userID == "" {
		return nil, fmt.Errorf("缺少创作服务操作者身份")
	}

	username := url.QueryEscape(operator.Username)
	role := "admin"
	timestamp := strconv.FormatInt(time.Now().Unix(), 10)

	var reader io.Reader
	if body != nil {
		reader = bytes.NewReader(body)
	}
	request, err := http.NewRequestWithContext(ctx, method, upstream+infiniteCanvasAdminPath(path), reader)
	if err != nil {
		return nil, err
	}
	if body != nil {
		request.Header.Set("Content-Type", "application/json")
	}
	request.Header.Set("X-Canvas-User-Id", userID)
	request.Header.Set("X-Canvas-Username", username)
	request.Header.Set("X-Canvas-Role", role)
	request.Header.Set("X-Canvas-Ts", timestamp)
	request.Header.Set("X-Canvas-Sign", common.SignInfiniteCanvasIdentity(secret, userID, username, role, timestamp))
	return request, nil
}

// infiniteCanvasCall 发出一次管理请求并把画布的信封转成 Go error。
func infiniteCanvasCall(ctx context.Context, operator InfiniteCanvasOperator, method, path string, body []byte) (json.RawMessage, error) {
	ctx, cancel := context.WithTimeout(ctx, infiniteCanvasAdminTimeout)
	defer cancel()

	request, err := infiniteCanvasAdminRequest(ctx, operator, method, path, body)
	if err != nil {
		return nil, err
	}
	client := GetHttpClient()
	if client == nil {
		client = &http.Client{Timeout: infiniteCanvasAdminTimeout}
	}
	response, err := client.Do(request)
	if err != nil {
		return nil, fmt.Errorf("无法连接创作服务：%w", err)
	}
	defer response.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(response.Body, infiniteCanvasAdminResponseLimit))
	if err != nil {
		return nil, fmt.Errorf("读取创作服务响应失败：%w", err)
	}
	var envelope canvasEnvelope
	if err := common.Unmarshal(raw, &envelope); err != nil {
		return nil, fmt.Errorf("创作服务响应格式异常（HTTP %d）", response.StatusCode)
	}
	if envelope.Code != 0 {
		message := strings.TrimSpace(envelope.Msg)
		if message == "" {
			message = fmt.Sprintf("创作服务返回错误（HTTP %d）", response.StatusCode)
		}
		return nil, fmt.Errorf("%s", message)
	}
	return envelope.Data, nil
}

// decodeInfiniteCanvasStorage 把 settings.private.storage 的原始值解码成存储配置。
func decodeInfiniteCanvasStorage(raw any) (InfiniteCanvasStorage, bool) {
	if raw == nil {
		return InfiniteCanvasStorage{}, false
	}
	encoded, err := common.Marshal(raw)
	if err != nil {
		return InfiniteCanvasStorage{}, false
	}
	var storage InfiniteCanvasStorage
	if err := common.Unmarshal(encoded, &storage); err != nil {
		return InfiniteCanvasStorage{}, false
	}
	return storage, true
}

// mergeInfiniteCanvasProviderCapacity 把画布已维护的容量统计与归属字段补回入参。
// 画布保存配置时按 provider 整体覆盖，入参不带这些字段就会清零，因此这里以 ID
// （缺失时退回名称+类型）为准从旧配置回填，避免每次保存都丢掉容量统计。
func mergeInfiniteCanvasProviderCapacity(next []InfiniteCanvasStorageProvider, previous []InfiniteCanvasStorageProvider) {
	if len(next) == 0 || len(previous) == 0 {
		return
	}
	for i := range next {
		old, ok := findInfiniteCanvasProvider(previous, next[i])
		if !ok {
			continue
		}
		if next[i].OwnerUserID == "" {
			next[i].OwnerUserID = old.OwnerUserID
		}
		if next[i].CapacityBytes == 0 {
			next[i].CapacityBytes = old.CapacityBytes
		}
		if next[i].CapacityCheckedAt == "" {
			next[i].CapacityCheckedAt = old.CapacityCheckedAt
		}
		if !next[i].CapacityExceeded {
			next[i].CapacityExceeded = old.CapacityExceeded
		}
	}
}

func findInfiniteCanvasProvider(providers []InfiniteCanvasStorageProvider, target InfiniteCanvasStorageProvider) (InfiniteCanvasStorageProvider, bool) {
	for _, provider := range providers {
		if target.ID != "" && provider.ID == target.ID {
			return provider, true
		}
		if provider.Type == target.Type && provider.Name == target.Name && provider.Endpoint == target.Endpoint {
			return provider, true
		}
	}
	return InfiniteCanvasStorageProvider{}, false
}

// FetchInfiniteCanvasStorage 读取画布当前的存储配置（含密钥），仅供服务端内部使用；
// 对外返回前必须剔除密钥。
func FetchInfiniteCanvasStorage(ctx context.Context, operator InfiniteCanvasOperator) (InfiniteCanvasStorage, error) {
	raw, err := infiniteCanvasCall(ctx, operator, http.MethodGet, infiniteCanvasAdminSettingsPath, nil)
	if err != nil {
		return InfiniteCanvasStorage{}, err
	}
	var settings infiniteCanvasSettings
	if err := common.Unmarshal(raw, &settings); err != nil {
		return InfiniteCanvasStorage{}, fmt.Errorf("解析创作服务配置失败：%w", err)
	}
	var storage InfiniteCanvasStorage
	if decoded, ok := decodeInfiniteCanvasStorage(settings.Private["storage"]); ok {
		storage = decoded
	}
	return storage, nil
}

// SaveInfiniteCanvasStorage 写入存储配置。
//
// 必须 read-modify-write：画布保存配置时是整行覆盖，只提交 storage 片段会把渠道
// 列表与公开渠道配置清空。这里先取回完整配置，只替换 private.storage，再整体写回；
// 画布侧的 keepPrivateStorageSecrets 会为留空的密钥字段回填已存值。
func SaveInfiniteCanvasStorage(ctx context.Context, operator InfiniteCanvasOperator, storage InfiniteCanvasStorage) error {
	raw, err := infiniteCanvasCall(ctx, operator, http.MethodGet, infiniteCanvasAdminSettingsPath, nil)
	if err != nil {
		return err
	}
	var settings infiniteCanvasSettings
	if err := common.Unmarshal(raw, &settings); err != nil {
		return fmt.Errorf("解析创作服务配置失败：%w", err)
	}
	private := settings.Private
	if private == nil {
		private = map[string]any{}
	}
	if existing, ok := decodeInfiniteCanvasStorage(private["storage"]); ok {
		mergeInfiniteCanvasProviderCapacity(storage.Providers, existing.Providers)
	}
	private["storage"] = storage
	settings.Private = private

	payload, err := common.Marshal(settings)
	if err != nil {
		return err
	}
	_, err = infiniteCanvasCall(ctx, operator, http.MethodPost, infiniteCanvasAdminSettingsPath, payload)
	return err
}

// MeasureInfiniteCanvasStorage 触发画布侧对该 provider 的容量统计。index 是
// provider 在存储配置里的下标。
func MeasureInfiniteCanvasStorage(ctx context.Context, operator InfiniteCanvasOperator, index int) (InfiniteCanvasCapacity, error) {
	payload, err := common.Marshal(map[string]any{"index": index})
	if err != nil {
		return InfiniteCanvasCapacity{}, err
	}
	raw, err := infiniteCanvasCall(ctx, operator, http.MethodPost, infiniteCanvasStorageMeasurePath, payload)
	if err != nil {
		return InfiniteCanvasCapacity{}, err
	}
	var capacity InfiniteCanvasCapacity
	if err := common.Unmarshal(raw, &capacity); err != nil {
		return InfiniteCanvasCapacity{}, fmt.Errorf("解析容量统计结果失败：%w", err)
	}
	return capacity, nil
}
