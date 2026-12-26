package controller

import (
	"bytes"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"maps"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"

	"github.com/Calcium-Ion/go-epay/epay"
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func confirmPaymentComplianceForTest(t *testing.T) {
	t.Helper()
	paymentSetting := operation_setting.GetPaymentSetting()
	originalConfirmed := paymentSetting.ComplianceConfirmed
	originalTermsVersion := paymentSetting.ComplianceTermsVersion
	t.Cleanup(func() {
		paymentSetting.ComplianceConfirmed = originalConfirmed
		paymentSetting.ComplianceTermsVersion = originalTermsVersion
	})
	paymentSetting.ComplianceConfirmed = true
	paymentSetting.ComplianceTermsVersion = operation_setting.CurrentComplianceTermsVersion
}

func TestStripeWebhookEnabledRequiresTopUpAndWebhookConfig(t *testing.T) {
	confirmPaymentComplianceForTest(t)
	originalAPISecret := setting.StripeApiSecret
	originalWebhookSecret := setting.StripeWebhookSecret
	originalPriceID := setting.StripePriceId
	t.Cleanup(func() {
		setting.StripeApiSecret = originalAPISecret
		setting.StripeWebhookSecret = originalWebhookSecret
		setting.StripePriceId = originalPriceID
	})

	setting.StripeWebhookSecret = ""
	setting.StripeApiSecret = "sk_test_123"
	setting.StripePriceId = "price_123"
	require.False(t, isStripeWebhookEnabled())

	setting.StripeWebhookSecret = "whsec_test"
	require.True(t, isStripeWebhookEnabled())

	setting.StripePriceId = ""
	require.False(t, isStripeWebhookEnabled())
}

func TestCreemWebhookEnabledRequiresTopUpAndWebhookConfig(t *testing.T) {
	confirmPaymentComplianceForTest(t)
	originalAPIKey := setting.CreemApiKey
	originalProducts := setting.CreemProducts
	originalWebhookSecret := setting.CreemWebhookSecret
	t.Cleanup(func() {
		setting.CreemApiKey = originalAPIKey
		setting.CreemProducts = originalProducts
		setting.CreemWebhookSecret = originalWebhookSecret
	})

	setting.CreemWebhookSecret = ""
	setting.CreemApiKey = "creem_api_key"
	setting.CreemProducts = `[{"productId":"prod_123"}]`
	require.False(t, isCreemWebhookEnabled())

	setting.CreemWebhookSecret = "creem_secret"
	require.True(t, isCreemWebhookEnabled())

	setting.CreemProducts = "[]"
	require.False(t, isCreemWebhookEnabled())
}

func TestWaffoWebhookEnabledRequiresTopUpAndWebhookConfig(t *testing.T) {
	confirmPaymentComplianceForTest(t)
	originalEnabled := setting.WaffoEnabled
	originalSandbox := setting.WaffoSandbox
	originalAPIKey := setting.WaffoApiKey
	originalPrivateKey := setting.WaffoPrivateKey
	originalPublicCert := setting.WaffoPublicCert
	originalSandboxAPIKey := setting.WaffoSandboxApiKey
	originalSandboxPrivateKey := setting.WaffoSandboxPrivateKey
	originalSandboxPublicCert := setting.WaffoSandboxPublicCert
	t.Cleanup(func() {
		setting.WaffoEnabled = originalEnabled
		setting.WaffoSandbox = originalSandbox
		setting.WaffoApiKey = originalAPIKey
		setting.WaffoPrivateKey = originalPrivateKey
		setting.WaffoPublicCert = originalPublicCert
		setting.WaffoSandboxApiKey = originalSandboxAPIKey
		setting.WaffoSandboxPrivateKey = originalSandboxPrivateKey
		setting.WaffoSandboxPublicCert = originalSandboxPublicCert
	})

	setting.WaffoEnabled = true
	setting.WaffoSandbox = false
	setting.WaffoApiKey = ""
	setting.WaffoPrivateKey = "private"
	setting.WaffoPublicCert = "public"
	require.False(t, isWaffoWebhookEnabled())

	setting.WaffoApiKey = "api"
	require.True(t, isWaffoWebhookEnabled())

	setting.WaffoEnabled = false
	require.False(t, isWaffoWebhookEnabled())

	setting.WaffoEnabled = true
	setting.WaffoSandbox = true
	setting.WaffoSandboxApiKey = ""
	setting.WaffoSandboxPrivateKey = "sandbox_private"
	setting.WaffoSandboxPublicCert = "sandbox_public"
	require.False(t, isWaffoWebhookEnabled())

	setting.WaffoSandboxApiKey = "sandbox_api"
	require.True(t, isWaffoWebhookEnabled())
}

func TestWaffoPancakeWebhookEnabledRequiresTopUpAndWebhookConfig(t *testing.T) {
	confirmPaymentComplianceForTest(t)
	originalMerchantID := setting.WaffoPancakeMerchantID
	originalPrivateKey := setting.WaffoPancakePrivateKey
	originalProductID := setting.WaffoPancakeProductID
	t.Cleanup(func() {
		setting.WaffoPancakeMerchantID = originalMerchantID
		setting.WaffoPancakePrivateKey = originalPrivateKey
		setting.WaffoPancakeProductID = originalProductID
	})

	// Presence of all three credentials enables the gateway. Webhook public
	// keys are bundled in the SDK and there is no separate Enabled toggle —
	// clear any of the three fields to disable.
	setting.WaffoPancakeMerchantID = ""
	setting.WaffoPancakePrivateKey = "private"
	setting.WaffoPancakeProductID = "product"
	require.False(t, isWaffoPancakeWebhookEnabled())

	setting.WaffoPancakeMerchantID = "merchant"
	require.True(t, isWaffoPancakeWebhookEnabled())

	setting.WaffoPancakeProductID = ""
	require.False(t, isWaffoPancakeWebhookEnabled())

	setting.WaffoPancakeProductID = "product"
	setting.WaffoPancakePrivateKey = ""
	require.False(t, isWaffoPancakeWebhookEnabled())
}

func TestEpayWebhookEnabledRequiresTopUpAndWebhookConfig(t *testing.T) {
	confirmPaymentComplianceForTest(t)
	originalPayAddress := operation_setting.PayAddress
	originalEpayID := operation_setting.EpayId
	originalEpayKey := operation_setting.EpayKey
	paymentSetting := operation_setting.GetPaymentSetting()
	originalSignType := paymentSetting.EpaySignType
	originalMerchantPrivateKey := paymentSetting.EpayMerchantPrivateKey
	originalPlatformPublicKey := paymentSetting.EpayPlatformPublicKey
	originalPayMethods := operation_setting.PayMethods
	t.Cleanup(func() {
		operation_setting.PayAddress = originalPayAddress
		operation_setting.EpayId = originalEpayID
		operation_setting.EpayKey = originalEpayKey
		paymentSetting.EpaySignType = originalSignType
		paymentSetting.EpayMerchantPrivateKey = originalMerchantPrivateKey
		paymentSetting.EpayPlatformPublicKey = originalPlatformPublicKey
		operation_setting.PayMethods = originalPayMethods
	})

	operation_setting.PayAddress = "https://pay.example.com"
	operation_setting.EpayId = "epay_id"
	operation_setting.EpayKey = ""
	paymentSetting.EpaySignType = operation_setting.EpaySignTypeMD5
	operation_setting.PayMethods = []map[string]string{{"type": "alipay"}}
	require.False(t, isEpayWebhookEnabled())

	operation_setting.EpayKey = "epay_key"
	require.True(t, isEpayWebhookEnabled())

	operation_setting.PayMethods = nil
	require.False(t, isEpayWebhookEnabled())

	// RSA needs both keys, and the MD5 key no longer counts.
	operation_setting.PayMethods = []map[string]string{{"type": "alipay"}}
	paymentSetting.EpaySignType = operation_setting.EpaySignTypeRSA
	paymentSetting.EpayMerchantPrivateKey = "merchant_private_key"
	paymentSetting.EpayPlatformPublicKey = ""
	require.False(t, isEpayWebhookEnabled())

	paymentSetting.EpayPlatformPublicKey = "platform_public_key"
	operation_setting.EpayKey = ""
	require.True(t, isEpayWebhookEnabled())
}

func configureLiandongForTest(t *testing.T) {
	t.Helper()
	confirmPaymentComplianceForTest(t)
	previousEnabled := setting.LiandongEnabled
	previousName, previousURL := setting.LiandongDisplayName, setting.LiandongShopURL
	t.Cleanup(func() {
		setting.LiandongEnabled = previousEnabled
		setting.LiandongDisplayName, setting.LiandongShopURL = previousName, previousURL
	})
	setting.LiandongEnabled = true
	setting.LiandongDisplayName = "链动入口"
	setting.LiandongShopURL = "https://shop.example.com/catalog?shopId=7#cards"
}

func TestLiandongOptionsRejectBeforePersistence(t *testing.T) {
	configureLiandongForTest(t)
	previousDB, previousOptions := model.DB, common.OptionMap
	model.DB = nil // Invalid single/bulk writes must fail before any database access.
	common.OptionMap = map[string]string{
		"LiandongEnabled": "true", "LiandongDisplayName": setting.LiandongDisplayName, "LiandongShopUrl": setting.LiandongShopURL,
	}
	before := maps.Clone(common.OptionMap)
	t.Cleanup(func() { model.DB, common.OptionMap = previousDB, previousOptions })

	for _, tc := range []struct{ name, key, value string }{
		{"invalid bool", "LiandongEnabled", "yes"},
		{"retired mapping is read-only", "LiandongProductLinks", `[{"amount":10,"url":"https://legacy.example.com/product"}]`},
		{"retired fallback is read-only", "LiandongFallbackUrl", "https://legacy.example.com/checkout?payOrderId=old"},
		{"relative", "LiandongShopUrl", "/shop"},
		{"protocol relative", "LiandongShopUrl", "//shop.example.com"},
		{"opaque", "LiandongShopUrl", "https:shop.example.com"},
		{"empty host", "LiandongShopUrl", "https:///shop"},
		{"userinfo", "LiandongShopUrl", "https://user:pass@shop.example.com"},
		{"empty userinfo", "LiandongShopUrl", "https://@shop.example.com"},
		{"script scheme", "LiandongShopUrl", "javascript:alert(1)"},
		{"data scheme", "LiandongShopUrl", "data:text/html,test"},
		{"blank whitespace", "LiandongShopUrl", " "},
		{"leading whitespace", "LiandongShopUrl", " https://shop.example.com"},
		{"trailing whitespace", "LiandongShopUrl", "https://shop.example.com "},
		{"raw whitespace", "LiandongShopUrl", "https://shop.example.com/a b"},
		{"unicode whitespace", "LiandongShopUrl", "https://shop.example.com/\u00a0"},
		{"trailing newline", "LiandongShopUrl", "https://shop.example.com/\n"},
		{"raw control", "LiandongShopUrl", "https://shop.example.com/\u0085"},
		{"encoded control", "LiandongShopUrl", "https://shop.example.com/?x=%0d%0a"},
		{"fragment control", "LiandongShopUrl", "https://shop.example.com/#%00"},
		{"backslash", "LiandongShopUrl", `https://shop.example.com/\evil`},
		{"encoded backslash", "LiandongShopUrl", "https://shop.example.com/%5cevil"},
		{"bad path escape", "LiandongShopUrl", "https://shop.example.com/%zz"},
		{"bad query escape", "LiandongShopUrl", "https://shop.example.com/?x=%zz"},
		{"bad fragment escape", "LiandongShopUrl", "https://shop.example.com/#%zz"},
		{"checkout URL", "LiandongShopUrl", "https://shop.example.com/?payOrderId=123"},
		{"mixed-case checkout key", "LiandongShopUrl", "https://shop.example.com/?PaYoRdErId=123"},
		{"escaped checkout key", "LiandongShopUrl", "https://shop.example.com/?p%61yOrderId=123"},
		{"empty checkout value", "LiandongShopUrl", "https://shop.example.com/?payorderid"},
		{"duplicate checkout key", "LiandongShopUrl", "https://shop.example.com/?shop=1&PAYORDERID=&PAYORDERID=123"},
		{"malformed query cannot hide checkout", "LiandongShopUrl", "https://shop.example.com/?shop=1;payOrderId=123"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var response struct {
				Success bool
				Message string
			}
			modelManagementRequest(t, UpdateOption, http.MethodPut, "/api/option/", OptionUpdateRequest{Key: tc.key, Value: tc.value}, &response)
			assert.False(t, response.Success)
			assert.NotEmpty(t, response.Message)
			bulk := map[string]string{"LiandongEnabled": "false", "LiandongDisplayName": "changed"}
			bulk[tc.key] = tc.value
			require.Error(t, model.UpdateOptionsBulk(bulk), "validate the entire batch before writes")
			assert.Equal(t, before, common.OptionMap)
			assert.True(t, setting.LiandongEnabled)
			assert.Equal(t, before["LiandongDisplayName"], setting.LiandongDisplayName)
			assert.Equal(t, before["LiandongShopUrl"], setting.LiandongShopURL)
		})
	}
	setting.LiandongEnabled = false
	require.Error(t, model.UpdateOption("LiandongShopUrl", "https://shop.example.com/?payOrderId=123"), "disabled shops still validate supplied URLs")
	for _, value := range []string{
		"", "https://shop.example.com", "http://shop.example.com/a?x=1#cards",
		"https://other-provider.example.org/shop?name=card%20shop&notice=payOrderId",
		"http://127.0.0.1:8080/shop", "https://[::1]:8443/shop", "https://shop.example.com/?payOrderIdLabel=help",
	} {
		require.NoError(t, setting.ValidateLiandongOption("LiandongShopUrl", value), value)
	}
	for _, value := range []string{"true", "false"} {
		require.NoError(t, setting.ValidateLiandongOption("LiandongEnabled", value))
	}
	require.NoError(t, setting.ValidateLiandongOption("LiandongDisplayName", ""))
	for _, value := range []string{
		"", "[]",
		`[{"amount":1,"url":"https://shop.example.com/p/1"}]`,
		`[{"amount":10,"url":"https://shop.example.com/p/10"},{"amount":2,"url":"https://other.example.org/cat"}]`,
	} {
		require.NoError(t, setting.ValidateLiandongOption("LiandongAmountLinks", value), value)
	}
	for _, tc := range []struct{ name, value string }{
		{"not json", "nope"},
		{"not an array", `{"amount":1}`},
		{"row not an object", `["x"]`},
		{"zero amount", `[{"amount":0,"url":"https://shop.example.com"}]`},
		{"negative amount", `[{"amount":-5,"url":"https://shop.example.com"}]`},
		{"fractional amount", `[{"amount":1.5,"url":"https://shop.example.com"}]`},
		{"missing url", `[{"amount":10}]`},
		{"duplicate amount", `[{"amount":10,"url":"https://shop.example.com/a"},{"amount":10,"url":"https://shop.example.com/b"}]`},
		{"checkout row url", `[{"amount":10,"url":"https://shop.example.com/?payOrderId=1"}]`},
		{"relative row url", `[{"amount":10,"url":"/product"}]`},
		{"too many rows", `[{"amount":1,"url":"https://s.example/1"},{"amount":2,"url":"https://s.example/2"},{"amount":3,"url":"https://s.example/3"},{"amount":4,"url":"https://s.example/4"},{"amount":5,"url":"https://s.example/5"},{"amount":6,"url":"https://s.example/6"},{"amount":7,"url":"https://s.example/7"},{"amount":8,"url":"https://s.example/8"},{"amount":9,"url":"https://s.example/9"},{"amount":10,"url":"https://s.example/10"},{"amount":11,"url":"https://s.example/11"},{"amount":12,"url":"https://s.example/12"},{"amount":13,"url":"https://s.example/13"}]`},
	} {
		t.Run("amount links "+tc.name, func(t *testing.T) {
			require.Error(t, setting.ValidateLiandongOption("LiandongAmountLinks", tc.value), tc.value)
			require.Error(t, model.UpdateOptionsBulk(map[string]string{"LiandongAmountLinks": tc.value}))
			assert.Equal(t, before, common.OptionMap)
		})
	}
}

