package model

import (
	"errors"

	"github.com/QuantumNous/new-api/common"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// 异步生图任务状态
const (
	AsyncImageStatusPending    = 1
	AsyncImageStatusProcessing = 2
	AsyncImageStatusSucceeded  = 3
	AsyncImageStatusFailed     = 4
)

// AsyncImageTask 保存一次异步生图请求：提交时落库，后台 worker 调用网关自身
// 完成实际的图片生成，客户端凭 task_id 轮询结果。
type AsyncImageTask struct {
	Id           int    `json:"id" gorm:"primaryKey"`
	TaskId       string `json:"task_id" gorm:"type:varchar(64);uniqueIndex"`
	UserId       int    `json:"user_id" gorm:"index"`
	TokenId      int    `json:"token_id" gorm:"index"`
	ModelName    string `json:"model_name" gorm:"type:varchar(128)"`
	RequestBody  []byte `json:"-" gorm:"type:bytea"`
	ResultBody   []byte `json:"-" gorm:"type:bytea"`
	Status       int    `json:"status" gorm:"index"`
	ErrorMessage string `json:"error_message" gorm:"type:text"`
	Attempts     int    `json:"attempts"`
	CreatedTime  int64  `json:"created_time" gorm:"index"`
	StartedTime  int64  `json:"started_time"`
	FinishedTime int64  `json:"finished_time"`
}

func (AsyncImageTask) TableName() string {
	return "async_image_tasks"
}

func CreateAsyncImageTask(userId int, tokenId int, modelName string, body []byte) (*AsyncImageTask, error) {
	if userId <= 0 || tokenId <= 0 {
		return nil, errors.New("invalid user or token")
	}
	task := &AsyncImageTask{
		TaskId:      "imgtask_" + uuid.NewString(),
		UserId:      userId,
		TokenId:     tokenId,
		ModelName:   modelName,
		RequestBody: body,
		Status:      AsyncImageStatusPending,
		CreatedTime: common.GetTimestamp(),
	}
	if err := DB.Create(task).Error; err != nil {
		return nil, err
	}
	return task, nil
}

func GetAsyncImageTaskForUser(taskId string, userId int) (*AsyncImageTask, error) {
	task := &AsyncImageTask{}
	err := DB.Where("task_id = ? AND user_id = ?", taskId, userId).First(task).Error
	return task, err
}

// ClaimNextAsyncImageTask 用条件更新抢占一个待处理任务，避免并发 worker 重复执行。
func ClaimNextAsyncImageTask() (*AsyncImageTask, bool) {
	for i := 0; i < 5; i++ {
		task := &AsyncImageTask{}
		if err := DB.Where("status = ?", AsyncImageStatusPending).Order("id").First(task).Error; err != nil {
			return nil, false
		}
		result := DB.Model(&AsyncImageTask{}).
			Where("id = ? AND status = ?", task.Id, AsyncImageStatusPending).
			Updates(map[string]any{
				"status":       AsyncImageStatusProcessing,
				"started_time": common.GetTimestamp(),
				"attempts":     gorm.Expr("attempts + 1"),
			})
		if result.Error != nil {
			return nil, false
		}
		if result.RowsAffected == 1 {
			task.Status = AsyncImageStatusProcessing
			return task, true
		}
	}
	return nil, false
}

func FinishAsyncImageTask(id int, status int, result []byte, errMsg string) error {
	return DB.Model(&AsyncImageTask{}).Where("id = ?", id).Updates(map[string]any{
		"status":        status,
		"result_body":   result,
		"error_message": errMsg,
		"finished_time": common.GetTimestamp(),
	}).Error
}

// CleanupAsyncImageTasks 删除 3 天前已完成的任务，避免表无限增长。
func CleanupAsyncImageTasks() {
	cutoff := common.GetTimestamp() - 3*24*3600
	DB.Where("status IN ? AND finished_time > 0 AND finished_time < ?",
		[]int{AsyncImageStatusSucceeded, AsyncImageStatusFailed}, cutoff).
		Delete(&AsyncImageTask{})
}

// CountPendingAsyncImageTasks 返回某用户排队中 + 执行中的任务数，用于限制并发提交。
func CountPendingAsyncImageTasks(userId int) int64 {
	var count int64
	DB.Model(&AsyncImageTask{}).
		Where("user_id = ? AND status IN ?", userId, []int{AsyncImageStatusPending, AsyncImageStatusProcessing}).
		Count(&count)
	return count
}
