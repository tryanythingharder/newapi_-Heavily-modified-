/**
 * 卡藏 API（prompt-hubs）视频任务插件（独立可导入）
 *
 * 上游：https://newapi.prompt-hubs.com（其本身是 New API 实例）
 *   POST {base}/v1/videos                      提交任务
 *   GET  {base}/v1/videos/{task_id}            轮询状态
 *   GET  {base}/v1/videos/{task_id}/content    下载成片
 *
 * 为什么需要这个插件：无限画布在「内置模式」下统一按 88API 视频标准合同提交
 * 请求体（见 infinite-canvas/web/src/services/api/video.ts 的
 * create88APIVideoRequestBody），字段名与 prompt-hubs 的 video.v1 不一致，必须翻译：
 *   seconds(数字)                 → duration_seconds
 *   ratio                         → aspect_ratio
 *   resolution                    → resolution（只保留 720p/1080p）
 *   images / metadata.referenceImages → referenceImages
 *   metadata.referenceVideos      → referenceVideos
 *   metadata.referenceAudios      → referenceAudios
 *   metadata.firstFrame           → first_frame_url
 *   metadata.lastFrame            → 丢弃（kling-video-v4 明确不支持尾帧）
 *
 * 计费：本插件在 extractUsage 里回传三个事实：
 *   seconds            生成时长（3–30 秒，缺省 5）
 *   resolution         720p / 1080p（决定档位单价）
 *   reference_seconds  参考视频总时长（用于上游「参考视频每秒另计」）
 * newapi 的任务结算只读 u("...") 的事实，不会把请求体交给 param()，所以表达式
 * 必须写成 u("seconds")/u("resolution")，不能用 param()。
 *
 * 安装：后台「任务插件」导入同目录的 plugin.json；或
 *   curl -X POST {站点}/api/plugin/task -H "Authorization: Bearer <管理员令牌>" \
 *     -H "Content-Type: application/json" --data-binary @plugin.json
 * 装好后新建「任务插件」类型（61）渠道，绑定本插件，base_url 填
 * https://newapi.prompt-hubs.com。
 *
 * 校验：docker exec newapi /new-api plugin lint /tmp/plugin.js
 */

// ========================= 改这里 =========================
const CONFIG = {
  // 建渠道时的默认上游地址（渠道自己填的 base_url 优先）。不要带结尾斜杠。
  baseUrl: "https://newapi.prompt-hubs.com",
  submitPath: "/v1/videos",
  queryPath: "/v1/videos/{taskId}",
  contentPath: "/v1/videos/{taskId}/content",
};
// =========================================================

// 模型能力表。以后接 prompt-hubs 的可灵 3.0 等模型时，往这里加条目即可。
const PROFILES = {
  "kling-video-v4": {
    defaultSeconds: 5,
    minSeconds: 3,
    maxSeconds: 30,
    resolutions: ["720p", "1080p"],
    defaultResolution: "720p",
    ratios: ["16:9", "9:16", "1:1", "21:9"],
    defaultRatio: "16:9",
    maxImages: 10,
    maxVideos: 5,
    maxAudios: 3,
    maxMedia: 15,
    maxReferenceVideoSeconds: 30,
    // 文档明确：不支持尾帧，last_frame_url 不要传。
    supportsLastFrame: false,
  },
};

// 对外展示名 → 上游真实模型名。目前两边同名，保留映射是为了以后加别名
// 或隐藏上游 SKU 时不用改结构。
const UPSTREAM_MODEL = {};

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

function unique(list) {
  return Array.from(new Set(list));
}

function baseUrlOf(ctx) {
  const base = trimmed(ctx.baseUrl).replace(/\/+$/, "");
  if (!base) throw new Error("channel base_url is required for this plugin");
  return base;
}

function profileOf(model) {
  const key = trimmed(model).toLowerCase();
  for (const name of Object.keys(PROFILES)) {
    if (name.toLowerCase() === key) return PROFILES[name];
  }
  return null;
}

function upstreamModelOf(ctx, model) {
  const mapped = trimmed(ctx && ctx.upstreamModel);
  if (mapped && mapped !== model) return mapped;
  return UPSTREAM_MODEL[model] || model;
}

