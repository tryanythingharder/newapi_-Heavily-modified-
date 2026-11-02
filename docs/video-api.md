# 视频生成 API 接入文档

本页只覆盖 **Seedance** 与 **MiniMax H3** 两族视频模型（共 53 个档位，完整清单见附录）。两族共用同一套「提交任务 → 轮询状态 → 下载成片」的异步接口，差别只在分辨率档位、可用素材类型和计费单价。

- Base URL：`https://relaycat.best`
- 协议：HTTPS + JSON，UTF-8

## 1. 接口一览

| 操作 | 方法与路径 | 说明 |
| --- | --- | --- |
| 提交任务 | `POST /v1/videos` | 创建生成任务，立即返回任务 ID |
| 查询任务 | `GET /v1/videos/{id}` | 轮询状态与进度 |
| 下载成片 | `GET /v1/videos/{id}/content` | 任务成功后下载 MP4 |

## 2. 认证

```http
Authorization: Bearer sk-xxxxxxxx
Content-Type: application/json
```

API Key 只能在服务端使用，不要写进前端代码或公开仓库。

## 3. 提交任务

### 3.1 请求

```http
POST /v1/videos
```

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `model` | string | 是 | 模型名，见附录；区分大小写 |
| `prompt` | string | 是 | 画面描述 |
| `seconds` | number \| string | 否 | 时长（秒），默认 5；`"6"` 与 `6` 等价 |
| `duration` | number | 否 | `seconds` 的别名，同时传时以 `seconds` 为准 |
| `resolution` | string | 否 | `480p` / `720p` / `1080p` / `2k` / `4k`；模型名已带档位后缀时忽略 |
| `size` | string | 否 | 像素尺寸，如 `1280x720`；与 `resolution` 二选一，只传 `size` 时自动换算档位与画幅 |
| `ratio` | string | 否 | `16:9` / `9:16` / `1:1` / `4:3` / `3:4` / `21:9` / `adaptive` |
| `aspect_ratio` | string | 否 | `ratio` 的别名 |
| `images` | array | 否 | 参考图，元素为 URL 字符串或 `{ "url": "..." }` / `{ "base64": "..." }` |
| `reference_images` | array | 否 | `images` 的别名 |
| `metadata.firstFrame` | string | 否 | 首帧图 URL，图生视频用 |
| `metadata.lastFrame` | string | 否 | 尾帧图 URL，与首帧一起构成首尾帧 |
| `metadata.referenceVideos` | array | 否 | 参考视频，元素为 URL 或 `{ "url": "..." }` |
| `metadata.referenceVideoDurations` | array | 视频参考档必填 | 每条参考视频的时长（秒），如 `[6, 4]`，用于计费 |
| `metadata.referenceAudios` | array | 否 | 参考音频，元素同上 |
| `generate_audio` | boolean | 否 | 是否生成声音，仅部分族支持 |
| `negative_prompt` | string | 否 | 反向提示词，仅 Seedance 族支持 |

说明：

- **不需要传 `mode`**。服务端根据素材自动判定文生 / 图生 / 首尾帧 / 参考生，客户端不用关心。
- 参考素材必须是**公网可直接访问**的 HTTPS 地址。需要登录、带鉴权头、或指向内网/本机的地址会在生成阶段失败。
- 也支持 `base64` 内联素材，但请求体会明显变大，建议优先用 URL；单请求体建议不超过 64 MiB。
- `first_frame` / `first_frame_url` 等价于 `metadata.firstFrame`；`referenceVideos` / `reference_videos`、`referenceAudios` / `reference_audios` 同理。
- 时长超出模型范围时会收敛到该模型允许的区间，不报错；需要严格校验请下单前自行判断。

### 3.2 响应

```json
{
  "id": "task_8f2c1a4b9e",
  "object": "video",
  "model": "doubao-seedance-2-720p",
  "status": "queued",
  "progress": 0,
  "created_at": 1791676800
}
```

拿到 `id` 后立即保存到本地再轮询。平台不提供按提示词反查任务的接口。

## 4. 查询任务

```http
GET /v1/videos/{id}
```

进行中：