type liandongTopUpInfoResponse struct {
	Success bool
	Data    struct {
		Enabled        bool                         `json:"enable_liandong_shop"`
		ShopURL        string                       `json:"liandong_shop_url"`
		DisplayName    string                       `json:"liandong_display_name"`
		AmountLinks    []setting.LiandongAmountLink `json:"liandong_amount_links"`
		Epay           bool                         `json:"enable_online_topup"`
		Stripe         bool                         `json:"enable_stripe_topup"`
		Creem          bool                         `json:"enable_creem_topup"`
		Waffo          bool                         `json:"enable_waffo_topup"`
		Pancake        bool                         `json:"enable_waffo_pancake_topup"`
		Redemption     bool                         `json:"enable_redemption"`
		Methods        []map[string]string          `json:"pay_methods"`
		Amounts        []int                        `json:"amount_options"`
		LegacyEnabled  *bool                        `json:"enable_liandong_topup"`
		LegacyLinks    []any                        `json:"liandong_links"`
		LegacyFallback *string                      `json:"liandong_fallback_url"`
	}
}

func TestLiandongTopUpInfo(t *testing.T) {
	configureLiandongForTest(t)
	paymentSetting := operation_setting.GetPaymentSetting()
	previousPayment := *paymentSetting
	previousMethods, previousOptions := operation_setting.PayMethods, common.OptionMap
	previousMin := operation_setting.MinTopUp
	previousWaffo, previousSandbox := setting.WaffoEnabled, setting.WaffoSandbox
	previousStrings := map[*string]string{}
	for pointer, value := range map[*string]string{
		&operation_setting.PayAddress: "", &operation_setting.EpayId: "epay-id", &operation_setting.EpayKey: "epay-key",
		&setting.StripeApiSecret: "", &setting.StripeWebhookSecret: "stripe-webhook", &setting.StripePriceId: "stripe-price",
		&setting.CreemApiKey: "", &setting.CreemProducts: `[{"productId":"creem-product"}]`,
		&setting.WaffoApiKey: "waffo-key", &setting.WaffoPrivateKey: "waffo-private", &setting.WaffoPublicCert: "waffo-cert",
		&setting.WaffoPancakeMerchantID: "", &setting.WaffoPancakePrivateKey: "pancake-private", &setting.WaffoPancakeProductID: "pancake-product",
	} {
		previousStrings[pointer] = *pointer
		*pointer = value
	}
	t.Cleanup(func() {
		*paymentSetting = previousPayment
		operation_setting.PayMethods, common.OptionMap = previousMethods, previousOptions
		operation_setting.MinTopUp = previousMin
		setting.WaffoEnabled, setting.WaffoSandbox = previousWaffo, previousSandbox
		for pointer, value := range previousStrings {
			*pointer = value
		}
	})
	operation_setting.MinTopUp = 1000000 // The shop has no relationship to gateway minimums.
	paymentSetting.AmountDiscount = map[int]float64{42: 0.5}
	setting.WaffoSandbox = false
	validURL := setting.LiandongShopURL
	for _, tc := range []struct {
		name                        string
		confirmed, enabled, epay    bool
		gateways, staleTerms        bool
		shopURL, displayName        string
		amountLinks                 string
		wantLinks                   []setting.LiandongAmountLink
		legacyLinks, legacyFallback string
		amounts                     []int
		methods, wantMethods        []string
		wantEnabled, wantEpay       bool
	}{
		{name: "shop without methods or amount presets", confirmed: true, enabled: true, shopURL: validURL, wantEnabled: true, wantLinks: []setting.LiandongAmountLink{}},
		{name: "amount tiles follow the shop", confirmed: true, enabled: true, shopURL: validURL, amountLinks: `[{"amount":10,"url":"https://shop.example.com/p/10"},{"amount":2,"url":"https://shop.example.com/p/2"}]`, wantEnabled: true, wantLinks: []setting.LiandongAmountLink{{Amount: 10, URL: "https://shop.example.com/p/10"}, {Amount: 2, URL: "https://shop.example.com/p/2"}}},
		{name: "invalid stored tiles yield no tiles", confirmed: true, enabled: true, shopURL: validURL, amountLinks: `[{"amount":0,"url":"https://shop.example.com"}]`, wantEnabled: true, wantLinks: []setting.LiandongAmountLink{}},
		{name: "tiles without a shop never leak", confirmed: true, enabled: true, amountLinks: `[{"amount":10,"url":"https://shop.example.com/p/10"}]`, wantLinks: []setting.LiandongAmountLink{}},
		{name: "unrelated amount presets", confirmed: true, enabled: true, shopURL: validURL, amounts: []int{7, 42, 99}, wantEnabled: true},
		{name: "stale methods filtered", confirmed: true, enabled: true, epay: true, shopURL: validURL, methods: []string{"alipay", "liandong", "liandong"}, wantMethods: []string{"alipay"}, wantEnabled: true, wantEpay: true},
		{name: "liandong is not an epay method", confirmed: true, enabled: true, epay: true, shopURL: validURL, methods: []string{"liandong"}, wantEnabled: true},
		{name: "disabled", confirmed: true, epay: true, shopURL: validURL, methods: []string{"alipay", "liandong"}, wantMethods: []string{"alipay"}, wantEpay: true},
		{name: "unconfirmed", enabled: true, epay: true, gateways: true, shopURL: validURL, methods: []string{"alipay", "liandong", "stripe", "creem", "waffo", "waffo_pancake"}},
		{name: "stale compliance terms", confirmed: true, enabled: true, staleTerms: true, shopURL: validURL},
		{name: "missing shop URL", confirmed: true, enabled: true},
		{name: "legacy only never becomes shop", confirmed: true, enabled: true, legacyLinks: `[{"amount":10,"url":"https://legacy.example.com/product"}]`, legacyFallback: "https://legacy.example.com/?payOrderId=old"},
		{name: "legacy fallback without mapping never becomes shop", confirmed: true, enabled: true, legacyLinks: "[]", legacyFallback: "https://legacy.example.com/shop"},
		{name: "invalid legacy rows do not disable new shop", confirmed: true, enabled: true, shopURL: validURL, legacyLinks: "{", legacyFallback: "javascript:alert(1)", wantEnabled: true},
		{name: "invalid shop", confirmed: true, enabled: true, shopURL: "javascript:alert(1)"},
		{name: "order-specific shop", confirmed: true, enabled: true, shopURL: "https://shop.example.com/?PAYORDERID=old"},
		{name: "encoded order-specific shop", confirmed: true, enabled: true, shopURL: "https://shop.example.com/?pay%4FrderId=old"},
		{name: "empty userinfo shop", confirmed: true, enabled: true, shopURL: "https://@shop.example.com"},
		{name: "missing authority shop", confirmed: true, enabled: true, shopURL: "https:///shop"},
		{name: "trailing control shop", confirmed: true, enabled: true, shopURL: "https://shop.example.com/\n"},
		{name: "mixed available gateways", confirmed: true, enabled: true, epay: true, gateways: true, shopURL: validURL, methods: []string{"alipay", "liandong", "stripe", "creem", "waffo_pancake", "waffo"}, wantMethods: []string{"alipay", "stripe", "creem", "waffo_pancake", "waffo"}, wantEnabled: true, wantEpay: true},
		{name: "gateways independent of shop and epay", confirmed: true, gateways: true, methods: []string{"liandong", "stripe", "creem", "waffo_pancake", "waffo"}, wantMethods: []string{"stripe", "creem", "waffo_pancake", "waffo"}},
		{name: "unavailable gateways omitted", confirmed: true, enabled: true, shopURL: validURL, methods: []string{"alipay", "stripe", "creem", "waffo", "waffo_pancake"}, wantEnabled: true},
		{name: "display name trimmed", confirmed: true, enabled: true, shopURL: validURL, displayName: "  链动入口\t", wantEnabled: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			paymentSetting.ComplianceConfirmed = tc.confirmed
			paymentSetting.ComplianceTermsVersion = operation_setting.CurrentComplianceTermsVersion
			if tc.staleTerms {
				paymentSetting.ComplianceTermsVersion = "obsolete"
			}
			paymentSetting.AmountOptions = tc.amounts
			setting.LiandongEnabled, setting.LiandongShopURL, setting.LiandongDisplayName = tc.enabled, tc.shopURL, tc.displayName
			previousAmountLinks := setting.LiandongAmountLinks
			setting.LiandongAmountLinks = tc.amountLinks
			t.Cleanup(func() { setting.LiandongAmountLinks = previousAmountLinks })
			common.OptionMap = map[string]string{"LiandongProductLinks": tc.legacyLinks, "LiandongFallbackUrl": tc.legacyFallback}
			operation_setting.PayAddress = ""
			if tc.epay {
				operation_setting.PayAddress = "https://pay.example.com"
			}
			setting.StripeApiSecret, setting.CreemApiKey, setting.WaffoPancakeMerchantID = "", "", ""
			setting.WaffoEnabled = tc.gateways
			if tc.gateways {
				setting.StripeApiSecret, setting.CreemApiKey, setting.WaffoPancakeMerchantID = "stripe-key", "creem-key", "pancake-merchant"
			}
			storage := make([]map[string]string, len(tc.methods)+4)
			for i, method := range tc.methods {
				storage[i] = map[string]string{"type": method, "name": "configured " + method, "color": "#123456"}
			}
			for i := len(tc.methods); i < len(storage); i++ {
				storage[i] = map[string]string{"type": "unused capacity"}
			}
			before := make([]map[string]string, len(storage))
			for i, method := range storage {
				before[i] = maps.Clone(method)
			}
			operation_setting.PayMethods = storage[:len(tc.methods)]
			for range 2 {
				var response liandongTopUpInfoResponse
				modelManagementRequest(t, GetTopUpInfo, http.MethodGet, "/api/user/topup/info?amount=9007199254740991", nil, &response)
				require.True(t, response.Success)
				assert.Equal(t, tc.wantEnabled, response.Data.Enabled)
				assert.Equal(t, tc.wantEpay, response.Data.Epay)
				confirmed := tc.confirmed && !tc.staleTerms
				assert.Equal(t, confirmed, response.Data.Redemption)
				for _, enabled := range []bool{response.Data.Stripe, response.Data.Creem, response.Data.Waffo, response.Data.Pancake} {
					assert.Equal(t, confirmed && tc.gateways, enabled)
				}
				if tc.wantEnabled {
					assert.Equal(t, tc.shopURL, response.Data.ShopURL)
				} else {
					assert.Empty(t, response.Data.ShopURL)
				}
				wantName := "链动小铺"
				if tc.displayName != "" {
					wantName = "链动入口"
				}
				assert.Equal(t, wantName, response.Data.DisplayName)
				wantLinks := tc.wantLinks
				if wantLinks == nil {
					wantLinks = []setting.LiandongAmountLink{}
				}
				assert.Equal(t, wantLinks, response.Data.AmountLinks)
				assert.Equal(t, tc.amounts, response.Data.Amounts)
				require.NotNil(t, response.Data.LegacyEnabled)
				assert.False(t, *response.Data.LegacyEnabled)
				assert.Equal(t, []any{}, response.Data.LegacyLinks)
				require.NotNil(t, response.Data.LegacyFallback)
				assert.Empty(t, *response.Data.LegacyFallback)
				types := make([]string, 0, len(response.Data.Methods))
				for _, method := range response.Data.Methods {
					types = append(types, method["type"])
					assert.NotEqual(t, "liandong", method["type"])
					assert.Equal(t, "configured "+method["type"], method["name"])
					assert.Equal(t, "#123456", method["color"])
				}
				assert.Equal(t, append([]string{}, tc.wantMethods...), types)
				assert.Equal(t, before, storage, "neither the shared maps nor spare slice capacity may be mutated")
			}
		})
	}
}

