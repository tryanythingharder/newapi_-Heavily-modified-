package router

import (
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/config"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func canvasSessionFixture(t *testing.T) (*gin.Engine, *model.User, *service.AuthBundle) {
	t.Helper()
	previousDB, previousLogDB := model.DB, model.LOG_DB
	previousSecret, previousMode := common.SessionSecret, gin.Mode()
	previousAPILimit := common.GlobalApiRateLimitEnable
	// Register before the shared fixture so it closes its database before these
	// pointers are restored. Never initialize against a configured running DB.
	t.Cleanup(func() {
		model.DB, model.LOG_DB = previousDB, previousLogDB
		common.SessionSecret, common.GlobalApiRateLimitEnable = previousSecret, previousAPILimit
		gin.SetMode(previousMode)
	})
	setupRelayRouterTestDB(t)
	sqlDB, err := model.DB.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, model.DB.AutoMigrate(&model.UserSession{}))
	common.SessionSecret, common.GlobalApiRateLimitEnable = "canvas-session-regression-secret", false
	t.Setenv(common.InfiniteCanvasGatewaySecretEnv, "canvas-upstream-regression-secret")
	t.Setenv(common.InfiniteCanvasUpstreamEnv, "http://127.0.0.1:1")
	user := &model.User{Username: "canvas-user", AffCode: "canvas-owner", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Group: "default", AuthVersion: 1}
	require.NoError(t, model.DB.Create(user).Error)
	bundle, err := service.CreateLoginSession(user.Id, "password", "127.0.0.1", "canvas-test")
	require.NoError(t, err)
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	engine.Use(infiniteCanvasProxyHandler(engine))
	engine.NoRoute(func(c *gin.Context) { c.Status(http.StatusNotFound) })
	return engine, user, bundle
}

func canvasRequest(engine *gin.Engine, method, path, accessToken string, cookie *http.Cookie) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, "http://localhost"+path, nil)
	request.Header.Set("Origin", "http://localhost")
	if accessToken != "" {
		request.Header.Set("Authorization", "Bearer "+accessToken)
	}
	if cookie != nil {
		request.AddCookie(cookie)
	}
	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, request)
	return recorder
}

func primeCanvasSession(t *testing.T, engine *gin.Engine, bundle *service.AuthBundle) *http.Cookie {
	t.Helper()
	response := canvasRequest(engine, http.MethodPost, "/canvas/api/gateway/session", bundle.AccessToken, nil)
	require.Equal(t, http.StatusOK, response.Code, response.Body.String())
	for _, cookie := range response.Result().Cookies() {
		if cookie.Name == common.InfiniteCanvasIdentityCookie {
			require.True(t, cookie.HttpOnly)
			require.Equal(t, "/canvas", cookie.Path)
			return cookie
		}
	}
	t.Fatal("canvas session cookie was not issued")
	return nil
}

func TestInfiniteCanvasRejectsNonSessionCredentialsAndCrossOrigin(t *testing.T) {
	engine, _, _ := canvasSessionFixture(t)
	for _, credential := range []string{"", "pat_not-a-browser-session", "sk_not-a-browser-session"} {
		response := canvasRequest(engine, http.MethodPost, "/canvas/api/gateway/session", credential, nil)
		assert.Equal(t, http.StatusUnauthorized, response.Code)
		assert.Empty(t, response.Result().Cookies())
	}
	request := httptest.NewRequest(http.MethodPost, "http://localhost/canvas/api/gateway/session", nil)
	request.Header.Set("Origin", "https://untrusted.example")
	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, request)
	assert.Equal(t, http.StatusForbidden, recorder.Code)
}

func TestInfiniteCanvasRevokedAndTamperedCookiesCannotAccessData(t *testing.T) {
	engine, user, bundle := canvasSessionFixture(t)
	cookie := primeCanvasSession(t, engine, bundle)
	corrupted := *cookie
	corrupted.Value += "tampered"
	assert.Equal(t, http.StatusUnauthorized, canvasRequest(engine, http.MethodGet, "/canvas/api/v1/canvas/projects", "", &corrupted).Code)
	_, err := model.RevokeUserSession(user.Id, bundle.Session.SID, "test_revoke")
	require.NoError(t, err)
	response := canvasRequest(engine, http.MethodGet, "/canvas/api/v1/canvas/projects", "", cookie)
	assert.Equal(t, http.StatusUnauthorized, response.Code)
	assert.Contains(t, response.Header().Get("Cache-Control"), "no-store")
}

