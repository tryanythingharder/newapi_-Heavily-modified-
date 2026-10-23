/**
 * junwushen 渠道专用视频任务插件（独立可导入）
 *
 * 上游：https://junwushen.cn（其本身是 New API 实例），统一走
 *   POST {base}/v1/videos                提交任务
 *   GET  {base}/v1/videos/{task_id}      轮询状态
 *   GET  {base}/v1/videos/{task_id}/content  下载成片
 *
 * 关键背景：无限画布在「内置模式」下统一按 88API 视频标准合同提交请求体
 * （见 infinite-canvas/web/src/services/api/video.ts 的 create88APIVideoRequestBody），
 * 所以本插件的 decodeRequest 直接按那份合同解析，再按各模型文档翻译成 junwushen 的字段名。
 *
 * 字段依据：junwushen.cn/custom/*-docs-data.js 与 video-generation-docs.js 里的各模型文档。
 * 每个模型的字段形态见下方 PROFILES 的 family 注释。
 *
 * 安装：后台「任务插件」导入同目录的 plugin.json；或
 *   curl -X POST {站点}/api/plugin/task -H "Authorization: Bearer <管理员令牌>" \
 *     -H "Content-Type: application/json" --data-binary @plugin.json
 * 装好后新建「任务插件」类型（61）渠道，绑定本插件，base_url 填 https://junwushen.cn。
 *
 * 校验：docker exec newapi /new-api plugin lint /tmp/plugin.js
 */

// ========================= 改这里 =========================
const CONFIG = {
  // 建渠道时的默认上游地址（渠道自己填的 base_url 优先）。不要带结尾斜杠。
  baseUrl: "https://junwushen.cn",
  submitPath: "/v1/videos",
  queryPath: "/v1/videos/{taskId}",
  contentPath: "/v1/videos/{taskId}/content",
};
// =========================================================

// 视频模型分组内的模型。family 决定向上游发送的字段形态。
//   flat        {model,prompt,seconds(string),size,aspect_ratio,resolution}
//   plain       {model,prompt,resolution,duration,aspect_ratio,audio,prompt_enhance}
//   modeRefs    {model,prompt,duration,resolution,aspect_ratio,generate_audio,mode,reference_images[{url,role}],reference_audios}
//   minimax768  {model,prompt,duration,resolution:"768p",aspect_ratio,reference_images[{url}]}
//   dmc         {model,prompt,duration,resolution:"768P",ratio,referenceImages,referenceVideos,referenceAudios,first_image,last_image}
//
// billing 决定 extractUsage 要不要返回时长，这一项直接影响预扣金额：
//   per_second  返回 {seconds}，newapi 会把它当乘数（按次单价 × 时长），按秒计费模型必须这样。
//   per_call    返回 {}，不产生乘数，按次单价原样使用。
//   —— 若不区分，按次计费的模型会被时长乘一遍，预扣金额被放大（例如 $8/次 变成 $8 × 秒数）。
const PROFILES = {
  // —— 文档明确 ——
  "happy-horse-1.1": { family: "plain", resolution: "720p", seconds: 5, audio: true, billing: "per_second" },
  "MiniMax-H3": { family: "minimax768", resolution: "768p", seconds: 5, billing: "per_second" },
  "MiniMax-H3-DMC": { family: "dmc", resolution: "768P", seconds: 5, billing: "per_second" },
  "Minimax-h3-480p": { family: "modeRefs", resolution: "480p", seconds: 5, audio: true, billing: "per_second" },
  "Minimax-h3-720p": { family: "modeRefs", resolution: "720p", seconds: 5, audio: true, billing: "per_second" },
  "Minimax-h3-1080p": { family: "modeRefs", resolution: "1080p", seconds: 5, audio: true, billing: "per_second" },
  "Minimax-h3-2k": { family: "modeRefs", resolution: "2k", seconds: 5, audio: true, billing: "per_second" },
  "zzdh-Minimax-h3-480p": { family: "modeRefs", resolution: "480p", seconds: 5, audio: true, billing: "per_second" },
  "zzdh-Minimax-h3-720p": { family: "modeRefs", resolution: "720p", seconds: 5, audio: true, billing: "per_second" },
  "zzdh-Minimax-h3-1080p": { family: "modeRefs", resolution: "1080p", seconds: 5, audio: true, billing: "per_second" },
  "zzdh-Minimax-h3-2k": { family: "modeRefs", resolution: "2k", seconds: 5, audio: true, billing: "per_second" },
  // 按次计费：不要返回时长，否则被乘算放大。
  "特价seedance-2.5-720p": { family: "flat", resolution: "720p", seconds: 5, audio: false, billing: "per_call" },
  // —— 广场只给了能力描述、没有逐字段文档，按同族推断（若报错请按上游提示微调）——
  "sd-2-c4": { family: "flat", resolution: "720p", seconds: 5, audio: false, billing: "per_call" },
  "sd10-seedance-2.5": { family: "flat", resolution: "720p", seconds: 30, audio: false, billing: "per_call" },
  "w-3": { family: "flat", resolution: "1080p", seconds: 5, audio: false, billing: "per_call" },
};

