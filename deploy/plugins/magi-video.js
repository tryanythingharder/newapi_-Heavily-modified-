/**
 * MAGI-2 视频任务插件（openai_video 协议）
 *
 * 上游是 New API 兼容的视频接口：
 *   POST {base}/v1/videos                 提交（JSON）
 *   GET  {base}/v1/videos/{id}            轮询
 *   GET  {base}/v1/videos/{id}/content    下载 MP4
 *
 * 模型能力：固定 1080P、4–30 秒、内置同步音频；
 * 支持首尾帧，或图片/视频/音频全能参考（两类不能混用）。
 */

const CONFIG = {
  baseUrl: "https://usawest.up.railway.app",
  submitPath: "/v1/videos",
  queryPath: "/v1/videos/{taskId}",
  contentPath: "/v1/videos/{taskId}/content",
};

const MODEL = "magi-2";
const MIN_SECONDS = 4;
const MAX_SECONDS = 30;

export const meta = {
  apiVersion: 1,
  key: "magi-video",
  name: "MAGI Video",
  icon: "text:MG",
  description: {
    en: "MAGI-2 1080P video generation through the New API compatible video endpoint.",
    zh: "通过 New API 兼容视频接口生成 MAGI-2 1080P 视频。",
  },
  version: "1.0.0",
  author: { name: "relaycat" },
  baseUrl: CONFIG.baseUrl,
  upstreams: ["new_api"],
  protocols: ["openai_video"],
  fetchMode: "per_task",
  models: [MODEL],
  usageSchema: {
    seconds: {
      type: "number",
      unit: "second",
      description: { en: "Requested video duration.", zh: "请求的视频时长（秒）。" },
    },
    resolution: {
      enum: ["1080p"],
      enumLabels: { "1080p": { en: "1080p", zh: "1080P" } },
      description: { en: "Output resolution.", zh: "输出分辨率。" },
    },
  },
  usageExamples: [
    { label: "1080P · 4秒", facts: { seconds: 4, resolution: "1080p" } },
    { label: "1080P · 10秒", facts: { seconds: 10, resolution: "1080p" } },
    { label: "1080P · 30秒", facts: { seconds: 30, resolution: "1080p" } },
  ],
};

function trimmed(value) {
  return typeof value === "string" ? value.trim() : "";
}

function object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function baseUrlOf(ctx) {
  return (trimmed(ctx && ctx.baseUrl) || CONFIG.baseUrl).replace(/\/+$/, "");
}

function stringList(value) {
  if (Array.isArray(value)) {
    return value.map(trimmed).filter(Boolean);
  }
  const single = trimmed(value);
  return single ? [single] : [];
}

function readSource(ctx) {
  if (!ctx || !ctx.body || ctx.body.kind !== "json") throw new Error("JSON body required");
  const body = ctx.body.value;
  if (!object(body)) throw new Error("request body must be an object");
  return body;
}

function buildRequestBody(ctx) {
  const source = readSource(ctx);
  const prompt = trimmed(source.prompt);
  if (!prompt) throw new Error("prompt is required");
  const model = trimmed(source.model) || MODEL;
  if (model !== MODEL) throw new Error("unsupported model: " + model);

  let seconds = Number(source.seconds !== undefined ? source.seconds : source.duration);
  if (!Number.isFinite(seconds) || seconds <= 0) seconds = 5;
  seconds = Math.floor(seconds);
  if (seconds < MIN_SECONDS) seconds = MIN_SECONDS;
  if (seconds > MAX_SECONDS) seconds = MAX_SECONDS;

  const body = { model: model, prompt: prompt, seconds: String(seconds), resolution: "1080p" };

  const size = trimmed(source.size);
  if (size) body.size = size;
  const aspect = trimmed(source.aspect_ratio);
  if (aspect) body.aspect_ratio = aspect;

  const first = trimmed(source.first_frame_image) || trimmed(source.input_reference);
  if (first) body.first_frame_image = first;
  const last = trimmed(source.last_frame_image);
  if (last) {
    if (!first) throw new Error("last_frame_image requires first_frame_image");
    body.last_frame_image = last;
  }

  const images = stringList(source.image_urls);
  if (images.length) {
    if (images.length > 10) throw new Error("image_urls supports at most 10 images");
    body.image_urls = images;
  }
  const videos = stringList(source.reference_videos);
  if (videos.length) {
    if (videos.length > 5) throw new Error("reference_videos supports at most 5 clips");
    body.reference_videos = videos;
  }
  const audios = stringList(source.reference_audios);
  if (audios.length) {
    if (audios.length > 5) throw new Error("reference_audios supports at most 5 clips");
    body.reference_audios = audios;
  }

  if (source.generate_audio === false || source.generate_audio === "false") {
    body.generate_audio = false;
  }
  return body;
}

