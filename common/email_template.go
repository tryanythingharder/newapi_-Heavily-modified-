package common

import (
	"fmt"
	"html"
	"strings"
)

// EmailTemplateCategory controls the header badge tone and accent color of a
// transactional email rendered by RenderBrandedEmailHTML.
type EmailTemplateCategory string

const (
	EmailCategoryVerification  EmailTemplateCategory = "verification"
	EmailCategorySecurity      EmailTemplateCategory = "security"
	EmailCategoryPasswordReset EmailTemplateCategory = "password_reset"
	EmailCategoryNotification  EmailTemplateCategory = "notification"
)

// BrandedEmailOptions configures a RelayCat paper-ink-vermilion HTML email card
// using 100% inline CSS + table layout for maximum compatibility across QQ Mail,
// 163 Mail, Gmail, Apple Mail, and Outlook.
type BrandedEmailOptions struct {
	Lang       string
	SystemName string
	ServerURL  string
	Category   EmailTemplateCategory
	// Title is rendered in the card heading (plain text; escaped automatically).
	Title string
	// IntroHTML is an optional lead paragraph (caller-controlled trusted/translated HTML).
	IntroHTML string
	// CalloutLabel is an optional kicker displayed inside the highlighted callout box.
	CalloutLabel string
	// CalloutHTML is rendered inside a prominent ink-bordered callout box.
	CalloutHTML string
	// Code is rendered inside a large monospace OTP box using a bare <strong>{{Code}}</strong>
	// element so email clients display it crisply and existing code-extraction tests match.
	Code string
	// CodeLabel overrides the small monospace kicker above the OTP box.
	CodeLabel string
	// CodeCaptionHTML is an optional line below the OTP box (e.g. translated caption).
	CodeCaptionHTML string
	// ActionLabel & ActionURL render a primary CTA button when both are non-empty.
	ActionLabel string
	ActionURL   string
	// FallbackURL renders a dashed monospace copyable link box when non-empty.
	FallbackLabelHTML string
	FallbackURL       string
	// BodyParagraphsHTML are extra trusted/translated HTML paragraphs rendered below the main block.
	BodyParagraphsHTML []string
	// FootnoteHTML is rendered below a dashed divider (validity window / security advice).
	FootnoteHTML string
}

type emailTemplateCopy struct {
	badgeVerification  string
	badgeSecurity      string
	badgePasswordReset string
	badgeNotification  string
	codeKicker         string
	securityKicker     string
	footerAuto         string
	visitSite          string
}

func resolveEmailCopy(lang string) emailTemplateCopy {
	lower := strings.ToLower(strings.TrimSpace(lang))
	if strings.HasPrefix(lower, "zh-tw") || strings.HasPrefix(lower, "zh-hk") || strings.HasPrefix(lower, "zh-hant") {
		return emailTemplateCopy{
			badgeVerification:  "驗證碼",
			badgeSecurity:      "安全提醒",
			badgePasswordReset: "重設密碼",
			badgeNotification:  "站內通知",
			codeKicker:         "ONE-TIME CODE · 一次性驗證碼",
			securityKicker:     "SECURITY EVENT · 帳戶安全事件",
			footerAuto:         "此郵件由系統自動發送，請勿直接回覆。",
			visitSite:          "造訪主站",
		}
	}
	if strings.HasPrefix(lower, "zh") {
		return emailTemplateCopy{
			badgeVerification:  "验证码",
			badgeSecurity:      "安全提醒",
			badgePasswordReset: "密码重置",
			badgeNotification:  "站内通知",
			codeKicker:         "ONE-TIME CODE · 一次性验证码",
			securityKicker:     "SECURITY EVENT · 账户安全事件",
			footerAuto:         "此邮件由系统自动发送，请勿直接回复。",
			visitSite:          "访问主站",
		}
	}
	return emailTemplateCopy{
		badgeVerification:  "VERIFICATION",
		badgeSecurity:      "SECURITY",
		badgePasswordReset: "PASSWORD RESET",
		badgeNotification:  "NOTICE",
		codeKicker:         "ONE-TIME VERIFICATION CODE",
		securityKicker:     "ACCOUNT SECURITY EVENT",
		footerAuto:         "Automated message — please do not reply directly.",
		visitSite:          "Open portal",
	}
}

