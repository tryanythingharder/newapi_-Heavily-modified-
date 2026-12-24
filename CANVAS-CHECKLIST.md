# 无限画布原版能力核对清单

依据：`videvo-canvas-source/manifest/`（源提交 `0a468d288cc8363ff56326c4c31a7b88071a17d7`，76 个画布文件、207 个宿主依赖文件、10 组原版测试）及只读源码 `frontend/src/features/canvas-studio/`。修改日期：2026-12-15。只记录本分支实际实现和实际运行过的检查；未标为通过的项不得作为正式默认放行依据。

## 入口与图结构

- [x] 原版文档 schema v1 校验（`videvo/schema.ts`，直接保留 zod 校验、临时地址限制、内联资源规则）。验证：`schema.test.ts` 9 项通过。
- [x] 宿主 `CanvasProject` 与 `CanvasDocumentV1` 单图往返：`videvo/graph.ts`；保留图像、视频、音频、文本、分组节点，reference / first_frame / last_frame / prompt / continuation 五种连线，内联引用、混合引用顺序、剧本/便签、媒体、结算字段、历史与 stylePreset。验证：`backup.test.ts` 6 项通过。
- [x] 500 节点、2000 边、每节点 80 引用、16 历史结果上限及超限提示；禁止循环、音频接图片、首尾帧排他。验证：`backup.test.ts`。
- [x] 两种备份：原版 `.canvas.json` 与宿主 ZIP v3（含全部本地文件）导入导出；整包验证后再写素材、独立项目 ID 与重新分配素材键、缺失素材计数、纯引用备份不虚报媒体。已接入 `canvas/utils/canvas-export.ts`、`canvas/page.tsx`。验证：`backup.test.ts`；未在真实浏览器下载/上传闭环验证。
- [x] 项目列表、空白新建、模板插入、JSON/ZIP 导入导出入口保留。未破坏既有工作流、全景、配置节点类型。
- [x] 新项目默认进入完整编辑器（右侧导演可见）；仅显式 `editor=quick` 且节点结构可无损处理时保留轻量入口。

## 原版手动操作

- [x] 选框/框选（复用宿主既有实现，并接入原版 marquee 过滤工具）、拖动吸附与对齐引导线（`canvas-manual.ts` + `infinite-canvas.tsx`）。验证：`group-geometry.test.ts` 12 项通过；实际拖动未做浏览器 E2E。
- [x] 选区对齐、等距、网格排列、行/列分布、编组、解组、创建副本、三个开局模板和快捷键面板：`components/canvas-manual-controls.tsx` 已接到 `CanvasToolbar.manual`。验证：TypeScript 通过；组件交互尚无自动化用例。
- [x] 缩放/平移查看全部、查看选中、选区复制粘贴、原位副本、编组/解组快捷键、`?` 快捷键面板、撤销/重做/删除/取消选择：接入 `CanvasManualControls`；宿主既有快捷键保留。撤销/重做历史上限按原版提升为 50 条，导演落图单独记录为一步。
- [x] 原版视频截取首帧/尾帧/当前帧、从尾帧续拍、图片/视频悬浮条入口：`captureVideoNodeFrame` + `buildCanvasFrameGraph` 已接入右键菜单与悬浮工具栏；续拍生成下一镜并明确写入首帧引用。未做真实视频解码 E2E。
- [x] 节点历史/版本数据工具的纯逻辑：`restoreResult`、`recordResult`、`restoreVersion`、删除影响 `deletionImpact`。验证：`director.test.ts` 4 项通过。
- [ ] 原版媒体卡片播放器逐项移植（`media-card-playback.test.tsx` 对应场景）未完整复现：当前沿用宿主播放/节点组件，未证明原版全部内联播放细节一致。
- [ ] 原版 `storage-migration.test.ts` 的本地/云端切换与逐项迁移流程未移植；当前使用宿主账号本地缓存 + 项目接口同步。

## 导演、助手与版本