func TestInfiniteCanvasConfigDoesNotExposeKeys(t *testing.T) {
	engine, user, bundle := canvasSessionFixture(t)
	key := "canvas-secret-api-key"
	token := model.Token{UserId: user.Id, Key: key, Name: "Canvas", Status: common.TokenStatusEnabled, ExpiredTime: -1, UnlimitedQuota: true}
	require.NoError(t, model.DB.Create(&token).Error)
	cookie := primeCanvasSession(t, engine, bundle)
	response := canvasRequest(engine, http.MethodGet, "/canvas/api/gateway/config", "", cookie)
	require.Equal(t, http.StatusOK, response.Code)
	assert.NotContains(t, response.Body.String(), key)
	assert.NotContains(t, response.Body.String(), "apiKey")
	var payload struct {
		Data struct {
			Embedded      bool `json:"embedded"`
			Authenticated bool `json:"authenticated"`
			Usable        bool `json:"usable"`
			TokenID       int  `json:"tokenId"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &payload))
	assert.True(t, payload.Data.Embedded)
	assert.True(t, payload.Data.Authenticated)
	assert.True(t, payload.Data.Usable)
	assert.Equal(t, token.Id, payload.Data.TokenID)
}

func TestInfiniteCanvasRelayPreservesExistingRouteAndRejectsOtherUsersToken(t *testing.T) {
	engine, user, bundle := canvasSessionFixture(t)
	token := model.Token{UserId: user.Id, Key: "own-relay-key", Status: common.TokenStatusEnabled, ExpiredTime: -1, UnlimitedQuota: true}
	require.NoError(t, model.DB.Create(&token).Error)
	otherUser := model.User{Username: "canvas-other", AffCode: "canvas-other", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Group: "default", AuthVersion: 1}
	require.NoError(t, model.DB.Create(&otherUser).Error)
	otherToken := model.Token{UserId: otherUser.Id, Key: "otheruserrelaykey", Status: common.TokenStatusEnabled, ExpiredTime: -1, UnlimitedQuota: true}
	require.NoError(t, model.DB.Create(&otherToken).Error)
	calls := 0
	engine.POST("/v1/images/generations", func(c *gin.Context) {
		calls++
		assert.Equal(t, "Bearer sk-own-relay-key", c.GetHeader("Authorization"))
		assert.Empty(t, c.GetHeader("X-Api-Key"))
		assert.Empty(t, c.GetHeader("Cookie"))
		c.Status(http.StatusAccepted)
	})
	cookie := primeCanvasSession(t, engine, bundle)
	request := httptest.NewRequest(http.MethodPost, "http://localhost/canvas/api/gateway/relay/v1/images/generations", strings.NewReader(`{"model":"example-image"}`))
	request.Header.Set("Origin", "http://localhost")
	request.Header.Set("X-Api-Key", "attacker-key")
	request.AddCookie(cookie)
	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, request)
	assert.Equal(t, http.StatusAccepted, recorder.Code)

	request = httptest.NewRequest(http.MethodPost, "http://localhost/canvas/api/gateway/relay/v1/images/generations", nil)
	request.Header.Set("Origin", "http://localhost")
	request.Header.Set("X-Canvas-Token-Id", strconv.Itoa(otherToken.Id))
	request.AddCookie(cookie)
	recorder = httptest.NewRecorder()
	engine.ServeHTTP(recorder, request)
	assert.Equal(t, http.StatusConflict, recorder.Code)
	assert.Equal(t, 1, calls, "a real token owned by B must not be dispatched by A")
	assert.NotContains(t, recorder.Body.String(), token.Key)
	assert.NotContains(t, recorder.Body.String(), otherToken.Key)
	var failure struct {
		Error struct {
			Code string `json:"code"`
		} `json:"error"`
	}
	require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &failure))
	assert.Equal(t, "CANVAS_TOKEN_UNAVAILABLE", failure.Error.Code)
}

func canvasRelayFixture(t *testing.T) (*gin.Engine, *model.User, *http.Cookie) {
	t.Helper()
	// 拒绝路径会经 middleware/distributor 调用 i18n.T，测试进程必须先初始化语言包。
	require.NoError(t, i18n.Init())
	// 流式扫描器直接用 constant.StreamingTimeout 建 ticker，测试不跑 InitEnv 时必须给正值。
	previousStreamingTimeout := constant.StreamingTimeout
	constant.StreamingTimeout = 300
	t.Cleanup(func() { constant.StreamingTimeout = previousStreamingTimeout })
	engine, user, bundle := canvasSessionFixture(t)
	// Extend the existing four-table router/session fixture, not the full schema.
	require.NoError(t, model.DB.AutoMigrate(&model.Channel{}, &model.Log{}))
	for _, flag := range []struct {
		target *bool
		value  bool
	}{
		{&common.MemoryCacheEnabled, false},
		{&common.BatchUpdateEnabled, false},
		{&common.DataExportEnabled, false},
		{&common.LogConsumeEnabled, true},
		{&common.DebugEnabled, false},
		{&constant.CountToken, true},
		{&setting.ModelRequestRateLimitEnabled, false},
		{&setting.CheckSensitiveEnabled, false},
		{&operation_setting.SelfUseModeEnabled, false},
	} {
		previous := *flag.target
		*flag.target = flag.value
		t.Cleanup(func() { *flag.target = previous })
	}
	performance := common.GetPerformanceMonitorConfig()
	common.SetPerformanceMonitorConfig(common.PerformanceMonitorConfig{Enabled: false})
	t.Cleanup(func() { common.SetPerformanceMonitorConfig(performance) })
	settings := map[string]string{
		"quota_setting.trust_quota_usd":               "0",
		"quota_setting.pre_consume_multiplier":        "1",
		"channel_affinity_setting.enabled":            "false",
		"general_setting.ping_interval_enabled":       "false",
		"global.pass_through_request_enabled":         "false",
		"global.chat_completions_to_responses_policy": `{"enabled":false}`,
	}
	saved := make(map[string]string)
	require.NoError(t, config.GlobalConfig.SaveToDB(func(key, value string) error {
		if _, changed := settings[key]; changed {
			saved[key] = value
		}
		return nil
	}))
	t.Cleanup(func() { assert.NoError(t, config.GlobalConfig.LoadFromDB(saved)) })
	require.NoError(t, config.GlobalConfig.LoadFromDB(settings))

	// Use the shipped legacy prices unchanged, and restore all initialized maps.
	defaults := ratio_setting.GetDefaultPricingMaps()
	for _, prices := range []struct {
		name     string
		previous string
		update   func(string) error
	}{
		{"ModelRatio", ratio_setting.ModelRatio2JSONString(), ratio_setting.UpdateModelRatioByJSONString},
		{"ModelPrice", ratio_setting.ModelPrice2JSONString(), ratio_setting.UpdateModelPriceByJSONString},
		{"CompletionRatio", ratio_setting.CompletionRatio2JSONString(), ratio_setting.UpdateCompletionRatioByJSONString},
	} {
		t.Cleanup(func() { assert.NoError(t, prices.update(prices.previous)) })
		value, err := common.Marshal(defaults[prices.name])
		require.NoError(t, err)
		require.NoError(t, prices.update(string(value)))
	}
	groups := setting.UserUsableGroups2JSONString()
	t.Cleanup(func() { assert.NoError(t, setting.UpdateUserUsableGroupsByJSONString(groups)) })
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default group","vip":"VIP group"}`))

	user.Quota = 1_000_000
	userSetting, err := common.Marshal(dto.UserSetting{BillingPreference: "wallet_only", QuotaWarningThreshold: -1})
	require.NoError(t, err)
	user.Setting = string(userSetting)
	require.NoError(t, model.DB.Save(user).Error)
	SetRelayRouter(engine)
	return engine, user, primeCanvasSession(t, engine, bundle)
}

