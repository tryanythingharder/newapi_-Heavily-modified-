# 限时优惠视频模型 API 接入文档

本页覆盖「限时优惠-视频模型」分组的 9 个视频模型。所有模型共用同一套「提交任务 → 轮询状态 → 下载成片」的异步接口，差别只在时长范围、分辨率档位、参考素材能力和计费方式（按秒 / 按条）。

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
| `model` | string | 是 | 模型名，见第 6 节；区分大小写 |
| `prompt` | string | 视能力 | 画面描述；带参考素材时部分模型可省略 |
| `duration_seconds` | number \| string | 否 | 时长（秒）；也接受 `seconds` / `duration`，默认值见各模型 |
| `resolution` | string | 否 | 分辨率档位；模型名已锁定档位时忽略 |
| `size` | string | 否 | 像素尺寸，与 `resolution` 二选一 |
| `aspect_ratio` | string | 否 | 画幅，如 `16:9` / `9:16` / `1:1` / `adaptive` |
| `reference_images` | array | 否 | 参考图 URL 数组；也接受 `images` / `image` / `input_reference` |
| `reference_videos` | array | 否 | 参考视频 URL 数组；也接受 `input_video` |
| `reference_audios` | array | 否 | 参考音频 URL 数组 |
| `first_frame_url` | string | 否 | 首帧图 URL，图生视频用 |
| `last_frame_url` | string | 否 | 尾帧图 URL；仅部分模型支持，且需与首帧成对提供 |
| `reference_video_durations` | array | 视能力 | 每条参考视频的时长（秒），如 `[6, 4]`；参考视频计费的模型必填，见第 7 节 |

说明：

- 参考素材必须是**公网可直接访问**的 HTTPS 地址。需要登录、带鉴权头、或指向内网/本机的地址会在生成阶段失败。
- `resolution` 与 `size` 二选一；模型名末尾带 `-480p` / `-720p` / `-1080p` / `-2K` / `-4K` 的档位会忽略 `resolution`。
- 时长、画幅、素材数量超出模型范围会在提交时返回 400，错误信息会列出允许的取值。

### 3.2 响应

```json
{
  "id": "task_8f2c1a4b9e",
  "object": "video",
  "model": "minimax_h3",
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
  "model": "minimax_h3",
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
  "model": "minimax_h3",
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
  "model": "minimax_h3",
  "status": "failed",
  "progress": 0,
  "created_at": 1791676800
}
```

失败响应不保证携带具体原因；失败详情可在控制台的任务日志中查看，或凭任务 ID 联系客服。

### 状态机

| `status` | 含义 | 客户端动作 |
| --- | --- | --- |
| `queued` | 已排队 | 继续轮询 |
| `in_progress` | 生成中，`progress` 为 0–100 | 继续轮询 |
| `completed` | 成功 | 停止轮询，调下载接口 |
| `failed` | 失败，已自动退款 | 停止轮询，按控制台日志排查 |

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

## 6. 模型能力与计费总表

