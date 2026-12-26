package service

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	taskdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
)

func MidjourneyErrorWrapper(code int, desc string) *taskdto.MidjourneyResponse {
	return &taskdto.MidjourneyResponse{
		Code:        code,
		Description: common.PublicErrorText(desc),
	}
}

func MidjourneyErrorWithStatusCodeWrapper(code int, desc string, statusCode int) *taskdto.MidjourneyResponseWithStatusCode {
	return &taskdto.MidjourneyResponseWithStatusCode{
		StatusCode: statusCode,
		Response:   *MidjourneyErrorWrapper(code, desc),
	}
}

//// OpenAIErrorWrapper wraps an error into an OpenAIErrorWithStatusCode
//func OpenAIErrorWrapper(err error, code string, statusCode int) *dto.OpenAIErrorWithStatusCode {
//	text := err.Error()
//	lowerText := strings.ToLower(text)
//	if !strings.HasPrefix(lowerText, "get file base64 from url") && !strings.HasPrefix(lowerText, "mime type is not supported") {
//		if strings.Contains(lowerText, "post") || strings.Contains(lowerText, "dial") || strings.Contains(lowerText, "http") {
//			common.SysLog(fmt.Sprintf("error: %s", text))
//			text = "请求上游地址失败"
//		}
//	}
//	openAIError := dto.OpenAIError{
//		Message: text,
//		Type:    "new_api_error",
//		Code:    code,
//	}
//	return &dto.OpenAIErrorWithStatusCode{
//		Error:      openAIError,
//		StatusCode: statusCode,
//	}
//}
//
//func OpenAIErrorWrapperLocal(err error, code string, statusCode int) *dto.OpenAIErrorWithStatusCode {
//	openaiErr := OpenAIErrorWrapper(err, code, statusCode)
//	openaiErr.LocalError = true
//	return openaiErr
//}

func ClaudeErrorWrapper(err error, code string, statusCode int) *dto.ClaudeErrorWithStatusCode {
	text := common.PublicError(err).Error()
	lowerText := strings.ToLower(text)
	if !strings.HasPrefix(lowerText, "get file base64 from url") {
		if strings.Contains(lowerText, "post") || strings.Contains(lowerText, "dial") || strings.Contains(lowerText, "http") {
			common.SysLog(common.LogText("error: %s", text))
			text = "request to the upstream address failed"
		}
	}
	claudeError := types.ClaudeError{
		Message: text,
		Type:    "new_api_error",
	}
	return &dto.ClaudeErrorWithStatusCode{
		Error:      claudeError,
		StatusCode: statusCode,
	}
}

func ClaudeErrorWrapperLocal(err error, code string, statusCode int) *dto.ClaudeErrorWithStatusCode {
	claudeErr := ClaudeErrorWrapper(err, code, statusCode)
	claudeErr.LocalError = true
	return claudeErr
}

func RelayErrorHandler(ctx context.Context, resp *http.Response, showBodyWhenFail bool) (newApiErr *types.NewAPIError) {
	newApiErr = types.InitOpenAIError(types.ErrorCodeBadResponseStatusCode, resp.StatusCode)

	responseBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return
	}
	CloseResponseBodyGracefully(resp)
	var errResponse dto.GeneralErrorResponse
	responseBodyText := string(responseBody)
	responseBodyPreview := common.LocalLogPreview(responseBodyText)
	buildErrWithBody := func(message string) error {
		if message == "" {
			return fmt.Errorf("bad response status code %d, body: %s", resp.StatusCode, responseBodyText)
		}
		return fmt.Errorf("bad response status code %d, message: %s, body: %s", resp.StatusCode, message, responseBodyText)
	}

	err = common.Unmarshal(responseBody, &errResponse)
	if err != nil {
		if showBodyWhenFail {
			newApiErr.Err = buildErrWithBody("")
		} else {
			logger.LogError(ctx, common.LogText("bad response status code %d, body: %s", resp.StatusCode, responseBodyPreview))
			newApiErr.Err = fmt.Errorf("bad response status code %d", resp.StatusCode)
		}
		return
	}

	if common.GetJsonType(errResponse.Error) == "object" {
		// General format error (OpenAI, Anthropic, Gemini, etc.)
		oaiError := errResponse.TryToOpenAIError()
		if oaiError != nil {
			newApiErr = types.WithOpenAIError(*oaiError, resp.StatusCode)
			if showBodyWhenFail {
				newApiErr.Err = buildErrWithBody(newApiErr.Error())
			}
			return
		}
	}
	message := errResponse.ToMessage()
	if message == "" {
		// The body parsed as JSON but carried no usable error message; log the
		// raw body so the upstream failure remains diagnosable.
		logger.LogError(ctx, common.LogText("bad response status code %d with empty error message, body: %s", resp.StatusCode, responseBodyPreview))
	}
	newApiErr = types.NewOpenAIError(errors.New(message), types.ErrorCodeBadResponseStatusCode, resp.StatusCode)
	if showBodyWhenFail {
		newApiErr.Err = buildErrWithBody(newApiErr.Error())
	}
	return
}