func resolveEmailBadge(category EmailTemplateCategory, copy emailTemplateCopy) (label, bg, fg string) {
	switch category {
	case EmailCategorySecurity:
		return copy.badgeSecurity, "#7AE5B5", "#0A0A0A"
	case EmailCategoryPasswordReset:
		return copy.badgePasswordReset, "#FF4F1F", "#FFFFFF"
	case EmailCategoryNotification:
		return copy.badgeNotification, "#F2EFE6", "#0A0A0A"
	default:
		return copy.badgeVerification, "#FFD23F", "#0A0A0A"
	}
}

func safeHTTPURL(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if strings.HasPrefix(trimmed, "https://") || strings.HasPrefix(trimmed, "http://") {
		return strings.TrimRight(trimmed, "/")
	}
	return ""
}

// RenderBrandedEmailHTML renders a responsive, 100% inline-CSS RelayCat paper-ink
// transactional email card suitable for QQ Mail, 163 Mail, Gmail, Apple Mail, and Outlook.
func RenderBrandedEmailHTML(opts BrandedEmailOptions) string {
	const (
		fontSans = "-apple-system,BlinkMacSystemFont,'PingFang SC','Hiragino Sans GB','Microsoft YaHei','Segoe UI',Roboto,Helvetica,Arial,sans-serif"
		fontMono = "ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,'Liberation Mono','Courier New',monospace"
	)

	systemName := strings.TrimSpace(opts.SystemName)
	if systemName == "" {
		OptionMapRWMutex.RLock()
		systemName = strings.TrimSpace(SystemName)
		OptionMapRWMutex.RUnlock()
	}
	if systemName == "" {
		systemName = "RelayCat"
	}

	serverURL := safeHTTPURL(opts.ServerURL)
	if serverURL == "" {
		OptionMapRWMutex.RLock()
		serverURL = safeHTTPURL(OptionMap["ServerAddress"])
		OptionMapRWMutex.RUnlock()
	}

	copy := resolveEmailCopy(opts.Lang)
	badgeLabel, badgeBG, badgeFG := resolveEmailBadge(opts.Category, copy)

	escapedBrand := html.EscapeString(systemName)
	initial := "R"
	if runes := []rune(systemName); len(runes) > 0 {
		initial = html.EscapeString(strings.ToUpper(string(runes[0])))
	}

	var b strings.Builder
	b.Grow(4096)

	b.WriteString(`<!DOCTYPE html>`)
	b.WriteString(`<html lang="`)
	if strings.HasPrefix(strings.ToLower(opts.Lang), "zh") {
		b.WriteString("zh-CN")
	} else {
		b.WriteString("en")
	}
	b.WriteString(`"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>`)
	fmt.Fprintf(&b, `<body style="margin:0;padding:0;background-color:#EAE5DA;font-family:%s;color:#141413;-webkit-font-smoothing:antialiased;">`, fontSans)

	// Outer centering wrapper
	b.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#EAE5DA;width:100%;">`)
	b.WriteString(`<tr><td align="center" style="padding:28px 14px;">`)

	// Main ink-bordered paper card
	b.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;background-color:#FBF9F3;border:2px solid #0A0A0A;border-radius:16px;overflow:hidden;box-shadow:5px 5px 0 #0A0A0A;">`)

	// Top matte obsidian header with vermilion accent bottom border
	b.WriteString(`<tr><td style="background-color:#141413;padding:18px 24px;border-bottom:3px solid #FF4F1F;">`)
	b.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>`)
	// Brand monogram + title
	b.WriteString(`<td align="left" valign="middle">`)
	b.WriteString(`<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>`)
	fmt.Fprintf(&b, `<td valign="middle" style="padding-right:10px;"><span style="display:inline-block;width:30px;height:30px;line-height:30px;text-align:center;background-color:#FF4F1F;color:#FFFFFF;font-family:%s;font-size:15px;font-weight:800;border-radius:8px;border:1.5px solid #F2EFE6;">%s</span></td>`, fontMono, initial)
	fmt.Fprintf(&b, `<td valign="middle"><div style="font-size:17px;font-weight:800;letter-spacing:-0.02em;color:#F2EFE6;line-height:1.15;">%s</div><div style="font-family:%s;font-size:10px;letter-spacing:0.12em;color:#A8A296;text-transform:uppercase;margin-top:2px;">API GATEWAY</div></td>`, escapedBrand, fontMono)
	b.WriteString(`</tr></table>`)
	b.WriteString(`</td>`)
	// Category pill badge
	fmt.Fprintf(&b, `<td align="right" valign="middle"><span style="display:inline-block;background-color:%s;color:%s;font-family:%s;font-size:11px;font-weight:800;letter-spacing:0.06em;padding:5px 11px;border-radius:999px;border:1.5px solid #0A0A0A;white-space:nowrap;">%s</span></td>`, badgeBG, badgeFG, fontMono, html.EscapeString(badgeLabel))
	b.WriteString(`</tr></table>`)
	b.WriteString(`</td></tr>`)

	// Main paper body
	b.WriteString(`<tr><td style="padding:26px 24px 22px;background-color:#FBF9F3;">`)

	if title := strings.TrimSpace(opts.Title); title != "" {
		fmt.Fprintf(&b, `<h1 style="margin:0 0 12px;font-size:20px;line-height:1.35;font-weight:800;letter-spacing:-0.02em;color:#0A0A0A;">%s</h1>`, html.EscapeString(title))
	}

	if intro := strings.TrimSpace(opts.IntroHTML); intro != "" {
		fmt.Fprintf(&b, `<p style="margin:0 0 18px;font-size:14.5px;line-height:1.7;color:#2A2825;">%s</p>`, intro)
	}

	// Highlighted OTP code card
	if code := strings.TrimSpace(opts.Code); code != "" {
		kicker := strings.TrimSpace(opts.CodeLabel)
		if kicker == "" {
			kicker = copy.codeKicker
		}
		b.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px;background-color:#FFFFFF;border:2px solid #0A0A0A;border-radius:12px;box-shadow:3px 3px 0 #FF4F1F;">`)
		b.WriteString(`<tr><td align="center" style="padding:18px 20px;">`)
		fmt.Fprintf(&b, `<div style="font-family:%s;font-size:10.5px;font-weight:700;letter-spacing:0.12em;color:#6E6A60;text-transform:uppercase;margin-bottom:10px;">%s</div>`, fontMono, html.EscapeString(kicker))
		fmt.Fprintf(&b, `<div style="font-family:%s;font-size:32px;font-weight:800;letter-spacing:8px;line-height:1.25;color:#0A0A0A;padding:4px 0;"><strong>%s</strong></div>`, fontMono, html.EscapeString(code))
		if caption := strings.TrimSpace(opts.CodeCaptionHTML); caption != "" {
			fmt.Fprintf(&b, `<div style="margin-top:8px;font-size:12.5px;color:#5A564D;">%s</div>`, caption)
		}
		b.WriteString(`</td></tr></table>`)
	}

	// Highlighted callout box (security events / important notifications)
	if callout := strings.TrimSpace(opts.CalloutHTML); callout != "" {
		kicker := strings.TrimSpace(opts.CalloutLabel)
		if kicker == "" && opts.Category == EmailCategorySecurity {
			kicker = copy.securityKicker
		}
		calloutBG := "#FFF6EE"
		calloutAccent := "#FF4F1F"
		if opts.Category == EmailCategoryNotification {
			calloutBG = "#FFFFFF"
			calloutAccent = "#0A0A0A"
		}
		fmt.Fprintf(&b, `<table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px;background-color:%s;border:1.5px solid #0A0A0A;border-left:5px solid %s;border-radius:10px;">`, calloutBG, calloutAccent)
		b.WriteString(`<tr><td style="padding:14px 16px;">`)
		if kicker != "" {
			fmt.Fprintf(&b, `<div style="font-family:%s;font-size:10.5px;font-weight:700;letter-spacing:0.1em;color:%s;text-transform:uppercase;margin-bottom:6px;">%s</div>`, fontMono, calloutAccent, html.EscapeString(kicker))
		}
		fmt.Fprintf(&b, `<div style="font-size:14.5px;line-height:1.68;font-weight:600;color:#141413;">%s</div>`, callout)
		b.WriteString(`</td></tr></table>`)
	}

	// Extra paragraphs
	for _, para := range opts.BodyParagraphsHTML {
		if trimmed := strings.TrimSpace(para); trimmed != "" {
			fmt.Fprintf(&b, `<p style="margin:0 0 14px;font-size:14px;line-height:1.7;color:#2A2825;">%s</p>`, trimmed)
		}
	}

	// Primary action CTA button
	if actionURL := safeHTTPURL(opts.ActionURL); actionURL != "" && strings.TrimSpace(opts.ActionLabel) != "" {
		btnBG := "#0A0A0A"
		btnFG := "#F2EFE6"
		btnShadow := "#FF4F1F"
		if opts.Category == EmailCategoryPasswordReset {
			btnBG = "#FF4F1F"
			btnFG = "#FFFFFF"
			btnShadow = "#0A0A0A"
		}
		b.WriteString(`<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 18px;"><tr><td>`)
		fmt.Fprintf(&b, `<a href="%s" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:%s;color:%s;font-size:14px;font-weight:700;text-decoration:none;padding:11px 22px;border-radius:10px;border:2px solid #0A0A0A;box-shadow:3px 3px 0 %s;">%s &rarr;</a>`, html.EscapeString(actionURL), btnBG, btnFG, btnShadow, html.EscapeString(strings.TrimSpace(opts.ActionLabel)))
		b.WriteString(`</td></tr></table>`)
	}

	// Copyable fallback URL box (e.g. password reset link)
	if fallbackURL := safeHTTPURL(opts.FallbackURL); fallbackURL != "" {
		b.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;background-color:#F2EFE6;border:1.5px dashed #9A9386;border-radius:10px;">`)
		b.WriteString(`<tr><td style="padding:12px 14px;">`)
		if label := strings.TrimSpace(opts.FallbackLabelHTML); label != "" {
			fmt.Fprintf(&b, `<div style="font-size:12px;line-height:1.55;color:#5A564D;margin-bottom:6px;">%s</div>`, label)
		}
		fmt.Fprintf(&b, `<div style="font-family:%s;font-size:11.5px;line-height:1.5;word-break:break-all;color:#141413;"><a href="%s" target="_blank" rel="noopener noreferrer" style="color:#C9360C;text-decoration:underline;">%s</a></div>`, fontMono, html.EscapeString(fallbackURL), html.EscapeString(fallbackURL))
		b.WriteString(`</td></tr></table>`)
	}

	// Footnote / validity / security advice below a crisp dashed hairline
	if footnote := strings.TrimSpace(opts.FootnoteHTML); footnote != "" {
		b.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;border-top:1.5px dashed #CFC8B8;">`)
		fmt.Fprintf(&b, `<tr><td style="padding-top:14px;font-size:12.5px;line-height:1.65;color:#5A564D;">%s</td></tr>`, footnote)
		b.WriteString(`</table>`)
	}

	b.WriteString(`</td></tr>`)

	// Paper footer strip
	b.WriteString(`<tr><td style="background-color:#F2EFE6;padding:14px 24px;border-top:1.5px solid #DED7C8;">`)
	b.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>`)
	fmt.Fprintf(&b, `<td align="left" valign="middle" style="font-size:11.5px;line-height:1.5;color:#6E6A60;"><strong style="color:#141413;">%s</strong> &middot; %s</td>`, escapedBrand, html.EscapeString(copy.footerAuto))
	if serverURL != "" {
		fmt.Fprintf(&b, `<td align="right" valign="middle" style="white-space:nowrap;padding-left:12px;"><a href="%s" target="_blank" rel="noopener noreferrer" style="font-family:%s;font-size:11.5px;font-weight:700;color:#FF4F1F;text-decoration:none;">%s &nearr;</a></td>`, html.EscapeString(serverURL), fontMono, html.EscapeString(copy.visitSite))
	}
	b.WriteString(`</tr></table>`)
	b.WriteString(`</td></tr>`)

	b.WriteString(`</table>`)
	b.WriteString(`</td></tr></table>`)
	b.WriteString(`</body></html>`)

	return b.String()
}

// FormatPlainTextAsEmailHTML safely escapes plain text (or light newline-separated
// notification text) into clean HTML paragraphs/breaks for RenderBrandedEmailHTML.
func FormatPlainTextAsEmailHTML(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	// Preserve already-formatted HTML fragments from custom templates as-is when
	// callers explicitly pass HTML tags, otherwise escape and preserve line breaks.
	if strings.Contains(trimmed, "<p>") || strings.Contains(trimmed, "<br") || strings.Contains(trimmed, "<div") {
		return trimmed
	}
	escaped := html.EscapeString(trimmed)
	return strings.ReplaceAll(escaped, "\n", "<br>")
}