export function buildSubmitRequest(ctx) {
  return {
    url: baseUrlOf(ctx) + CONFIG.submitPath,
    method: "POST",
    headers: {
      Authorization: "Bearer " + trimmed(ctx && ctx.apiKey),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: buildRequestBody(ctx),
  };
}

export function parseSubmitResponse(_ctx, response) {
  const body = (response && response.body) || {};
  const status = typeof response.statusCode === "number" ? response.statusCode : 0;
  if (status < 200 || status > 299) {
    const detail = object(body) && object(body.error) && typeof body.error.message === "string"
      ? body.error.message
      : object(body) && typeof body.message === "string"
        ? body.message
        : "";
    throw new Error("submission rejected (" + status + ")" + (detail ? ": " + detail : ""));
  }
  const taskId = trimmed(body.id) || trimmed(body.task_id);
  if (!taskId) throw new Error("task_id is empty in submit response");
  return { taskId: taskId, taskData: body };
}

export function extractUsage(ctx) {
  const body = buildRequestBody(ctx);
  // usage 必须是数字：上游要求 seconds 传字符串，但计费事实要保留数值。
  return { seconds: Number(body.seconds) };
}

export function extractUsageOnComplete() {
  return {};
}

export function buildQueryRequest(ctx) {
  return {
    url: baseUrlOf(ctx) + CONFIG.queryPath.replace("{taskId}", encodeURIComponent(trimmed(ctx.taskId))),
    method: "GET",
    headers: { Authorization: "Bearer " + trimmed(ctx.apiKey), Accept: "application/json" },
  };
}

const STATUS_MAP = {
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
  expired: "FAILURE",
};

export function parseTaskResult(_ctx, body) {
  if (!object(body)) return { status: "UNKNOWN", reason: "task response must be an object" };
  const mapped = STATUS_MAP[trimmed(body.status).toLowerCase()];
  if (!mapped) return { status: "UNKNOWN", reason: "unrecognized status: " + String(body.status || "") };
  const result = { status: mapped, data: body };
  if (typeof body.progress === "number" && Number.isFinite(body.progress) && body.progress >= 0 && body.progress <= 100) {
    result.progress = Math.floor(body.progress) + "%";
  }
  if (mapped === "SUCCESS") result.progress = "100%";
  if (mapped === "FAILURE") {
    result.reason = object(body.error) && typeof body.error.message === "string" ? body.error.message : "video generation failed";
  }
  return result;
}

export function listArtifacts(task) {
  return task && task.status === "SUCCESS" ? [{ key: "video", type: "video", mimeType: "video/mp4" }] : [];
}

export function buildContentRequest(ctx) {
  if (ctx.artifactKey !== "video") throw new Error("artifact_not_found");
  if (!ctx.clientRequest || ["GET", "HEAD"].indexOf(ctx.clientRequest.method) < 0) {
    throw new Error("video content only supports GET and HEAD");
  }
  return {
    url: baseUrlOf(ctx) + CONFIG.contentPath.replace("{taskId}", encodeURIComponent(trimmed(ctx.upstreamTaskId))),
    method: ctx.clientRequest.method,
    headers: { Authorization: "Bearer " + trimmed(ctx.apiKey) },
  };
}

export const protocols = {
  openai_video: {
    decodeRequest: function (ctx) {
      const body = buildRequestBody(ctx);
      const hasReference = Boolean(body.first_frame_image || (body.image_urls && body.image_urls.length));
      return { kind: "submit", model: body.model, action: hasReference ? "image_to_video" : "text_to_video", requestBody: body };
    },
    render: function (_ctx, task) {
      const statuses = {
        NOT_START: "queued",
        SUBMITTED: "queued",
        QUEUED: "queued",
        IN_PROGRESS: "in_progress",
        SUCCESS: "completed",
        FAILURE: "failed",
      };
      const progress = Number(String((task && task.progress) || "0").replace("%", ""));
      const output = {
        id: (task && task.task_id) || "",
        object: "video",
        model: ((task && task.properties) || {}).origin_model_name || "",
        status: statuses[task && task.status] || "unknown",
        progress: Number.isFinite(progress) ? progress : 0,
        created_at: Number((task && task.created_at) || 0),
      };
      const finished = Number((task && (task.finished_at || task.updated_at)) || 0);
      if (finished > 0) output.completed_at = finished;
      if (task && task.status === "FAILURE") {
        output.error = { code: "video_generation_failed", message: trimmed(task.fail_reason) || "video generation failed" };
      }
      return output;
    },
  },
};
