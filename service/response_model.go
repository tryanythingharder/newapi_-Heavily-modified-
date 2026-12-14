package service

import (
	"bytes"

	"github.com/tidwall/gjson"
	"github.com/tidwall/sjson"
)

// RewriteMappedModelName 把响应体里的模型名改回客户端请求时用的名字。
//
// 渠道开了「模型重定向」后，上游返回的 model / modelVersion 是真实上游模型名，
// 直接透传等于把上游清单交给调用方。这里在出口统一改写回 OriginModelName；
// 没有发生重定向（origin == upstream）时原样返回，不影响普通渠道。
func RewriteMappedModelName(body []byte, originModel, upstreamModel string) []byte {
	if len(body) == 0 || originModel == "" || upstreamModel == "" || originModel == upstreamModel {
		return body
	}
	// 快速跳过不含模型名的响应体（图片、纯文本等）
	if !bytes.Contains(body, []byte(`"model"`)) && !bytes.Contains(body, []byte(`"modelVersion"`)) {
		return body
	}
	out := body
	for _, field := range []string{"model", "modelVersion"} {
		value := gjson.GetBytes(out, field)
		if !value.Exists() || value.Str == "" || value.Str == originModel {
			continue
		}
		if updated, err := sjson.SetBytes(out, field, originModel); err == nil {
			out = updated
		}
	}
	return out
}
