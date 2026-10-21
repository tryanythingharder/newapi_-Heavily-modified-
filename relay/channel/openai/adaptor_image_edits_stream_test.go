package openai

import (
	"bytes"
	"mime"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/constant"
	relayconstant "github.com/QuantumNous/new-api/relay/constant"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Image edits arrive as a multipart form and the adaptor rebuilds the form for
// the upstream, forwarding every field except model. A relay upstream that
// never terminates its SSE stream must not receive the streaming fields, or the
// client ends up reading a truncated image stream.
func TestConvertImageRequestStripsStreamFieldsForRelayUpstream(t *testing.T) {
	gin.SetMode(gin.TestMode)

	buildContext := func(t *testing.T) (*gin.Context, *relaycommon.RelayInfo) {
		t.Helper()
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		require.NoError(t, writer.WriteField("model", "gpt-image-2"))
		require.NoError(t, writer.WriteField("prompt", "a cat"))
		require.NoError(t, writer.WriteField("stream", "true"))
		require.NoError(t, writer.WriteField("partial_images", "1"))
		part, err := writer.CreateFormFile("image", "in.png")
		require.NoError(t, err)
		_, err = part.Write([]byte("png-bytes"))
		require.NoError(t, err)
		require.NoError(t, writer.Close())

		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest(http.MethodPost, "/v1/images/edits", bytes.NewReader(body.Bytes()))
		c.Request.Header.Set("Content-Type", writer.FormDataContentType())

		info := &relaycommon.RelayInfo{ChannelMeta: &relaycommon.ChannelMeta{ChannelType: constant.ChannelTypeNewAPI}}
		info.RelayMode = relayconstant.RelayModeImagesEdits
		return c, info
	}

	forwardedFields := func(t *testing.T, c *gin.Context, out any) map[string][]string {
		t.Helper()
		buffer, ok := out.(*bytes.Buffer)
		require.True(t, ok, "multipart edits convert to a buffer, got %T", out)
		mediaType, params, err := mime.ParseMediaType(c.Request.Header.Get("Content-Type"))
		require.NoError(t, err)
		require.Equal(t, "multipart/form-data", mediaType)
		form, err := multipart.NewReader(bytes.NewReader(buffer.Bytes()), params["boundary"]).ReadForm(1 << 20)
		require.NoError(t, err)
		return form.Value
	}

	t.Run("relay channel drops streaming fields", func(t *testing.T) {
		c, info := buildContext(t)
		out, err := (&Adaptor{}).ConvertImageRequest(c, info, dto.ImageRequest{Model: "gpt-image-2", Prompt: "a cat"})
		require.NoError(t, err)

		values := forwardedFields(t, c, out)
		assert.NotContains(t, values, "stream")
		assert.NotContains(t, values, "partial_images")
		assert.Equal(t, []string{"a cat"}, values["prompt"])
	})

	t.Run("direct provider keeps streaming fields", func(t *testing.T) {
		c, info := buildContext(t)
		info.ChannelType = constant.ChannelTypeOpenAI
		out, err := (&Adaptor{}).ConvertImageRequest(c, info, dto.ImageRequest{Model: "gpt-image-2", Prompt: "a cat"})
		require.NoError(t, err)

		values := forwardedFields(t, c, out)
		assert.Equal(t, []string{"true"}, values["stream"])
		assert.Equal(t, []string{"1"}, values["partial_images"])
	})

	t.Run("relay channel can opt back in", func(t *testing.T) {
		c, info := buildContext(t)
		info.ChannelSetting.AllowUpstreamImageStream = true
		out, err := (&Adaptor{}).ConvertImageRequest(c, info, dto.ImageRequest{Model: "gpt-image-2", Prompt: "a cat"})
		require.NoError(t, err)

		values := forwardedFields(t, c, out)
		assert.Equal(t, []string{"true"}, values["stream"])
	})
}