func TestInfiniteCanvasAsyncImageRelay(t *testing.T) {
	engine, user, cookie := canvasRelayFixture(t)
	// /v1/images/generations 由任务插件协议路由注册，异步提交要在完整路由下才会命中。
	SetTaskPluginProtocolRouter(engine)
	require.NoError(t, model.DB.AutoMigrate(&model.AsyncImageTask{}))
	token := model.Token{UserId: user.Id, Key: "canvasimagekey", Name: "Canvas image", Group: "default", Status: common.TokenStatusEnabled, ExpiredTime: -1, UnlimitedQuota: true}
	require.NoError(t, model.DB.Create(&token).Error)
	local := "http://127.0.0.1:1"
	channel := model.Channel{Name: "Canvas image", Type: constant.ChannelTypeOpenAI, Key: "local-image-upstream", BaseURL: &local, Group: "default", Models: "gpt-image-1", Status: common.ChannelStatusEnabled}
	require.NoError(t, model.DB.Create(&channel).Error)
	require.NoError(t, channel.AddAbilities(model.DB))

	const path = "/canvas/api/gateway/relay/v1/images/generations"
	request := httptest.NewRequest(http.MethodPost, "http://localhost"+path, strings.NewReader(`{"model":"gpt-image-1","prompt":"sunrise","async":true}`))
	request.Header.Set("Origin", "http://localhost")
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set(infiniteCanvasTokenHeader, strconv.Itoa(token.Id))
	request.AddCookie(cookie)
	response := httptest.NewRecorder()
	engine.ServeHTTP(response, request)
	require.Equal(t, http.StatusAccepted, response.Code, response.Body.String())
	var task struct {
		ID string `json:"task_id"`
	}
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &task))
	require.NotEmpty(t, task.ID)
	poll := path + "/" + task.ID
	result := canvasRequest(engine, http.MethodGet, poll, "", cookie)
	require.Equal(t, http.StatusOK, result.Code, result.Body.String())
	assert.JSONEq(t, response.Body.String(), result.Body.String())
	for _, invalid := range []string{path + "/", poll + "/extra"} {
		rejected := canvasRequest(engine, http.MethodGet, invalid, "", cookie)
		assert.Equal(t, http.StatusNotFound, rejected.Code)
		assert.Contains(t, rejected.Body.String(), "CANVAS_ENDPOINT_UNSUPPORTED")
	}
}

