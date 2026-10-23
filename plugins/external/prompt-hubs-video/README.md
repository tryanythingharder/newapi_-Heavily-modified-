# prompt-hubs（卡藏）视频任务插件

给「任务插件」类型（61）渠道用的视频插件，当前支持 **可灵视频 4.0（`kling-video-v4`）**。

- 上游：`https://newapi.prompt-hubs.com`
- 提交：`POST /v1/videos`
- 查询：`GET /v1/videos/{task_id}`
- 下载：`GET /v1/videos/{task_id}/content`

## 为什么需要它

无限画布在「内置模式」下统一按 88API 视频标准合同提交请求体：

```json
{
  "model": "kling-video-v4",
  "prompt": "...",
  "seconds": 8,
  "resolution": "1080p",
  "ratio": "16:9",
  "images": ["https://..."],
  "metadata": {
    "referenceVideos": ["https://..."],
    "referenceAudios": ["https://..."],
    "firstFrame": "https://...",
    "lastFrame": "https://..."
  }
}
```

prompt-hubs 的 video.v1 合同字段不同（`duration_seconds`、`aspect_ratio`、`referenceImages` …），
插件负责翻译；同时把 `lastFrame` 丢掉（文档明确 `kling-video-v4` 不支持尾帧）。

## 计费事实

`extractUsage` 回传三个事实，供任务结算表达式使用：

| 字段 | 含义 |
| --- | --- |
| `seconds` | 生成时长，3–30 秒，缺省 5 |
| `resolution` | `720p` / `1080p`（决定档位单价） |
| `reference_seconds` | 参考视频总时长（客户端传 `referenceVideoDurations` 时才有值） |

**重要**：任务结算只把 `u("...")` 的事实喂给表达式，不会把请求体交给 `param()`。
所以表达式必须写 `u("seconds")` / `u("resolution")`，不能写
`param("duration_seconds")`——后者在任务渠道里恒为 nil，会按缺省 5 秒 / 720p 扣费。

## 安装

### 方式一：后台导入

「任务插件」→ 导入 `plugin.json`。

### 方式二：API

```bash
# 1. 上传新版本
curl -X POST https://你的站点/api/plugin/task \
  -H "Authorization: Bearer <管理员令牌>" \
  -H "Content-Type: application/json" \
  --data-binary @plugin.json

# 2. 激活新版本（导入不会自动启用，旧版本仍是 active）
curl -X POST https://你的站点/api/plugin/task/prompt-hubs-video/activate \
  -H "Authorization: Bearer <管理员令牌>" \
  -H "Content-Type: application/json" \
  -d '{"version":"1.0.3"}'
```

> 第 2 步不能省：`SaveTaskPlugin` 只在没有任何 active 版本时把新行设为 active，
> 否则新版本是 `active=false`，线上继续跑旧代码。`apply-kling4-pricing.py --install-plugin`
> 已经包含这一步。

导入后新建「任务插件」类型（61）渠道：

- 绑定插件：`prompt-hubs-video`
- `base_url`：`https://newapi.prompt-hubs.com`
- 模型：`kling-video-v4`
- 分组：按你的站点设置（例如「视频模型」）

## 写计费

先装插件，再写定价。服务端会校验表达式引用的 `u("...")` 必须由插件声明；
插件没装时写入会报 `expression references usage keys ... but the model has no task plugin usage schema`。

```bash
# 保持现有售价：720p 0.3 USD/秒、1080p 0.4 USD/秒
python3 apply-kling4-pricing.py --base https://relaycat.best \
  --token <管理员 access_token> --install-plugin

# 或按上游人民币成本价（¥0.2 / ¥0.27 / 参考视频 ¥0.07）自动折 USD
python3 apply-kling4-pricing.py --base https://relaycat.best \
  --token <...> --install-plugin --cost
```

生成的表达式形如：

```
u("resolution") == "720p"
  ? tier("720p", u("seconds") * 0.3)
  : tier("1080p", u("seconds") * 0.4)
```

金额单位是 **USD**；站点 `1 USD = 7.3 CNY`（`--exchange-rate` 可改）。
如果你本意是收 ¥0.3 / ¥0.4，用 `--cny --price-720 0.3 --price-1080 0.4`，
脚本会折成 0.0411 / 0.0548 USD。

参考视频加价默认不启用：画布目前只传参考视频 URL、不传时长，
`u("reference_seconds")` 恒为 0。要启用，客户端需在请求里带
`referenceVideoDurations: [秒, ...]`；插件已支持。

## 验证

```bash
# 1. 插件已声明用量字段（公开定价接口应出现 billing_usage_schema）
curl -s https://你的站点/api/pricing | python3 -c "
import json,sys
for m in json.load(sys.stdin)['data']:
    if m['model_name']=='kling-video-v4':
        print(m.get('billing_usage_schema'))
"

# 2. 用普通令牌提交一个 5 秒 720p 任务
curl -X POST https://你的站点/v1/videos \
  -H "Authorization: Bearer <普通令牌>" \
  -H "Content-Type: application/json" \
  -d '{"model":"kling-video-v4","prompt":"海边日落，镜头缓慢推进","seconds":5,"resolution":"720p","ratio":"16:9"}'
```

预期扣费：`5 × 0.3 = 1.5 USD`（若保持默认售价）。消费日志的 `other` 里能看到
`matched_tier=720p`、`seconds=5`、`resolution=720p`。

## 成片下载为什么要特殊处理

上游 `GET /v1/videos/{id}/content` 需要 Bearer，但会 **307 跳转**到第三方签名域名
（如 `infinite-oss.online`）。网关只允许「无凭证」请求跟随跨域重定向，
带 Authorization 的跨域跳转会被拒绝，返回：

```
502 {"error":{"code":"artifact_request_rejected","message":"Artifact redirect was rejected"}}
```

现象就是任务已经 SUCCESS / 100%，但画布一直转圈（前端把 5xx 当可重试，进度停在
`ProgressQueued = 20%`）。

插件的处理（1.0.3+）：

1. `buildContentRequest` 先用 `utils.fetch` 带 Bearer + `Range: bytes=0-0` 请求一次，
   拿到 307 的 `Location`（现签的地址，30 小时有效）；
2. 以 `{ url: <签名地址>, method: "GET", credentialless: true }` 返回，
   网关就会正常跟随并自动剥离凭证；
3. 取不到跳转时回落到查询响应里缓存的 `url` / `video_url` / `outputs[].content_url`；
4. 再失败才退回带凭证直连（仅当上游不跳转时可用）。

## 本地校验

```bash
# Node 语法/行为自测（本机无 Go/Docker 时可用）
node --input-type=module -e "import('./plugin.js').then(m => console.log(m.meta.key))"

# 有 Go 环境时
go test ./plugins -run TestPromptHubsKlingVideoV4 -v

# 有 Docker 时
docker exec newapi /new-api plugin lint /tmp/plugin.js
```
