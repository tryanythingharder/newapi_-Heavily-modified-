package common

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSafeUserFacingMessageAllowsKnownValidation(t *testing.T) {
	for _, message := range []string{
		"model is required",
		"model_name is required",
		"task_id is required",
		"conflicting Content-Type headers",
		"request body is too large",
		"JSON body required",
		"JSON or multipart body required",
		"this route requires a JSON body",
		"this route requires a JSON or multipart body",
		"request body must be an object",
		"prompt is required",
		"image is required",
		"a reference image is required",
		"tools are not supported",
		"tools are not supported by this model",
		"tools must be an array of objects with a string type",
		"input_reference must be provided once",
		"input_reference must be image/jpeg or image/png",
		"reference_images must be an array",
		"reference_audios must be an array",
		"reference-to-video supports resolution 480p or 720p",
		"参考音频时长至少需要 1.8 秒，请更换音频后重新提交。",
		"seconds must be 5",
		"seconds must be 5 or 10",
		"seconds must be one of 4, 6, or 8",
		"durationSeconds must be one of 4, 6, or 8",
		"seconds must be an integer from 3 to 10",
		"seconds must be an integer from 4 to 30",
		"seconds must be between 1 and 3600",
		"seconds must be -1 or between 1 and 3600",
		"duration must be a number",
		"duration must be a positive integer of at most 3600",
		"duration must be an integer from 3 to 30",
	} {
		t.Run(message, func(t *testing.T) {
			got, ok := SafeUserFacingMessage(message)
			require.True(t, ok)
			assert.Equal(t, message, got)
		})
	}
}

func TestSafeUserFacingMessageNormalizesToStaticOutput(t *testing.T) {
	cases := []struct {
		name, input, want string
	}{
		{"missing model", "decoded request is missing a model", "model is required"},
		{"request body limit", "request body exceeds 1 MB: request body too large", "request body is too large"},
		{"request body limit is not echoed", "request body exceeds 123456789 MB: request body too large", "request body is too large"},
		{"route model", `model "private-channel-alias" is not allowed on this route`, "model is not allowed on this route"},
		{"plugin model", `model "private-endpoint-id" is not served by this plugin`, "model is not allowed on this route"},
		{"model reference", "seedance-2.5 requires a reference image", "a reference image is required"},
		{"editing reference", "wan2.6-image editing requires a reference image; use wan2.6-t2i for text-to-image", "a reference image is required"},
		{"hook wrapper", "plugin doubao@1.4.0 hook buildSubmitRequest failed: Error: ep-private-channel-17 resolution must be one of 480p, 720p at videoResolution (doubao.js:424:11)", "resolution must be one of 480p, 720p"},
		{"multiple stack frames", "plugin private-plugin@1.0.0 hook native.decode failed: TypeError: model is required\n    at decode (private-plugin.js:12:3)\n    at run (private-plugin.js:20:4)", "model is required"},
		{"whitespace", "  JSON body required  ", "JSON body required"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, ok := SafeUserFacingMessage(tc.input)
			require.True(t, ok)
			assert.Equal(t, tc.want, got)
		})
	}
}

