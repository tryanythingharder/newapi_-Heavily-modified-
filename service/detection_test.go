package service

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/detection_setting"

	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// ---------- 推送载荷校验 ----------

func TestDetectionPushPayloadValidate(t *testing.T) {
	valid := DetectionPushPayload{
		TargetId:  1,
		Status:    model.DetectionStatusPass,
		ModelName: "gpt-6-astra",
		Images:    []string{"https://example.com/1.png"},
		Tags:      []DetectionTag{{Name: "subject", OK: true}},
	}
	t.Run("valid payload passes", func(t *testing.T) {
		payload := valid
		require.NoError(t, payload.Validate())
	})
	t.Run("invalid status rejected", func(t *testing.T) {
		payload := valid
		payload.Status = "unknown"
		require.ErrorContains(t, payload.Validate(), "Invalid detection status")
	})
	t.Run("missing target reference rejected", func(t *testing.T) {
		payload := valid
		payload.TargetId = 0
		payload.TargetName = " "
		require.ErrorContains(t, payload.Validate(), "target_id or target_name")
	})
	t.Run("non http image url rejected", func(t *testing.T) {
		payload := valid
		payload.Images = []string{"ftp://example.com/1.png"}
		require.ErrorContains(t, payload.Validate(), "absolute http(s)")
	})
	t.Run("relative image url rejected", func(t *testing.T) {
		payload := valid
		payload.Images = []string{"/history/1.png"}
		require.ErrorContains(t, payload.Validate(), "absolute http(s)")
	})
	t.Run("too many tags rejected", func(t *testing.T) {
		payload := valid
		payload.Tags = make([]DetectionTag, detectionMaxTagCount+1)
		for i := range payload.Tags {
			payload.Tags[i] = DetectionTag{Name: "tag", OK: true}
		}
		require.ErrorContains(t, payload.Validate(), "tags must be within")
	})
	t.Run("too long verdict rejected", func(t *testing.T) {
		payload := valid
		payload.VerdictText = strings.Repeat("a", detectionMaxVerdictLen+1)
		require.ErrorContains(t, payload.Validate(), "verdict text")
	})
}

func TestDetectionPushPayloadBuildRecord(t *testing.T) {
	payload := DetectionPushPayload{
		Status:         model.DetectionStatusPass,
		ModelName:      "gpt-6-astra",
		ElapsedSeconds: 152.6,
		CheckedAt:      "2026-10-11T21:02:34+08:00",
		VerdictText:    "结构完整",
		Tags:           []DetectionTag{{Name: "subject", OK: true}},
		Images:         []string{"https://example.com/1.png"},
		Detail:         map[string]any{"evaluator_model": "gpt-6.1-sol"},
	}
	record := payload.BuildRecord(model.DetectionSourcePush)
	assert.Equal(t, model.DetectionStatusPass, record.Status)
	assert.Equal(t, 153, record.ElapsedSeconds)
	assert.Equal(t, model.DetectionSourcePush, record.Source)
	parsed, err := time.Parse(time.RFC3339, "2026-10-11T21:02:34+08:00")
	require.NoError(t, err)
	assert.True(t, record.CheckedAt.Equal(parsed))

	var images []string
	require.NoError(t, common.UnmarshalJsonStr(string(record.Images), &images))
	assert.Equal(t, []string{"https://example.com/1.png"}, images)

	var detail map[string]any
	require.NoError(t, common.UnmarshalJsonStr(string(record.Detail), &detail))
	assert.Equal(t, "gpt-6.1-sol", detail["evaluator_model"])
	assert.NotEmpty(t, detail["tags"])
}

// ---------- 外站 aiccxx_history_v1 映射 ----------

