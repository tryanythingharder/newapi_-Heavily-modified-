package config

import (
	"crypto/rand"
	"encoding/base64"
	"os"
	"path/filepath"
	"strings"

	"github.com/caarlos0/env/v11"
	"github.com/joho/godotenv"
)

type Config struct {
	Port           string `env:"PORT" envDefault:"8080"`
	AdminUsername  string `env:"ADMIN_USERNAME" envDefault:"admin"`
	AdminPassword  string `env:"ADMIN_PASSWORD" envDefault:"infinite-canvas"`
	JWTSecret      string `env:"JWT_SECRET" envDefault:"infinite-canvas"`
	JWTExpireHours int    `env:"JWT_EXPIRE_HOURS" envDefault:"168"`
	StorageDriver  string `env:"STORAGE_DRIVER" envDefault:"sqlite"`
	DatabaseDSN    string `env:"DATABASE_DSN" envDefault:"data/infinite-canvas.db"`
	AILogDir       string `env:"AI_LOG_DIR" envDefault:"data/logs/ai-calls"`
	// BasePath 是应用被反向代理到的子路径（如 /canvas）。Next 的 basePath 只作用于
	// 路由与静态资源，这里仅用于拼出浏览器可直接访问的根路径绝对地址（文件内容 URL 等）。
	// 根路径部署时留空。
	BasePath string `env:"CANVAS_BASE_PATH" envDefault:""`
	// GatewayTrusted 允许接受受信网关（new-api）注入的签名身份头；置为 false 可硬关。
	// 实际生效还要求 GatewaySharedSecret 非空，否则视为未配置。
	GatewayTrusted bool `env:"GATEWAY_TRUSTED" envDefault:"true"`
	// GatewaySharedSecret 是与网关共享的 HMAC 密钥，用于校验注入的身份头。
	GatewaySharedSecret string `env:"GATEWAY_SHARED_SECRET" envDefault:""`
}

var Cfg Config

func Load() error {
	_ = godotenv.Load()
	if err := env.Parse(&Cfg); err != nil {
		return err
	}
	normalizeDockerSQLiteDSN("/app/data")
	Cfg.BasePath = normalizeBasePath(Cfg.BasePath)
	if strings.TrimSpace(Cfg.JWTSecret) == "" || Cfg.JWTSecret == "infinite-canvas" {
		secret, err := randomSecret()
		if err != nil {
			return err
		}
		Cfg.JWTSecret = secret
	}
	return nil
}

func normalizeDockerSQLiteDSN(appDataDir string) {
	driver := strings.ToLower(strings.TrimSpace(Cfg.StorageDriver))
	if driver != "" && driver != "sqlite" {
		return
	}
	dsn := strings.TrimSpace(Cfg.DatabaseDSN)
	if dsn == "" || dsn == ":memory:" || strings.HasPrefix(dsn, "file:") {
		return
	}
	pathPart, suffix := dsn, ""
	if index := strings.Index(dsn, "?"); index >= 0 {
		pathPart = dsn[:index]
		suffix = dsn[index:]
	}
	if filepath.IsAbs(pathPart) {
		return
	}
	slashPath := filepath.ToSlash(pathPart)
	if slashPath != "data" && !strings.HasPrefix(slashPath, "data/") {
		return
	}
	if _, err := os.Stat(appDataDir); err != nil {
		return
	}
	Cfg.DatabaseDSN = filepath.Join(filepath.Dir(appDataDir), filepath.FromSlash(slashPath)) + suffix
}

// normalizeBasePath 规范子路径：去掉首尾空白与尾部斜杠，非 / 开头时补上。
func normalizeBasePath(value string) string {
	trimmed := strings.TrimRight(strings.TrimSpace(value), "/")
	if trimmed == "" {
		return ""
	}
	if !strings.HasPrefix(trimmed, "/") {
		trimmed = "/" + trimmed
	}
	return trimmed
}

// BrowserPath 给根路径绝对地址加上部署子路径，供浏览器直接访问；相对地址或
// 未配置子路径时原样返回。
func BrowserPath(path string) string {
	if Cfg.BasePath == "" || !strings.HasPrefix(path, "/") {
		return path
	}
	return Cfg.BasePath + path
}

func randomSecret() (string, error) {
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}