func ResetStatusCode(newApiErr *types.NewAPIError, statusCodeMappingStr string) {
	if newApiErr == nil {
		return
	}
	if statusCodeMappingStr == "" || statusCodeMappingStr == "{}" {
		return
	}
	statusCodeMapping := make(map[string]any)
	err := common.Unmarshal([]byte(statusCodeMappingStr), &statusCodeMapping)
	if err != nil {
		return
	}
	if newApiErr.StatusCode == http.StatusOK {
		return
	}
	codeStr := strconv.Itoa(newApiErr.StatusCode)
	if value, ok := statusCodeMapping[codeStr]; ok {
		intCode, ok := parseStatusCodeMappingValue(value)
		if !ok {
			return
		}
		newApiErr.StatusCode = intCode
	}
}

func parseStatusCodeMappingValue(value any) (int, bool) {
	switch v := value.(type) {
	case string:
		if v == "" {
			return 0, false
		}
		statusCode, err := strconv.Atoi(v)
		if err != nil {
			return 0, false
		}
		return statusCode, true
	case float64:
		if v != math.Trunc(v) {
			return 0, false
		}
		return int(v), true
	case int:
		return v, true
	case json.Number:
		statusCode, err := strconv.Atoi(v.String())
		if err != nil {
			return 0, false
		}
		return statusCode, true
	default:
		return 0, false
	}
}

func TaskErrorWrapperLocal(err error, code string, statusCode int) *taskdto.TaskError {
	openaiErr := taskErrorWrapper(err, code, statusCode, false)
	openaiErr.LocalError = true
	return openaiErr
}

// TaskErrorWrapper masks the upstream addresses of the task channel in network
// errors; see common.MaskSensitiveInfo. 开启统一遮罩后，文案整体替换为对外统一文案。
func TaskErrorWrapper(err error, code string, statusCode int, upstreamURLs ...string) *taskdto.TaskError {
	return taskErrorWrapper(err, code, statusCode, true, upstreamURLs...)
}

// taskValidationError carries a host-owned public message separately from the
// original error, which remains available to server-side diagnostics only.
type taskValidationError struct {
	cause   error
	message string
}

func (e *taskValidationError) Error() string { return e.cause.Error() }
func (e *taskValidationError) Unwrap() error { return e.cause }

// TaskErrorWrapperValidation maps known validation failures to fixed public
// messages. Build hooks also access credentials and upstream data, so unknown
// failures stay masked even when general upstream masking is disabled.
func TaskErrorWrapperValidation(err error, code string, statusCode int) *taskdto.TaskError {
	message := "Task request failed"
	if masked, ok := types.UpstreamErrorMessage(); ok {
		message = masked
	}
	if statusCode == http.StatusBadRequest || statusCode == http.StatusRequestEntityTooLarge || statusCode == http.StatusUnsupportedMediaType {
		if safe, ok := common.SafeUserFacingMessage(err.Error()); ok {
			message = safe
			err = &taskValidationError{cause: err, message: safe}
		}
	}
	return &taskdto.TaskError{Code: code, Message: message, StatusCode: statusCode, Error: err}
}

// TaskValidationMessage only trusts provenance set by the validation wrapper,
// not a plugin-controlled message, status, error code, or LocalError flag.
func TaskValidationMessage(taskErr *taskdto.TaskError) (string, bool) {
	if taskErr == nil {
		return "", false
	}
	if taskErr.StatusCode != http.StatusBadRequest && taskErr.StatusCode != http.StatusRequestEntityTooLarge && taskErr.StatusCode != http.StatusUnsupportedMediaType {
		return "", false
	}
	var validation *taskValidationError
	if errors.As(taskErr.Error, &validation) {
		return validation.message, true
	}
	return "", false
}

func taskErrorWrapper(err error, code string, statusCode int, mask bool, upstreamURLs ...string) *taskdto.TaskError {
	text := common.PublicError(err).Error()
	lowerText := strings.ToLower(err.Error())
	if strings.Contains(lowerText, "post") || strings.Contains(lowerText, "dial") || strings.Contains(lowerText, "http") {
		common.SysLog(common.LogText("error: %s", common.MaskSensitiveInfo(err.Error(), upstreamURLs...)))
		//text = "请求上游地址失败"
		text = common.MaskSensitiveInfo(text, upstreamURLs...)
	}
	if mask {
		if masked, ok := types.UpstreamErrorMessage(); ok {
			text = masked
		}
	}
	//避免暴露内部错误
	taskError := &taskdto.TaskError{
		Code:       code,
		Message:    text,
		StatusCode: statusCode,
		Error:      err,
	}

	return taskError
}