func TestMapAiccxxRecord(t *testing.T) {
	imageBase := "https://aiccxx.cn/downgrade-check-full/"
	t.Run("pass record with visual assessment", func(t *testing.T) {
		ext := &aiccxxHistoryRecord{
			Id:              "20261011T132227Z",
			Status:          "ok",
			Model:           "gpt-6-astra",
			DurationSeconds: 146.4,
			CheckedAt:       "2026-10-11T13:22:27.440813+00:00",
			VisualAssessment: &aiccxxVisualAssessment{
				Version:        "pelican-visual-v1",
				EvaluatorModel: "gpt-6.1-sol",
				Verdict:        "pass",
				Criteria:       map[string]bool{"subject": true, "bicycle": true},
				Observations:   map[string]string{"subject": "长而宽的黄色嘴喙"},
				Summary:        "鹈鹕与自行车结构完整",
				FrameUrls:      []string{"history/20261011T132227Z-frame-1.png"},
			},
		}
		record := mapAiccxxRecord(ext, imageBase)
		assert.Equal(t, model.DetectionStatusPass, record.Status)
		assert.Equal(t, "gpt-6-astra", record.ModelName)
		assert.Equal(t, 146, record.ElapsedSeconds)
		assert.Equal(t, "20261011T132227Z", record.SourceId)
		assert.Equal(t, model.DetectionSourcePull, record.Source)
		assert.Equal(t, "鹈鹕与自行车结构完整", record.VerdictText)
		var images []string
		require.NoError(t, common.UnmarshalJsonStr(string(record.Images), &images))
		assert.Equal(t, []string{"https://aiccxx.cn/downgrade-check-full/history/20261011T132227Z-frame-1.png"}, images)

		var detail map[string]any
		require.NoError(t, common.UnmarshalJsonStr(string(record.Detail), &detail))
		assert.Equal(t, "gpt-6.1-sol", detail["evaluator_model"])
		tags, ok := detail["tags"].([]any)
		require.True(t, ok)
		require.Len(t, tags, 2)
	})
	t.Run("error record maps to error status", func(t *testing.T) {
		ext := &aiccxxHistoryRecord{
			Id:         "20261011T131500Z",
			Status:     "error",
			Model:      "gpt-6-astra",
			Error:      "request failed (HTTP 503)",
			HttpStatus: 503,
			Attempts:   3,
		}
		record := mapAiccxxRecord(ext, imageBase)
		assert.Equal(t, model.DetectionStatusError, record.Status)
		assert.Equal(t, "request failed (HTTP 503)", record.VerdictText)
		var detail map[string]any
		require.NoError(t, common.UnmarshalJsonStr(string(record.Detail), &detail))
		assert.Equal(t, float64(503), detail["http_status"])
	})
	t.Run("failed verdict maps to degraded", func(t *testing.T) {
		ext := &aiccxxHistoryRecord{
			Id:     "20261011T130000Z",
			Status: "ok",
			Model:  "gpt-6-astra",
			VisualAssessment: &aiccxxVisualAssessment{
				Verdict: "fail",
				Summary: "主体缺失",
			},
		}
		record := mapAiccxxRecord(ext, imageBase)
		assert.Equal(t, model.DetectionStatusDegraded, record.Status)
	})
	t.Run("legacy record without visual assessment falls back to checks", func(t *testing.T) {
		ext := &aiccxxHistoryRecord{
			Id:     "20261011T120000Z",
			Status: "ok",
			Model:  "gpt-6-astra",
			Checks: map[string]bool{"html": true, "svg": true, "animation": false},
		}
		record := mapAiccxxRecord(ext, imageBase)
		assert.Equal(t, model.DetectionStatusDegraded, record.Status)
	})
	t.Run("relative frame without base url is dropped", func(t *testing.T) {
		ext := &aiccxxHistoryRecord{
			Id:     "x",
			Status: "ok",
			VisualAssessment: &aiccxxVisualAssessment{
				Verdict:   "pass",
				FrameUrls: []string{"history/a.png"},
			},
		}
		record := mapAiccxxRecord(ext, "")
		assert.Equal(t, "[]", string(record.Images))
	})
}

// ---------- 入库去重与裁剪 ----------

func TestDeriveDetectionImageBase(t *testing.T) {
	assert.Equal(t, "https://aiccxx.cn/downgrade-check-full/",
		deriveDetectionImageBase("https://aiccxx.cn/downgrade-check-full/history.json"))
	// 源文件位于主机根目录时不推导（无从区分图片目录）
	assert.Empty(t, deriveDetectionImageBase("http://127.0.0.1:9000/hist.json"))
	assert.Empty(t, deriveDetectionImageBase("https://example.com/history.json?with=query"))
	assert.Empty(t, deriveDetectionImageBase("https://aiccxx.cn/"))
	assert.Empty(t, deriveDetectionImageBase("ftp://example.com/history.json"))
	assert.Empty(t, deriveDetectionImageBase(""))
}

