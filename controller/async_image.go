package controller

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
	"github.com/tidwall/sjson"
)

const (
	asyncImageMaxBodyBytes = 24 << 20 // 24MB，够 base64 图片
	asyncImageMaxPending   = 20       // 单用户排队上限
)

// TrySubmitAsyncImageTask 在 /v1/images/generations 入口拦截 async:true 的请求。
// 返回 true 表示已经写回响应，调用方应立即结束。
func TrySubmitAsyncImageTask(c *gin.Context) bool {
	if strings.Contains(c.GetHeader("Content-Type"), "multipart/") {
		return false
	}
	body, err := io.ReadAll(io.LimitReader(c.Request.Body, asyncImageMaxBodyBytes+1))
	if err != nil {
		return false
	}
	// 还原 body，未开启异步时继续走原有同步链路
	c.Request.Body = io.NopCloser(bytes.NewReader(body))
	if c.GetHeader("X-Async-Image-Replay") != "" {
		return false
	}
	modelName := gjson.GetBytes(body, "model").String()
	// Midjourney 单张要两分钟左右，同步请求会被前置代理掐断，直接走异步。
	slowModel := strings.HasPrefix(strings.ToLower(modelName), "midjourney") ||
		strings.HasPrefix(strings.ToLower(modelName), "mj-")
	if len(body) == 0 || len(body) > asyncImageMaxBodyBytes ||
		(!gjson.GetBytes(body, "async").Bool() && !slowModel) {
		return false
	}
	if modelName == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": gin.H{
			"message": "model is required",
			"type":    "new_api_error",
			"code":    "invalid_request",
		}})
		return true
	}

	userId := c.GetInt("id")
	tokenId := c.GetInt("token_id")
	if model.CountPendingAsyncImageTasks(userId) >= asyncImageMaxPending {
		c.JSON(http.StatusTooManyRequests, gin.H{"error": gin.H{
			"message": "too many pending image tasks, please retry later",
			"type":    "new_api_error",
			"code":    "rate_limit_exceeded",
		}})
		return true
	}

	// 落库前去掉 async 标记，worker 回放时不会再次被拦截
	stored, err := sjson.DeleteBytes(body, "async")
	if err != nil {
		stored = body
	}
	task, err := model.CreateAsyncImageTask(userId, tokenId, modelName, stored)
	if err != nil {
		common.SysError(common.LogText("create async image task failed: %s", err.Error()))
		c.JSON(http.StatusInternalServerError, gin.H{"error": gin.H{
			"message": "failed to create image task",
			"type":    "new_api_error",
			"code":    "task_create_failed",
		}})
		return true
	}

	c.JSON(http.StatusAccepted, gin.H{
		"object":     "image.task",
		"task_id":    task.TaskId,
		"status":     "pending",
		"model":      task.ModelName,
		"created_at": task.CreatedTime,
	})
	return true
}

// GetAsyncImageTask 供客户端轮询异步生图结果。
func GetAsyncImageTask(c *gin.Context) {
	taskId := c.Param("task_id")
	userId := c.GetInt("id")
	task, err := model.GetAsyncImageTaskForUser(taskId, userId)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": gin.H{
			"message": "image task not found",
			"type":    "new_api_error",
			"code":    "task_not_found",
		}})
		return
	}

	payload := gin.H{
		"object":     "image.task",
		"task_id":    task.TaskId,
		"model":      task.ModelName,
		"status":     asyncImageStatusName(task.Status),
		"created_at": task.CreatedTime,
	}
	if task.FinishedTime > 0 {
		payload["completed_at"] = task.FinishedTime
	}
	switch task.Status {
	case model.AsyncImageStatusSucceeded:
		// 结果体里可能带上游直链，先转存到本站存储/签名代理再返回。
		resultBody := service.ArchiveImageURLsAggressive(c, task.ResultBody)
		var result any
		if err := json.Unmarshal(resultBody, &result); err == nil {
			payload["response"] = result
		} else {
			payload["response"] = string(resultBody)
		}
	case model.AsyncImageStatusFailed:
		payload["error"] = gin.H{"message": task.ErrorMessage, "type": "new_api_error"}
	}
	c.JSON(http.StatusOK, payload)
}

func asyncImageStatusName(status int) string {
	switch status {
	case model.AsyncImageStatusPending:
		return "pending"
	case model.AsyncImageStatusProcessing:
		return "processing"
	case model.AsyncImageStatusSucceeded:
		return "succeeded"
	case model.AsyncImageStatusFailed:
		return "failed"
	default:
		return "unknown"
	}
}