```json
{
  "id": "task_8f2c1a4b9e",
  "object": "video",
  "model": "doubao-seedance-2-720p",
  "status": "in_progress",
  "progress": 62,
  "created_at": 1791676800
}
```

成功：

```json
{
  "id": "task_8f2c1a4b9e",
  "object": "video",
  "model": "doubao-seedance-2-720p",
  "status": "completed",
  "progress": 100,
  "created_at": 1791676800,
  "completed_at": 1791676890,
  "seconds": 5,
  "resolution": "720p"
}
```

失败：

```json
{
  "id": "task_8f2c1a4b9e",
  "object": "video",
  "model": "doubao-seedance-2-720p",
  "status": "failed",
  "progress": 0,
  "created_at": 1791676800,
  "error": {
    "code": "video_generation_failed",
    "message": "视频生成失败，请稍后重试或联系客服。"
  }
}
```

### 状态机

| `status` | 含义 | 客户端动作 |
| --- | --- | --- |
| `queued` | 已排队 | 继续轮询 |
| `in_progress` | 生成中，`progress` 为 0–100 | 继续轮询 |
| `completed` | 成功 | 停止轮询，调下载接口 |
| `failed` | 失败，已自动退款 | 停止轮询，按 `error.message` 处理 |

轮询建议：首次间隔 2 秒，之后每 3–5 秒一次。不要高频轮询。

## 5. 下载成片

```http
GET /v1/videos/{id}/content
Authorization: Bearer sk-xxxxxxxx
```

`status` 为 `completed` 后返回 MP4 字节流。

```bash
curl -L "https://relaycat.best/v1/videos/task_8f2c1a4b9e/content" \
  -H "Authorization: Bearer sk-xxxxxxxx" \
  -o result.mp4
```

## 6. 模型能力

53 个档位分成四类，能力差异如下：

| 类别 | 模型名特征 | 时长 | 分辨率 | 可用素材 | 声音 | 反向提示词 |
| --- | --- | --- | --- | --- | --- | --- |
| Seedance 标准档 | `doubao-seedance-2-*`、`doubao-seedance-2-5-*`、`doubao-seedance-2.5-*`（不含 `-video-`） | 建议 4–15 秒，默认 5 | 由模型名后缀决定，可传 `resolution` 覆盖同档 | 参考图、首尾帧 | 支持 | 支持 |
| Seedance 视频参考档 | 名称含 `-video-` | 同上 | 同上 | **参考视频必填**，可叠加参考图 | 支持 | 支持 |
| MiniMax H3 | `MiniMax-H3-*`（不含「限时优惠」） | 建议 4–15 秒，默认 5 | 由模型名后缀决定，传 `resolution` 会被忽略 | 参考图、首尾帧、参考音频；**不支持参考视频** | 支持 | 不支持 |
| MiniMax H3 限时优惠 | `MiniMax-H3-限时优惠-*` | 同上 | 由模型名后缀决定 | 参考图、首尾帧、参考音频；**不支持参考视频** | 不支持 | 不支持 |

补充：

- **视频参考档必须带参考视频**：模型名含 `-video-` 时，`metadata.referenceVideos` 为空会直接返回 400；同时请在 `metadata.referenceVideoDurations` 里逐条声明秒数，否则只按生成秒数计费。
- **限时优惠档只分横竖屏**：`16:9` / `4:3` / `21:9` 归为横屏，`9:16` / `3:4` 归为竖屏，`1:1` 会被当作竖屏；不支持方形输出。
- 模型名末尾的 `-480p` / `-720p` / `-1080p` / `-2k` / `-4k` 已锁定分辨率，请求里的 `resolution` 不生效（不报错，但也不换档）。
- 参考素材数量上限随模型不同，超限返回 400。

## 7. 计费

- **按秒计费**：费用 = （生成秒数 + 参考视频秒数）× 该档位单价。单价见定价页，每个档位独立。
- 参考视频秒数取 `metadata.referenceVideoDurations` 的合计；未声明时只按生成秒数计费，请务必填写，否则会被少计。
- 提交被拒绝的请求（参数错误、鉴权失败、余额不足）不扣费。
- 任务失败自动退款，无需申请。
- 客户端超时不等于任务失败。请先用任务 ID 查状态，再决定是否重发，避免重复扣费。

## 8. 错误处理

