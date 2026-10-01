package setting

import (
	"errors"
	"net/url"
	"strings"
	"unicode"
)

// 链动小铺仅提供固定商城入口；用户自行选购后手动粘贴兑换码，
// 不映射充值金额、不创建支付订单，也不处理支付回跳或自动兑换。
var (
	LiandongEnabled     bool
	LiandongDisplayName = "链动小铺"
	LiandongShopURL     string
)

// ValidateLiandongOption validates both individual and bulk option writes before persistence.
// The persisted URL key is LiandongShopUrl; legacy destination rows are left untouched.
func ValidateLiandongOption(key, value string) error {
	switch key {
	case "LiandongEnabled":
		if value != "true" && value != "false" {
			return errors.New("LiandongEnabled must be true or false")
		}
	case "LiandongShopUrl":
		if value != "" {
			return validateLiandongShopURL(value)
		}
	case "LiandongProductLinks", "LiandongFallbackUrl":
		return errors.New("legacy Liandong destinations are read-only; configure LiandongShopUrl instead")
	}
	return nil
}

func validateLiandongShopURL(value string) error {
	// Do not trim: browsers normalize raw whitespace/backslashes differently from
	// net/url. Check escaped controls too, including queries and fragments.
	decoded, err := url.PathUnescape(value)
	if err != nil || strings.Contains(value, "\\") || strings.Contains(decoded, "\\") ||
		strings.IndexFunc(value, unicode.IsSpace) >= 0 || strings.IndexFunc(value, unicode.IsControl) >= 0 ||
		strings.IndexFunc(decoded, unicode.IsControl) >= 0 {
		return errors.New("LiandongShopUrl must not contain raw whitespace, backslashes, invalid escapes or control characters")
	}
	parsed, err := url.Parse(value)
	if err != nil || parsed.Opaque != "" || parsed.Hostname() == "" ||
		(parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.User != nil {
		return errors.New("LiandongShopUrl must be an absolute HTTP(S) URL without userinfo")
	}
	query, err := url.ParseQuery(parsed.RawQuery)
	if err != nil {
		return errors.New("LiandongShopUrl must contain a valid query string")
	}
	for key := range query {
		if strings.EqualFold(key, "payOrderId") {
			return errors.New("LiandongShopUrl must be a fixed shop URL, not a payOrderId checkout URL")
		}
	}
	return nil
}

// GetLiandongShopURL fails closed for invalid stored configuration and never
// infers a shop from legacy amount mappings or fallback checkout URLs.
func GetLiandongShopURL() string {
	if validateLiandongShopURL(LiandongShopURL) != nil {
		return ""
	}
	return LiandongShopURL
}

func GetLiandongDisplayName() string {
	name := strings.TrimSpace(LiandongDisplayName)
	if name == "" {
		return "链动小铺"
	}
	return name
}
