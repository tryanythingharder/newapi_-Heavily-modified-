/**
 * Midjourney 任务插件（openai_image 协议）
 *
 * 上游是「本站任务 + 图片归档」形态：
 *   POST {base}/v1/midjourney/generations   提交，202 返回本地任务号
 *   GET  {base}/v1/midjourney/tasks/{id}    轮询，完成后带图片列表
 *
 * 对外只暴露 OpenAI Images API（POST /v1/images/generations），
 * 下游用标准 OpenAI SDK 即可，不需要知道上游任何细节。
 */

const CONFIG = {
  baseUrl: "https://zhiai2.c0c.cc",
  submitPath: "/v1/midjourney/generations",
  queryPath: "/v1/midjourney/tasks/{taskId}",
};

const MODELS = [
  "Midjourney-niji7",
  "Midjourney-v6.1",
  "Midjourney-v7",
  "Midjourney-v8.1",
  "Midjourney-v8.2",
  "Midjourney-全系列",
];

// 上游适配器接受的字段（见其对接文档），只做透传，不臆造。
const PASS_THROUGH = [
  "prompt",
  "n",
  "size",
  "aspect_ratio",
  "quality",
  "version",
  "niji_version",
  "stylize",
  "chaos",
  "weird",
  "raw",
  "hd",
  "tile",
  "seed",
  "negative_prompt",
  "no",
  "image_urls",
  "cref",
  "sref",
  "dref",
  "oref",
  "iw",
  "cw",
  "sw",
  "dw",
  "ow",
  "stop",
];

export const meta = {
  apiVersion: 1,
  key: "midjourney-task",
  name: "Midjourney Task",
  icon: "text:MJ",
  description: {
    en: "Midjourney image generation through the task API.",
    zh: "通过任务接口生成 Midjourney 图片。",
  },
  version: "1.0.0",
  author: { name: "relaycat" },
  baseUrl: CONFIG.baseUrl,
  upstreams: ["vendor"],
  protocols: ["openai_image"],
  fetchMode: "per_task",
  models: MODELS,
};

function trimmed(value) {
  return typeof value === "string" ? value.trim() : "";
}

function object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function baseUrlOf(ctx) {
  const base = trimmed(ctx && ctx.baseUrl) || CONFIG.baseUrl;
  return base.replace(/\/+$/, "");
}

function imageUrls(body) {
  const urls = [];
  const push = (value) => {
    const url = trimmed(value);
    if (url) urls.push(url);
  };
  if (!object(body)) return urls;
  if (Array.isArray(body.data)) {
    for (const item of body.data) {
      if (typeof item === "string") push(item);
      else if (object(item)) {
        const b64 = trimmed(item.b64_json);
        if (b64) push("data:image/png;base64," + b64);
        else push(item.url || item.image_url || item.imageUrl);
      }
    }
  }
  if (Array.isArray(body.images)) {
    for (const item of body.images) {
      if (typeof item === "string") push(item);
      else if (object(item)) push(item.url);
    }
  }
  push(body.url);
  push(body.image_url);
  if (object(body.result)) push(body.result.url);
  return urls;
}

function buildRequestBody(ctx) {
  const body = object(ctx.body) && ctx.body.kind === "json" ? ctx.body.value : null;
  const source = object(body) ? body : {};
  const model = trimmed(ctx.model) || trimmed(source.model);
  if (!model) throw new Error("model is required");
  if (MODELS.indexOf(model) < 0) throw new Error("unsupported model: " + model);
  const prompt = trimmed(source.prompt);
  if (!prompt) throw new Error("prompt is required");
  const requestBody = { model: model };
  for (const key of PASS_THROUGH) {
    if (source[key] === undefined || source[key] === null || source[key] === "") continue;
    requestBody[key] = source[key];
  }
  requestBody.prompt = prompt;
  // 上游默认回 base64，任务数据过大；统一要 URL，由网关转存后再对外。
  if (requestBody.response_format === undefined) requestBody.response_format = "url";
  if (requestBody.n !== undefined) {
    const n = Number(requestBody.n);
    if (!Number.isFinite(n) || n < 1 || n > 4) throw new Error("n must be between 1 and 4");
    requestBody.n = Math.floor(n);
  }
  return { model: model, requestBody: requestBody };
}