- [x] 完整编辑器右侧导演面板（`canvas-director-panel.tsx`，可收起并从固定按钮恢复）：可直接生成可编辑分镜/连线草案、定位草案节点、编辑标题/提示词/视频时长、逐项预览新增连线，确认后通过 `commitDirector` 一次性写入历史，可撤销；过期草案由 `applyDraft` 拒绝覆盖。
- [x] 局部修改：`shotTarget` 按稳定节点 ID 解析“只改第二镜”，候选有歧义时要求明确选择；局部草案只允许目标节点改动，不改变其他镜头。
- [x] 导演删除影响清单和二次确认（`confirmDirectorDelete`），列出受影响节点和连线；取消不删除。
- [x] 结果版本：生成成功且内容变化才追加 `directorVersions`（完整编辑器在 loading → success 状态变化时通过 `recordResult` 自动记录），失败和停止不追加；面板可选择版本对照、恢复或分离为新节点（真实媒体地址通过本地 storageKey 解析）。纯逻辑已测；完整界面版本流程未做浏览器 E2E。
- [x] 下方新镜依赖：`dependencyInputs` 校验真实引用、首尾帧类型、上游内容就绪和“待选定”状态；等待上游时 `handleDirectorGenerate` 不发下游请求并提示。
- [x] 跨页带入请求（`pendingAgentRequest`）：只插入草稿素材并预填助手输入框与引用，不自动调用文字模型或媒体生成；刷新不会重发。
- [x] 所有画布媒体提交统一经过共享 `confirmMedia` 费用确认；取消或模型/导入数据自行写入的 approvedPlan/approvedNodeIds 不能授权（`runCanvasAgent` 重置审批字段，工具说明改为“只写入草案”，count 上限 12）。共享确认断言脚本：`stores/__tests__/studio-tasks-isolated.ts`（独立进程运行，3 组场景通过：确认前零提交、一次授权、未知价格/失败不入队、目录限制）。代理审批字段不可授权、媒体工具仅编排且数量上限 12：`canvas/agent/__tests__/approval.test.ts` 2 项通过。
- [ ] 原版 10 组测试未全部在目标工程复现：`agent-tools.test.ts`、`agent-drawer-enhancements.test.tsx`、`canvas-poller.test.tsx`、`canvas-route.test.tsx`、`core-invariants.test.ts`、`history-store.test.ts`、`media-card-playback.test.tsx`、`storage-migration.test.ts` 仍待在完整冻结的宿主环境移植/运行。不得以本清单勾选替代这些测试或真实通道验收。

## 宿主连接、存储与验证

- [x] 主站入口与嵌入：`use-top-nav-links` / `use-sidebar-data` 原有入口不动；`InfiniteCanvasFrame` 固定导航目标 `return/usage/tasks`、按模块与用户偏好校验；可信源与 `canvasPath` 严格校验；查询串变化同步路径、刷新恢复。主站 `frame.test.tsx` + `path.test.ts` 68 项通过。
- [x] 子应用路径与紧凑布局：`client-root-init.tsx` 接受查询串/锚点变化、严格同源父页面判断；原入口控件不破坏。子应用路径测试 3 项通过。
- [x] 子应用导航统一为「AI 创作台、电商生图、无限画布、作品库」四个入口；嵌入主站时使用紧凑工具导航并隐藏重复账号区；完整画布顶栏提供共享任务抽屉入口与「仅本机 / 待同步 / 已同步 / 保存异常」状态徽标（未登录时明确仅本机，不把本地成功当成跨设备可用）。
- [x] 本地只读预览（无真实付费/账号数据）实际检查：创作台图片/视频空态、电商换装批次载入（修复 StrictMode 首次读取卡住）、画布项目列表、默认完整编辑器与导演面板；实测导演生成三镜草案→落图→点“准备本轮未生成镜头”只弹费用确认（取消后零提交）→一次撤销还原。
- [x] 画布项目 revision：Go `model/repository/service/handler` 持久化版本并用账号+项目+基线版本原子条件更新；缺失基线只创建；唯一键防重复创建；批量同步事务回滚返回冲突 ID 与当前版本；删除校验基线、禁止过期副本复活。验证：`go test ./handler -run TestCanvasProjectRevisions` 通过（实际 SQLite 内存库）。
- [x] 前端保存冲突：`dirty` 标记、串行保存、旧响应只推进版本不覆盖新编辑、409 保留本地草稿并阻止自动套新基线、显式重载/另存新 ID 副本、过期删除保留原稿、账号切换隔离；全局保存提示条 `canvas-save-notice.tsx`。验证：`use-canvas-store.test.ts` 6 项通过。
- [ ] MySQL / PostgreSQL 的数据库验证未运行（本机只有隔离 SQLite 测试）；Go 依赖与测试用本地缓存 Go 1.25 工具链和模块镜像完成，未连接真实服务或线上数据。

## 原项目许可与署名

- [x] 保留原项目 `LICENSE`（副本位于 `licenses/videvo-canvas/LICENSE`）、`NOTICE`、`THIRD-PARTY-LICENSES.md`；未修改只读原版源码。
- [x] `/canvas` 项目页页脚展示 “Frontend design and development by New API contributors.” 及 `https://github.com/QuantumNous/new-api` 可见链接，并说明已修改和移植日期。