func TestInfiniteCanvasSelectedTokenRealRelay(t *testing.T) {
	engine, user, cookie := canvasRelayFixture(t)
	const tokenQuota = 100_000
	tokens := []model.Token{
		{UserId: user.Id, Key: "canvasdefaultkey", Name: "Default canvas", Group: "default", Status: common.TokenStatusEnabled, ExpiredTime: -1, RemainQuota: tokenQuota, ModelLimitsEnabled: true, ModelLimits: "gpt-3.5-turbo,gpt-4o,gpt-4-32k"},
		{UserId: user.Id, Key: "canvasvipkey", Name: "VIP canvas", Group: "vip", Status: common.TokenStatusEnabled, ExpiredTime: -1, RemainQuota: tokenQuota, ModelLimitsEnabled: true, ModelLimits: "gpt-4,gpt-3.5-turbo,gpt-4-32k"},
	}
	require.NoError(t, model.DB.Create(&tokens).Error)
	type upstreamRequest struct {
		path   string
		header http.Header
		body   []byte
		err    error
	}
	captured := make(chan upstreamRequest, 4)
	var upstreamCalls atomic.Int32
	const jsonResponse = `{"id":"canvas-json","object":"chat.completion","model":"gpt-3.5-turbo","choices":[{"index":0,"message":{"role":"assistant","content":"canvas response 完整"},"finish_reason":"stop"}],"usage":{"prompt_tokens":100,"completion_tokens":20,"total_tokens":120}}`
	const streamResponse = "data: {\"id\":\"canvas-sse\",\"object\":\"chat.completion.chunk\",\"model\":\"gpt-4\",\"choices\":[{\"index\":0,\"delta\":{\"role\":\"assistant\",\"content\":\"canvas \"},\"finish_reason\":null}]}\n\n" +
		"data: {\"id\":\"canvas-sse\",\"object\":\"chat.completion.chunk\",\"model\":\"gpt-4\",\"choices\":[{\"index\":0,\"delta\":{\"content\":\"response 完整\"},\"finish_reason\":\"stop\"}]}\n\n" +
		"data: {\"id\":\"canvas-sse\",\"object\":\"chat.completion.chunk\",\"model\":\"gpt-4\",\"choices\":[],\"usage\":{\"prompt_tokens\":100,\"completion_tokens\":20,\"total_tokens\":120}}\n\n" +
		"data: [DONE]\n\n"
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		upstreamCalls.Add(1)
		body, err := io.ReadAll(r.Body)
		captured <- upstreamRequest{path: r.URL.Path, header: r.Header.Clone(), body: body, err: err}
		if r.Header.Get("Authorization") == "Bearer local-vip-upstream" {
			w.Header().Set("Content-Type", "text/event-stream")
			_, _ = io.WriteString(w, streamResponse)
			w.(http.Flusher).Flush()
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, jsonResponse)
	}))
	t.Cleanup(upstream.Close)
	channels := []model.Channel{
		{Name: "Canvas default", Type: constant.ChannelTypeOpenAI, Key: "local-default-upstream", BaseURL: &upstream.URL, Group: "default", Models: "gpt-3.5-turbo,gpt-4", Status: common.ChannelStatusEnabled},
		{Name: "Canvas VIP", Type: constant.ChannelTypeOpenAI, Key: "local-vip-upstream", BaseURL: &upstream.URL, Group: "vip", Models: "gpt-4,gpt-4o", Status: common.ChannelStatusEnabled},
	}
	for i := range channels {
		require.NoError(t, model.DB.Create(&channels[i]).Error)
		require.NoError(t, channels[i].AddAbilities(model.DB))
		require.NoError(t, model.DB.Create(&model.Ability{Group: channels[i].Group, Model: "gpt-4-32k", ChannelId: channels[i].Id, Enabled: false}).Error)
	}

	for i, wantModel := range []string{"gpt-3.5-turbo", "gpt-4"} {
		t.Run(tokens[i].Group+" model list intersection", func(t *testing.T) {
			request := httptest.NewRequest(http.MethodGet, "http://localhost/canvas/api/gateway/relay/v1/models?key=untrusted&api_key=untrusted", nil)
			request.Header.Set("X-Canvas-Token-Id", strconv.Itoa(tokens[i].Id))
			request.Header.Set("X-Goog-Api-Key", "untrusted")
			request.Header.Set("X-Api-Key", "untrusted")
			request.AddCookie(cookie)
			recorder := httptest.NewRecorder()
			engine.ServeHTTP(recorder, request)
			require.Equal(t, http.StatusOK, recorder.Code, recorder.Body.String())
			var payload struct {
				Data []struct {
					ID string `json:"id"`
				} `json:"data"`
			}
			require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &payload))
			require.Len(t, payload.Data, 1, "only enabled models in BOTH the selected token's group and model limits belong in the list")
			assert.Equal(t, wantModel, payload.Data[0].ID)
		})
	}
	for i, forbidden := range []string{"gpt-4", "gpt-4o"} {
		t.Run(tokens[i].Group+" rejects model outside token limits", func(t *testing.T) {
			body, err := common.Marshal(gin.H{"model": forbidden, "messages": []gin.H{{"role": "user", "content": "must not reach upstream"}}})
			require.NoError(t, err)
			request := httptest.NewRequest(http.MethodPost, "http://localhost/canvas/api/gateway/relay/v1/chat/completions", bytes.NewReader(body))
			request.Header.Set("Origin", "http://localhost")
			request.Header.Set("Content-Type", "application/json")
			request.Header.Set("X-Canvas-Token-Id", strconv.Itoa(tokens[i].Id))
			request.AddCookie(cookie)
			recorder := httptest.NewRecorder()
			engine.ServeHTTP(recorder, request)
			require.Equal(t, http.StatusForbidden, recorder.Code, recorder.Body.String())
			assert.Zero(t, upstreamCalls.Load())
		})
	}
	var logs []model.Log
	require.NoError(t, model.LOG_DB.Find(&logs).Error)
	assert.Empty(t, logs, "model listing and rejected generation must not create billing rows")
	var unchanged model.User
	require.NoError(t, model.DB.First(&unchanged, user.Id).Error)
	assert.Equal(t, user.Quota, unchanged.Quota)
	assert.Zero(t, unchanged.UsedQuota)
	assert.Zero(t, unchanged.RequestCount)

	totalCharge := 0
	for i, tc := range []struct {
		name   string
		model  string
		stream bool
	}{
		{name: "JSON selects default rather than newest token", model: "gpt-3.5-turbo"},
		{name: "SSE switches token and routing group on the next request", model: "gpt-4", stream: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			payload := gin.H{"model": tc.model, "messages": []gin.H{{"role": "user", "content": "画布 request\nsecond line with \"quotes\""}}, "temperature": 0, "max_tokens": 64, "stream": tc.stream}
			if tc.stream {
				payload["stream_options"] = gin.H{"include_usage": true}
			}
			body, err := common.Marshal(payload)
			require.NoError(t, err)
			request := httptest.NewRequest(http.MethodPost, "http://localhost/canvas/api/gateway/relay/v1/chat/completions", bytes.NewReader(body))
			request.Header.Set("Origin", "http://localhost")
			request.Header.Set("Content-Type", "application/json")
			request.Header.Set("X-Canvas-Token-Id", strconv.Itoa(tokens[i].Id))
			request.Header.Set("Authorization", "Bearer ignored-browser-credential")
			request.Header.Set("X-User-Model-Channel-ID", strconv.Itoa(channels[1-i].Id))
			request.AddCookie(cookie)
			recorder := httptest.NewRecorder()
			engine.ServeHTTP(recorder, request)
			require.Equal(t, http.StatusOK, recorder.Code, recorder.Body.String())
			require.EqualValues(t, i+1, upstreamCalls.Load(), "one upstream request per canvas request")
			observed := <-captured
			require.NoError(t, observed.err)
			assert.Equal(t, "/v1/chat/completions", observed.path)
			assert.Equal(t, "Bearer "+channels[i].Key, observed.header.Get("Authorization"))
			assert.Empty(t, observed.header.Get("Cookie"))
			assert.Empty(t, observed.header.Get("X-Canvas-Token-Id"))
			assert.JSONEq(t, string(body), string(observed.body), "routing and authentication must not consume or truncate the request body")
			if tc.stream {
				assert.Contains(t, recorder.Header().Get("Content-Type"), "text/event-stream")
				assert.Equal(t, streamResponse, recorder.Body.String(), "all content, usage and the terminal SSE event must survive the bridge")
				assert.True(t, recorder.Flushed)
			} else {
				assert.JSONEq(t, jsonResponse, recorder.Body.String())
			}
			// 结算金额以真实 consume 日志为准，测试断言不变量而不是硬编码数值。
			require.NoError(t, model.LOG_DB.Order("id").Find(&logs).Error)
			require.Len(t, logs, i+1, "exactly one durable consume row per successful request, with no duplicate or refund row")
			entry := logs[i]
			assert.Equal(t, model.LogTypeConsume, entry.Type)
			assert.Equal(t, user.Id, entry.UserId)
			assert.Equal(t, tokens[i].Id, entry.TokenId)
			assert.Equal(t, channels[i].Id, entry.ChannelId)
			assert.Equal(t, tokens[i].Group, entry.Group)
			assert.Equal(t, tc.model, entry.ModelName)
			require.Positive(t, entry.Quota)
			totalCharge += entry.Quota
			var after model.User
			require.NoError(t, model.DB.First(&after, user.Id).Error)
			assert.Equal(t, user.Quota-totalCharge, after.Quota)
			assert.Equal(t, totalCharge, after.UsedQuota)
			assert.Equal(t, i+1, after.RequestCount)
			// 令牌 k 的累计扣费等于它那条 consume 日志；未使用的令牌与渠道不能被计费。
			// 令牌额度字段是 int，渠道 UsedQuota 是 int64。
			for tokenIndex := range tokens {
				wantCharge := 0
				if tokenIndex <= i {
					wantCharge = logs[tokenIndex].Quota
				}
				var afterToken model.Token
				require.NoError(t, model.DB.First(&afterToken, tokens[tokenIndex].Id).Error)
				assert.Equal(t, tokenQuota-wantCharge, afterToken.RemainQuota)
				assert.Equal(t, wantCharge, afterToken.UsedQuota)
				var afterChannel model.Channel
				require.NoError(t, model.DB.First(&afterChannel, channels[tokenIndex].Id).Error)
				assert.Equal(t, int64(wantCharge), afterChannel.UsedQuota)
			}
			assert.Equal(t, 100, entry.PromptTokens)
			assert.Equal(t, 20, entry.CompletionTokens)
			assert.Equal(t, tc.stream, entry.IsStream)
			assert.NotEmpty(t, entry.RequestId)
		})
	}
}

func TestInfiniteCanvasTokenEligibility(t *testing.T) {
	now := time.Now().Unix()
	for _, test := range []struct {
		name  string
		token model.Token
		valid bool
	}{
		{"enabled", model.Token{Key: "key", Status: common.TokenStatusEnabled, ExpiredTime: -1, RemainQuota: 1}, true},
		{"expired", model.Token{Key: "key", Status: common.TokenStatusEnabled, ExpiredTime: now - 1, UnlimitedQuota: true}, false},
		{"exhausted", model.Token{Key: "key", Status: common.TokenStatusEnabled, ExpiredTime: -1}, false},
		{"disabled", model.Token{Key: "key", Status: common.TokenStatusDisabled, ExpiredTime: -1, UnlimitedQuota: true}, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			assert.Equal(t, test.valid, infiniteCanvasTokenUsable(&test.token))
		})
	}
}