| 模型 | 时长 | 分辨率 | 素材上限 | 计费 | 价格 | 参考视频 |
| --- | --- | --- | --- | --- | --- | --- |
| `minimax_h3` | 4–15 秒（默认 4） | 480P / 768 / 1080P / 2K / 4K（默认 768） | 9图 / 3视频 / 3音频（合计 ≤12） | 按秒 | 480P ¥0.08 · 768 ¥0.14 · 1080P ¥0.2 · 2K ¥0.28 · 4K ¥0.35 | 同档每秒加收（需声明时长） |
| `S-2.0-官转-线路四` | 4–15 秒（默认 4） | 仅 720P | 9图 / 3音频（合计 ≤12），**不支持参考视频**，提示词 ≤15000 字 | 按条 | ¥4.5 | — |
| `S-2.5-满血稳定-线路七` | 4–30 秒（默认 5） | 480P / 720P / 1080P | 30图 / 10视频 / 10音频（合计 ≤50） | 按秒 | 480P ¥0.7 · 720P ¥1 · 1080P ¥3 | 同档每秒加收（单段与合计 ≤15 秒）；支持首尾帧 |
| `S-2.5-线路四` | 4–30 秒（默认 4） | 仅 720P | 30图 / 10视频 / 10音频（合计 ≤50），提示词 ≤15000 字 | 按条 | ¥8 | 不收费 |
| `S-2.5全参-线路三` | 4–30 秒（默认 4） | 480P / 720P | 30图 / 10视频 / 10音频（合计 ≤50） | 按秒 | 480P ¥0.37 · 720P ¥0.45 | 不收费 |
| `S-2.5满血-线路十一` | 5–30 秒（默认 30） | 仅 720P | 30图 / 10视频 / 10音频（合计 ≤30） | 按条 | ¥11 | 不收费 |
| `S-2.5高速满血-线路一` | 3–30 秒（默认 5） | 480P / 720P | 30图 / 10视频 / 10音频（视频合计 ≤30 秒，音频合计 ≤15 秒） | 按秒 | 480P ¥0.5 · 720P ¥1（计费时长 = 生成时长 + 2 秒） | 同档每秒加收（需声明时长） |
| `wan3.0-特惠` | 4–30 秒（默认 8） | 480P / 720P / 1080P（480P 为超分） | 10图 / 5视频 / 5音频（合计 ≤20） | 按条 | ¥3 | 不收费；可带音频 |
| `wan3.0-线路七` | 2–30 秒（默认 5） | 480P / 720P / 1080P | 10图 / 5视频 / 5音频（合计 ≤20） | 按秒 | 480P ¥0.3 · 720P ¥0.5 · 1080P ¥0.9 | 同档每秒加收（单段与合计 ≤15 秒，参考 + 输出 ≤30 秒）；支持首尾帧 |

画幅补充：

- `minimax_h3`：21:9 / 16:9 / 4:3 / 1:1 / 3:4 / 9:16；**2K / 4K 需要提供参考素材**。
- `S-2.5-满血稳定-线路七`：16:9 / 9:16 / 1:1。
- `S-2.5-线路四`：21:9 / 16:9 / 4:3 / 1:1 / 3:4 / 9:16。
- `S-2.5全参-线路三`：16:9 / 9:16。
- `S-2.5满血-线路十一`：adaptive / 21:9 / 16:9 / 4:3 / 1:1 / 3:4 / 9:16。
- `S-2.5高速满血-线路一`：21:9 / 16:9 / 3:2 / 4:3 / 1:1 / 3:4 / 2:3 / 9:16。
- `wan3.0-特惠`：16:9 / 9:16 / 1:1 / 3:4 / 4:3。
- `wan3.0-线路七`：auto / adaptive / 21:9 / 16:9 / 4:3 / 1:1 / 3:4 / 9:16；首尾帧需成对提供。

## 7. 计费说明

- **按秒计费**：费用 = 计费秒数 × 该档位单价；**按条计费**：一条视频一次费用，与时长无关。
- 按秒模型中，`minimax_h3`、`S-2.5-满血稳定-线路七`、`S-2.5高速满血-线路一`、`wan3.0-线路七` 对**参考视频**按同档每秒加收。参考视频秒数取 `reference_video_durations` 的合计——**请在请求里逐条声明**，未声明时这部分不收费。
- `S-2.5高速满血-线路一` 的计费时长 = 生成时长 + 2 秒（例：生成 5 秒 720P，按 7 秒 × ¥1 = ¥7 计费）。
- 参考图不另收费。
- 提交被拒绝的请求（参数错误、鉴权失败、余额不足）不扣费；任务失败自动退款。
- 客户端超时不等于任务失败。请先用任务 ID 查状态，再决定是否重发，避免重复扣费。

### 计费示例

