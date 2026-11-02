package common

import (
	"regexp"
	"strings"
	"unicode/utf8"
)

const maxUserFacingMessageRunes = 200

// Only these complete sentences may select a public validation message. Values
// are host-owned literals, never the original text or a captured field/value.
var userFacingValidationMessages = map[string]string{
	"model is required":                                    "model is required",
	"model_name is required":                               "model_name is required",
	"task_id is required":                                  "task_id is required",
	"conflicting Content-Type headers":                     "conflicting Content-Type headers",
	"request body is too large":                            "request body is too large",
	"decoded request is missing a model":                   "model is required",
	"model is not allowed on this route":                   "model is not allowed on this route",
	"JSON body required":                                   "JSON body required",
	"JSON or multipart body required":                      "JSON or multipart body required",
	"this route requires a JSON body":                      "this route requires a JSON body",
	"this route requires a JSON or multipart body":         "this route requires a JSON or multipart body",
	"request body must be an object":                       "request body must be an object",
	"prompt is required":                                   "prompt is required",
	"image is required":                                    "image is required",
	"a reference image is required":                        "a reference image is required",
	"tools are not supported":                              "tools are not supported",
	"tools are not supported by this model":                "tools are not supported by this model",
	"tools must be an array of objects with a string type": "tools must be an array of objects with a string type",
	"input_reference must be provided once":                "input_reference must be provided once",
	"input_reference must be image/jpeg or image/png":      "input_reference must be image/jpeg or image/png",
	"reference_images must be an array":                    "reference_images must be an array",
	"reference_audios must be an array":                    "reference_audios must be an array",
	"reference-to-video supports resolution 480p or 720p":  "reference-to-video supports resolution 480p or 720p",
	"wan2.6-image editing requires a reference image; use wan2.6-t2i for text-to-image": "a reference image is required",
	"参考音频时长至少需要 1.8 秒，请更换音频后重新提交。":                                                      "参考音频时长至少需要 1.8 秒，请更换音频后重新提交。",
	"seconds must be 5":                                   "seconds must be 5",
	"seconds must be 5 or 10":                             "seconds must be 5 or 10",
	"seconds must be one of 4, 6, or 8":                   "seconds must be one of 4, 6, or 8",
	"durationSeconds must be one of 4, 6, or 8":           "durationSeconds must be one of 4, 6, or 8",
	"seconds must be an integer from 3 to 10":             "seconds must be an integer from 3 to 10",
	"seconds must be an integer from 4 to 30":             "seconds must be an integer from 4 to 30",
	"seconds must be between 1 and 3600":                  "seconds must be between 1 and 3600",
	"seconds must be -1 or between 1 and 3600":            "seconds must be -1 or between 1 and 3600",
	"duration must be a number":                           "duration must be a number",
	"duration must be a positive integer of at most 3600": "duration must be a positive integer of at most 3600",
	"duration must be an integer from 3 to 30":            "duration must be an integer from 3 to 30",
}

// A model identifier may precede only the specific constraints below. It is
// discarded, not echoed. Enum choices and numeric bounds are finite literals;
// there is deliberately no generic "field must ..." or "not allowed" matcher.
const userFacingModelPrefix = `(?:[A-Za-z0-9][A-Za-z0-9._-]{0,127} )?`

