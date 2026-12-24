package handler

import (
	"errors"
	"net/http"

	"github.com/tigerowo/infinite-canvas/service"
)

// 旧客户端仍可能提交完整项目；通过鉴权后一律拒绝，不解析请求体。
func CanvasProjectsDisabled(w http.ResponseWriter, _ *http.Request) {
	canvasProjectError(w, service.ErrCanvasProjectsLocalOnly)
}

func canvasProjectError(w http.ResponseWriter, err error) {
	if errors.Is(err, service.ErrCanvasProjectsLocalOnly) {
		FailWithStatus(w, http.StatusGone, service.ErrCanvasProjectsLocalOnly.Error())
		return
	}
	FailError(w, err)
}