| 请求 | 计算 | 费用 |
| --- | --- | --- |
| `minimax_h3` 5 秒 768，无参考素材 | 5 × 0.14 | ¥0.7 |
| `minimax_h3` 5 秒 1080P，参考视频 6 秒 | 5 × 0.2 + 6 × 0.2 | ¥2.2 |
| `S-2.5高速满血-线路一` 5 秒 720P，无参考视频 | (5 + 2) × 1 | ¥7 |
| `wan3.0-线路七` 5 秒 720P，参考视频 3 秒 | 5 × 0.5 + 3 × 0.5 | ¥4 |
| `S-2.0-官转-线路四` 任意参数 | 按条 | ¥4.5 |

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
| 400 | 参数缺失或非法（模型名、时长、画幅、素材数量、分辨率与素材组合） | 按 `message` 修正，不要重试 |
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

# 1) 提交：minimax_h3 参考生视频（2K 档需带参考素材）
resp = requests.post(
    f"{BASE}/v1/videos",
    headers=HEADERS,
    json={
        "model": "minimax_h3",
        "prompt": "一位穿蓝色夹克的 Traveler 走过霓虹街头，镜头缓慢跟随",
        "duration_seconds": 5,
        "resolution": "768",
        "aspect_ratio": "16:9",
        "reference_images": ["https://example.com/character.jpg"],
        "reference_videos": ["https://example.com/motion.mp4"],
        "reference_video_durations": [6],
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

// 按条计费模型：一次请求一条视频
const created = await fetch(`${BASE}/v1/videos`, {
  method: "POST",
  headers: HEADERS,
  body: JSON.stringify({
    model: "S-2.5-线路四",
    prompt: "海边日落，镜头缓慢横移，人物自然眨眼",
    duration_seconds: 4,
    resolution: "720p",
    aspect_ratio: "16:9",
    reference_images: ["https://example.com/character.jpg"],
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
    "model": "minimax_h3",
    "prompt": "雨夜霓虹街道，镜头缓慢前推",
    "duration_seconds": 5,
    "resolution": "768"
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
- [ ] `model` 与第 6 节完全一致，没有自行拼接档位。
- [ ] 参考素材是公网可访问的 HTTPS 地址，提交前能直接下载。
- [ ] 使用参考视频且所选模型对参考视频计费时，已传 `reference_video_durations`。
- [ ] `minimax_h3` 选 2K / 4K 档时，请求里带了参考素材。
- [ ] `S-2.0-官转-线路四` 没有传参考视频（该模型不支持）。
- [ ] `wan3.0-线路七` 的首尾帧成对提供。
- [ ] 提交成功后立刻保存 `id`，轮询只用这个 ID。
- [ ] 客户端超时后先查状态，不要直接重发。
- [ ] 下载在 `status=completed` 之后进行。
- [ ] 对 429 做指数退避，对 400 不做重试。

## 11. 常见问题

**Q：提交成功但一直 `queued`？**
通常是素材链接不可访问，任务在排队阶段被服务端拒绝。请用公网工具直接下载素材 URL 自测。

**Q：`progress` 一直是 0？**
部分模型不上报中间进度，会从 `queued` 直接跳到 `completed`，属正常现象。

**Q：参考视频是怎么收费的？**
`minimax_h3`、`S-2.5-满血稳定-线路七`、`S-2.5高速满血-线路一`、`wan3.0-线路七` 按参考视频声明时长 × 同档单价加收，请在请求里传 `reference_video_durations`；其余模型参考视频不收费。

**Q：2K / 4K 提交报错？**
`minimax_h3` 的 2K / 4K 档需要提供参考素材（参考图或参考视频），纯文生不支持这两档。

**Q：同一提示词重复提交会重复扣费吗？**
会。每个任务独立计费，请用本地幂等键避免重复提交。

**Q：成片能保存多久？**
建议生成成功后尽快下载并转存到自己的存储，平台不保证长期保留。

**Q：可以同时提交多个任务吗？**
可以，任务之间独立。请自行控制并发，避免触发 429。
