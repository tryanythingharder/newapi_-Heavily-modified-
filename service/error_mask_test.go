package service

import (
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/relaykit/types"
)

func withServiceMask(t *testing.T, enabled bool, text string) {
	t.Helper()
	types.SetUpstreamErrorMaskProvider(func() (bool, string) { return enabled, text })
	t.Cleanup(func() { types.SetUpstreamErrorMaskProvider(nil) })
}

func TestMaskStreamErrorChunkMasksUpstreamError(t *testing.T) {
	withServiceMask(t, true, "上游服务暂时不可用，请稍后重试")
	in := []byte(`{"error":{"message":"分组 provider:qcyv 下模型 gpt-image-2 无可用渠道","type":"api_error","code":"model_not_found"}}`)
	out, ok := MaskStreamErrorChunk(in)
	if !ok {
		t.Fatal("expected upstream error chunk to be detected")
	}
	if strings.Contains(string(out), "provider:qcyv") {
		t.Fatalf("upstream text leaked: %s", out)
	}
	if !strings.Contains(string(out), "上游服务暂时不可用") {
		t.Fatalf("masked text missing: %s", out)
	}
}

func TestMaskStreamErrorChunkKeepsNormalChunks(t *testing.T) {
	withServiceMask(t, true, "上游服务暂时不可用，请稍后重试")
	normal := [][]byte{
		[]byte(`{"id":"1","object":"chat.completion.chunk","choices":[{"delta":{"content":"hello"}}]}`),
		[]byte(`{"candidates":[{"content":{"parts":[{"text":"hi"}]}}]}`),
		[]byte(`{"type":"content_block_delta","delta":{"text":"hi"}}`),
		[]byte(`{"usage":{"prompt_tokens":1}}`),
		[]byte(`{"id":"1","choices":[{"delta":{"content":"{\"error\":\"not really\"}"}}]}`),
	}
	for _, chunk := range normal {
		if _, ok := MaskStreamErrorChunk(chunk); ok {
			t.Fatalf("normal chunk misdetected as error: %s", chunk)
		}
	}
}

func TestMaskStreamErrorChunkStringError(t *testing.T) {
	withServiceMask(t, true, "上游服务暂时不可用，请稍后重试")
	out, ok := MaskStreamErrorChunk([]byte(`{"error":"upstream boom https://up.example.com"}`))
	if !ok {
		t.Fatal("expected string error chunk to be detected")
	}
	if strings.Contains(string(out), "up.example.com") {
		t.Fatalf("upstream host leaked: %s", out)
	}
}

func TestMaskStreamErrorChunkDisabled(t *testing.T) {
	withServiceMask(t, false, "")
	in := []byte(`{"error":{"message":"raw upstream","type":"api_error"}}`)
	out, ok := MaskStreamErrorChunk(in)
	if ok {
		t.Fatalf("mask disabled but chunk flagged: %s", out)
	}
	if string(out) != string(in) {
		t.Fatalf("mask disabled but chunk modified: %s", out)
	}
}

func TestMaskUpstreamErrorPayload(t *testing.T) {
	withServiceMask(t, true, "上游服务暂时不可用，请稍后重试")
	in := []byte(`{"error":{"message":"分组 provider:qcyv 无可用渠道","type":"api_error"}}`)
	out := MaskUpstreamErrorPayload(in)
	if strings.Contains(string(out), "provider:qcyv") {
		t.Fatalf("upstream text leaked: %s", out)
	}
}
