package service

import (
	"context"
	"encoding/json"
	"errors"
)

// 旧客户端收到失败才会保留本机草稿，不能用成功的空列表替代。
var ErrCanvasProjectsLocalOnly = errors.New("画布仅保存在本机，云端项目接口已停用")

func CurrentUserCanvasProjects(context.Context) ([]json.RawMessage, error) {
	return nil, ErrCanvasProjectsLocalOnly
}

func SaveCurrentUserCanvasProject(context.Context, json.RawMessage) (json.RawMessage, error) {
	return nil, ErrCanvasProjectsLocalOnly
}

func SyncCurrentUserCanvasProjects(context.Context, []json.RawMessage) ([]json.RawMessage, error) {
	return nil, ErrCanvasProjectsLocalOnly
}

func DeleteCurrentUserCanvasProjects(context.Context, []string, map[string]*uint64) error {
	return ErrCanvasProjectsLocalOnly
}