/** 720p/1080p 归一。也接受 1920x1080、high/medium 这类画布档位写法。 */
function normalizeResolution(value, spec) {
  const raw = trimmed(value).toLowerCase();
  if (!raw) return spec.defaultResolution;
  if (raw.includes("1080")) return "1080p";
  if (raw.includes("720")) return "720p";
  // 2k/4k 超出该模型档位；按最高档 1080p 计费，避免把高分辨率请求按 720p 低价卖。
  if (raw.includes("2k") || raw.includes("4k") || raw.includes("1440") || raw.includes("2160")) return "1080p";
  if (raw === "high" || raw === "medium" || raw === "auto") return "720p";
  // 其他分辨率一律落到该模型支持的最近档位：1080 以下按 720p。
  return spec.defaultResolution;
}

/** 画幅归一。size=1280x720 这类写法也尝试推断。 */
function normalizeRatio(value, spec) {
  const raw = trimmed(value).toLowerCase().replace(/\s+/g, "");
  if (!raw) return spec.defaultRatio;
  if (spec.ratios.indexOf(raw) >= 0) return raw;
  const match = raw.match(/^(\d+)x(\d+)$/);
  if (match) {
    const width = Number(match[1]);
    const height = Number(match[2]);
    if (width > 0 && height > 0) {
      const ratio = width / height;
      const candidates = [
        { label: "21:9", value: 21 / 9 },
        { label: "16:9", value: 16 / 9 },
        { label: "9:16", value: 9 / 16 },
        { label: "1:1", value: 1 },
      ];
      let best = spec.defaultRatio;
      let bestDistance = Infinity;
      for (const candidate of candidates) {
        if (spec.ratios.indexOf(candidate.label) < 0) continue;
        const distance = Math.abs(ratio - candidate.value);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = candidate.label;
        }
      }
      return best;
    }
  }
  return spec.defaultRatio;
}

function clampSeconds(value, spec) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return spec.defaultSeconds;
  const rounded = Math.floor(number);
  return Math.max(spec.minSeconds, Math.min(spec.maxSeconds, rounded));
}

function sumDurations(value, maxSeconds) {
  const raw = Array.isArray(value) ? value : [];
  let total = 0;
  for (const item of raw) {
    const number = Number(item);
    if (Number.isFinite(number) && number > 0) total += number;
  }
  return Math.max(0, Math.min(maxSeconds, total));
}

/** 把画布发来的 88API 合同（或等价扁平写法）归一成内部结构。 */
function normalizeIncoming(req, profileModel) {
  const metadata = object(req.metadata) ? req.metadata : {};
  const model = trimmed(req.model);
  if (!model) throw new Error("model is required");
  const spec = profileOf(profileModel || model) || profileOf(model);
  if (!spec) throw new Error("model is not supported by the prompt-hubs video plugin: " + (profileModel || model));
  const prompt = trimmed(req.prompt);
  if (!prompt) throw new Error("prompt is required");

  const seconds = clampSeconds(
    req.duration_seconds !== undefined ? req.duration_seconds
      : req.seconds !== undefined ? req.seconds
        : req.duration,
    spec,
  );
  const size = trimmed(req.size);
  const resolution = normalizeResolution(
    req.resolution !== undefined ? req.resolution
      : req.resolution_name !== undefined ? req.resolution_name
        : req.vquality !== undefined ? req.vquality
          : size,
    spec,
  );
  const ratio = normalizeRatio(
    req.aspect_ratio !== undefined ? req.aspect_ratio
      : req.ratio !== undefined ? req.ratio
        : size,
    spec,
  );

  const images = unique(
    urlList(req.images)
      .concat(urlList(req.referenceImages))
      .concat(urlList(req.reference_images))
      .concat(req.image ? urlList(req.image) : [])
      .concat(urlList(metadata.referenceImages)),
  ).slice(0, spec.maxImages);

  const videos = unique(
    urlList(req.videos)
      .concat(req.video ? urlList(req.video) : [])
      .concat(urlList(req.referenceVideos))
      .concat(urlList(req.reference_videos))
      .concat(urlList(metadata.referenceVideos)),
  ).slice(0, spec.maxVideos);

  const audios = unique(
    urlList(req.referenceAudios)
      .concat(urlList(req.reference_audios))
      .concat(urlList(req.audios))
      .concat(urlList(metadata.referenceAudios)),
  ).slice(0, spec.maxAudios);

  const firstFrame = trimmed(metadata.firstFrame || req.first_frame_url || req.first_image_url);
  // kling-video-v4 不支持尾帧：即使客户端传了也丢弃，避免上游 400。
  const lastFrame = spec.supportsLastFrame
    ? trimmed(metadata.lastFrame || req.last_frame_url || req.last_image_url)
    : "";

  const declaredDurations = req.referenceVideoDurations !== undefined
    ? req.referenceVideoDurations
    : req.reference_video_durations !== undefined
      ? req.reference_video_durations
      : metadata.referenceVideoDurations;
  const referenceDurations = Array.isArray(declaredDurations)
    ? declaredDurations.map((item) => Number(item)).filter((item) => Number.isFinite(item) && item > 0)
    : [];
  const referenceSeconds = sumDurations(referenceDurations, spec.maxReferenceVideoSeconds);

  const mediaCount = images.length + videos.length + audios.length + (firstFrame ? 1 : 0);
  if (mediaCount > spec.maxMedia) {
    throw new Error("reference media exceeds the model limit of " + spec.maxMedia + " items");
  }

  return {
    model, prompt, spec,
    seconds, resolution, ratio,
    images, videos, audios,
    firstFrame, lastFrame,
    referenceDurations, referenceSeconds,
  };
}