错误响应统一为：

```json
{
  "error": {
    "message": "field prompt is required",
    "type": "new_api_error",
    "code": "invalid_request"
  }
}
```

| HTTP | 常见原因 | 处理建议 |
| --- | --- | --- |
| 400 | 参数缺失或非法（模型名、时长、画幅、素材数量） | 按 `message` 修正，不要重试 |
| 401 | API Key 无效或已禁用 | 检查 Key 与 `Bearer` 前缀 |
| 402 | 余额不足 | 充值后再提交 |
| 403 | 无该模型权限 | 联系管理员开通 |
| 404 | 任务 ID 不存在 | 检查 ID 来源 |
| 429 | 触发限流 | 指数退避后重试 |
| 500 / 502 | 服务端异常 | 可重试；重试前先查任务状态 |
| 504 | 处理超时 | 任务可能仍在跑，先查状态 |

## 9. 完整示例

### 9.1 Python

```python
import time
import requests

BASE = "https://relaycat.best"
HEADERS = {"Authorization": "Bearer sk-xxxxxxxx"}

# 1) 提交
resp = requests.post(
    f"{BASE}/v1/videos",
    headers=HEADERS,
    json={
        "model": "doubao-seedance-2-720p",
        "prompt": "雨夜霓虹街道，镜头缓慢前推，电影感光影",
        "seconds": 5,
        "resolution": "720p",
        "ratio": "16:9",
    },
    timeout=60,
)
resp.raise_for_status()
task_id = resp.json()["id"]
print("task:", task_id)

# 2) 轮询
while True:
    task = requests.get(f"{BASE}/v1/videos/{task_id}", headers=HEADERS, timeout=30).json()
    print(task.get("status"), task.get("progress"))
    if task.get("status") == "completed":
        break
    if task.get("status") == "failed":
        raise RuntimeError(task.get("error", {}).get("message"))
    time.sleep(3)

# 3) 下载
with requests.get(f"{BASE}/v1/videos/{task_id}/content", headers=HEADERS, stream=True, timeout=300) as r:
    r.raise_for_status()
    with open("result.mp4", "wb") as fh:
        for chunk in r.iter_content(1 << 20):
            fh.write(chunk)
print("saved result.mp4")
```

### 9.2 Node.js

```js
const BASE = "https://relaycat.best";
const HEADERS = { Authorization: "Bearer sk-xxxxxxxx", "Content-Type": "application/json" };

const created = await fetch(`${BASE}/v1/videos`, {
  method: "POST",
  headers: HEADERS,
  body: JSON.stringify({
    model: "MiniMax-H3-720p",
    prompt: "海边日落，镜头缓慢横移",
    seconds: 5,
    ratio: "16:9",
  }),
}).then((r) => r.json());

const id = created.id;

for (;;) {
  const task = await fetch(`${BASE}/v1/videos/${id}`, { headers: HEADERS }).then((r) => r.json());
  if (task.status === "completed") break;
  if (task.status === "failed") throw new Error(task.error?.message || "failed");
  await new Promise((r) => setTimeout(r, 3000));
}

const video = await fetch(`${BASE}/v1/videos/${id}/content`, { headers: HEADERS });
require("node:fs").writeFileSync("result.mp4", Buffer.from(await video.arrayBuffer()));
```

### 9.3 curl

```bash
# 提交
curl -s https://relaycat.best/v1/videos \
  -H "Authorization: Bearer sk-xxxxxxxx" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "doubao-seedance-2-720p",
    "prompt": "雨夜霓虹街道，镜头缓慢前推",
    "seconds": 5,
    "resolution": "720p"
  }'

# 查询
curl -s https://relaycat.best/v1/videos/task_xxxxxxxx \
  -H "Authorization: Bearer sk-xxxxxxxx"

# 下载
curl -L https://relaycat.best/v1/videos/task_xxxxxxxx/content \
  -H "Authorization: Bearer sk-xxxxxxxx" \
  -o result.mp4
```

## 10. 对接检查清单

