package setting

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/QuantumNous/new-api/common"
)

// 链动小铺仅提供固定商城入口；用户自行选购后手动粘贴兑换码，
// 不创建支付订单，也不处理支付回跳或自动兑换。
// LiandongAmountLinks 把钱包展示的充值额度映射到商城固定商品链接，
// 用户点击后直达商品页完成选购，充值仍依赖手动兑换。
var (
	LiandongEnabled     bool
	LiandongDisplayName = "链动小铺"
	LiandongShopURL     string
	LiandongAmountLinks string
)

const maxLiandongAmountLinks = 12

type LiandongAmountLink struct {
	Amount int64  `json:"amount"`
	URL    string `json:"url"`
}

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
	case "LiandongAmountLinks":
		_, err := parseLiandongAmountLinks(value)
		return err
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

// parseLiandongAmountLinks validates the raw option value: a JSON array of
// {amount, url} rows with positive unique amounts and shop-safe URLs.
func parseLiandongAmountLinks(value string) ([]LiandongAmountLink, error) {
	if value == "" {
		return nil, nil
	}
	var links []LiandongAmountLink
	if err := common.Unmarshal([]byte(value), &links); err != nil {
		return nil, errors.New("LiandongAmountLinks must be a JSON array of {amount, url} objects")
	}
	if len(links) > maxLiandongAmountLinks {
		return nil, fmt.Errorf("LiandongAmountLinks supports at most %d entries", maxLiandongAmountLinks)
	}
	seen := make(map[int64]struct{}, len(links))
	for i, link := range links {
		if link.Amount <= 0 {
			return nil, fmt.Errorf("LiandongAmountLinks[%d].amount must be greater than 0", i)
		}
		if _, dup := seen[link.Amount]; dup {
			return nil, fmt.Errorf("LiandongAmountLinks has duplicate amount %d", link.Amount)
		}
		seen[link.Amount] = struct{}{}
		if err := validateLiandongShopURL(link.URL); err != nil {
			return nil, fmt.Errorf("LiandongAmountLinks[%d].url is invalid", i)
		}
	}
	return links, nil
}

// GetLiandongAmountLinks fails closed: invalid stored configuration yields no
// tiles instead of a broken shop deep link.
func GetLiandongAmountLinks() []LiandongAmountLink {
	links, err := parseLiandongAmountLinks(LiandongAmountLinks)
	if err != nil {
		return nil
	}
	return links
}

// LiandongShopAPIInfo describes the shop's public catalog endpoint derived
// from its home URL. Only ld/ldxp-style shops are recognized.
type LiandongShopAPIInfo struct {
	APIBase string `json:"api_base"`
	Token   string `json:"token"`
}

// GetLiandongShopAPIInfo derives the catalog API origin and shop token from
// the configured shop URL (https://host/shop/<token>/<categoryKey?>).
func GetLiandongShopAPIInfo() *LiandongShopAPIInfo {
	shopURL := GetLiandongShopURL()
	if shopURL == "" {
		return nil
	}
	parsed, err := url.Parse(shopURL)
	if err != nil {
		return nil
	}
	segments := strings.Split(strings.Trim(parsed.Path, "/"), "/")
	// Shop home links look like /shop/<token>/<categoryKey?>; category links
	// keep the same shape. Some deployments omit the /shop prefix.
	token := ""
	for i, segment := range segments {
		if segment == "shop" && i+1 < len(segments) {
			token = segments[i+1]
			break
		}
	}
	if token == "" && len(segments) > 0 && segments[0] != "" {
		token = segments[0]
	}
	if token == "" {
		return nil
	}
	return &LiandongShopAPIInfo{
		APIBase: parsed.Scheme + "://" + parsed.Host,
		Token:   token,
	}
}

// balanceGoodName reports whether a shop good sells wallet balance credit.
// Names follow the operator's own convention, so the match stays broad.
func balanceGoodName(name string) bool {
	for _, keyword := range []string{"余额兑换", "余额充值", "余额购买"} {
		if strings.Contains(name, keyword) {
			return true
		}
	}
	return false
}

// LiandongBalanceGood is one shop good that maps to a wallet amount tile.
type LiandongBalanceGood struct {
	Amount int64  `json:"amount"`
	URL    string `json:"url"`
	Name   string `json:"name"`
	Price  string `json:"price"`
}