export function buildSubmitRequest(ctx) {
  const built = buildRequestBody(ctx);
  return {
    url: baseUrlOf(ctx) + CONFIG.submitPath,
    method: "POST",
    headers: {
      Authorization: "Bearer " + ctx.apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: built.requestBody,
    rewriteModel: built.model,
  };
}

export function parseSubmitResponse(_ctx, response) {
  const body = response.body;
  const status = typeof response.statusCode === "number" ? response.statusCode : 0;
  if (status < 200 || status > 299) {
    const detail = object(body) && object(body.error) && typeof body.error.message === "string"
      ? body.error.message
      : object(body) && typeof body.message === "string"
        ? body.message
        : "";
    throw new Error("submission rejected (" + status + ")" + (detail ? ": " + detail : ""));
  }
  if (!object(body)) throw new Error("submit response must be an object");
  const taskId = trimmed(body.task_id) || trimmed(body.id);
  if (!taskId) throw new Error("task id is empty in submit response");
  return { taskId: taskId, taskData: body };
}

export function extractUsage(ctx) {
  const built = buildRequestBody(ctx);
  return { image_count: built.requestBody.n || 1 };
}

export function extractUsageOnComplete() {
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
  if (!object(body)) return { status: "UNKNOWN", reason: "task response must be an object" };
  const statuses = {
    submitted: "QUEUED",
    queued: "QUEUED",
    pending: "QUEUED",
    created: "QUEUED",
    processing: "IN_PROGRESS",
    running: "IN_PROGRESS",
    in_progress: "IN_PROGRESS",
    completed: "SUCCESS",
    succeeded: "SUCCESS",
    success: "SUCCESS",
    failed: "FAILURE",
    failure: "FAILURE",
    cancelled: "FAILURE",
    canceled: "FAILURE",
    error: "FAILURE",
  };
  const mapped = statuses[String(body.status || "").toLowerCase()];
  if (!mapped) return { status: "UNKNOWN", reason: "unrecognized status: " + String(body.status || "") };
  const result = { status: mapped, data: body };
  if (typeof body.progress === "number" && Number.isFinite(body.progress) && body.progress >= 0 && body.progress <= 100) {
    result.progress = Math.floor(body.progress) + "%";
  }
  if (mapped === "SUCCESS") {
    const urls = imageUrls(body);
    if (!urls.length) return { status: "UNKNOWN", reason: "completed without image urls" };
    result.progress = "100%";
    result.url = urls[0];
  }
  if (mapped === "FAILURE") {
    result.reason = object(body.error) && typeof body.error.message === "string" ? body.error.message : "image generation failed";
  }
  return result;
}

function taskData(task) {
  const data = task && task.data;
  if (object(data) && object(data.data) && Array.isArray(data.data.data)) return data.data;
  return object(data) ? data : {};
}

export function listArtifacts(task) {
  if (task.status !== "SUCCESS") return [];
  const urls = imageUrls(taskData(task));
  return urls.map(function (_, index) {
    return { key: "image-" + (index + 1), type: "image" };
  });
}

export function buildContentRequest(ctx) {
  const key = String(ctx.artifactKey || "");
  if (!/^image-\d+$/.test(key)) throw new Error("artifact_not_found");
  const index = Number(key.slice("image-".length)) - 1;
  const urls = imageUrls(taskData(ctx));
  const url = urls[index];
  if (!trimmed(url)) throw new Error("artifact_not_found");
  return { url: trimmed(url), method: "GET", credentialless: true };
}

export const protocols = {
  openai_image: {
    decodeRequest: function (ctx) {
      const built = buildRequestBody(ctx);
      return { kind: "submit", model: built.model, action: "image_generation", requestBody: built.requestBody };
    },
    render: function (_ctx, task) {
      const urls = imageUrls(taskData(task));
      return {
        created: task.created_at || Math.floor(Date.now() / 1000),
        data: urls.map(function (url) {
          return { url: url };
        }),
      };
    },
  },
};