- [ ] `Authorization` 头带 `Bearer ` 前缀。
- [ ] `model` 与附录完全一致，没有自行拼接档位。
- [ ] 参考素材是公网可访问的 HTTPS 地址，提交前能直接下载。
- [ ] 模型名含 `-video-` 时，`metadata.referenceVideos` 与 `metadata.referenceVideoDurations` 都已填写。
- [ ] 首尾帧走 `metadata.firstFrame` / `metadata.lastFrame`，不需要尾帧的模型不要传 `lastFrame`。
- [ ] 提交成功后立刻保存 `id`，轮询只用这个 ID。
- [ ] 客户端超时后先查状态，不要直接重发。
- [ ] 下载在 `status=completed` 之后进行。
- [ ] 对 429 做指数退避，对 400 不做重试。

## 11. 常见问题

**Q：提交成功但一直 `queued`？**
通常是素材链接不可访问，任务在排队阶段被服务端拒绝。请用公网工具直接下载素材 URL 自测。

**Q：`progress` 一直是 0？**
部分档位不上报中间进度，会从 `queued` 直接跳到 `completed`，属正常现象。

**Q：参考视频怎么计费？**
按（参考视频秒数 + 生成秒数）× 单价。参考视频秒数请在 `metadata.referenceVideoDurations` 里逐条传，未传时只按生成秒数计费。

**Q：同一提示词重复提交会重复扣费吗？**
会。每个任务独立计费，请用本地幂等键避免重复提交。

**Q：成片能保存多久？**
建议生成成功后尽快下载并转存到自己的存储，平台不保证长期保留。

**Q：可以同时提交多个任务吗？**
可以，任务之间独立。请自行控制并发，避免触发 429。

## 附录：完整模型清单

### A. Seedance 标准档（20）

```
doubao-seedance-2-480p
doubao-seedance-2-720p
doubao-seedance-2-1080p
doubao-seedance-2-4k
doubao-seedance-2-优惠版-720p
doubao-seedance-2-优惠版-1080p
doubao-seedance-2-0-mini-480p
doubao-seedance-2-0-mini-720p
doubao-seedance-2-0-fast-480p
doubao-seedance-2-0-fast-720p
doubao-seedance-2-5-480p
doubao-seedance-2-5-720p
doubao-seedance-2-5-1080p
doubao-seedance-2-5-优惠版-720p
doubao-seedance-2-5-优惠版-1080p
doubao-seedance-2.5-1080p
doubao-seedance-2.5-优惠版-720p
doubao-seedance-2.5-优惠版-1080p
seedance-2.5-优惠版-720p
seedance-2.5-优惠版-1080p
```

### B. Seedance 视频参考档（18，必须传参考视频）

```
doubao-seedance-2-video-480p
doubao-seedance-2-video-720p
doubao-seedance-2-video-1080p
doubao-seedance-2-video-4k
doubao-seedance-2-video-优惠版-720p
doubao-seedance-2-video-优惠版-1080p
doubao-seedance-2-0-mini-video-480p
doubao-seedance-2-0-mini-video-720p
doubao-seedance-2-0-fast-video-480p
doubao-seedance-2-0-fast-video-720p
doubao-seedance-2-5-video-480p
doubao-seedance-2-5-video-720p
doubao-seedance-2-5-video-1080p
doubao-seedance-2-5-video-优惠版-720p
doubao-seedance-2-5-video-优惠版-1080p
doubao-seedance-2.5-video-1080p
doubao-seedance-2.5-video-优惠版-720p
doubao-seedance-2.5-video-优惠版-1080p
```

### C. MiniMax H3（5）

```
MiniMax-H3-480p
MiniMax-H3-720p
MiniMax-H3-1080p
MiniMax-H3-2k
MiniMax-H3-MAX
```

### D. MiniMax H3 限时优惠（10）

```
MiniMax-H3-限时优惠-文生-480p
MiniMax-H3-限时优惠-文生-768p
MiniMax-H3-限时优惠-首尾帧-480p
MiniMax-H3-限时优惠-首尾帧-768p
MiniMax-H3-限时优惠-多参考图生-480p
MiniMax-H3-限时优惠-多参考图生-768p
MiniMax-H3-限时优惠-多图多音频-480p
MiniMax-H3-限时优惠-多图多音频-768p
MiniMax-H3-限时优惠-对口型-480p
MiniMax-H3-限时优惠-对口型-768p
```