// FetchLiandongBalanceGoods pulls the shop's card catalog through its public
// API and returns the goods that sell wallet balance, one page at a time.
func FetchLiandongBalanceGoods(apiInfo *LiandongShopAPIInfo) ([]LiandongBalanceGood, error) {
	if apiInfo == nil || apiInfo.APIBase == "" || apiInfo.Token == "" {
		return nil, errors.New("shop URL does not point to a recognizable shop catalog")
	}
	client := &http.Client{Timeout: 20 * time.Second}
	var goods []LiandongBalanceGood
	for page := 1; page <= 20; page++ {
		payload, err := common.Marshal(map[string]any{
			"token":       apiInfo.Token,
			"keywords":    "",
			"category_id": "",
			"goods_type":  "card",
			"page":        page,
			"pageSize":    100,
		})
		if err != nil {
			return nil, err
		}
		req, err := http.NewRequest(http.MethodPost, apiInfo.APIBase+"/shopApi/Shop/goodsList", bytes.NewReader(payload))
		if err != nil {
			return nil, err
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("User-Agent", "new-api/1.0 (+liandong-sync)")
		resp, err := client.Do(req)
		if err != nil {
			return nil, fmt.Errorf("failed to reach shop catalog: %w", err)
		}
		var body struct {
			Code int    `json:"code"`
			Msg  string `json:"msg"`
			Data struct {
				Total int `json:"total"`
				List  []struct {
					Name  string `json:"name"`
					Price any    `json:"price"`
					Link  string `json:"link"`
				} `json:"list"`
			} `json:"data"`
		}
		err = common.DecodeJson(resp.Body, &body)
		_ = resp.Body.Close()
		if err != nil {
			return nil, fmt.Errorf("failed to decode shop catalog response: %w", err)
		}
		if body.Code != 1 {
			return nil, fmt.Errorf("shop catalog rejected the request: %s", body.Msg)
		}
		for _, item := range body.Data.List {
			if !balanceGoodName(item.Name) {
				continue
			}
			amount := int64(0)
			switch price := item.Price.(type) {
			case float64:
				amount = int64(price)
			case json.Number:
				parsed, err := strconv.ParseInt(price.String(), 10, 64)
				if err == nil {
					amount = parsed
				}
			case string:
				parsed, err := strconv.ParseInt(strings.TrimSpace(price), 10, 64)
				if err == nil {
					amount = parsed
				}
			}
			if amount <= 0 || item.Link == "" {
				continue
			}
			if validateLiandongShopURL(item.Link) != nil {
				continue
			}
			priceLabel := ""
			switch price := item.Price.(type) {
			case float64:
				priceLabel = strconv.FormatFloat(price, 'f', -1, 64)
			case json.Number:
				priceLabel = price.String()
			case string:
				priceLabel = strings.TrimSpace(price)
			}
			goods = append(goods, LiandongBalanceGood{
				Amount: amount,
				URL:    item.Link,
				Name:   item.Name,
				Price:  priceLabel,
			})
		}
		if len(body.Data.List) == 0 || page*100 >= body.Data.Total {
			break
		}
	}
	return goods, nil
}

// MergeLiandongAmountLinks upserts synced goods into the configured links by
// amount, keeping manual entries for amounts the shop does not sell.
func MergeLiandongAmountLinks(existing []LiandongAmountLink, goods []LiandongBalanceGood) ([]LiandongAmountLink, error) {
	merged := make([]LiandongAmountLink, 0, len(existing)+len(goods))
	used := make(map[int64]struct{}, len(existing)+len(goods))
	for _, link := range existing {
		used[link.Amount] = struct{}{}
		merged = append(merged, link)
	}
	for _, good := range goods {
		if _, dup := used[good.Amount]; dup {
			for i := range merged {
				if merged[i].Amount == good.Amount {
					merged[i].URL = good.URL
				}
			}
			continue
		}
		used[good.Amount] = struct{}{}
		merged = append(merged, LiandongAmountLink{Amount: good.Amount, URL: good.URL})
	}
	sort.Slice(merged, func(i, j int) bool { return merged[i].Amount < merged[j].Amount })
	if len(merged) > maxLiandongAmountLinks {
		return nil, fmt.Errorf("sync would produce %d amount links; the limit is %d", len(merged), maxLiandongAmountLinks)
	}
	return merged, nil
}

func GetLiandongDisplayName() string {
	name := strings.TrimSpace(LiandongDisplayName)
	if name == "" {
		return "链动小铺"
	}
	return name
}
