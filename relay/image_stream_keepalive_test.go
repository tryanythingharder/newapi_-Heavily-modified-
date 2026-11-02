package relay

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/relay/channel"
	"github.com/QuantumNous/new-api/relay/channel/claude"
	"github.com/QuantumNous/new-api/relay/channel/newapi"
	"github.com/QuantumNous/new-api/relay/channel/openai"
	"github.com/QuantumNous/new-api/relay/channel/sub2api"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// keepaliveTestAdaptor only implements DoRequest; the embedded nil interface
// keeps every other method out of the test.
type keepaliveTestAdaptor struct {
	channel.Adaptor
	delay   time.Duration
	payload string
	calls   int
}

func (a *keepaliveTestAdaptor) DoRequest(_ *gin.Context, _ *relaycommon.RelayInfo, _ io.Reader) (any, error) {
	a.calls++
	time.Sleep(a.delay)
	return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(a.payload))}, nil
}

func newKeepaliveTestContext(t *testing.T) (*gin.Context, *httptest.ResponseRecorder) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/images/generations", strings.NewReader(`{}`))
	return c, recorder
}

// A streaming image request must answer with SSE headers before the upstream
// finishes, and keep writing comment frames while it waits: that is what stops
// a Cloudflare-proxied deployment from answering 524 after 100 seconds.
func TestImageKeepaliveStartsStreamAndPingsWhileWaiting(t *testing.T) {
	previous := imageKeepaliveIntervalOverride
	imageKeepaliveIntervalOverride = 10 * time.Millisecond
	t.Cleanup(func() { imageKeepaliveIntervalOverride = previous })

	c, recorder := newKeepaliveTestContext(t)
	adaptor := &keepaliveTestAdaptor{delay: 80 * time.Millisecond, payload: `{"data":[]}`}

	resp, err := doImageRequestKeepingStreamAlive(c, &relaycommon.RelayInfo{}, adaptor, strings.NewReader(`{}`), true)
	require.NoError(t, err)
	require.NotNil(t, resp)
	assert.Equal(t, 1, adaptor.calls)

	assert.True(t, ImageStreamKeepaliveStarted(c))
	assert.Equal(t, "text/event-stream", recorder.Header().Get("Content-Type"))
	assert.Equal(t, http.StatusOK, recorder.Code)
	// At least one keepalive frame arrived before the upstream answered.
	assert.GreaterOrEqual(t, strings.Count(recorder.Body.String(), ": PING"), 1)
}

// A non-streaming request keeps the synchronous behaviour: no SSE headers are
// written early, because the client expects a JSON body and a real status code.
func TestImageKeepaliveLeavesNonStreamingRequestsAlone(t *testing.T) {
	c, recorder := newKeepaliveTestContext(t)
	adaptor := &keepaliveTestAdaptor{payload: `{"data":[]}`}

	resp, err := doImageRequestKeepingStreamAlive(c, &relaycommon.RelayInfo{}, adaptor, strings.NewReader(`{}`), false)
	require.NoError(t, err)
	require.NotNil(t, resp)
	assert.False(t, ImageStreamKeepaliveStarted(c))
	assert.Empty(t, recorder.Header().Get("Content-Type"))
	assert.Empty(t, recorder.Body.String())
}

// The error frame must stay inside the stream the client is already reading.
// The text originates upstream, so the client gets the unified mask instead of
// the adapter's own wording.
func TestWriteImageStreamErrorEmitsSSEEvent(t *testing.T) {
	c, recorder := newKeepaliveTestContext(t)

	WriteImageStreamError(c, types.NewError(errors.New("upstream exploded"), types.ErrorCodeBadResponse))

	body := recorder.Body.String()
	assert.Contains(t, body, "event: error")
	assert.Contains(t, body, "上游服务暂时不可用，请稍后重试")
	assert.NotContains(t, body, "upstream exploded")
	assert.Contains(t, body, "[DONE]")
}

// The New API and Sub2API channel types wrap the OpenAI adaptor and delegate
// DoResponse to it, so their image requests can stream too; adaptors with no
// image stream path must stay synchronous.
func TestImageStreamCapableAdaptor(t *testing.T) {
	assert.True(t, imageStreamCapableAdaptor(&openai.Adaptor{}))
	assert.True(t, imageStreamCapableAdaptor(&newapi.Adaptor{}))
	assert.True(t, imageStreamCapableAdaptor(&sub2api.Adaptor{}))
	assert.False(t, imageStreamCapableAdaptor(&claude.Adaptor{}))
	assert.False(t, imageStreamCapableAdaptor(nil))
}

// Relay channels keep the upstream request non-streaming: some of them answer
// with text/event-stream but never send [DONE], which truncates the client's
// stream. Direct providers still get the flag so partial previews keep working.
func TestForwardsImageStreamUpstream(t *testing.T) {
	info := func(channelType int, allow bool) *relaycommon.RelayInfo {
		return &relaycommon.RelayInfo{ChannelMeta: &relaycommon.ChannelMeta{
			ChannelType:    channelType,
			ChannelSetting: dto.ChannelSettings{AllowUpstreamImageStream: allow},
		}}
	}

	assert.False(t, info(constant.ChannelTypeNewAPI, false).ForwardsImageStreamUpstream())
	assert.False(t, info(constant.ChannelTypeSub2API, false).ForwardsImageStreamUpstream())
	assert.True(t, info(constant.ChannelTypeNewAPI, true).ForwardsImageStreamUpstream(), "explicit opt-in wins")
	assert.True(t, info(constant.ChannelTypeOpenAI, false).ForwardsImageStreamUpstream())
	assert.True(t, (&relaycommon.RelayInfo{}).ForwardsImageStreamUpstream(), "unknown channel forwards")
	assert.True(t, (*relaycommon.RelayInfo)(nil).ForwardsImageStreamUpstream())
}

func TestStripImageStreamFields(t *testing.T) {
	body := []byte(`{"model":"gpt-image-2","prompt":"a cat","stream":true,"partial_images":1,"size":"1024x1024"}`)

	stripped, err := stripImageStreamFields(body)
	require.NoError(t, err)

	var decoded map[string]any
	require.NoError(t, json.Unmarshal(stripped, &decoded))
	assert.NotContains(t, decoded, "stream")
	assert.NotContains(t, decoded, "partial_images")
	assert.Equal(t, "a cat", decoded["prompt"])
	assert.Equal(t, "1024x1024", decoded["size"])
}
