package model

type CanvasProject struct {
	UserID      string `json:"userId" gorm:"primaryKey;index:idx_canvas_projects_user_deleted_updated,priority:1"`
	ID          string `json:"id" gorm:"primaryKey"`
	Revision    uint64 `json:"revision" gorm:"not null;default:0"`
	ProjectData string `json:"projectData"`
	CreatedAt   string `json:"createdAt"`
	UpdatedAt   string `json:"updatedAt" gorm:"index:idx_canvas_projects_user_deleted_updated,priority:3"`
	DeletedAt   string `json:"deletedAt" gorm:"not null;default:'';index:idx_canvas_projects_deleted_at;index:idx_canvas_projects_user_deleted_updated,priority:2"`
}
