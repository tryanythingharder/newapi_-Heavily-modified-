package types

import (
	"errors"
	"strings"
	"testing"
)

func withMaskProvider(t *testing.T, enabled bool, text string) {
	t.Helper()
	SetUpstreamErrorMaskProvider(func() (bool, string) { return enabled, text })
	t.Cleanup(func() { SetUpstreamErrorMaskProvider(nil) })
}

func TestToOpenAIErrorMasksUpstreamBody(t *testing.T) {
	withMaskProvider(t, true, "上游服务暂时不可用，请稍后重试")
	upstream := OpenAIError{
		Message: "分组 provider:qcyv 下模型 gpt-image-2 无可用渠道",
		Type:    "api_error",
		Code:    "model_not_found",
	}
	got := WithOpenAIError(upstream, 503).ToOpenAIError()
	if got.Message != "上游服务暂时不可用，请稍后重试" {
		t.Fatalf("upstream message not masked: %q", got.Message)
	}
	if got.Code != "upstream_error" {
		t.Fatalf("upstream code not masked: %v", got.Code)
	}
	if got.Type != "new_api_error" {
		t.Fatalf("type not normalized: %q", got.Type)
	}
}

func TestToOpenAIErrorMasksDialFailure(t *testing.T) {
	withMaskProvider(t, true, "上游服务暂时不可用，请稍后重试")
	err := NewErrorWithStatusCode(
		errors.New("dial failed to https://upstream.example.com/v1/chat: connection refused"),
		ErrorCodeDoRequestFailed, 502,
	)
	got := err.ToOpenAIError("https://upstream.example.com")
	if strings.Contains(got.Message, "upstream.example.com") {
		t.Fatalf("upstream host leaked: %q", got.Message)
	}
}

func TestToOpenAIErrorKeepsClientActionableErrors(t *testing.T) {
	withMaskProvider(t, true, "上游服务暂时不可用，请稍后重试")
	cases := []struct {
		code ErrorCode
		msg  string
	}{
		{ErrorCodeInvalidRequest, "Invalid request: field model must be a string"},
		{ErrorCodeInsufficientUserQuota, "用户额度不足"},
		{ErrorCodeModelNotFound, "模型 x 当前不可用，请稍后重试"},
	}
	for _, tc := range cases {
		got := NewError(errors.New(tc.msg), tc.code).ToOpenAIError()
		if got.Message != tc.msg {
			t.Fatalf("%s should pass through, got %q", tc.code, got.Message)
		}
	}
}

func TestToOpenAIErrorMaskDisabledKeepsOriginal(t *testing.T) {
	withMaskProvider(t, false, "")
	upstream := OpenAIError{Message: "raw upstream text", Type: "api_error", Code: "model_not_found"}
	got := WithOpenAIError(upstream, 503).ToOpenAIError()
	if got.Message != "raw upstream text" {
		t.Fatalf("mask disabled but message changed: %q", got.Message)
	}
}

func TestToClaudeErrorMasksUpstreamBody(t *testing.T) {
	withMaskProvider(t, true, "上游服务暂时不可用，请稍后重试")
	got := WithOpenAIError(OpenAIError{Message: "分组 provider:qcyv 无可用渠道", Code: "x"}, 503).ToClaudeError()
	if got.Message != "上游服务暂时不可用，请稍后重试" {
		t.Fatalf("claude message not masked: %q", got.Message)
	}
}