function actionOf(n) {
  if (n.firstFrame || n.lastFrame) return "image_to_video";
  if (n.images.length || n.videos.length || n.audios.length) return "reference_to_video";
  return "text_to_video";
}

export const meta = {
  apiVersion: 1,
  key: "prompt-hubs-video",
  name: "卡藏视频",
  icon: "text:卡",
  version: "1.0.3",
  author: { name: "自定义" },
  website: "https://console.prompt-hubs.com/docs/model/kling-video-v4",
  description: {
    en: "Video task plugin for the prompt-hubs (卡藏) channel; per-second billing facts",
    zh: "卡藏（prompt-hubs）视频任务插件；回传按秒计费用的时长/分辨率事实",
  },
  baseUrl: CONFIG.baseUrl,
  models: Object.keys(PROFILES),
  fetchMode: "per_task",
  // 渠道 base_url 必须是下列 host 之一（精确匹配，不支持子域通配）。
  allowedHosts: ["newapi.prompt-hubs.com", "prompt-hubs.com", "console.prompt-hubs.com"],
  upstreams: ["vendor", "new_api"],
  protocols: ["openai_video"],
  usageSchema: {
    seconds: {
      type: "number",
      unit: "second",
      description: { en: "Generated video duration in seconds", zh: "生成视频时长（秒）" },
    },
    resolution: {
      enum: ["720p", "1080p"],
      description: { en: "Output video resolution", zh: "输出视频分辨率" },
      enumLabels: {
        "720p": { en: "720P", zh: "720P" },
        "1080p": { en: "1080P", zh: "1080P" },
      },
    },
    reference_seconds: {
      type: "number",
      unit: "second",
      description: { en: "Total reference video seconds", zh: "参考视频总时长（秒）" },
    },
  },
  // 模型广场卡片的示例价用；facts 必须覆盖 usageSchema 的全部字段。
  usageExamples: [
    { label: "5 秒 720p", facts: { seconds: 5, resolution: "720p", reference_seconds: 0 } },
    { label: "5 秒 1080p", facts: { seconds: 5, resolution: "1080p", reference_seconds: 0 } },
  ],
};

export function buildSubmitRequest(ctx) {
  const n = normalizeIncoming(ctx.requestBody || {}, ctx.upstreamModel);
  const body = {
    model: upstreamModelOf(ctx, n.model),
    prompt: n.prompt,
    duration_seconds: n.seconds,
    resolution: n.resolution,
    aspect_ratio: n.ratio,
  };
  if (n.images.length) body.referenceImages = n.images;
  if (n.videos.length) body.referenceVideos = n.videos;
  if (n.audios.length) body.referenceAudios = n.audios;
  if (n.referenceDurations.length) body.referenceVideoDurations = n.referenceDurations;
  if (n.firstFrame) body.first_frame_url = n.firstFrame;
  if (n.lastFrame) body.last_frame_url = n.lastFrame;
  return {
    url: baseUrlOf(ctx) + CONFIG.submitPath,
    method: "POST",
    headers: { Authorization: "Bearer " + ctx.apiKey, "Content-Type": "application/json" },
    body,
  };
}

