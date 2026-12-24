package repository

import (
	"errors"
	"strings"

	"github.com/tigerowo/infinite-canvas/model"
	"gorm.io/gorm"
)

// A missing baseline is a create request. Zero is a valid revision for updates.
type CanvasProjectWrite struct {
	model.CanvasProject
	BaseRevision *uint64
}

type CanvasProjectConflict struct {
	ID       string  `json:"id"`
	Revision *uint64 `json:"revision"`
	Deleted  bool    `json:"deleted"`
}

func (e *CanvasProjectConflict) Error() string {
	if e.Deleted {
		return "云端画布已删除，请重新加载或另存副本"
	}
	return "画布版本冲突，请重新加载或另存副本"
}

func ListUserCanvasProjects(userID string) ([]model.CanvasProject, error) {
	db, err := DB()
	if err != nil {
		return nil, err
	}
	return listCanvasProjects(db, strings.TrimSpace(userID))
}

func listCanvasProjects(db *gorm.DB, userID string) ([]model.CanvasProject, error) {
	var projects []model.CanvasProject
	err := db.Where("user_id = ? AND deleted_at = ''", userID).
		Order("updated_at DESC").Find(&projects).Error
	return projects, err
}

func SaveUserCanvasProject(project CanvasProjectWrite) (model.CanvasProject, error) {
	writes := []CanvasProjectWrite{project}
	_, err := writeCanvasProjects(project.UserID, writes, false)
	return writes[0].CanvasProject, err
}

func SaveUserCanvasProjects(userID string, projects []CanvasProjectWrite) ([]model.CanvasProject, error) {
	return writeCanvasProjects(userID, projects, true)
}

func SoftDeleteUserCanvasProjects(userID string, ids []string, revisions map[string]*uint64, deletedAt string) error {
	var writes []CanvasProjectWrite
	for _, id := range uniqueTrimmedValues(ids...) {
		write := CanvasProjectWrite{CanvasProject: model.CanvasProject{ID: id, DeletedAt: deletedAt, UpdatedAt: deletedAt}}
		write.BaseRevision = revisions[id]
		writes = append(writes, write)
	}
	_, err := writeCanvasProjects(userID, writes, false)
	return err
}

func writeCanvasProjects(userID string, writes []CanvasProjectWrite, list bool) ([]model.CanvasProject, error) {
	db, err := DB()
	if err != nil {
		return nil, err
	}
	userID = strings.TrimSpace(userID)
	var projects []model.CanvasProject
	var failedCreate string
	err = db.Transaction(func(tx *gorm.DB) error {
		for i := range writes {
			write := &writes[i]
			write.UserID = userID
			if write.BaseRevision == nil {
				if write.DeletedAt != "" {
					return &CanvasProjectConflict{ID: write.ID}
				}
				write.Revision = 0
				// The compound primary key arbitrates concurrent creates, including tombstones.
				if err := tx.Create(&write.CanvasProject).Error; err != nil {
					failedCreate = write.ID
					return err
				}
				continue
			}
			result := tx.Model(&model.CanvasProject{}).
				Where("user_id = ? AND id = ? AND revision = ? AND deleted_at = ''", userID, write.ID, *write.BaseRevision).
				Updates(map[string]any{
					"revision":     gorm.Expr("revision + 1"),
					"project_data": write.ProjectData,
					"updated_at":   write.UpdatedAt,
					"deleted_at":   write.DeletedAt,
				})
			if result.Error != nil {
				return result.Error
			}
			if result.RowsAffected != 1 {
				return &CanvasProjectConflict{ID: write.ID}
			}
			write.Revision = *write.BaseRevision + 1
		}
		if list {
			var err error
			projects, err = listCanvasProjects(tx, userID)
			return err
		}
		return nil
	})
	// Resolve the actual version after rollback, including on PostgreSQL where a
	// failed insert aborts the transaction. Never disclose another user's row.
	var conflict *CanvasProjectConflict
	if failedCreate != "" {
		conflict = &CanvasProjectConflict{ID: failedCreate}
	} else if !errors.As(err, &conflict) {
		return projects, err
	}
	var current model.CanvasProject
	lookup := db.Select("revision", "deleted_at").Where("user_id = ? AND id = ?", userID, conflict.ID).Limit(1).Find(&current)
	if lookup.Error != nil {
		return nil, lookup.Error
	}
	if lookup.RowsAffected == 0 {
		if failedCreate != "" {
			return nil, err
		}
		conflict.Deleted = true
	} else {
		conflict.Revision = &current.Revision
		conflict.Deleted = current.DeletedAt != ""
	}
	return nil, conflict
}

func CleanupDeletedCanvasProjects(before string) error {
	db, err := DB()
	if err != nil {
		return err
	}

	return db.Where(
		"deleted_at <> '' AND deleted_at < ?",
		before,
	).Delete(&model.CanvasProject{}).Error
}