func TestLiandongCannotUseEpayPaymentAPIs(t *testing.T) {
	configureLiandongForTest(t)
	previousDB, previousMethods := model.DB, operation_setting.PayMethods
	model.DB = nil // Reject before reading a user/plan or creating any order.
	operation_setting.PayMethods = []map[string]string{{"type": "liandong"}}
	t.Cleanup(func() { model.DB, operation_setting.PayMethods = previousDB, previousMethods })
	for _, tc := range []struct {
		path, body string
		handler    gin.HandlerFunc
	}{
		{"/api/user/pay", `{"amount":10,"payment_method":"liandong"}`, RequestEpay},
		{"/api/subscription/epay/pay", `{"plan_id":1,"payment_method":"liandong"}`, SubscriptionRequestEpay},
	} {
		t.Run(tc.path, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			context, _ := gin.CreateTestContext(recorder)
			context.Request = httptest.NewRequest(http.MethodPost, tc.path, strings.NewReader(tc.body))
			context.Request.Header.Set("Content-Type", "application/json")
			tc.handler(context)
			assert.Equal(t, http.StatusOK, recorder.Code)
			var response struct {
				Success bool
				Message string
				URL     string
			}
			require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
			assert.False(t, response.Success)
			assert.NotEqual(t, "success", response.Message)
			assert.Empty(t, response.URL)
		})
	}
}

