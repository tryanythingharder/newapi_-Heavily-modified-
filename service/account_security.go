package service

import (
	"html"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/oauth"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
)

func UnbindAccountOAuth(identity AuthIdentity, providerID int) error {
	enabled := model.AccountLoginMethods{
		Password: common.PasswordLoginEnabled,
		Passkey:  system_setting.PasskeySettingsSnapshot().Enabled,
		WeChat:   common.WeChatAuthEnabled,
	}
	for _, provider := range oauth.GetAllProviders() {
		if !provider.IsEnabled() {
			continue
		}
		if custom, ok := provider.(*oauth.GenericOAuthProvider); ok {
			enabled.CustomProviderIDs = append(enabled.CustomProviderIDs, custom.GetProviderId())
		} else {
			enabled.OAuthColumns = append(enabled.OAuthColumns, provider.ProviderUserIDColumn())
		}
	}
	return model.UnbindUserOAuthForSession(identity, providerID, enabled)
}

// AccountMailLanguage is the language of mail about a user's account: the
// language the user saved, else the one the request stated.
func AccountMailLanguage(c *gin.Context, userId int) string {
	if lang := model.GetUserLanguage(userId); lang != "" {
		return lang
	}
	return i18n.StatedLang(c)
}

// NotifyAccountSecurityChange never includes credentials or tokens. The caller
// records delivery failure independently from the already-committed change.
// eventKey names the change; the notice is written in lang (see
// AccountMailLanguage).
func NotifyAccountSecurityChange(lang, email, eventKey string, eventArgs ...map[string]any) error {
	if email == "" {
		return nil
	}
	event := html.EscapeString(i18n.Translate(lang, eventKey, eventArgs...))
	subject := i18n.Translate(lang, i18n.MsgEmailSecurityNoticeSubject, map[string]any{"SystemName": common.SystemName})
	serverURL := strings.TrimRight(strings.TrimSpace(system_setting.ServerAddress), "/")
	actionURL := ""
	if serverURL != "" {
		actionURL = serverURL + "/security"
	}
	actionLabel := "Review security settings"
	lowerLang := strings.ToLower(strings.TrimSpace(lang))
	if strings.HasPrefix(lowerLang, "zh-tw") || strings.HasPrefix(lowerLang, "zh-hk") {
		actionLabel = "前往帳戶安全設定"
	} else if strings.HasPrefix(lowerLang, "zh") {
		actionLabel = "前往账户安全设置"
	}
	content := common.RenderBrandedEmailHTML(common.BrandedEmailOptions{
		Lang:         lang,
		SystemName:   common.SystemName,
		ServerURL:    serverURL,
		Category:     common.EmailCategorySecurity,
		Title:        subject,
		CalloutHTML:  i18n.Translate(lang, i18n.MsgEmailSecurityNoticeChanged, map[string]any{"Event": event}),
		ActionLabel:  actionLabel,
		ActionURL:    actionURL,
		FootnoteHTML: i18n.Translate(lang, i18n.MsgEmailSecurityNoticeAdvice),
	})
	return common.SendEmail(subject, email, content)
}