export function parseSubmitResponse(_ctx, response) {
  const body = response.body;
  const status = typeof response.statusCode === "number" ? response.statusCode : 0;
  // 上游拒绝时不回传原文：里面可能带上游品牌、内部任务 id 与错误码。
  // 宿主会在服务端日志里记录完整原文。
  if (status < 200 || status > 299) {
    throw new Error("上游拒绝了本次任务提交（HTTP " + status + "）");
  }
  if (!object(body)) throw new Error("upstream submit response must be an object");
  // 部分 New API 上游会同时返回 id（请求 ID）和 task_id（任务 ID），
  // 轮询必须用 task_id；信封也可能是 {code, data:{...}}。
  const payload = object(body.data) ? body.data : body;
  const taskId = payload.task_id || payload.id;
  if (!trimmed(taskId)) throw new Error("task id is empty in upstream submit response");
  const result = { taskId, taskData: body };
  // 文档：创建可能直接返回 completed/failed。
  if (payload.status === "completed" || payload.status === "failed") {
    const terminal = parseTaskResult({}, payload);
    if (terminal.status === "SUCCESS" || terminal.status === "FAILURE") result.immediate = terminal;
  }
  return result;
}

export function extractUsage(ctx) {
  const n = normalizeIncoming(ctx.requestBody || {}, ctx.upstreamModel);
  // EstimateBilling 只接受数值型乘数；枚举字符串留到 facts 阶段。
  if (ctx.usagePurpose === "billing_ratios") {
    return { seconds: n.seconds, reference_seconds: n.referenceSeconds };
  }
  return {
    seconds: n.seconds,
    resolution: n.resolution,
    reference_seconds: n.referenceSeconds,
  };
}

export function extractUsageOnComplete(_task, _result, _body) {
  // 上游不回报实测用量；提交时冻结的计费事实即为准。
  return {};
}

export function buildQueryRequest(ctx) {
  return {
    url: baseUrlOf(ctx) + CONFIG.queryPath.replace("{taskId}", encodeURIComponent(trimmed(ctx.taskId))),
    method: "GET",
    headers: { Authorization: "Bearer " + ctx.apiKey, Accept: "application/json" },
  };
}

export function parseTaskResult(_ctx, body) {
  if (!object(body)) return { status: "UNKNOWN", reason: "upstream task response must be an object" };
  // 兼容 {code, data:{status,...}} 信封；扁平响应直接使用。
  const task = object(body.data) && (body.data.status !== undefined || body.data.task_id !== undefined)
    ? body.data
    : body;
  const statuses = {
    queued: "QUEUED",
    pending: "QUEUED",
    submitted: "QUEUED",
    in_progress: "IN_PROGRESS",
    processing: "IN_PROGRESS",
    running: "IN_PROGRESS",
    completed: "SUCCESS",
    succeeded: "SUCCESS",
    success: "SUCCESS",
    failed: "FAILURE",
    failure: "FAILURE",
    cancelled: "FAILURE",
    canceled: "FAILURE",
  };
  const mapped = statuses[String(task.status || "").toLowerCase()];
  if (!mapped) return { status: "UNKNOWN", reason: "unrecognized upstream video status" };
  const result = { status: mapped };
  let progress = task.progress;
  if (typeof progress === "string") progress = Number(progress.replace("%", ""));
  if (typeof progress === "number" && Number.isFinite(progress) && progress >= 0 && progress <= 100) {
    result.progress = progress + "%";
  }
  if (mapped === "FAILURE") {
    const error = object(task.error) ? task.error : {};
    result.reason = trimmed(error.message) || trimmed(task.message) || "video generation failed";
  }
  return result;
}