func setupDetectionTestDB(t *testing.T) {
	t.Helper()
	previousDB := model.DB
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&model.DetectionTarget{}, &model.DetectionRecord{}))
	model.DB = db
	t.Cleanup(func() {
		model.DB = previousDB
		_ = sqlDB.Close()
	})
}

func TestInsertDetectionRecordDedupe(t *testing.T) {
	setupDetectionTestDB(t)
	target := &model.DetectionTarget{Name: "ChatGPT-Pro", Group: "default", Enabled: true}
	require.NoError(t, target.Insert())

	first := &model.DetectionRecord{
		TargetId: target.Id,
		Status:   model.DetectionStatusPass,
		Source:   model.DetectionSourcePull,
		SourceId: "20261011T132227Z",
	}
	inserted, err := model.InsertDetectionRecord(first)
	require.NoError(t, err)
	require.True(t, inserted)

	duplicate := &model.DetectionRecord{
		TargetId: target.Id,
		Status:   model.DetectionStatusPass,
		Source:   model.DetectionSourcePull,
		SourceId: "20261011T132227Z",
	}
	inserted, err = model.InsertDetectionRecord(duplicate)
	require.NoError(t, err)
	require.False(t, inserted)

	// 空去重键自动生成，不冲突
	auto := &model.DetectionRecord{
		TargetId: target.Id,
		Status:   model.DetectionStatusPass,
		Source:   model.DetectionSourcePush,
	}
	inserted, err = model.InsertDetectionRecord(auto)
	require.NoError(t, err)
	require.True(t, inserted)
	assert.NotEmpty(t, auto.SourceId)
}

func TestPruneDetectionRecords(t *testing.T) {
	setupDetectionTestDB(t)
	target := &model.DetectionTarget{Name: "ChatGPT-Pro", Group: "default", Enabled: true}
	require.NoError(t, target.Insert())
	base := time.Date(2026, 10, 11, 12, 0, 0, 0, time.UTC)
	for i := range 5 {
		record := &model.DetectionRecord{
			TargetId:  target.Id,
			Status:    model.DetectionStatusPass,
			CheckedAt: base.Add(time.Duration(i) * time.Hour),
		}
		_, err := model.InsertDetectionRecord(record)
		require.NoError(t, err)
	}
	require.NoError(t, model.PruneDetectionRecords(target.Id, 3))
	records, total, err := model.GetDetectionRecordsPage(target.Id, 0, 10)
	require.NoError(t, err)
	require.Equal(t, int64(3), total)
	// 保留的是最新三条
	assert.Equal(t, base.Add(4*time.Hour).Unix(), records[0].CheckedAt.Unix())
	assert.Equal(t, base.Add(2*time.Hour).Unix(), records[2].CheckedAt.Unix())
}

// ---------- 定时/手动拉取全链路 ----------