func TestLiandongOptionsAndRedemptionDatabaseMatrix(t *testing.T) {
	for _, dialect := range []struct{ kind, env string }{{"sqlite", ""}, {"mysql", "TEST_MYSQL_DSN"}, {"postgres", "TEST_POSTGRES_DSN"}} {
		t.Run(dialect.kind, func(t *testing.T) {
			if dialect.env != "" && os.Getenv(dialect.env) == "" {
				t.Skip("set " + dialect.env + " to run this database")
			}
			db := modelManagementDB(t, dialect.kind, os.Getenv(dialect.env))
			configureLiandongForTest(t)
			require.NoError(t, db.AutoMigrate(&model.Redemption{}, &model.TopUp{}, &model.Log{}))
			legacy := map[string]string{
				"LiandongProductLinks": `[{"amount":10,"url":"https://legacy.example.com/product"}]`,
				"LiandongFallbackUrl":  "https://legacy.example.com/checkout?payOrderId=old",
			}
			for key, value := range legacy {
				require.NoError(t, db.Create(&model.Option{Key: key, Value: value}).Error)
			}
			require.NoError(t, model.UpdateOption("LiandongEnabled", "true"))
			setting.LiandongShopURL = ""
			for range 2 {
				model.InitOptionMap()
				assert.Empty(t, setting.LiandongShopURL, "never infer a shop from old destination rows")
				var info liandongTopUpInfoResponse
				modelManagementRequest(t, GetTopUpInfo, http.MethodGet, "/api/user/topup/info", nil, &info)
				require.True(t, info.Success)
				assert.False(t, info.Data.Enabled)
				assert.Empty(t, info.Data.ShopURL)
				var options struct {
					Success bool
					Data    []model.Option
				}
				modelManagementRequest(t, GetOptions, http.MethodGet, "/api/option/", nil, &options)
				require.True(t, options.Success)
				for _, option := range options.Data {
					assert.NotContains(t, legacy, option.Key, "retired destinations must not be published as live settings")
				}
			}
			var newURLRows int64
			require.NoError(t, db.Model(&model.Option{}).Where(&model.Option{Key: "LiandongShopUrl"}).Count(&newURLRows).Error)
			assert.Zero(t, newURLRows, "loading old settings must not migrate or create a shop URL")

			options := map[string]string{
				"LiandongEnabled": "true", "LiandongDisplayName": "  链动入口  ",
				"LiandongShopUrl": "http://shop.example.com/catalog?shopId=7#cards",
			}
			for key, value := range options {
				var response struct{ Success bool }
				modelManagementRequest(t, UpdateOption, http.MethodPut, "/api/option/", OptionUpdateRequest{Key: key, Value: value}, &response)
				require.True(t, response.Success)
			}
			for range 2 {
				setting.LiandongEnabled, setting.LiandongShopURL, setting.LiandongDisplayName = false, "", ""
				model.InitOptionMap()
				assert.True(t, setting.LiandongEnabled)
				assert.Equal(t, options["LiandongShopUrl"], setting.LiandongShopURL)
				var info liandongTopUpInfoResponse
				modelManagementRequest(t, GetTopUpInfo, http.MethodGet, "/api/user/topup/info", nil, &info)
				require.True(t, info.Success)
				assert.True(t, info.Data.Enabled)
				assert.Equal(t, options["LiandongShopUrl"], info.Data.ShopURL)
				assert.Equal(t, "链动入口", info.Data.DisplayName)
			}
			before := maps.Clone(common.OptionMap)
			for _, invalidURL := range []string{"javascript:alert(1)", "https://shop.example.com/?p%61yOrderId=old"} {
				var response struct{ Success bool }
				modelManagementRequest(t, UpdateOption, http.MethodPut, "/api/option/", OptionUpdateRequest{Key: "LiandongShopUrl", Value: invalidURL}, &response)
				assert.False(t, response.Success)
				require.Error(t, model.UpdateOptionsBulk(map[string]string{"LiandongEnabled": "false", "LiandongDisplayName": "changed", "LiandongShopUrl": invalidURL}))
			}
			for key := range legacy {
				require.Error(t, model.UpdateOption(key, ""))
				require.Error(t, model.UpdateOptionsBulk(map[string]string{"LiandongEnabled": "false", key: ""}))
			}
			assert.Equal(t, before, common.OptionMap)
			assert.True(t, setting.LiandongEnabled)
			assert.Equal(t, options["LiandongDisplayName"], setting.LiandongDisplayName)
			assert.Equal(t, options["LiandongShopUrl"], setting.LiandongShopURL)
			for key, value := range options {
				var saved model.Option
				require.NoError(t, db.Where(&model.Option{Key: key}).First(&saved).Error)
				assert.Equal(t, value, saved.Value)
				assert.Equal(t, value, common.OptionMap[key])
			}
			// A previously stored invalid URL must fail closed when reloaded, without
			// rewriting it or falling back to a legacy destination.
			dirtyURL := "https://shop.example.com/?PAYORDERID=old"
			require.NoError(t, db.Save(&model.Option{Key: "LiandongShopUrl", Value: dirtyURL}).Error)
			model.InitOptionMap()
			var dirtyInfo liandongTopUpInfoResponse
			modelManagementRequest(t, GetTopUpInfo, http.MethodGet, "/api/user/topup/info", nil, &dirtyInfo)
			require.True(t, dirtyInfo.Success)
			assert.False(t, dirtyInfo.Data.Enabled)
			assert.Empty(t, dirtyInfo.Data.ShopURL)
			var dirtySaved model.Option
			require.NoError(t, db.Where(&model.Option{Key: "LiandongShopUrl"}).First(&dirtySaved).Error)
			assert.Equal(t, dirtyURL, dirtySaved.Value)

			require.NoError(t, model.UpdateOptionsBulk(map[string]string{"LiandongEnabled": "false", "LiandongDisplayName": " \t", "LiandongShopUrl": ""}))
			model.InitOptionMap()
			assert.False(t, setting.LiandongEnabled)
			assert.Empty(t, setting.LiandongShopURL)
			assert.Equal(t, "链动小铺", setting.GetLiandongDisplayName())
			for key, value := range map[string]string{"LiandongEnabled": "false", "LiandongDisplayName": " \t", "LiandongShopUrl": ""} {
				var saved model.Option
				require.NoError(t, db.Where(&model.Option{Key: key}).First(&saved).Error)
				assert.Equal(t, value, saved.Value)
				assert.Equal(t, value, common.OptionMap[key])
			}
			for key, value := range legacy {
				var saved model.Option
				require.NoError(t, db.Where(&model.Option{Key: key}).First(&saved).Error)
				assert.Equal(t, value, saved.Value, "legacy rows must remain byte-for-byte unchanged")
				assert.NotContains(t, common.OptionMap, key)
			}

			user := model.User{Username: "liandong-redeem", Group: "default", Quota: 7}
			require.NoError(t, db.Create(&user).Error)
			code := model.Redemption{Key: "0123456789abcdef0123456789abcdef", Quota: 123, Status: common.RedemptionCodeStatusEnabled}
			expired := model.Redemption{Key: "1123456789abcdef0123456789abcdef", Quota: 456, Status: common.RedemptionCodeStatusEnabled, ExpiredTime: 1}
			disabled := model.Redemption{Key: "2123456789abcdef0123456789abcdef", Quota: 789, Status: common.RedemptionCodeStatusDisabled}
			for _, redemption := range []*model.Redemption{&code, &expired, &disabled} {
				require.NoError(t, redemption.Insert())
			}
			router := gin.New()
			router.POST("/api/user/topup", func(c *gin.Context) { c.Set("id", user.Id) }, TopUp)
			for _, tc := range []struct {
				name, body string
				confirmed  bool
				success    bool
				quota      int
			}{
				{"query-only return cannot redeem", `{}`, true, false, 7},
				{"amount alone cannot credit", `{"amount":9007199254740991,"payment_method":"liandong"}`, true, false, 7},
				{"return body alias cannot redeem", `{"ldxp_code":"0123456789abcdef0123456789abcdef","payOrderId":"paid"}`, true, false, 7},
				{"compliance required for manual redemption", `{"key":"0123456789abcdef0123456789abcdef"}`, false, false, 7},
				{"invalid code", `{"key":"3123456789abcdef0123456789abcdef"}`, true, false, 7},
				{"expired code", `{"key":"1123456789abcdef0123456789abcdef"}`, true, false, 7},
				{"disabled code", `{"key":"2123456789abcdef0123456789abcdef"}`, true, false, 7},
				{"manual redemption works while shop is off", `{"key":"0123456789abcdef0123456789abcdef","amount":9007199254740991}`, true, true, 130},
				{"code cannot be reused", `{"key":"0123456789abcdef0123456789abcdef"}`, true, false, 130},
			} {
				t.Run(tc.name, func(t *testing.T) {
					operation_setting.GetPaymentSetting().ComplianceConfirmed = tc.confirmed
					previousErrorWriter := gin.DefaultErrorWriter
					var errorLog bytes.Buffer
					gin.DefaultErrorWriter = &errorLog
					t.Cleanup(func() { gin.DefaultErrorWriter = previousErrorWriter })
					recorder := httptest.NewRecorder()
					request := httptest.NewRequest(http.MethodPost, "/api/user/topup?amount=9007199254740991&ldxp_code="+code.Key, strings.NewReader(tc.body))
					request.Header.Set("Content-Type", "application/json")
					router.ServeHTTP(recorder, request)
					var response struct {
						Success bool
						Data    int
					}
					require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
					assert.Equal(t, tc.success, response.Success)
					if tc.success {
						assert.Equal(t, 123, response.Data, "only the stored redemption quota is credited")
					}
					require.NoError(t, db.First(&user, user.Id).Error)
					assert.Equal(t, tc.quota, user.Quota)
					for _, key := range []string{code.Key, expired.Key, disabled.Key, "3123456789abcdef0123456789abcdef"} {
						assert.NotContains(t, errorLog.String(), key, "failure logs must not disclose redeemable codes")
						assert.NotContains(t, recorder.Body.String(), key)
					}
				})
			}
			require.NoError(t, db.First(&code, code.Id).Error)
			assert.Equal(t, common.RedemptionCodeStatusUsed, code.Status)
			assert.Equal(t, user.Id, code.UsedUserId)
			assert.Positive(t, code.RedeemedTime)
			for _, redemption := range []*model.Redemption{&expired, &disabled} {
				status := redemption.Status
				require.NoError(t, db.First(redemption, redemption.Id).Error)
				assert.Equal(t, status, redemption.Status)
				assert.Zero(t, redemption.UsedUserId)
				assert.Zero(t, redemption.RedeemedTime)
			}
			var logs []model.Log
			require.NoError(t, db.Where("user_id = ? AND type = ?", user.Id, model.LogTypeTopup).Find(&logs).Error)
			require.Len(t, logs, 1, "only successful manual redemption creates a credit log")
			assert.NotContains(t, logs[0].Content, code.Key)
			var orders int64
			require.NoError(t, db.Model(&model.TopUp{}).Count(&orders).Error)
			assert.Zero(t, orders, "embedded shops must not create payment orders")
		})
	}
}