func TestSafeUserFacingMessageKnownConstraints(t *testing.T) {
	cases := []struct {
		input, want string
	}{
		{"resolution must be one of 480p, 720p", "resolution must be one of 480p, 720p"},
		{"resolution must be one of 480P, 720P, 1080P", "resolution must be one of 480p, 720p, 1080p"},
		{"resolution must be one of 480P, 1080P", "resolution must be one of 480p, 1080p"},
		{"resolution must be one of 720P, 1080P", "resolution must be one of 720p, 1080p"},
		{"resolution must be one of 720p, 1080p, 4k", "resolution must be one of 720p, 1080p, or 4k"},
		{"resolution must be one of 720p, 1080p, or 4k", "resolution must be one of 720p, 1080p, or 4k"},
		{"resolution must be one of 360p, 720p, 1080p, 4k", "resolution must be one of 360p, 720p, 1080p, 4k"},
		{"resolution must be 768P or 2K", "resolution must be 768P or 2K"},
		{"duration must be an integer between 1 and 15", "duration must be an integer between 1 and 15"},
		{"duration must be an integer between 2 and 10", "duration must be an integer between 2 and 10"},
		{"duration must be an integer between 2 and 15", "duration must be an integer between 2 and 15"},
		{"duration must be -1 or an integer between 2 and 30", "duration must be -1 or an integer between 2 and 30"},
		{"duration must be an integer between 4 and 15 seconds", "duration must be an integer between 4 and 15 seconds"},
		{"duration must be one of 5, 10, 15", "duration must be one of 5, 10, 15"},
	}
	for _, tc := range cases {
		t.Run(tc.input, func(t *testing.T) {
			for _, prefix := range []string{"", "private-endpoint-17 "} {
				got, ok := SafeUserFacingMessage(prefix + tc.input)
				require.True(t, ok)
				assert.Equal(t, tc.want, got)
			}
		})
	}
}

func TestSafeUserFacingMessageRejectsUnknownAndUpstreamText(t *testing.T) {
	cases := []struct {
		name, input string
	}{
		{"provider brand", "OpenAI account quota exhausted"},
		{"provider group", "provider:qcyv has no available channels"},
		{"channel model", "gpt-4.1 is not available on this channel"},
		{"basic credential", "Authorization: Basic c2VjcmV0"},
		{"bearer credential", "Authorization: Bearer abc123"},
		{"quoted credential", `{"token":"short-secret"}`},
		{"api key", "api_key=AIzaSyAAAaUooTUni8AdaOkSRMda30nQ4vrV70"},
		{"short key", "invalid key sk-abc"},
		{"opaque credential", "response body " + strings.Repeat("A", 48)},
		{"url", "dial failed: https://api.88api.ai/v1/videos"},
		{"bare host", "connect to newapi.prompt-hubs.com refused"},
		{"single label host", "lookup inference01: no such host"},
		{"unicode host", "lookup 内网.测试: no such host"},
		{"ipv4", "dial tcp 10.0.0.12:443: connection refused"},
		{"compressed ipv6", "connect to fd00::1234 failed"},
		{"bracketed ipv6", "dial tcp [::1]:8080: connection refused"},
		{"fetch", "utils.fetch to private.example.com failed: no such host"},
		{"oauth", "failed to get access token: map[error:invalid_grant]"},
		{"auth configuration", "failed to create signed JWT: not an RSA private key"},
		{"wrapped upstream error", "plugin secret@1.0.0 hook buildSubmitRequest failed: Error: OpenAI account quota exhausted at build (secret.js:1:2)"},
		{"unknown field", "private_field must be provided once"},
		{"unknown enum", "resolution must be one of 480p, secret"},
		{"unknown constraint", "seconds must be an integer from 4 to 12345"},
		{"unknown duration", "private-model duration must be an integer between 2 and 99"},
		{"prefixed unknown constraint", "private-model resolution must be one of 480p, 720p, secret"},
		{"extra clause", "resolution must be one of 480p, 720p; token: secret"},
		{"arbitrary prefix", "OpenAI says: resolution must be one of 480p, 720p"},
		{"url model prefix", "https://private.example resolution must be one of 480p, 720p"},
		{"long model prefix", strings.Repeat("m", 129) + " resolution must be one of 480p, 720p"},
		{"generic not allowed", "private-channel is not allowed"},
		{"unknown model sentence", `model "private-model" is not allowed to use this key`},
		{"candidate prefix", `private-plugin: model "m" is not allowed on this route`},
		{"unrelated prefix", "upstream failure: model is required"},
		{"unrelated suffix", "model is required at private-host"},
		{"multiline", "model is required\nprivate credential"},
		{"control character", "model is required\x00"},
		{"empty", "   "},
		{"too long", strings.Repeat("x", 201)},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, ok := SafeUserFacingMessage(tc.input)
			require.False(t, ok)
			assert.Equal(t, "", got)
		})
	}
}