var userFacingValidationPatterns = []struct {
	pattern *regexp.Regexp
	message string
}{
	{regexp.MustCompile(`^request body exceeds [0-9]{1,9} MB: request body too large$`), "request body is too large"},
	{regexp.MustCompile(`^model "[A-Za-z0-9][A-Za-z0-9._-]{0,127}" is (?:not allowed on this route|not served by this plugin)$`), "model is not allowed on this route"},
	{regexp.MustCompile(`^` + userFacingModelPrefix + `requires a reference image$`), "a reference image is required"},
	{regexp.MustCompile(`^` + userFacingModelPrefix + `resolution must be one of 480[pP], 720[pP]$`), "resolution must be one of 480p, 720p"},
	{regexp.MustCompile(`^` + userFacingModelPrefix + `resolution must be one of 480[pP], 720[pP], 1080[pP]$`), "resolution must be one of 480p, 720p, 1080p"},
	{regexp.MustCompile(`^` + userFacingModelPrefix + `resolution must be one of 480[pP], 1080[pP]$`), "resolution must be one of 480p, 1080p"},
	{regexp.MustCompile(`^` + userFacingModelPrefix + `resolution must be one of 720[pP], 1080[pP]$`), "resolution must be one of 720p, 1080p"},
	{regexp.MustCompile(`^` + userFacingModelPrefix + `resolution must be one of 720p, 1080p, (?:or )?4k$`), "resolution must be one of 720p, 1080p, or 4k"},
	{regexp.MustCompile(`^` + userFacingModelPrefix + `resolution must be one of 360p, 720p, 1080p, 4k$`), "resolution must be one of 360p, 720p, 1080p, 4k"},
	{regexp.MustCompile(`^` + userFacingModelPrefix + `resolution must be 768P or 2K$`), "resolution must be 768P or 2K"},
	{regexp.MustCompile(`^` + userFacingModelPrefix + `duration must be an integer between 1 and 15$`), "duration must be an integer between 1 and 15"},
	{regexp.MustCompile(`^` + userFacingModelPrefix + `duration must be an integer between 2 and 10$`), "duration must be an integer between 2 and 10"},
	{regexp.MustCompile(`^` + userFacingModelPrefix + `duration must be an integer between 2 and 15$`), "duration must be an integer between 2 and 15"},
	{regexp.MustCompile(`^` + userFacingModelPrefix + `duration must be -1 or an integer between 2 and 30$`), "duration must be -1 or an integer between 2 and 30"},
	{regexp.MustCompile(`^` + userFacingModelPrefix + `duration must be an integer between 4 and 15 seconds$`), "duration must be an integer between 4 and 15 seconds"},
	{regexp.MustCompile(`^` + userFacingModelPrefix + `duration must be one of 5, 10, 15$`), "duration must be one of 5, 10, 15"},
}

var (
	userFacingHookPrefix    = regexp.MustCompile(`^plugin\s+\S+\s+hook\s+\S+\s+failed:\s*`)
	userFacingJSErrorPrefix = regexp.MustCompile(`^(?:Error|TypeError|RangeError|SyntaxError|ReferenceError):\s*`)
	userFacingJSStackTail   = regexp.MustCompile(`\s+at\s+[^\s(]+\s+\([^\r\n()]+:\d+:\d+\)\s*$`)
)

// SafeUserFacingMessage selects a host-owned validation sentence. It does not
// redact arbitrary errors or establish that an error originated locally; callers
// must enforce that boundary. Unknown errors always fail closed.
func SafeUserFacingMessage(text string) (string, bool) {
	cleaned := CleanHookErrorMessage(text)
	if cleaned == "" || utf8.RuneCountInString(cleaned) > maxUserFacingMessageRunes {
		return "", false
	}
	if message, ok := userFacingValidationMessages[cleaned]; ok {
		return message, true
	}
	for _, validation := range userFacingValidationPatterns {
		if validation.pattern.MatchString(cleaned) {
			return validation.message, true
		}
	}
	return "", false
}

// CleanHookErrorMessage removes the runtime's hook wrapper and JavaScript stack.
// The remaining text is still untrusted and must not be returned directly.
func CleanHookErrorMessage(text string) string {
	cleaned := strings.TrimSpace(text)
	cleaned = userFacingHookPrefix.ReplaceAllString(cleaned, "")
	cleaned = userFacingJSErrorPrefix.ReplaceAllString(cleaned, "")
	for {
		trimmed := strings.TrimSpace(userFacingJSStackTail.ReplaceAllString(cleaned, ""))
		if trimmed == cleaned {
			break
		}
		cleaned = trimmed
	}
	return strings.TrimSpace(cleaned)
}