func TestPullDetectionTarget(t *testing.T) {
	setupDetectionTestDB(t)
	historyJSON := `[
		{
			"id": "20261011T132227Z",
			"status": "ok",
			"started_at": "2026-10-11T13:20:01Z",
			"checked_at": "2026-10-11T13:22:27.440813+00:00",
			"model": "gpt-6-astra",
			"group_name": "ChatGPT-Pro【不降智-满血通道】",
			"duration_seconds": 146,
			"http_status": 200,
			"attempts": 1,
			"attempt_errors": [],
			"finish_reason": "completed",
			"generation_status": "ok",
			"html_url": "history/20261011T132227Z.html",
			"visual_assessment": {
				"version": "pelican-visual-v1",
				"evaluator_model": "gpt-6.1-sol",
				"verdict": "pass",
				"criteria": {"subject": true, "bicycle": true},
				"observations": {"subject": "长而宽的黄色嘴喙"},
				"summary": "鹈鹕与自行车结构完整",
				"frame_urls": ["history/20261011T132227Z-frame-1.png", "history/20261011T132227Z-frame-2.png"]
			}
		},
		{
			"id": "20261011T131500Z",
			"status": "error",
			"checked_at": "2026-10-11T13:15:00Z",
			"model": "gpt-6-astra",
			"duration_seconds": 10,
			"http_status": 503,
			"error": "request failed (HTTP 503)"
		}
	]`
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(historyJSON))
	}))
	t.Cleanup(server.Close)

	target := &model.DetectionTarget{
		Name:       "ChatGPT-Pro",
		Group:      "default",
		Enabled:    true,
		SourceType: "aiccxx_history_v1",
		SourceUrl:  server.URL + "/downgrade-check-full/history.json",
	}
	require.NoError(t, target.Insert())

	added, updated, err := PullDetectionTarget(context.Background(), target)
	require.NoError(t, err)
	require.Equal(t, 2, added)
	require.Equal(t, 0, updated)

	records, total, err := model.GetDetectionRecordsPage(target.Id, 0, 10)
	require.NoError(t, err)
	require.Equal(t, int64(2), total)
	assert.Equal(t, model.DetectionStatusPass, records[0].Status)
	// 图片基础 URL 留空时，自动从源地址目录推导
	assert.Equal(t, server.URL+"/downgrade-check-full/history/20261011T132227Z-frame-1.png",
		func() string {
			var images []string
			require.NoError(t, common.UnmarshalJsonStr(string(records[0].Images), &images))
			return images[0]
		}())
	assert.Equal(t, model.DetectionStatusError, records[1].Status)
	// 内置 HTML 报告地址同样由源地址目录推导
	var detail map[string]any
	require.NoError(t, common.UnmarshalJsonStr(string(records[0].Detail), &detail))
	assert.Equal(t, server.URL+"/downgrade-check-full/history/20261011T132227Z.html",
		detail["html_url"])

	// 重复拉取：去重键一致、内容无变化，不产生新记录也不更新
	added, updated, err = PullDetectionTarget(context.Background(), target)
	require.NoError(t, err)
	require.Equal(t, 0, added)
	require.Equal(t, 0, updated)
	_, total, err = model.GetDetectionRecordsPage(target.Id, 0, 10)
	require.NoError(t, err)
	assert.Equal(t, int64(2), total)
}

// TestPullDetectionTargetUpdatesExisting 外站后续补充判定/图片/HTML 报告时，已存记录应被刷新
func TestPullDetectionTargetUpdatesExisting(t *testing.T) {
	setupDetectionTestDB(t)
	initial := `[
		{
			"id": "20261011T132227Z",
			"status": "ok",
			"checked_at": "2026-10-11T13:22:27.440813+00:00",
			"model": "gpt-6-astra",
			"duration_seconds": 146
		}
	]`
	enriched := `[
		{
			"id": "20261011T132227Z",
			"status": "ok",
			"checked_at": "2026-10-11T13:22:27.440813+00:00",
			"model": "gpt-6-astra",
			"duration_seconds": 146,
			"visual_assessment": {
				"verdict": "pass",
				"summary": "鹈鹕与自行车结构完整",
				"frame_urls": ["history/20261011T132227Z-frame-1.png"],
				"criteria": {"subject": true}
			},
			"html_url": "history/20261011T132227Z.html"
		}
	]`
	payload := initial
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(payload))
	}))
	t.Cleanup(server.Close)

	target := &model.DetectionTarget{
		Name:       "ChatGPT-Pro",
		Group:      "default",
		Enabled:    true,
		SourceType: "aiccxx_history_v1",
		SourceUrl:  server.URL + "/downgrade-check-full/history.json",
	}
	require.NoError(t, target.Insert())

	added, updated, err := PullDetectionTarget(context.Background(), target)
	require.NoError(t, err)
	require.Equal(t, 1, added)
	require.Equal(t, 0, updated)

	records, _, err := model.GetDetectionRecordsPage(target.Id, 0, 10)
	require.NoError(t, err)
	var detail map[string]any
	require.NoError(t, common.UnmarshalJsonStr(string(records[0].Detail), &detail))
	_, hasHtml := detail["html_url"]
	assert.False(t, hasHtml)

	payload = enriched
	added, updated, err = PullDetectionTarget(context.Background(), target)
	require.NoError(t, err)
	require.Equal(t, 0, added)
	require.Equal(t, 1, updated)

	records, _, err = model.GetDetectionRecordsPage(target.Id, 0, 10)
	require.NoError(t, err)
	require.NoError(t, common.UnmarshalJsonStr(string(records[0].Detail), &detail))
	assert.Equal(t, "鹈鹕与自行车结构完整", records[0].VerdictText)
	assert.Equal(t, server.URL+"/downgrade-check-full/history/20261011T132227Z.html", detail["html_url"])
	var images []string
	require.NoError(t, common.UnmarshalJsonStr(string(records[0].Images), &images))
	assert.Len(t, images, 1)
}

