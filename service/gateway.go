package service

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/tigerowo/infinite-canvas/config"
	"github.com/tigerowo/infinite-canvas/model"
	"github.com/tigerowo/infinite-canvas/repository"
)

// 受信网关（new-api）注入的身份头。网关侧的签名实现见 new-api 的
// router/infinite-canvas.go，两边的字段顺序与 HMAC 算法必须一致。
const (
	gatewayHeaderUserID    = "X-Canvas-User-Id"
	gatewayHeaderUsername  = "X-Canvas-Username"
	gatewayHeaderRole      = "X-Canvas-Role"
	gatewayHeaderTimestamp = "X-Canvas-Ts"
	gatewayHeaderSignature = "X-Canvas-Sign"
	// 网关下发的渠道配置：画布应用应直连该地址，用该密钥调用。
	gatewayHeaderRelayURL = "X-Canvas-Relay-Url"
	gatewayHeaderRelayKey = "X-Canvas-Relay-Key"
	// 网关对密钥可用性的判定：ok / no-token。
	gatewayHeaderRelayState = "X-Canvas-Relay-State"
)

// GatewayChannelConfig 是网关下发的渠道配置。
type GatewayChannelConfig struct {
	BaseURL string
	APIKey  string
	// State 为 "ok" 表示网关找到了可用令牌；"no-token" 表示网关已接管但该用户
	// 名下没有可用令牌，此时应提示用户去站点创建，而不是回落到本地配置。
	State string
}

// CurrentGatewayChannelConfig 读取网关下发的渠道配置。仅在身份校验通过时返回，
// 否则返回零值——密钥不能给未认证的请求。
func CurrentGatewayChannelConfig(r *http.Request) GatewayChannelConfig {
	if _, ok := CurrentGatewayUser(r); !ok {
		return GatewayChannelConfig{}
	}
	return GatewayChannelConfig{
		BaseURL: strings.TrimSpace(r.Header.Get(gatewayHeaderRelayURL)),
		APIKey:  strings.TrimSpace(r.Header.Get(gatewayHeaderRelayKey)),
		State:   strings.TrimSpace(r.Header.Get(gatewayHeaderRelayState)),
	}
}

// gatewayIdentityMaxSkew 是身份头时间戳允许的偏差，超出即视为过期重放。
const gatewayIdentityMaxSkew = 5 * time.Minute

// GatewayIdentityEnabled 报告网关注入身份是否可用：需要显式信任且配置了共享密钥。
func GatewayIdentityEnabled() bool {
	return config.Cfg.GatewayTrusted && strings.TrimSpace(config.Cfg.GatewaySharedSecret) != ""
}

// CurrentGatewayUser 校验网关注入的签名身份头并返回对应的本地用户；首次出现的
// 网关用户会自动建号。未启用、头缺失、签名不匹配或时间戳过期时返回 false，
// 调用方据此退回本应用自己的登录态。
func CurrentGatewayUser(r *http.Request) (model.AuthUser, bool) {
	if !GatewayIdentityEnabled() {
		return model.AuthUser{}, false
	}
	userID := strings.TrimSpace(r.Header.Get(gatewayHeaderUserID))
	username := strings.TrimSpace(r.Header.Get(gatewayHeaderUsername))
	role := strings.TrimSpace(r.Header.Get(gatewayHeaderRole))
	timestamp := strings.TrimSpace(r.Header.Get(gatewayHeaderTimestamp))
	signature := strings.TrimSpace(r.Header.Get(gatewayHeaderSignature))
	if userID == "" || timestamp == "" || signature == "" {
		return model.AuthUser{}, false
	}
	seconds, err := strconv.ParseInt(timestamp, 10, 64)
	if err != nil || time.Since(time.Unix(seconds, 0)).Abs() > gatewayIdentityMaxSkew {
		return model.AuthUser{}, false
	}
	expected := gatewayIdentitySignature(userID, username, role, timestamp)
	if !hmac.Equal([]byte(expected), []byte(signature)) {
		return model.AuthUser{}, false
	}

	user, ok, err := repository.GetUserByGatewayID(userID)
	if err != nil {
		log.Printf("[gateway] 查询网关用户失败: %v", err)
		return model.AuthUser{}, false
	}
	if !ok {
		user, err = provisionGatewayUser(userID, username, role)
		if err != nil {
			log.Printf("[gateway] 自动创建网关用户失败: %v", err)
			return model.AuthUser{}, false
		}
	}
	if user.Status == model.UserStatusBan {
		return model.AuthUser{}, false
	}
	normalizeUserDefaults(&user)
	authUser := model.PublicUser(user)
	// 角色与显示名以网关为准：本地行只在首次建号时写过一次，之后网关侧改名或
	// 降权都不会同步过来。按注入值覆盖即可，无需写库。
	if name := decodeGatewayUsername(username, ""); name != "" {
		authUser.DisplayName = name
	}
	authUser.Role = gatewayUserRole(role)
	return authUser, true
}

// gatewayIdentitySignature 复算网关侧的 HMAC：按顺序用换行连接各字段。
func gatewayIdentitySignature(fields ...string) string {
	mac := hmac.New(sha256.New, []byte(config.Cfg.GatewaySharedSecret))
	mac.Write([]byte(strings.Join(fields, "\n")))
	return hex.EncodeToString(mac.Sum(nil))
}

// provisionGatewayUser 为首次出现的网关用户建一个本地账号。密码是随机值：该账号
// 只通过网关注入身份使用，不走本应用的用户名密码登录。
func provisionGatewayUser(gatewayUserID string, encodedUsername string, roleText string) (model.User, error) {
	displayName := decodeGatewayUsername(encodedUsername, "")
	username := displayName
	if username == "" {
		username = "newapi-" + gatewayUserID
	}
	// 用户名在本应用内唯一；被占用时退回带网关 ID 后缀的名字。
	if _, exists, err := repository.GetUserByUsername(username); err != nil {
		return model.User{}, err
	} else if exists {
		username = fmt.Sprintf("%s-%s", username, gatewayUserID)
	}
	hash, err := hashPassword(uuid.NewString())
	if err != nil {
		return model.User{}, err
	}
	return repository.SaveUser(model.User{
		ID:            newID("user"),
		Username:      username,
		Password:      hash,
		DisplayName:   displayName,
		Role:          gatewayUserRole(roleText),
		AffCode:       newAffCode(),
		Status:        model.UserStatusActive,
		GatewayUserID: gatewayUserID,
		CreatedAt:     now(),
		UpdatedAt:     now(),
	})
}

// decodeGatewayUsername 还原网关侧做过百分号编码的用户名。
func decodeGatewayUsername(encoded string, fallback string) string {
	if decoded, err := url.QueryUnescape(encoded); err == nil && strings.TrimSpace(decoded) != "" {
		return decoded
	}
	if fallback != "" {
		return "newapi-" + fallback
	}
	return ""
}

// gatewayUserRole 把网关给出的语义角色映射为本地角色。
func gatewayUserRole(roleText string) model.UserRole {
	if strings.EqualFold(roleText, "admin") {
		return model.UserRoleAdmin
	}
	return model.UserRoleUser
}