export function listArtifacts(task) {
  return task && task.status === "SUCCESS" ? [{ key: "video", type: "video", mimeType: "video/mp4" }] : [];
}

/**
 * 上游 /content 需要 Bearer，但会 307 跳到一个第三方域名的预签名地址
 * （例如 infinite-oss.online）。网关只允许「无凭证」请求跟随跨域重定向，
 * 所以这里先带凭证取一次跳转目标，再把签名地址以 credentialless 返回。
 * 用 Range: bytes=0-0 只要一个字节，避免把整个视频拉下来。
 */
function resolveSignedContentURL(ctx, initial) {
  if (typeof utils === "undefined" || !utils || typeof utils.fetch !== "function") return "";
  let response;
  try {
    response = utils.fetch({
      url: initial,
      method: "GET",
      headers: { Authorization: "Bearer " + ctx.apiKey, Range: "bytes=0-0" },
    });
  } catch (error) {
    return "";
  }
  if (!response || typeof response.status !== "number") return "";
  if (response.status < 300 || response.status >= 400) return "";
  const headers = object(response.headers) ? response.headers : {};
  let location = trimmed(headers.location || headers.Location);
  if (!location) return "";
  if (location.charAt(0) === "/") {
    const origin = initial.match(/^https?:\/\/[^/]+/i);
    location = origin ? origin[0] + location : "";
  }
  return /^https?:\/\//i.test(location) ? location : "";
}

/** 查询响应里可能已经带了签名地址（url / video_url / outputs[].content_url）。 */
function signedURLFromTaskData(data) {
  if (!object(data)) return "";
  const task = object(data.data) ? data.data : data;
  for (const key of ["url", "video_url", "result_url", "download_url"]) {
    const value = trimmed(task[key]);
    if (/^https?:\/\//i.test(value)) return value;
  }
  const outputs = Array.isArray(task.outputs) ? task.outputs : [];
  for (const item of outputs) {
    if (!object(item)) continue;
    const value = trimmed(item.content_url || item.download_url);
    if (/^https?:\/\//i.test(value)) return value;
  }
  return "";
}

export function buildContentRequest(ctx) {
  if (ctx.artifactKey !== "video") throw new Error("artifact_not_found");
  if (!ctx.clientRequest || ["GET", "HEAD"].indexOf(ctx.clientRequest.method) < 0) {
    throw new Error("video content only supports GET and HEAD");
  }
  const initial = baseUrlOf(ctx) + CONFIG.contentPath.replace("{taskId}", encodeURIComponent(trimmed(ctx.upstreamTaskId)));
  // 优先现签一次（30 小时会过期），取不到再用查询响应里缓存的签名地址。
  const signed = resolveSignedContentURL(ctx, initial) || signedURLFromTaskData(ctx.data);
  if (signed) {
    // 预签名地址本身不需要凭证；GET 也用于 HEAD 客户端（上游不支持 HEAD），
    // 网关对 HEAD 客户端只回响应头，不会把视频写回。
    return { url: signed, method: "GET", credentialless: true };
  }
  return {
    url: initial,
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
      let req;
      if (ctx.body.kind === "multipart") {
        req = {};
        const fields = ctx.body.fields || {};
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
      } else {
        if (!object(ctx.body.value)) throw new Error("JSON object required");
        req = ctx.body.value;
      }
      const model = ctx.model || req.model;
      const normalized = normalizeIncoming(Object.assign({}, req, { model }), ctx.upstreamModel);
      return {
        kind: "submit",
        model,
        action: actionOf(normalized),
        requestBody: Object.assign({}, req, {
          model,
          prompt: normalized.prompt,
          seconds: normalized.seconds,
          resolution: normalized.resolution,
          ratio: normalized.ratio,
          metadata: Object.assign({}, object(req.metadata) ? req.metadata : {}, {
            referenceImages: normalized.images,
            referenceVideos: normalized.videos,
            referenceAudios: normalized.audios,
            referenceVideoDurations: normalized.referenceDurations,
            firstFrame: normalized.firstFrame,
          }),
        }),
      };
    },
    render: function (_ctx, task) {
      // 只回任务生命周期；成片通过 /v1/videos/{id}/content 由网关代理，
      // 不把上游签名地址与品牌暴露给客户端。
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
