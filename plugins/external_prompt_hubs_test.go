package plugins_test

import (
	"crypto/sha256"
	"fmt"
	"os"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// TestPromptHubsKlingVideoV4 pins the upload envelope, the declared usage
// facts, the fixture contract, and the per-second × resolution billing
// expression used for kling-video-v4.
func TestPromptHubsKlingVideoV4(t *testing.T) {
	data, err := os.ReadFile("external/prompt-hubs-video/plugin.json")
	require.NoError(t, err)
	var upload struct {
		Source       string `json:"source"`
		Remark       string `json:"remark"`
		SourceSHA256 string `json:"sourceSha256"`
	}
	require.NoError(t, common.Unmarshal(data, &upload))
	require.NotEmpty(t, upload.Source)
	require.NotEmpty(t, upload.Remark)
	require.Equal(t, fmt.Sprintf("%x", sha256.Sum256([]byte(upload.Source))), upload.SourceSHA256)

	plugin, err := jsplugin.NewRegistry().Register(upload.Source, jsplugin.Options{})
	require.NoError(t, err)
	require.NoError(t, jsplugin.ValidateV1Meta(plugin.Meta))
	assert.Equal(t, "prompt-hubs-video", plugin.Meta.Key)
	assert.Contains(t, plugin.Meta.Models, "kling-video-v4")

	schema, _ := plugin.Meta.UsageForModel("kling-video-v4")
	require.NotNil(t, schema)
	require.Contains(t, schema, "seconds")
	require.Contains(t, schema, "resolution")
	require.Contains(t, schema, "reference_seconds")

	fixtures, err := os.ReadFile("external/prompt-hubs-video/fixtures.json")
	require.NoError(t, err)
	report, err := jsplugin.ReplayFixture(t.Context(), upload.Source, fixtures)
	require.NoError(t, err)
	assert.Equal(t, report.Total, report.Passed)

	// ValidateModelPricing resolves the schema through the process registry, so
	// install this plugin there for the duration of the test.
	registered, err := jsplugin.DefaultRegistry.Register(upload.Source, jsplugin.Options{})
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, jsplugin.DefaultRegistry.Unregister(registered.Meta.Key)) })

	expression := `u("resolution") == "720p" ? tier("720p", u("seconds") * 0.3) : tier("1080p", u("seconds") * 0.4)`
	require.NoError(t, billing_setting.SmokeTestTaskExpr(expression, schema))
	require.NoError(t, model.ValidateModelPricing("kling-video-v4", model.PricingValues{
		"billing_setting.billing_mode": "tiered_expr",
		"billing_setting.billing_expr": expression,
	}))

	facts := map[string]any{"seconds": float64(8), "resolution": "1080p", "reference_seconds": float64(0)}
	cost, trace, err := billingexpr.RunExprWithRequest(expression, billingexpr.TokenParams{}, billingexpr.RequestInput{Usage: facts})
	require.NoError(t, err)
	assert.InDelta(t, 3.2, cost, 1e-9)
	assert.Equal(t, "1080p", trace.MatchedTier)

	facts["resolution"] = "720p"
	cost, trace, err = billingexpr.RunExprWithRequest(expression, billingexpr.TokenParams{}, billingexpr.RequestInput{Usage: facts})
	require.NoError(t, err)
	assert.InDelta(t, 2.4, cost, 1e-9)
	assert.Equal(t, "720p", trace.MatchedTier)
}