// TaskErrorFromAPIError 将 PreConsumeBilling 返回的 NewAPIError 转换为 TaskError。
func TaskErrorFromAPIError(apiErr *types.NewAPIError) *taskdto.TaskError {
	if apiErr == nil {
		return nil
	}
	return &taskdto.TaskError{
		Code:       string(apiErr.GetErrorCode()),
		Message:    common.PublicError(apiErr.Err).Error(),
		StatusCode: apiErr.StatusCode,
		Error:      apiErr.Err,
	}
}

// MaskStreamErrorChunk 检测流式 data 块是否为上游错误事件；是则把错误文案替换为
// 对外统一文案并返回 true。正常内容块原样返回 false。
// 用于聊天/Claude/Gemini 等流式通道：上游可能先回 200，再在 SSE 里塞错误事件，
// 这类错误不经过 ToOpenAIError，必须在此拦截。
func MaskStreamErrorChunk(data []byte) ([]byte, bool) {
	text, ok := types.UpstreamErrorMessage()
	if !ok || len(data) == 0 || data[0] != '{' {
		return data, false
	}
	// 快速路径：绝大多数正常分块不含 error 字段，避免每块都做 JSON 解析
	if !bytes.Contains(data, []byte(`"error"`)) {
		return data, false
	}
	var doc map[string]json.RawMessage
	if err := common.Unmarshal(data, &doc); err != nil {
		return data, false
	}
	// 正常内容块带有这些字段，直接放行，避免误伤模型输出
	for _, key := range []string{"choices", "candidates", "delta", "content_block", "content", "usage"} {
		if _, has := doc[key]; has {
			return data, false
		}
	}
	rawErr, hasErr := doc["error"]
	if !hasErr || len(rawErr) == 0 || string(rawErr) == "null" {
		return data, false
	}
	maskedText, err := common.Marshal(text)
	if err != nil {
		return data, false
	}
	var nested map[string]json.RawMessage
	if err := common.Unmarshal(rawErr, &nested); err == nil && nested != nil {
		if _, has := nested["message"]; has {
			nested["message"] = maskedText
			if encoded, err := common.Marshal(nested); err == nil {
				doc["error"] = encoded
			}
		} else {
			replacement, err := common.Marshal(map[string]any{
				"message": text,
				"type":    "new_api_error",
				"code":    "upstream_error",
			})
			if err != nil {
				return data, false
			}
			doc["error"] = replacement
		}
	} else {
		// error 字段是字符串
		doc["error"] = maskedText
	}
	if _, has := doc["message"]; has {
		doc["message"] = maskedText
	}
	encoded, err := common.Marshal(doc)
	if err != nil {
		return data, false
	}
	return encoded, true
}

// MaskUpstreamErrorPayload 把上游 JSON 错误体里的 message 替换为对外统一文案。
// 流式通道（如上游 SSE error 事件）不走 ToOpenAIError，需要在这里单独兜住，
// 否则上游原文会随事件流原样转发给客户端。未启用遮罩或解析失败时原样返回。
func MaskUpstreamErrorPayload(payload []byte) []byte {
	text, ok := types.UpstreamErrorMessage()
	if !ok || len(payload) == 0 {
		return payload
	}
	maskedText, err := common.Marshal(text)
	if err != nil {
		return payload
	}
	var doc map[string]json.RawMessage
	if err := common.Unmarshal(payload, &doc); err != nil {
		return payload
	}
	replaced := false
	if _, has := doc["message"]; has {
		doc["message"] = maskedText
		replaced = true
	}
	if rawErr, has := doc["error"]; has {
		var nested map[string]json.RawMessage
		if err := common.Unmarshal(rawErr, &nested); err == nil {
			if _, hasMsg := nested["message"]; hasMsg {
				nested["message"] = maskedText
				if encoded, err := common.Marshal(nested); err == nil {
					doc["error"] = encoded
					replaced = true
				}
			}
		}
	}
	if !replaced {
		// 结构不认识：整体替换成标准错误体，宁可丢失细节也不漏上游原文。
		fallback, err := common.Marshal(map[string]any{
			"type": "error",
			"error": map[string]any{
				"message": text,
				"type":    "new_api_error",
				"code":    "upstream_error",
			},
		})
		if err != nil {
			return payload
		}
		return fallback
	}
	encoded, err := common.Marshal(doc)
	if err != nil {
		return payload
	}
	return encoded
}