// epayCallbackCase is one callback sent to every Epay callback endpoint.
type epayCallbackCase struct {
	name         string
	params       map[string]string
	validPending bool
}

// setupEpayCallbackTest configures an Epay gateway and leaves model.DB nil:
// rejected callbacks and valid non-success events must never reach settlement,
// so an accidental attempt to settle fails the test.
func setupEpayCallbackTest(t *testing.T) {
	t.Helper()
	confirmPaymentComplianceForTest(t)
	originalPayAddress := operation_setting.PayAddress
	originalEpayID := operation_setting.EpayId
	originalEpayKey := operation_setting.EpayKey
	paymentSetting := operation_setting.GetPaymentSetting()
	originalSignType := paymentSetting.EpaySignType
	originalMerchantPrivateKey := paymentSetting.EpayMerchantPrivateKey
	originalPlatformPublicKey := paymentSetting.EpayPlatformPublicKey
	originalPayMethods := operation_setting.PayMethods
	originalServerAddress := system_setting.ServerAddress
	originalDB := model.DB
	t.Cleanup(func() {
		operation_setting.PayAddress = originalPayAddress
		operation_setting.EpayId = originalEpayID
		operation_setting.EpayKey = originalEpayKey
		paymentSetting.EpaySignType = originalSignType
		paymentSetting.EpayMerchantPrivateKey = originalMerchantPrivateKey
		paymentSetting.EpayPlatformPublicKey = originalPlatformPublicKey
		operation_setting.PayMethods = originalPayMethods
		system_setting.ServerAddress = originalServerAddress
		model.DB = originalDB
	})
	operation_setting.PayAddress = "https://pay.example.com"
	operation_setting.EpayId = "epay_id"
	operation_setting.PayMethods = []map[string]string{{"type": "alipay"}}
	system_setting.ServerAddress = "https://dashboard.example.com"
	model.DB = nil
}

