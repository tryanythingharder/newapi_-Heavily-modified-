package plugins_test

import (
	"bytes"
	"crypto/sha256"
	"fmt"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	taskplugin "github.com/QuantumNous/new-api/relay/channel/task/jsplugin"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type video88Upload struct {
	Source       string `json:"source"`
	Remark       string `json:"remark"`
	SourceSHA256 string `json:"sourceSha256"`
}

type video88Price struct {
	Model      string                               `json:"model_name"`
	Mode       string                               `json:"billing_mode"`
	Expression string                               `json:"billing_expr"`
	Schema     map[string]jsplugin.UsageFieldSchema `json:"billing_usage_schema"`
}

func load88APIPlugin(t *testing.T) (*jsplugin.LoadedPlugin, video88Upload) {
	t.Helper()
	data, err := os.ReadFile("external/88api-video/plugin.json")
	require.NoError(t, err)
	var upload video88Upload
	require.NoError(t, common.Unmarshal(data, &upload))
	require.NotEmpty(t, upload.Source)
	require.NotEmpty(t, upload.Remark)
	require.Equal(t, fmt.Sprintf("%x", sha256.Sum256([]byte(upload.Source))), upload.SourceSHA256)
	plugin, err := jsplugin.NewRegistry().Register(upload.Source, jsplugin.Options{})
	require.NoError(t, err)
	require.NoError(t, jsplugin.ValidateV1Meta(plugin.Meta))
	return plugin, upload
}

func video88Call(t *testing.T, plugin *jsplugin.LoadedPlugin, hook string, path []string, args ...any) map[string]any {
	t.Helper()
	var result any
	var err error
	if len(path) == 0 {
		result, err = plugin.Engine.Call(t.Context(), hook, args...)
	} else {
		result, err = plugin.Engine.CallPath(t.Context(), hook, path, args...)
	}
	require.NoError(t, err)
	encoded, err := common.Marshal(result)
	require.NoError(t, err)
	var value map[string]any
	require.NoError(t, common.Unmarshal(encoded, &value))
	return value
}

func Test88APIPlugin(t *testing.T) {
	plugin, upload := load88APIPlugin(t)
	t.Run("upload CLI and fixture contract", func(t *testing.T) {
		require.NoError(t, jsplugin.PreflightRoutingConflict(jsplugin.DefaultRegistry.Generation(), plugin))
		assert.True(t, plugin.Meta.SupportsUpstream(jsplugin.UpstreamKindNewAPI))
		_, installed := jsplugin.DefaultRegistry.Generation().Get(plugin.Meta.Key)
		assert.False(t, installed, "the external payload must not install itself")
		filename := filepath.Join(t.TempDir(), "plugin.js")
		require.NoError(t, os.WriteFile(filename, []byte(upload.Source), 0o600))
		var stdout, stderr bytes.Buffer
		require.Zero(t, jsplugin.RunCLI([]string{"lint", filename}, &stdout, &stderr), stderr.String())
		assert.Contains(t, stdout.String(), "plugin 88api-video@1.3.0 is valid")
		stdout.Reset()
		stderr.Reset()
		require.Zero(t, jsplugin.RunCLI([]string{"test", filename, "--fixture", "testdata/88api-video/fixtures.json"}, &stdout, &stderr), stderr.String())
		t.Log(strings.TrimSpace(stdout.String()))
	})

	t.Run("all model profiles and synchronized expressions", func(t *testing.T) {
		data, err := os.ReadFile("testdata/88api-video/pricing.json")
		require.NoError(t, err)
		var snapshot struct {
			Models []video88Price `json:"models"`
		}
		require.NoError(t, common.Unmarshal(data, &snapshot))
		require.Len(t, snapshot.Models, 17)
		require.Len(t, plugin.Meta.Models, len(snapshot.Models))
		registered, err := jsplugin.DefaultRegistry.Register(upload.Source, jsplugin.Options{})
		require.NoError(t, err)
		t.Cleanup(func() { require.NoError(t, jsplugin.DefaultRegistry.Unregister(registered.Meta.Key)) })
		defaults := map[string]struct {
			seconds    float64
			resolution string
		}{
			"gemini-omni-flash": {3, "720p"}, "gemini-omni-flash-1.1": {3, "720p"},
			"grok-imagine-video": {8, "720p"}, "grok-imagine-video-1.5": {8, "720p"},
			"kling-3.0-turbo": {5, "720p"}, "minimax_h3": {5, "480p"}, "minimax-h3-768p": {4, "768p"},
			"SD2.0": {5, "480p"}, "SD2.5": {5, "480p"},
			"seedance-2.0-fast官方版": {4, "720p"}, "seedance-2.0-mini官方版": {5, "480p"},
			"seedance-2.0官方版": {4, "720p"}, "seedance-2.5官方版": {4, "720p"},
			"veo-3.1": {8, "720p"}, "veo-3.1-fast": {8, "720p"},
			"wan3.0-video": {5, "1080P"}, "wan3.0-video-prime": {5, "1080P"},
		}
		unitPrices := map[string][]float64{
			"gemini-omni-flash": {0.2}, "gemini-omni-flash-1.1": {0.2, 0.25, 0.35},
			"grok-imagine-video": {0.1, 0.1}, "grok-imagine-video-1.5": {0.08, 0.16, 0.22},
			"kling-3.0-turbo": {0.99, 1.22, 1.45, 1.83}, "minimax_h3": {0.075, 0.15, 0.2, 0.25, 0.3},
			"minimax-h3-768p": {0.1}, "SD2.0": {0.4, 0.84, 2.1, 4.41}, "SD2.5": {0.58, 1.3, 3.35},
			"seedance-2.0-fast官方版": {0.77}, "seedance-2.0-mini官方版": {0.16, 0.32},
			"seedance-2.0官方版": {0.95}, "seedance-2.5官方版": {1.4},
			"veo-3.1": {0.1, 0.25, 0.35}, "veo-3.1-fast": {0.09, 0.2, 0.25},
			"wan3.0-video": {0.35, 0.6, 0.9}, "wan3.0-video-prime": {0.6, 0.8, 1.6},
		}
		for _, price := range snapshot.Models {
			t.Run(price.Model, func(t *testing.T) {
				require.True(t, slices.Contains(plugin.Meta.Models, price.Model))
				assert.Equal(t, "tiered_expr", price.Mode)
				schema, _ := plugin.Meta.UsageForModel(price.Model)
				require.Len(t, schema, len(price.Schema))
				for key, expected := range price.Schema {
					actual, ok := schema[key]
					require.True(t, ok, key)
					assert.Equal(t, expected.Type, actual.Type, key)
					assert.Equal(t, expected.Unit, actual.Unit, key)
					assert.Equal(t, expected.Enum, actual.Enum, key)
					assert.NotEmpty(t, actual.Description["en"], key)
					assert.NotEmpty(t, actual.Description["zh"], key)
				}
				require.NoError(t, billing_setting.SmokeTestTaskExpr(price.Expression, schema))
				require.NoError(t, model.ValidateModelPricing(price.Model, model.PricingValues{
					"billing_setting.billing_mode": "tiered_expr",
					"billing_setting.billing_expr": price.Expression,
				}))
				request := map[string]any{"model": price.Model, "prompt": "A sailboat at sunset"}
				if price.Model == "SD2.5" {
					request["ratio"] = "16:9"
				}
				decoded := video88Call(t, plugin, "protocols", []string{"openai_video", "decodeRequest"}, map[string]any{
					"model": price.Model, "body": map[string]any{"kind": "json", "value": request},
				})
				body, ok := decoded["requestBody"].(map[string]any)
				require.True(t, ok)
				assert.Equal(t, defaults[price.Model].seconds, body["duration"])
				assert.Equal(t, defaults[price.Model].resolution, body["resolution"])
				ctx := map[string]any{"model": price.Model, "upstreamModel": price.Model, "baseUrl": "https://api.example", "apiKey": "fake-test-key", "requestBody": body}
				descriptor := video88Call(t, plugin, "buildSubmitRequest", nil, ctx)
				assert.Equal(t, body, descriptor["body"], "normalization must remain stable after decoding")
				facts := video88Call(t, plugin, "extractUsage", nil, ctx)
				assert.Len(t, facts, len(schema))
				assert.Equal(t, defaults[price.Model].seconds, facts["seconds"])
				field := "resolution"
				if price.Model == "minimax-h3-768p" {
					field = "output_resolution"
				}
				assert.Equal(t, defaults[price.Model].resolution, facts[field])
				require.Len(t, unitPrices[price.Model], len(schema[field].Enum))
				for index, resolution := range schema[field].Enum {
					tierBody := map[string]any{"model": price.Model, "prompt": "A sailboat", "duration": defaults[price.Model].seconds, "ratio": "16:9", "resolution": resolution}
					ctx["requestBody"] = tierBody
					tierFacts := video88Call(t, plugin, "extractUsage", nil, ctx)
					assert.Equal(t, resolution, tierFacts[field])
					result, trace, err := billingexpr.RunExprWithRequest(price.Expression, billingexpr.TokenParams{}, billingexpr.RequestInput{Usage: tierFacts})
					require.NoError(t, err)
					assert.InDelta(t, defaults[price.Model].seconds*unitPrices[price.Model][index], result, 1e-9, resolution)
					assert.NotEmpty(t, trace.MatchedTier)
					tierFacts["seconds"] = float64(0)
					zero, _, err := billingexpr.RunExprWithRequest(price.Expression, billingexpr.TokenParams{}, billingexpr.RequestInput{Usage: tierFacts})
					require.NoError(t, err)
					assert.Zero(t, zero)
				}
			})
		}
	})

	t.Run("Google image bodies are not limited by a clone utility", func(t *testing.T) {
		image := "data:image/png;base64," + strings.Repeat("QUJD", (1<<20)/4+1)
		body := map[string]any{"model": "gemini-omni-flash", "image": image, "metadata": map[string]any{"resolution": "720p"}}
		decoded := video88Call(t, plugin, "protocols", []string{"openai_video", "decodeRequest"}, map[string]any{
			"model": "gemini-omni-flash", "body": map[string]any{"kind": "json", "value": body},
		})
		request, ok := decoded["requestBody"].(map[string]any)
		require.True(t, ok)
		assert.Equal(t, []any{image}, request["images"])
		assert.Equal(t, map[string]any{"resolution": "720p"}, body["metadata"])
		assert.NotContains(t, body, "duration", "normalization must not mutate host-owned input")
	})

	t.Run("Wan media normalization remains stable with empty reference aliases", func(t *testing.T) {
		for _, name := range []string{"wan3.0-video", "wan3.0-video-prime"} {
			t.Run(name, func(t *testing.T) {
				media := []any{map[string]any{"type": "reference_audio", "url": "https://media.example/audio.wav"}}
				request := map[string]any{
					"model": name, "prompt": "A sailboat",
					"media":    media,
					"metadata": map[string]any{"referenceAudios": []any{}},
				}
				decoded := video88Call(t, plugin, "protocols", []string{"openai_video", "decodeRequest"}, map[string]any{
					"model": name, "body": map[string]any{"kind": "json", "value": request},
				})
				body, ok := decoded["requestBody"].(map[string]any)
				require.True(t, ok)
				// The documented media array is the single source of Wan media; it
				// must not also be repeated as metadata reference fields.
				assert.Equal(t, media, body["media"])
				assert.NotContains(t, body, "metadata")
				assert.Equal(t, map[string]any{"referenceAudios": []any{}}, request["metadata"])
				ctx := map[string]any{"model": name, "upstreamModel": name, "requestBody": body, "baseUrl": "https://api.example", "apiKey": "fake-test-key"}
				descriptor := video88Call(t, plugin, "buildSubmitRequest", nil, ctx)
				assert.Equal(t, body, descriptor["body"])
				facts := video88Call(t, plugin, "extractUsage", nil, ctx)
				assert.Equal(t, map[string]any{"seconds": float64(5), "resolution": "1080P"}, facts)
			})
		}
	})

	t.Run("the plugin bounds the Wan duration before usage checks", func(t *testing.T) {
		for _, mode := range []string{"native request", "decoded request"} {
			t.Run(mode, func(t *testing.T) {
				request := map[string]any{"model": "wan3.0-video", "prompt": "Clouds moving", "seconds": "999", "metadata": map[string]any{"resolution": "720p"}}
				if mode == "decoded request" {
					decoded := video88Call(t, plugin, "protocols", []string{"openai_video", "decodeRequest"}, map[string]any{
						"model": "wan3.0-video", "body": map[string]any{"kind": "json", "value": request},
					})
					request = decoded["requestBody"].(map[string]any)
				}
				c, _ := gin.CreateTestContext(httptest.NewRecorder())
				c.Request = httptest.NewRequest("POST", "/v1/videos", nil)
				c.Set("task_request", request)
				info := &relaycommon.RelayInfo{
					OriginModelName: "wan3.0-video",
					TaskRelayInfo:   &relaycommon.TaskRelayInfo{Action: "text_to_video", PublicTaskID: "task_fixture"},
					ChannelMeta: &relaycommon.ChannelMeta{
						UpstreamModelName: "wan3.0-video",
						ChannelBaseUrl:    "https://api.example",
						ApiKey:            "fake-test-key",
					},
				}
				adaptor := taskplugin.New(plugin)
				adaptor.Init(info)
				// The host no longer interprets request quantities; the plugin owns
				// them. A length the model does not offer must still be bounded
				// before it becomes a billing multiplier.
				err := adaptor.ValidateRequestAndSetAction(c, info)
				require.Nil(t, err)
				facts, usageErr := adaptor.ExtractUsageFactsValidated(c, info)
				require.NoError(t, usageErr)
				assert.Equal(t, map[string]any{"seconds": float64(30), "resolution": "720P"}, facts)
			})
		}
	})
}