func TestRunDetectionPullOncePrunesToLimit(t *testing.T) {
	setupDetectionTestDB(t)
	previousMax := detection_setting.GetDetectionSetting().MaxRecordsPerTarget
	detection_setting.GetDetectionSetting().MaxRecordsPerTarget = 3
	t.Cleanup(func() {
		detection_setting.GetDetectionSetting().MaxRecordsPerTarget = previousMax
	})
	// 构造 5 条外站记录，目标上限 3 条，拉取后应只保留最新 3 条
	records := make([]string, 0, 5)
	for i := 4; i >= 0; i-- {
		records = append(records, `{
			"id": "rec-`+time.Unix(int64(1000+i*60), 0).Format("150405")+`",
			"status": "ok",
			"checked_at": "`+time.Unix(int64(1000+i*60), 0).Format(time.RFC3339)+`",
			"model": "gpt-6-astra",
			"duration_seconds": 60
		}`)
	}
	historyJSON := "[" + strings.Join(records, ",") + "]"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(historyJSON))
	}))
	t.Cleanup(server.Close)

	target := &model.DetectionTarget{
		Name:       "ChatGPT-Pro",
		Group:      "default",
		Enabled:    true,
		SourceType: "aiccxx_history_v1",
		SourceUrl:  server.URL + "/history.json",
		AutoPull:   true,
	}
	require.NoError(t, target.Insert())
	summary, err := RunDetectionPullOnce(context.Background())
	require.NoError(t, err)
	// added 统计导入条数（裁剪前），保留策略随后把总量裁到上限
	assert.Equal(t, 5, summary["added"])
	_, total, err := model.GetDetectionRecordsPage(target.Id, 0, 10)
	require.NoError(t, err)
	assert.Equal(t, int64(3), total)
}

// ---------- 内置检测 ----------

func TestEvaluateDetectionHtml(t *testing.T) {
	good := `<!DOCTYPE html><html><head><style>@keyframes pedal { from { transform: rotate(0); } to { transform: rotate(360deg); } }</style></head>` +
		`<body><svg viewBox="0 0 400 300"><circle cx="50" cy="200" r="30"/><animateTransform attributeName="transform" dur="1s"/>` +
		`<text>pelican</text><text>bicycle wheel</text></svg></body></html>` + strings.Repeat("<!-- padding -->", 40)
	tags := evaluateDetectionHtml(good)
	require.Len(t, tags, 6)
	for _, tag := range tags {
		assert.Truef(t, tag.OK, "expected tag %s to pass", tag.Name)
	}

	noAnimation := strings.ReplaceAll(good, "@keyframes", "/* removed */")
	noAnimation = strings.ReplaceAll(noAnimation, "<animateTransform", "<g")
	noAnimation = strings.ReplaceAll(noAnimation, "animation:", "")
	failed := map[string]bool{}
	for _, tag := range evaluateDetectionHtml(noAnimation) {
		if !tag.OK {
			failed[tag.Name] = true
		}
	}
	assert.True(t, failed["animation"], "animation should fail without animation markup")

	for _, tag := range evaluateDetectionHtml("sorry, I cannot draw that") {
		assert.Falsef(t, tag.OK, "tag %s should fail for plain text", tag.Name)
	}
}

