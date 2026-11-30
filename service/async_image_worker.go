package service

import (
	"bytes"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
)

const (
	asyncImageWorkerCount   = 8
	asyncImagePollInterval  = 700 * time.Millisecond
	asyncImageRequestTimout = 10 * time.Minute
	asyncImageMaxErrorLen   = 2000
)

var asyncImageSlots = make(chan struct{}, asyncImageWorkerCount)

// StartAsyncImageWorker 启动异步生图后台执行器：从库里抢占待处理任务，
// 用提交者自己的令牌回调本机 /v1/images/generations，复用全部渠道/计费/脱敏逻辑。
func StartAsyncImageWorker() {
	go func() {
		cleanupTicker := time.NewTicker(time.Hour)
		defer cleanupTicker.Stop()
		for {
			select {
			case <-cleanupTicker.C:
				model.CleanupAsyncImageTasks()
			default:
			}
			if len(asyncImageSlots) < cap(asyncImageSlots) {
				task, ok := model.ClaimNextAsyncImageTask()
				if ok {
					asyncImageSlots <- struct{}{}
					go func(t *model.AsyncImageTask) {
						defer func() { <-asyncImageSlots }()
						runAsyncImageTask(t)
					}(task)
					continue
				}
			}
			time.Sleep(asyncImagePollInterval)
		}
	}()
}

func asyncImageBaseURL() string {
	port := os.Getenv("PORT")
	if port == "" {
		port = "3000"
	}
	return "http://127.0.0.1:" + port
}

func runAsyncImageTask(task *model.AsyncImageTask) {
	token, err := model.GetTokenById(task.TokenId)
	if err != nil || token == nil {
		_ = model.FinishAsyncImageTask(task.Id, model.AsyncImageStatusFailed, nil, "token no longer available")
		return
	}
	if token.Status != common.TokenStatusEnabled {
		_ = model.FinishAsyncImageTask(task.Id, model.AsyncImageStatusFailed, nil, "token disabled")
		return
	}

	req, err := http.NewRequest(http.MethodPost, asyncImageBaseURL()+"/v1/images/generations", bytes.NewReader(task.RequestBody))
	if err != nil {
		_ = model.FinishAsyncImageTask(task.Id, model.AsyncImageStatusFailed, nil, err.Error())
		return
	}
	req.Header.Set("Authorization", "Bearer sk-"+token.Key)
	req.Header.Set("Content-Type", "application/json")
	// 标记回放请求，入口据此跳过异步拦截，避免任务自我嵌套。
	req.Header.Set("X-Async-Image-Replay", "1")

	client := &http.Client{Timeout: asyncImageRequestTimout}
	resp, err := client.Do(req)
	if err != nil {
		_ = model.FinishAsyncImageTask(task.Id, model.AsyncImageStatusFailed, nil, truncateAsyncImageError(err.Error()))
		return
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		_ = model.FinishAsyncImageTask(task.Id, model.AsyncImageStatusFailed, nil, truncateAsyncImageError(err.Error()))
		return
	}
	if resp.StatusCode == http.StatusOK {
		_ = model.FinishAsyncImageTask(task.Id, model.AsyncImageStatusSucceeded, body, "")
		return
	}
	_ = model.FinishAsyncImageTask(task.Id, model.AsyncImageStatusFailed, nil, truncateAsyncImageError(string(body)))
}

func truncateAsyncImageError(message string) string {
	message = strings.TrimSpace(message)
	if len(message) > asyncImageMaxErrorLen {
		return message[:asyncImageMaxErrorLen]
	}
	if message == "" {
		return "upstream request failed"
	}
	return message
}
