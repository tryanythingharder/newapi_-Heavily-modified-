package common

import (
	"regexp"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestRenderBrandedEmailHTMLIncludesInlinePaperInkCardAndBareStrongCode(t *testing.T) {
	htmlOut := RenderBrandedEmailHTML(BrandedEmailOptions{
		Lang:        "zh-CN",
		SystemName:  "RelayCat",
		ServerURL:   "https://relaycat.best",
		Category:    EmailCategoryVerification,
		Title:       "RelayCat邮箱绑定确认",
		IntroHTML:   "请确认将此邮箱地址绑定到您的账户。",
		Code:        "482910",
		FootnoteHTML: "验证码 10 分钟内有效。",
	})

	require.Contains(t, htmlOut, "background-color:#141413")
	require.Contains(t, htmlOut, "border-bottom:3px solid #FF4F1F")
	require.Contains(t, htmlOut, "background-color:#FBF9F3")
	require.Contains(t, htmlOut, "RelayCat")
	require.Contains(t, htmlOut, "https://relaycat.best")

	// Existing controller/security tests extract codes via `<strong>([0-9]{6})</strong>`
	// and `<strong>([0-9a-f]{6})</strong>`; the code tag must stay bare.
	match := regexp.MustCompile(`<strong>([0-9]{6})</strong>`).FindStringSubmatch(htmlOut)
	require.Len(t, match, 2)
	require.Equal(t, "482910", match[1])
}

func TestRenderBrandedEmailHTMLEscapesUntrustedTitleAndIgnoresUnsafeURLs(t *testing.T) {
	htmlOut := RenderBrandedEmailHTML(BrandedEmailOptions{
		Lang:        "en",
		SystemName:  "<b>RelayCat</b>",
		ServerURL:   "javascript:alert(1)",
		Category:    EmailCategorySecurity,
		Title:       "<script>alert(1)</script>",
		CalloutHTML: "Your account security settings have changed: &lt;b&gt;Corp&lt;/b&gt;.",
		ActionLabel: "Open Security",
		ActionURL:   "javascript:alert(2)",
	})

	require.NotContains(t, htmlOut, "<script>")
	require.NotContains(t, htmlOut, "javascript:")
	require.Contains(t, htmlOut, "&lt;script&gt;alert(1)&lt;/script&gt;")
	require.Contains(t, htmlOut, "&lt;b&gt;RelayCat&lt;/b&gt;")
	require.Contains(t, htmlOut, "Your account security settings have changed: &lt;b&gt;Corp&lt;/b&gt;.")
}