// assertEpayCallbacksVerifyBeforeSettlement sends each callback to the top-up
// and subscription endpoints by GET and POST. Only a valid pending callback is
// accepted; every other callback is rejected.
func assertEpayCallbacksVerifyBeforeSettlement(t *testing.T, cases []epayCallbackCase) {
	t.Helper()
	endpoints := []struct {
		name             string
		path             string
		handler          gin.HandlerFunc
		status           int
		rejectedBody     string
		pendingBody      string
		rejectedLocation string
		pendingLocation  string
	}{
		{
			name: "topup notify", path: "/api/user/epay/notify", handler: EpayNotify,
			status: http.StatusOK, rejectedBody: "fail", pendingBody: "success",
		},
		{
			name: "subscription notify", path: "/api/subscription/epay/notify", handler: SubscriptionEpayNotify,
			status: http.StatusOK, rejectedBody: "fail", pendingBody: "fail",
		},
		{
			name: "subscription return", path: "/api/subscription/epay/return", handler: SubscriptionEpayReturn,
			status:           http.StatusFound,
			rejectedLocation: "https://dashboard.example.com/wallet?pay=fail",
			pendingLocation:  "https://dashboard.example.com/wallet?pay=pending",
		},
	}
	router := gin.New()
	for _, endpoint := range endpoints {
		router.Any(endpoint.path, endpoint.handler)
	}
	for _, endpoint := range endpoints {
		for _, method := range []string{http.MethodGet, http.MethodPost} {
			for _, tc := range cases {
				t.Run(endpoint.name+"/"+method+"/"+tc.name, func(t *testing.T) {
					params := url.Values{}
					for key, value := range tc.params {
						params.Set(key, value)
					}
					request := httptest.NewRequest(method, endpoint.path+"?"+params.Encode(), nil)
					if method == http.MethodPost {
						request = httptest.NewRequest(method, endpoint.path, strings.NewReader(params.Encode()))
						request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
					}
					recorder := httptest.NewRecorder()
					require.NotPanics(t, func() { router.ServeHTTP(recorder, request) })
					assert.Equal(t, endpoint.status, recorder.Code)
					wantBody, wantLocation := endpoint.rejectedBody, endpoint.rejectedLocation
					if tc.validPending {
						wantBody, wantLocation = endpoint.pendingBody, endpoint.pendingLocation
					}
					if wantBody != "" {
						assert.Equal(t, wantBody, recorder.Body.String())
					}
					assert.Equal(t, wantLocation, recorder.Header().Get("Location"))
				})
			}
		}
	}
}