// 比例 → 上游 size 取值（来自 特价seedance-2.5-720p 文档）。
const SIZE_BY_RATIO = {
  "16:9": "1280x720",
  "9:16": "720x1280",
  "1:1": "720x720",
  "4:3": "960x720",
  "3:4": "720x960",
  "21:9": "1680x720",
};

export const meta = {
  apiVersion: 1,
  key: "junwushen-video",
  name: "junwushen 视频",
  icon: "text:J",
  version: "1.0.1",
  author: { name: "自定义" },
  website: "https://junwushen.cn/pricing",
  description: {
    en: "Video task plugin for the junwushen.cn channel (per-model field mapping)",
    zh: "junwushen.cn 渠道专用视频任务插件（按模型翻译请求字段）",
  },
  baseUrl: CONFIG.baseUrl,
  models: Object.keys(PROFILES),
  fetchMode: "per_task",
  upstreams: ["vendor", "new_api"],
  protocols: ["openai_video"],
  usageSchema: {
    seconds: {
      type: "number",
      unit: "second",
      description: { en: "Requested video duration in seconds", zh: "请求的视频时长（秒）" },
    },
  },
};

function trimmed(value) {
  return String(value === undefined || value === null ? "" : value).trim();
}

function object(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function urlList(value) {
  if (value === undefined || value === null) return [];
  const raw = Array.isArray(value) ? value : [value];
  const out = [];
  for (const item of raw) {
    const url = trimmed(item && typeof item === "object" ? item.url : item);
    if (url) out.push(url);
  }
  return out;
}

function baseUrlOf(ctx) {
  const base = trimmed(ctx.baseUrl).replace(/\/+$/, "");
  if (!base) throw new Error("channel base_url is required for this plugin");
  return base;
}

function profileOf(model) {
  const key = trimmed(model);
  // 未登记的模型默认按「按次」处理：宁可少乘也不要因为多乘时长把预扣撑爆（会直接 403）。
  return PROFILES[key] || { family: "flat", resolution: "720p", seconds: 5, audio: false, billing: "per_call" };
}

/** 把画布发来的 88API 合同（或等价扁平写法）归一成内部结构。 */
function normalizeIncoming(req) {
  const metadata = object(req.metadata) ? req.metadata : {};
  const model = trimmed(req.model);
  if (!model) throw new Error("model is required");
  const prompt = trimmed(req.prompt);
  if (!prompt) throw new Error("prompt is required");

  let seconds = Number(req.seconds !== undefined ? req.seconds : req.duration);
  if (!Number.isFinite(seconds) || seconds <= 0) seconds = 0;

  const ratio = trimmed(req.ratio || req.aspect_ratio) || "";
  const resolution = trimmed(req.resolution || req.resolution_name || req.vquality) || "";
  const generateAudio =
    req.generate_audio !== undefined ? !!req.generate_audio
      : req.audio !== undefined ? !!req.audio
        : metadata.generateAudio !== undefined ? !!metadata.generateAudio
          : undefined;

  const images = urlList(req.images).concat(urlList(req.referenceImages)).concat(urlList(metadata.referenceImages));
  const videos = urlList(req.videos)
    .concat(req.video ? urlList(req.video) : [])
    .concat(urlList(req.reference_videos))
    .concat(urlList(req.referenceVideos))
    .concat(urlList(metadata.referenceVideos));
  const audios = urlList(req.reference_audios)
    .concat(urlList(req.audios))
    .concat(urlList(req.referenceAudios))
    .concat(urlList(metadata.referenceAudios));
  const firstFrame = trimmed(metadata.firstFrame || req.first_frame_url || req.first_image_url);
  const lastFrame = trimmed(metadata.lastFrame || req.last_frame_url || req.last_image_url);

  return {
    model, prompt,
    seconds: seconds > 0 ? seconds : 0,
    ratio, resolution,
    generateAudio,
    images: Array.from(new Set(images)),
    videos: Array.from(new Set(videos)),
    audios: Array.from(new Set(audios)),
    firstFrame, lastFrame,
  };
}

function buildFlat(n, spec) {
  const ratio = n.ratio && SIZE_BY_RATIO[n.ratio] ? n.ratio : "16:9";
  const body = {
    model: n.model,
    prompt: n.prompt,
    seconds: String(n.seconds > 0 ? n.seconds : spec.seconds),
    size: SIZE_BY_RATIO[ratio],
    aspect_ratio: ratio,
    resolution: n.resolution || spec.resolution,
  };
  if (n.images.length) body.images = n.images;
  if (n.videos.length) body.reference_videos = n.videos;
  if (n.audios.length) body.reference_audios = n.audios;
  return body;
}

function buildPlain(n, spec) {
  const body = {
    model: n.model,
    prompt: n.prompt,
    resolution: n.resolution || spec.resolution,
    duration: n.seconds > 0 ? n.seconds : spec.seconds,
    aspect_ratio: n.ratio || "16:9",
    audio: n.generateAudio === undefined ? !!spec.audio : n.generateAudio,
  };
  if (n.firstFrame) body.image_url = n.firstFrame;
  else if (n.images.length) {
    body.guidances = { image_reference: n.images.map((url, order) => ({ image: { url, type: "UPLOADED" }, strength: "MID", order })) };
  }
  return body;
}

function buildModeRefs(n, spec) {
  const body = {
    model: n.model,
    prompt: n.prompt,
    duration: n.seconds > 0 ? n.seconds : spec.seconds,
    resolution: n.resolution || spec.resolution,
    aspect_ratio: n.ratio || "16:9",
  };
  if (n.firstFrame && n.lastFrame) {
    body.mode = "fl2v";
    body.generate_audio = false;
    body.reference_images = [
      { url: n.firstFrame, role: "first_frame" },
      { url: n.lastFrame, role: "last_frame" },
    ];
  } else if (n.images.length) {
    body.mode = "ref2v";
    body.generate_audio = n.generateAudio === undefined ? !!spec.audio : n.generateAudio;
    body.reference_images = n.images.slice(0, 5).map((url) => ({ url, role: "reference_image" }));
  } else {
    body.mode = "t2v";
    body.generate_audio = n.generateAudio === undefined ? !!spec.audio : n.generateAudio;
  }
  if (n.audios.length) body.reference_audios = n.audios.slice(0, 3);
  return body;
}

function buildMiniMax768(n, spec) {
  const body = {
    model: n.model,
    prompt: n.prompt,
    duration: n.seconds > 0 ? n.seconds : spec.seconds,
    resolution: "768p",
    aspect_ratio: n.ratio || "16:9",
  };
  const refs = n.firstFrame ? [n.firstFrame].concat(n.images) : n.images;
  if (refs.length) body.reference_images = refs.slice(0, 9).map((url) => ({ url }));
  return body;
}

function buildDmc(n, spec) {
  const body = {
    model: n.model,
    prompt: n.prompt,
    duration: n.seconds > 0 ? n.seconds : spec.seconds,
    resolution: "768P",
  };
  if (n.firstFrame && n.lastFrame) {
    body.first_image = n.firstFrame;
    body.last_image = n.lastFrame;
  } else {
    body.ratio = n.ratio || "16:9";
    if (n.images.length) body.referenceImages = n.images.slice(0, 9);
    if (n.videos.length) body.referenceVideos = n.videos.slice(0, 3);
    if (n.audios.length) body.referenceAudios = n.audios.slice(0, 3);
  }
  return body;
}

const BUILDERS = {
  flat: buildFlat,
  plain: buildPlain,
  modeRefs: buildModeRefs,
  minimax768: buildMiniMax768,
  dmc: buildDmc,
};

export function buildSubmitRequest(ctx) {
  const normalized = normalizeIncoming(ctx.requestBody || {});
  const spec = profileOf(normalized.model);
  const builder = BUILDERS[spec.family] || buildFlat;
  return {
    url: baseUrlOf(ctx) + CONFIG.submitPath,
    method: "POST",
    headers: { Authorization: "Bearer " + ctx.apiKey, "Content-Type": "application/json" },
    body: builder(normalized, spec),
  };
}

export function parseSubmitResponse(_ctx, response) {
  const body = response.body;
  const status = typeof response.statusCode === "number" ? response.statusCode : 0;
  // 上游拒绝时把原因原样带出来，否则调用方只会看到「提交结果未知」。
  if (status < 200 || status > 299) {
    const detail = object(body) && object(body.error) && typeof body.error.message === "string"
      ? body.error.message
      : object(body) && typeof body.message === "string"
        ? body.message
        : object(body) && typeof body.msg === "string"
          ? body.msg
          : typeof body === "string" && body.trim()
            ? body.trim()
            : "";
    throw new Error("junwushen rejected the submission (" + status + ")" + (detail ? ": " + detail : ""));
  }
  if (!object(body)) throw new Error("upstream submit response must be an object");
  const taskId = body.id || body.task_id || body.video_id;
  if (!trimmed(taskId)) throw new Error("task id is empty in upstream submit response");
  return { taskId, taskData: body };
}

export function extractUsage(ctx) {
  const n = normalizeIncoming(ctx.requestBody || {});
  const spec = profileOf(n.model);
  // 按次计费的模型必须返回空对象：newapi 会把 extractUsage 返回的数值字段当成乘数
  // （types/price_data.go 的 OtherRatioMultiplier 是所有乘数的乘积），
  // 返回 seconds 会让「按次单价 × 时长」，把预扣金额放大到离谱，直接导致余额不足 403。
  if (spec.billing === "per_call") return {};
  return { seconds: n.seconds > 0 ? Math.min(n.seconds, 3600) : spec.seconds };
}

export function extractUsageOnComplete(_task, _result, _body) {
  // 上游不回报实测用量；请求时冻结的计费事实即为准。
  return {};
}

export function buildQueryRequest(ctx) {
  return {
    url: baseUrlOf(ctx) + CONFIG.queryPath.replace("{taskId}", encodeURIComponent(trimmed(ctx.taskId))),
    method: "GET",
    headers: { Authorization: "Bearer " + ctx.apiKey },
  };
}

export function parseTaskResult(_ctx, body) {
  if (!object(body)) return { status: "UNKNOWN", reason: "upstream task response must be an object" };
  const statuses = {
    queued: "QUEUED",
    pending: "QUEUED",
    in_progress: "IN_PROGRESS",
    processing: "IN_PROGRESS",
    completed: "SUCCESS",
    succeeded: "SUCCESS",
    failed: "FAILURE",
    cancelled: "FAILURE",
    canceled: "FAILURE",
  };
  const mapped = statuses[String(body.status || "").toLowerCase()];
  if (!mapped) return { status: "UNKNOWN", reason: "unrecognized upstream status: " + String(body.status || "") };
  const result = { status: mapped };
  if (typeof body.progress === "number" && Number.isFinite(body.progress) && body.progress >= 0 && body.progress <= 100) {
    result.progress = body.progress + "%";
  }
  if (mapped === "FAILURE") {
    result.reason = object(body.error) && typeof body.error.message === "string" ? body.error.message : "video generation failed";
  }
  return result;
}

export function listArtifacts(task) {
  return task.status === "SUCCESS" ? [{ key: "video", type: "video", mimeType: "video/mp4" }] : [];
}

export function buildContentRequest(ctx) {
  if (ctx.artifactKey !== "video") throw new Error("artifact_not_found");
  if (!ctx.clientRequest || ["GET", "HEAD"].indexOf(ctx.clientRequest.method) < 0) {
    throw new Error("video content only supports GET and HEAD");
  }
  return {
    url: baseUrlOf(ctx) + CONFIG.contentPath.replace("{taskId}", encodeURIComponent(trimmed(ctx.upstreamTaskId))),
    method: ctx.clientRequest.method,
    headers: { Authorization: "Bearer " + ctx.apiKey },
  };
}

export const protocols = {
  openai_video: {
    // 接受画布的 88API 视频标准合同；也容忍常见的扁平写法。
    decodeRequest: function (ctx) {
      if (!ctx.body || (ctx.body.kind !== "json" && ctx.body.kind !== "multipart")) {
        throw new Error("JSON or multipart body required");
      }
      if (ctx.body.kind === "multipart") {
        const fields = ctx.body.fields || {};
        const req = {};
        for (const name of Object.keys(fields)) {
          const values = fields[name];
          if (values.length > 1) throw new Error(name + " must be provided once");
          req[name] = values[0];
        }
        if (req.metadata !== undefined) {
          let parsed;
          try {
            parsed = JSON.parse(req.metadata);
          } catch (e) {
            throw new Error("metadata must be a JSON object string");
          }
          if (!object(parsed)) throw new Error("metadata must be a JSON object string");
          req.metadata = parsed;
        }
        const firstFile = (ctx.body.files || [])[0];
        return {
          kind: "submit",
          model: ctx.model,
          action: firstFile || req.image_url || req.image ? "image_to_video" : "text_to_video",
          requestBody: Object.assign({}, req, { model: ctx.model }),
        };
      }
      if (!object(ctx.body.value)) throw new Error("JSON object required");
      const req = ctx.body.value;
      const normalized = normalizeIncoming(Object.assign({}, req, { model: ctx.model || req.model }));
      const hasReference = !!(normalized.images.length || normalized.videos.length || normalized.firstFrame || normalized.lastFrame);
      return {
        kind: "submit",
        model: normalized.model,
        action: hasReference ? "image_to_video" : "text_to_video",
        requestBody: Object.assign({}, req, { model: normalized.model }),
      };
    },
    render: function (_ctx, task) {
      if (object(task.data)) return task.data;
      const statuses = {
        NOT_START: "queued",
        SUBMITTED: "queued",
        QUEUED: "queued",
        IN_PROGRESS: "in_progress",
        SUCCESS: "completed",
        FAILURE: "failed",
      };
      const output = {
        id: task.task_id,
        object: "video",
        model: (task.properties || {}).origin_model_name || "",
        status: statuses[task.status] || "unknown",
        progress: Number(String(task.progress || "0").replace("%", "")),
        created_at: Number(task.created_at || 0),
      };
      const completedAt = Number(task.finished_at || task.updated_at || 0);
      if (completedAt > 0) output.completed_at = completedAt;
      if (task.status === "FAILURE") {
        output.error = { code: "video_generation_failed", message: task.fail_reason || "The video generation task failed." };
      }
      return output;
    },
  },
};