func TestExecuteDetectionCheck(t *testing.T) {
	setupDetectionTestDB(t)
	require.NoError(t, model.DB.AutoMigrate(&model.Token{}))
	token := &model.Token{
		UserId:         1,
		Key:            "detection-test-key",
		Status:         common.TokenStatusEnabled,
		Name:           "detection",
		UnlimitedQuota: true,
		ExpiredTime:    -1,
	}
	require.NoError(t, model.DB.Create(token).Error)

	html := "<!DOCTYPE html><html><head><style>@keyframes pedal{to{transform:rotate(360deg)}}</style></head>" +
		"<body><svg><circle r=\"10\"/><animateTransform attributeName=\"transform\"/><text>pelican on a bicycle wheel</text></svg></body></html>" +
		strings.Repeat("<!-- pad -->", 60)
	relay := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/v1/chat/completions", r.URL.Path)
		assert.Equal(t, "Bearer sk-detection-test-key", r.Header.Get("Authorization"))
		payload, err := common.Marshal(map[string]any{
			"model":   "gpt-6-astra",
			"choices": []map[string]any{{"message": map[string]any{"content": "```html\n" + html + "\n```"}}},
			"usage":   map[string]any{"total_tokens": 123},
		})
		require.NoError(t, err)
		_, _ = w.Write(payload)
	}))
	t.Cleanup(relay.Close)

	setting := detection_setting.GetDetectionSetting()
	previousBase := setting.CheckBaseUrl
	setting.CheckBaseUrl = relay.URL
	t.Cleanup(func() { setting.CheckBaseUrl = previousBase })

	target := &model.DetectionTarget{
		Name:         "builtin",
		Group:        "default",
		Enabled:      true,
		CheckMode:    model.DetectionCheckModeBuiltin,
		CheckTokenId: token.Id,
		CheckModel:   "gpt-6-astra",
	}
	require.NoError(t, target.Insert())

	record, err := ExecuteDetectionCheck(context.Background(), target)
	require.NoError(t, err)
	require.NotNil(t, record)
	assert.Equal(t, model.DetectionStatusPass, record.Status)
	assert.Equal(t, model.DetectionSourceBuiltin, record.Source)
	assert.Equal(t, "gpt-6-astra", record.ModelName)
	assert.True(t, strings.HasPrefix(record.SourceId, "builtin-"))
	assert.Contains(t, record.ReportHtml, "<svg")
	assert.NotContains(t, record.ReportHtml, "```")

	// 列表接口应带 has_report 标记，但不携带整份 HTML
	records, total, err := model.GetDetectionRecordsPage(target.Id, 0, 10)
	require.NoError(t, err)
	require.Equal(t, int64(1), total)
	assert.True(t, records[0].HasReport)
	raw, err := common.Marshal(records[0])
	require.NoError(t, err)
	assert.NotContains(t, string(raw), "report_html")
	assert.Contains(t, string(raw), "has_report")

	// 失败路径：上游返回错误时落一条 error 记录
	failing := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(`{"error":{"message":"upstream unavailable"}}`))
	}))
	t.Cleanup(failing.Close)
	setting.CheckBaseUrl = failing.URL
	failedRecord, err := ExecuteDetectionCheck(context.Background(), target)
	require.NoError(t, err)
	assert.Equal(t, model.DetectionStatusError, failedRecord.Status)
	assert.Contains(t, failedRecord.VerdictText, "upstream unavailable")
	stored, err := model.GetDetectionRecordByID(failedRecord.Id)
	require.NoError(t, err)
	assert.Empty(t, stored.ReportHtml)
}

// ---------- 报告页面处理 ----------

func TestPrepareReportHTML(t *testing.T) {
	raw := `<!DOCTYPE html><html><head><link rel="stylesheet" href="/site.css"></head><body>
<svg><use href="#wheel"/></svg>
<script src="/downgrade-check-entry.js?v=1"></script>
<img src="frames/a.png">
<div style="background:url('bg.png')"></div>
<script>window.keep = true</script>
</body></html>`
	prepared := PrepareReportHTML(raw, "https://aiccxx.cn/downgrade-check-full/history/x.html")
	assert.Contains(t, prepared, "detection-report-height")
	assert.NotContains(t, prepared, "downgrade-check-entry.js")
	assert.NotContains(t, prepared, "site.css")
	assert.Contains(t, prepared, "window.keep = true")
	assert.Contains(t, prepared, `href="#wheel"`)
	assert.Contains(t, prepared, "https://aiccxx.cn/downgrade-check-full/history/frames/a.png")
	assert.Contains(t, prepared, "https://aiccxx.cn/downgrade-check-full/history/bg.png")
	// 注入脚本位于 </body> 之前
	assert.Less(t, strings.Index(prepared, "detection-report-height"), strings.Index(prepared, "</body>"))
}

func TestFetchExternalReportHTML(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte("<html><body>external report</body></html>"))
	}))
	url := server.URL + "/history/x.html"
	html, err := FetchExternalReportHTML(context.Background(), url)
	require.NoError(t, err)
	assert.Contains(t, html, "external report")

	// 命中缓存：源站关闭后仍可返回
	server.Close()
	cached, err := FetchExternalReportHTML(context.Background(), url)
	require.NoError(t, err)
	assert.Contains(t, cached, "external report")

	_, err = FetchExternalReportHTML(context.Background(), "ftp://example.com/x.html")
	require.Error(t, err)
}