// newEpayRSAKeyPairForTest returns a throwaway key pair as single-line Base64
// text, the format Epay merchant consoles show.
func newEpayRSAKeyPairForTest(t *testing.T) (string, string) {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	privateDER, err := x509.MarshalPKCS8PrivateKey(key)
	require.NoError(t, err)
	publicDER, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
	require.NoError(t, err)
	return base64.StdEncoding.EncodeToString(privateDER), base64.StdEncoding.EncodeToString(publicDER)
}

func TestEpayCallbacksVerifyBeforeSettlement(t *testing.T) {
	setupEpayCallbackTest(t)
	paymentSetting := operation_setting.GetPaymentSetting()
	paymentSetting.EpaySignType = operation_setting.EpaySignTypeMD5
	operation_setting.EpayKey = "test-key"
	require.True(t, isEpayWebhookEnabled())

	// Both ambiguous maps below had this same valid signing string in v0.0.4.
	// This must fail because of parameter ambiguity, not a mismatched signature.
	ambiguousSign := epay.MD5String("money=1.00&name=item&out_trade_no=other&out_trade_no=order&pid=epay_id&trade_status=TRADE_SUCCESS&type=alipay", "test-key")
	pendingSign := epay.MD5String("money=1.00&name=item%26other&out_trade_no=order&pid=epay_id&trade_status=WAIT_BUYER_PAY&type=alipay", "test-key")
	rows := []struct {
		name         string
		productName  string
		tradeNo      string
		status       string
		sign         string
		validPending bool
	}{
		{"separator in product name", "item&out_trade_no=other", "order", epay.StatusTradeSuccess, ambiguousSign, false},
		{"separator in order number", "item", "other&out_trade_no=order", epay.StatusTradeSuccess, ambiguousSign, false},
		{"invalid signature", "item", "order", epay.StatusTradeSuccess, "invalid", false},
		{"missing signature", "item", "order", epay.StatusTradeSuccess, "", false},
		{"valid pending with literal percent escape", "item%26other", "order", "WAIT_BUYER_PAY", pendingSign, true},
	}
	cases := make([]epayCallbackCase, 0, len(rows))
	for _, row := range rows {
		params := map[string]string{
			"pid": "epay_id", "type": "alipay", "money": "1.00",
			"name": row.productName, "out_trade_no": row.tradeNo,
			"trade_status": row.status, "sign_type": "MD5",
		}
		if row.sign != "" {
			params["sign"] = row.sign
		}
		cases = append(cases, epayCallbackCase{name: row.name, params: params, validPending: row.validPending})
	}
	assertEpayCallbacksVerifyBeforeSettlement(t, cases)
}

