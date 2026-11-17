package service

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestRewriteMappedModelName(t *testing.T) {
	t.Run("no mapping keeps body", func(t *testing.T) {
		body := []byte(`{"model":"gpt-6.1-sol","choices":[]}`)
		assert.JSONEq(t, string(body), string(RewriteMappedModelName(body, "gpt-6.1-sol", "gpt-6.1-sol")))
	})

	t.Run("rewrites openai model field", func(t *testing.T) {
		body := []byte(`{"id":"x","model":"agnes-image-2.5-flash","choices":[]}`)
		out := RewriteMappedModelName(body, "测试生图", "agnes-image-2.5-flash")
		assert.Contains(t, string(out), `"model":"测试生图"`)
		assert.NotContains(t, string(out), "agnes-image-2.5-flash")
	})

	t.Run("rewrites gemini modelVersion", func(t *testing.T) {
		body := []byte(`{"modelVersion":"gemini-3.8-flash-tts","candidates":[]}`)
		out := RewriteMappedModelName(body, "tts-demo", "gemini-3.8-flash-tts")
		assert.Contains(t, string(out), `"modelVersion":"tts-demo"`)
		assert.NotContains(t, string(out), "gemini-3.8-flash-tts")
	})

	t.Run("leaves body without model untouched", func(t *testing.T) {
		body := []byte(`{"data":[{"url":"https://cdn.relaycat.best/a.png"}]}`)
		assert.Equal(t, body, RewriteMappedModelName(body, "alias", "upstream"))
	})
}
