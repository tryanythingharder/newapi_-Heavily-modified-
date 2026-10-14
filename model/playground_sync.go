package model

import (
	"errors"

	"gorm.io/gorm"
)

// 图像工场（/pgp 嵌入应用）的用户数据同步。
//
// 该应用把收藏夹和历史任务存在浏览器本地（localStorage + IndexedDB），换设备或
// 浏览器清理数据就会丢失。这里只保存**元数据**（收藏夹、任务记录，不含图片本体），
// 供前端跨设备拉回。图片本体不进主站，避免服务器存储随生成量无限增长。
const (
	PlaygroundSyncKindFavorite = "favorite"
	PlaygroundSyncKindTask     = "task"

	// PlaygroundSyncMaxTasksPerUser 限制单个用户保留的任务条数，超出按更新时间
	// 淘汰最旧的，防止同步数据无限增长。
	PlaygroundSyncMaxTasksPerUser = 500
)

// PlaygroundSyncItem 是按 (user_id, kind, item_id) 唯一的一条同步记录。
// Payload 由前端定义，服务端不解析其内部结构。
type PlaygroundSyncItem struct {
	Id      int       `json:"id" gorm:"primaryKey"`
	UserId  int       `json:"user_id" gorm:"index;uniqueIndex:uk_playground_sync"`
	Kind    string    `json:"kind" gorm:"size:32;uniqueIndex:uk_playground_sync"`
	ItemId  string    `json:"item_id" gorm:"size:128;uniqueIndex:uk_playground_sync"`
	Payload JSONValue `json:"payload" gorm:"type:json"`
	// 字段名刻意不叫 UpdatedAt：GORM 会把该名字的字段当自动时间戳覆盖掉，
	// 而这里必须保存客户端给出的时间（last-write-wins 的依据）。
	ClientUpdatedAt int64 `json:"updated_at" gorm:"column:updated_at"`
	Deleted         bool  `json:"deleted"`
}

func (PlaygroundSyncItem) TableName() string {
	return "playground_sync_items"
}

// GetPlaygroundSyncItems 返回该用户全部未删除的同步条目。
func GetPlaygroundSyncItems(userId int) ([]PlaygroundSyncItem, error) {
	var items []PlaygroundSyncItem
	err := DB.Where("user_id = ? AND deleted = ?", userId, false).
		Order("updated_at DESC").
		Find(&items).Error
	return items, err
}

// UpsertPlaygroundSyncItems 按 (userId, kind, itemId) 写入，冲突时以较新的
// UpdatedAt 为准（last-write-wins）；较旧的写入被丢弃，不报错。
// 返回实际写入的条数。
func UpsertPlaygroundSyncItems(userId int, items []PlaygroundSyncItem) (int, error) {
	saved := 0
	err := DB.Transaction(func(tx *gorm.DB) error {
		for _, incoming := range items {
			if incoming.Kind == "" || incoming.ItemId == "" {
				continue
			}
			var existing PlaygroundSyncItem
			lookupErr := tx.Where("user_id = ? AND kind = ? AND item_id = ?", userId, incoming.Kind, incoming.ItemId).
				First(&existing).Error
			switch {
			case errors.Is(lookupErr, gorm.ErrRecordNotFound):
				incoming.Id = 0
				incoming.UserId = userId
				if createErr := tx.Create(&incoming).Error; createErr != nil {
					return createErr
				}
				saved++
			case lookupErr != nil:
				return lookupErr
			default:
				// 本地时间更旧 → 视为过期，跳过
				if incoming.ClientUpdatedAt < existing.ClientUpdatedAt {
					continue
				}
				existing.Payload = incoming.Payload
				existing.ClientUpdatedAt = incoming.ClientUpdatedAt
				existing.Deleted = incoming.Deleted
				if saveErr := tx.Save(&existing).Error; saveErr != nil {
					return saveErr
				}
				saved++
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return saved, nil
}

// PrunePlaygroundSyncTasks 只保留该用户最新的 keep 条任务记录。
func PrunePlaygroundSyncTasks(userId int, keep int) error {
	if keep <= 0 {
		return nil
	}
	var ids []int
	if err := DB.Model(&PlaygroundSyncItem{}).
		Where("user_id = ? AND kind = ?", userId, PlaygroundSyncKindTask).
		Order("updated_at DESC").
		Offset(keep).
		Pluck("id", &ids).Error; err != nil {
		return err
	}
	if len(ids) == 0 {
		return nil
	}
	return DB.Where("id IN ?", ids).Delete(&PlaygroundSyncItem{}).Error
}