func TestEpayRSAModeSignsOrdersAndVerifiesCallbacks(t *testing.T) {
	setupEpayCallbackTest(t)
	paymentSetting := operation_setting.GetPaymentSetting()
	merchantPrivateKey, merchantPublicKey := newEpayRSAKeyPairForTest(t)
	platformPrivateKey, platformPublicKey := newEpayRSAKeyPairForTest(t)
	paymentSetting.EpaySignType = operation_setting.EpaySignTypeRSA
	// A leftover MD5 key must not be accepted once RSA is selected.
	operation_setting.EpayKey = "test-key"
	paymentSetting.EpayMerchantPrivateKey = merchantPrivateKey
	paymentSetting.EpayPlatformPublicKey = platformPublicKey
	require.True(t, isEpayWebhookEnabled())

	client := GetEpayClient()
	require.NotNil(t, client)
	notifyURL, err := url.Parse("https://dashboard.example.com/api/user/epay/notify")
	require.NoError(t, err)
	returnURL, err := url.Parse("https://dashboard.example.com/usage-logs")
	require.NoError(t, err)
	paymentURL, order, err := client.Purchase(&epay.PurchaseArgs{
		Type: "alipay", ServiceTradeNo: "order", Name: "TUC1", Money: "1.00",
		Device: epay.PC, NotifyUrl: notifyURL, ReturnUrl: returnURL,
	})
	require.NoError(t, err)
	assert.Equal(t, "https://pay.example.com/api/pay/submit", paymentURL)
	assert.Equal(t, epay.SignTypeRSA, order["sign_type"])

	// The platform side holds the merchant public key and signs callbacks with its own private key.
	platform, err := epay.NewClient(&epay.Config{
		PartnerID: "epay_id", SignType: epay.SignTypeRSA,
		MerchantPrivateKey: platformPrivateKey, PlatformPublicKey: merchantPublicKey,
	}, "https://pay.example.com")
	require.NoError(t, err)
	verifiedOrder, err := platform.Verify(order)
	require.NoError(t, err)
	assert.True(t, verifiedOrder.VerifyStatus)

	pending, err := platform.SignParams(map[string]string{
		"type": "alipay", "money": "1.00", "name": "item", "out_trade_no": "order", "trade_status": "WAIT_BUYER_PAY",
	})
	require.NoError(t, err)
	paidFields := map[string]string{
		"type": "alipay", "money": "1.00", "name": "item", "out_trade_no": "order", "trade_status": epay.StatusTradeSuccess,
	}
	paid, err := platform.SignParams(paidFields)
	require.NoError(t, err)
	tampered := maps.Clone(paid)
	tampered["money"] = "100.00"
	merchantSigned, err := client.SignParams(paidFields)
	require.NoError(t, err)
	md5Client, err := epay.NewClient(&epay.Config{PartnerID: "epay_id", Key: "test-key"}, "https://pay.example.com")
	require.NoError(t, err)
	md5Signed, err := md5Client.SignParams(paidFields)
	require.NoError(t, err)
	unsigned := maps.Clone(paid)
	delete(unsigned, "sign")

	assertEpayCallbacksVerifyBeforeSettlement(t, []epayCallbackCase{
		{name: "valid pending signed by platform", params: pending, validPending: true},
		{name: "tampered amount", params: tampered},
		{name: "signed with merchant key", params: merchantSigned},
		{name: "MD5 signature in RSA mode", params: md5Signed},
		{name: "missing signature", params: unsigned},
	})
}

func TestUpdateOptionValidatesEpaySignSettings(t *testing.T) {
	db := setupModelListControllerTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.Option{}))
	originalOptionMap := common.OptionMap
	paymentSetting := operation_setting.GetPaymentSetting()
	originalSignType := paymentSetting.EpaySignType
	originalMerchantPrivateKey := paymentSetting.EpayMerchantPrivateKey
	originalPlatformPublicKey := paymentSetting.EpayPlatformPublicKey
	t.Cleanup(func() {
		common.OptionMap = originalOptionMap
		paymentSetting.EpaySignType = originalSignType
		paymentSetting.EpayMerchantPrivateKey = originalMerchantPrivateKey
		paymentSetting.EpayPlatformPublicKey = originalPlatformPublicKey
	})
	// A site upgraded from an MD5-only release has no saved RSA settings.
	common.OptionMap = map[string]string{
		operation_setting.EpaySignTypeOptionKey:           operation_setting.EpaySignTypeMD5,
		operation_setting.EpayMerchantPrivateKeyOptionKey: "",
		operation_setting.EpayPlatformPublicKeyOptionKey:  "",
	}
	paymentSetting.EpaySignType = operation_setting.EpaySignTypeMD5
	paymentSetting.EpayMerchantPrivateKey = ""
	paymentSetting.EpayPlatformPublicKey = ""
	signTypeKey := operation_setting.EpaySignTypeOptionKey
	privateKeyKey := operation_setting.EpayMerchantPrivateKeyOptionKey
	publicKeyKey := operation_setting.EpayPlatformPublicKeyOptionKey
	merchantPrivateKey, _ := newEpayRSAKeyPairForTest(t)
	_, platformPublicKey := newEpayRSAKeyPairForTest(t)
	const privateKeyError = "The Epay merchant private key is missing or invalid"
	const publicKeyError = "The Epay platform public key is missing or invalid"

	steps := []struct {
		name      string
		key       string
		value     string
		wantError string
	}{
		{"unknown signature type", signTypeKey, "SHA1", "Epay signature type must be MD5 or RSA"},
		{"RSA before keys are saved", signTypeKey, "RSA", privateKeyError},
		{"malformed private key", privateKeyKey, "not a key", privateKeyError},
		{"public key in the private key field", privateKeyKey, platformPublicKey, privateKeyError},
		{"save private key", privateKeyKey, merchantPrivateKey, ""},
		{"RSA before the public key is saved", signTypeKey, "RSA", publicKeyError},
		{"private key in the public key field", publicKeyKey, merchantPrivateKey, publicKeyError},
		{"save public key", publicKeyKey, platformPublicKey, ""},
		{"switch to RSA", signTypeKey, "RSA", ""},
		{"clear private key while RSA is active", privateKeyKey, "", privateKeyError},
		{"switch back to MD5", signTypeKey, "MD5", ""},
	}
	for _, step := range steps {
		err := model.UpdateOption(step.key, step.value)
		if step.wantError == "" {
			require.NoError(t, err, step.name)
			continue
		}
		require.Error(t, err, step.name)
		assert.Equal(t, step.wantError, err.Error(), step.name)
	}
	assert.Equal(t, operation_setting.EpaySignTypeMD5, paymentSetting.EpaySignType)
	assert.Equal(t, merchantPrivateKey, paymentSetting.EpayMerchantPrivateKey)
	assert.Equal(t, platformPublicKey, paymentSetting.EpayPlatformPublicKey)

	// The private key is never sent back to the settings page; the public key may be.
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Request = httptest.NewRequest(http.MethodGet, "/api/option/", nil)
	GetOptions(context)
	var response struct {
		Success bool           `json:"success"`
		Data    []model.Option `json:"data"`
	}
	require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
	require.True(t, response.Success)
	returned := make(map[string]string, len(response.Data))
	for _, option := range response.Data {
		returned[option.Key] = option.Value
	}
	assert.Equal(t, operation_setting.EpaySignTypeMD5, returned[signTypeKey])
	assert.Equal(t, platformPublicKey, returned[publicKeyKey])
	assert.NotContains(t, returned, privateKeyKey)
}
