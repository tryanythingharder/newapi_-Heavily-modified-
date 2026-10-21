package relay

import (
	"io"
	"net/http"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/relay/channel"
	"github.com/QuantumNous/new-api/relay/channel/newapi"
	"github.com/QuantumNous/new-api/relay/channel/openai"
	"github.com/QuantumNous/new-api/relay/channel/sub2api"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relay/helper"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/gin-gonic/gin"
	"github.com/tidwall/sjson"
)

// ImageStreamKeepaliveContextKey marks that an image request already answered
// with SSE headers. Once the status line is on the wire a later failure has to
// be reported as an SSE event, because a JSON body cannot be appended to an
// event stream the client is already reading.
const ImageStreamKeepaliveContextKey = "image_stream_keepalive_started"

// ImageStreamKeepaliveStarted reports whether the SSE response already started.
func ImageStreamKeepaliveStarted(c *gin.Context) bool {
	return c != nil && c.GetBool(ImageStreamKeepaliveContextKey)
}

// imageKeepaliveIntervalOverride lets tests drive the comment-frame period.
var imageKeepaliveIntervalOverride time.Duration

// imageKeepaliveInterval bounds the comment-frame period. Anything below the
// proxy idle timeout works; 15s leaves room for a slow write without spamming
// the connection, and a configured interval outside (0, 25s] falls back to it.
func imageKeepaliveInterval() time.Duration {
	if imageKeepaliveIntervalOverride > 0 {
		return imageKeepaliveIntervalOverride
	}
	interval := time.Duration(operation_setting.GetGeneralSetting().PingIntervalSeconds) * time.Second
	if interval <= 0 || interval > 25*time.Second {
		return 15 * time.Second
	}
	return interval
}

// WriteImageStreamError reports a failure on an image stream that already
// started. The client is mid-read of an event stream, so the error travels as
// an SSE frame followed by the terminal marker instead of a JSON body.
func WriteImageStreamError(c *gin.Context, newAPIError *types.NewAPIError) {
	payload, err := common.Marshal(gin.H{"type": "error", "error": newAPIError.ToOpenAIError()})
	if err != nil {
		payload = []byte(`{"type":"error","error":{"message":"image request failed"}}`)
	}
	_ = helper.ResponseChunkData(c, dto.ResponsesStreamResponse{Type: "error"}, string(payload))
	_ = helper.StringData(c, "[DONE]")
}

// stripImageStreamFields removes the streaming hints from a pass-through image
// request body. The upstream must answer with a plain JSON image response; the
// gateway renders the SSE stream for its own client.
func stripImageStreamFields(body []byte) ([]byte, error) {
	stripped, err := sjson.DeleteBytes(body, "stream")
	if err != nil {
		return nil, err
	}
	return sjson.DeleteBytes(stripped, "partial_images")
}

// imageStreamCapableAdaptor reports whether an adaptor can render an image
// response as SSE frames. The New API and Sub2API channels wrap the OpenAI
// adaptor and delegate DoResponse to it, so a request through those channel
// types streams just as well; every other adaptor has no image stream path and
// must keep the synchronous JSON response.
func imageStreamCapableAdaptor(adaptor channel.Adaptor) bool {
	switch adaptor.(type) {
	case *openai.Adaptor, *newapi.Adaptor, *sub2api.Adaptor:
		return true
	default:
		return false
	}
}

// doImageRequestKeepingStreamAlive issues the upstream image request while
// holding the client connection open.
//
// A synchronous image generation routinely takes minutes, and every reverse
// proxy in front of the gateway has a much shorter patience: Cloudflare answers
// 524 once the origin has not started a response within 100 seconds. Once the
// client opted into streaming we can answer with SSE headers immediately and
// emit comment frames while the upstream works, so the proxy sees a live
// response for the whole generation; the real image chunks (or the converted
// JSON result) are then delivered on the already-open stream.
//
// Only the OpenAI adaptor can turn a non-streaming upstream result into SSE
// frames, so the caller passes canStream=false for every other adaptor and the
// synchronous path stays unchanged.
func doImageRequestKeepingStreamAlive(c *gin.Context, info *relaycommon.RelayInfo, adaptor channel.Adaptor, requestBody io.Reader, canStream bool) (any, error) {
	if !canStream {
		return adaptor.DoRequest(c, info, requestBody)
	}

	helper.SetEventStreamHeaders(c)
	c.Status(http.StatusOK)
	if err := helper.FlushWriter(c); err != nil {
		// The client is already gone; let the normal path report it.
		return adaptor.DoRequest(c, info, requestBody)
	}
	c.Set(ImageStreamKeepaliveContextKey, true)
	// The upstream response now has to be written as SSE, including the case
	// where upstream ignores stream=true and answers with a JSON body.
	info.IsStream = true

	type upstreamResult struct {
		resp any
		err  error
	}
	// Buffered so the goroutine can always finish even if we stop waiting.
	done := make(chan upstreamResult, 1)
	go func() {
		resp, err := adaptor.DoRequest(c, info, requestBody)
		done <- upstreamResult{resp: resp, err: err}
	}()

	interval := imageKeepaliveInterval()
	ticker := time.NewTicker(interval)
	defer ticker.Stop()

	for {
		select {
		case result := <-done:
			return result.resp, result.err
		case <-ticker.C:
			if err := helper.PingData(c); err != nil {
				// Client disconnected: its request context is canceled, so the
				// in-flight upstream call unwinds on its own.
				return nil, err
			}
		}
	}
}
