/**
 * zizidonghua（字字动画）视频任务插件（独立可导入）
 *
 * 上游：https://zizidonghua.com（其本身是 New API 实例）
 *   POST {base}/v8/videos/generations       提交任务
 *   GET  {base}/v8/videos/generations/{id}  轮询状态
 *   GET  {base}/v1/videos/{id}/content      下载成片（注意前缀是 /v1，不是 /v8）
 *
 * 为什么需要这个插件：无限画布在「内置模式」下统一按 88API 视频标准合同提交请求体
 * （见 infinite-canvas/web/src/services/api/video.ts 的 create88APIVideoRequestBody），
 * 字段名与 zizidonghua 的 /v8 接口不一致，必须逐项翻译：
 *   seconds(字符串)        → duration(整数)
 *   images / metadata.referenceImages → reference_images: [{url, role}]
 *   metadata.firstFrame/lastFrame     → reference_images 里 role=first_frame/last_frame
 *                                        （且必须显式传 mode=fl2v，否则会被当成参考生）
 *   metadata.referenceVideos / videos → reference_videos: [{url, role:"reference_video"}]
 *   metadata.referenceAudios          → reference_audios: [{url}]
 *   ratio                             → aspect_ratio
 *   size(宽x高)                       → resolution + aspect_ratio（只给 size 时反推，不丢档）
 *   素材项里的 base64                  → reference_*: [{base64, role}]
 *   negative_prompt                   → negative_prompt（仅 seedance 族）
 *
 * 返回给客户端的只有白名单字段（id/object/model/status/progress/created_at 等），
 * 上游原始响应整体透传会带出渠道名、内部任务号与品牌域名，一律不透出。
 *
 * 本插件只覆盖你实际要接的两族：seedance 与 minimax（共 53 个模型）。
 * 以后要接别的族，往 MODELS 里加名字即可；字段逻辑按 FAMILIES 里的族走，族不认识时按 seedance 兜底。
 *
 * 安装：后台「任务插件」导入同目录的 plugin.json；或
 *   curl -X POST {站点}/api/plugin/task -H "Authorization: Bearer <管理员令牌>" \
 *     -H "Content-Type: application/json" --data-binary @plugin.json
 * 装好后新建「任务插件」类型（61）渠道，绑定本插件，base_url 填 https://zizidonghua.com。
 *
 * 校验：docker exec newapi /new-api plugin lint /tmp/plugin.js
 */

// ========================= 改这里 =========================
const CONFIG = {
  // 建渠道时的默认上游地址（渠道自己填的 base_url 优先）。不要带结尾斜杠。
  baseUrl: "https://zizidonghua.com",
  submitPath: "/v8/videos/generations",
  queryPath: "/v8/videos/generations/{taskId}",
  contentPath: "/v1/videos/{taskId}/content",
};

// 这两族里没有按次计费的模型，名单先留空；机制保留，以后接按次的族（如字字3D、世界模型）时填进来。
// 名单里的模型 extractUsage 返回 {}，不产生时长乘数，预扣就是单价本身。
const PER_CALL_MODELS = [];
// =========================================================

// 覆盖的模型（从 GET /api/api-docs/models 拉的权威名单，已剔除被误归入视频分类的
// MiniMax-M2.1 / MiniMax-M2.5 两个文本模型）。
const MODELS = [
  // —— Seedance 族（38）——
  "doubao-seedance-2-480p",
  "doubao-seedance-2-720p",
  "doubao-seedance-2-1080p",
  "doubao-seedance-2-4k",
  "doubao-seedance-2-video-480p",
  "doubao-seedance-2-video-720p",
  "doubao-seedance-2-video-1080p",
  "doubao-seedance-2-video-4k",
  "doubao-seedance-2-优惠版-720p",
  "doubao-seedance-2-优惠版-1080p",
  "doubao-seedance-2-video-优惠版-720p",
  "doubao-seedance-2-video-优惠版-1080p",
  "doubao-seedance-2-0-mini-480p",
  "doubao-seedance-2-0-mini-720p",
  "doubao-seedance-2-0-mini-video-480p",
  "doubao-seedance-2-0-mini-video-720p",
  "doubao-seedance-2-0-fast-480p",
  "doubao-seedance-2-0-fast-720p",
  "doubao-seedance-2-0-fast-video-480p",
  "doubao-seedance-2-0-fast-video-720p",
  "doubao-seedance-2-5-480p",
  "doubao-seedance-2-5-720p",
  "doubao-seedance-2-5-1080p",
  "doubao-seedance-2-5-video-480p",
  "doubao-seedance-2-5-video-720p",
  "doubao-seedance-2-5-video-1080p",
  "doubao-seedance-2-5-优惠版-720p",
  "doubao-seedance-2-5-优惠版-1080p",
  "doubao-seedance-2-5-video-优惠版-720p",
  "doubao-seedance-2-5-video-优惠版-1080p",
  "doubao-seedance-2.5-1080p",
  "doubao-seedance-2.5-video-1080p",
  "doubao-seedance-2.5-优惠版-720p",
  "doubao-seedance-2.5-优惠版-1080p",
  "doubao-seedance-2.5-video-优惠版-720p",
  "doubao-seedance-2.5-video-优惠版-1080p",
  "seedance-2.5-优惠版-720p",
  "seedance-2.5-优惠版-1080p",
  // —— MiniMax H3 族（15）——
  "MiniMax-H3-480p",
  "MiniMax-H3-720p",
  "MiniMax-H3-1080p",
  "MiniMax-H3-2k",
  "MiniMax-H3-MAX",
  "MiniMax-H3-限时优惠-文生-480p",
  "MiniMax-H3-限时优惠-文生-768p",
  "MiniMax-H3-限时优惠-首尾帧-480p",
  "MiniMax-H3-限时优惠-首尾帧-768p",
  "MiniMax-H3-限时优惠-多参考图生-480p",
  "MiniMax-H3-限时优惠-多参考图生-768p",
  "MiniMax-H3-限时优惠-多图多音频-480p",
  "MiniMax-H3-限时优惠-多图多音频-768p",
  "MiniMax-H3-限时优惠-对口型-480p",
  "MiniMax-H3-限时优惠-对口型-768p",
];

// 对外展示名 → 上游真实模型名。上游只认这些带渠道前缀的 SKU，
// 但那个前缀会暴露上游来源，所以只在发请求时换回真名，对外一律用中性名。
const UPSTREAM_MODEL = {
  "MiniMax-H3-480p": "zzdh-Minimax-h3-480p",
  "MiniMax-H3-720p": "zzdh-Minimax-h3-720p",
  "MiniMax-H3-1080p": "zzdh-Minimax-h3-1080p",
  "MiniMax-H3-2k": "zzdh-Minimax-h3-2k",
  "MiniMax-H3-限时优惠-文生-480p": "zzdh-minimax-h3-限时优惠-文生-480p",
  "MiniMax-H3-限时优惠-文生-768p": "zzdh-minimax-h3-限时优惠-文生-768p",
  "MiniMax-H3-限时优惠-首尾帧-480p": "zzdh-minimax-h3-限时优惠-首尾帧-480p",
  "MiniMax-H3-限时优惠-首尾帧-768p": "zzdh-minimax-h3-限时优惠-首尾帧-768p",
  "MiniMax-H3-限时优惠-多参考图生-480p": "zzdh-minimax-h3-限时优惠-多参考图生-480p",
  "MiniMax-H3-限时优惠-多参考图生-768p": "zzdh-minimax-h3-限时优惠-多参考图生-768p",
  "MiniMax-H3-限时优惠-多图多音频-480p": "zzdh-minimax-h3-限时优惠-多图多音频-480p",
  "MiniMax-H3-限时优惠-多图多音频-768p": "zzdh-minimax-h3-限时优惠-多图多音频-768p",
  "MiniMax-H3-限时优惠-对口型-480p": "zzdh-minimax-h3-限时优惠-对口型-480p",
  "MiniMax-H3-限时优惠-对口型-768p": "zzdh-minimax-h3-限时优惠-对口型-768p",
};
// 上游失败原因可能带渠道名、域名或内部任务号；回给客户端前先过一遍，
// 命中就直接换成中性文案，原始原因只留在服务端日志里。
const LEAK_PATTERN = /(zizidonghua|zzdh|geeknow|prompt-?hubs|https?:\/\/|task_[A-Za-z0-9]{6,})/i;

function publicFailureMessage(reason) {
  const text = trimmed(reason);
  if (!text || LEAK_PATTERN.test(text)) return "视频生成失败，请稍后重试或联系客服。";
  return text;
}

// 族特性。minSeconds/maxSeconds 用来把画布写死的时长档位钳到上游合法区间
// （画布面板只给 6/10/12/16/20，而多数模型上限是 15，不钳会直接 400）。
const FAMILIES = {
  seedance: {
    minSeconds: 1, maxSeconds: 15, defaultSeconds: 5,
    supportsMode: true, supportsResolution: true, supportsReferenceVideos: true, supportsGenerateAudio: true,
    supportsNegativePrompt: true,
  },
  h3: {
    minSeconds: 1, maxSeconds: 15, defaultSeconds: 5,
    supportsMode: true, supportsResolution: false, supportsReferenceVideos: false, supportsGenerateAudio: true,
  },
  // 限时优惠版：画幅只认 horizontal/vertical、不支持 1:1；不要传 resolution / generate_audio / negative_prompt
  h3Voucher: {
    minSeconds: 1, maxSeconds: 15, defaultSeconds: 5,
    supportsMode: false, supportsResolution: false, supportsReferenceVideos: false, supportsGenerateAudio: false,
    ratioStyle: "hv",
  },
};

function familyOf(model) {
  const key = trimmed(model).toLowerCase();
  if (key.includes("限时优惠")) return "h3Voucher";
  if (key.includes("minimax-h3") || key.includes("minimax_h3")) return "h3";
  // 认不出来的族按 seedance 兜底（字段最全、最宽松）。
  return "seedance";
}

function specOf(model) {
  return FAMILIES[familyOf(model)] || FAMILIES.seedance;
}

/** 带 -video- 的是「视频参考档」，reference_videos 必填。 */
function requiresReferenceVideo(model) {
  const key = trimmed(model).toLowerCase();
  return key.includes("seedance") && key.includes("-video-");
}

export const meta = {
  apiVersion: 1,
  key: "video-task",
  name: "视频任务插件",
  icon: "text:视",
  version: "1.5.0",
  author: { name: "自定义" },
  website: "https://zizidonghua.com/api-docs/video-generation",
  description: {
    en: "Video task plugin (Seedance + MiniMax H3 families)",
    zh: "视频任务插件（Seedance 与 MiniMax H3 两族）",
  },
  baseUrl: CONFIG.baseUrl,
  models: MODELS,
  fetchMode: "per_task",
  // 上游 host 必须与渠道 base_url 完全相等（不支持子域），所以两个都登记，
  // 渠道填 zizidonghua.com 或 www.zizidonghua.com 都能用。
  allowedHosts: ["zizidonghua.com", "www.zizidonghua.com"],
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

/** 素材列表：接受纯字符串、{url}、{base64}，统一成上游的 {url} / {base64} 形状。 */
function mediaList(value) {
  if (value === undefined || value === null) return [];
  const raw = Array.isArray(value) ? value : [value];
  const out = [];
  for (const item of raw) {
    if (typeof item === "string") {
      const url = trimmed(item);
      if (url) out.push({ url });
      continue;
    }
    if (!object(item)) continue;
    const url = trimmed(item.url || item.image_url || item.video_url || item.audio_url);
    if (url) {
      out.push({ url });
      continue;
    }
    const base64 = trimmed(item.base64);
    if (base64) out.push({ base64 });
  }
  return out;
}

function mediaKey(item) {
  return item.url ? "url:" + item.url : "base64:" + item.base64;
}

function uniqueMedia(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const key = mediaKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

const SIZE_PATTERN = /^(\d{2,5})\s*[x*×]\s*(\d{2,5})$/i;

// 参考视频秒数上限，防止客户端误传一个离谱的时长把用户扣爆。
const MAX_REFERENCE_SECONDS = 300;

/** 客户端声明的参考视频时长：优先 referenceVideoDurations 数组，其次素材对象自带的 duration。 */
function referenceSecondsOf(req, metadata) {
  const declared = req.referenceVideoDurations !== undefined
    ? req.referenceVideoDurations
    : req.reference_video_durations !== undefined
      ? req.reference_video_durations
      : metadata.referenceVideoDurations;

  const sum = (list) => {
    let total = 0;
    for (const value of list) {
      const number = Number(value);
      if (Number.isFinite(number) && number > 0) total += Math.floor(number);
    }
    return total;
  };

  const declaredList = Array.isArray(declared) ? declared : [];
  if (declaredList.length) return Math.min(sum(declaredList), MAX_REFERENCE_SECONDS);

  const inline = [];
  for (const source of [req.videos, req.reference_videos, req.referenceVideos, metadata.referenceVideos]) {
    const raw = Array.isArray(source) ? source : source ? [source] : [];
    for (const item of raw) {
      if (object(item) && item.duration !== undefined) inline.push(item.duration);
    }
  }
  return Math.min(sum(inline), MAX_REFERENCE_SECONDS);
}

/** 文档允许用 size（宽x高）代替 resolution；这里把像素推回档位。 */
function resolutionFromSize(size) {
  const match = SIZE_PATTERN.exec(size);
  if (!match) return "";
  const short = Math.min(Number(match[1]), Number(match[2]));
  if (short >= 2000) return "4k";
  if (short >= 1300) return "2k";
  if (short >= 1000) return "1080p";
  if (short >= 700) return "720p";
  if (short >= 400) return "480p";
  return "";
}

/** 只给了 size 时，把像素反推成画幅，避免丢 aspect_ratio。 */
function ratioFromSize(size) {
  const match = SIZE_PATTERN.exec(size);
  if (!match) return "";
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (!width || !height) return "";
  const value = width / height;
  const candidates = [
    ["16:9", 16 / 9],
    ["9:16", 9 / 16],
    ["4:3", 4 / 3],
    ["3:4", 3 / 4],
    ["1:1", 1],
    ["21:9", 21 / 9],
  ];
  let best = "";
  let bestDelta = Infinity;
  for (const candidate of candidates) {
    const delta = Math.abs(value - candidate[1]);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = candidate[0];
    }
  }
  // 只有明显贴近某个常见比例时才推导，否则交给上游默认值。
  return bestDelta <= 0.02 ? best : "";
}

function baseUrlOf(ctx) {
  const base = trimmed(ctx.baseUrl).replace(/\/+$/, "");
  if (!base) throw new Error("channel base_url is required for this plugin");
  return base;
}

/** 把画布发来的 88API 合同（或等价扁平写法）归一成内部结构。 */
function normalizeIncoming(req) {
  const metadata = object(req.metadata) ? req.metadata : {};
  const model = trimmed(req.model);
  if (!model) throw new Error("model is required");
  const prompt = trimmed(req.prompt);

  let seconds = Number(req.seconds !== undefined ? req.seconds : req.duration);
  if (!Number.isFinite(seconds) || seconds <= 0) seconds = 0;

  const ratio = trimmed(req.ratio || req.aspect_ratio) || "";
  const size = trimmed(req.size) || "";
  const resolution = trimmed(req.resolution || req.resolution_name) || "";
  const negativePrompt = trimmed(req.negative_prompt || metadata.negativePrompt) || "";
  const generateAudio =
    req.generate_audio !== undefined ? !!req.generate_audio
      : req.audio !== undefined ? !!req.audio
        : metadata.generateAudio !== undefined ? !!metadata.generateAudio
          : undefined;

  // 画布对 minimax/wan 开头的模型会把参考图塞进 metadata.referenceImages，这里两个来源都收。
  const images = uniqueMedia(
    mediaList(req.images)
      .concat(mediaList(req.referenceImages))
      .concat(mediaList(req.reference_images))
      .concat(mediaList(metadata.referenceImages)),
  );
  const videos = uniqueMedia(
    mediaList(req.videos)
      .concat(mediaList(req.video))
      .concat(mediaList(req.reference_videos))
      .concat(mediaList(req.referenceVideos))
      .concat(mediaList(metadata.referenceVideos)),
  );
  const audios = uniqueMedia(
    mediaList(req.reference_audios)
      .concat(mediaList(req.audios))
      .concat(mediaList(req.referenceAudios))
      .concat(mediaList(metadata.referenceAudios)),
  );
  const firstFrame = trimmed(metadata.firstFrame || req.first_frame || req.first_frame_url || req.first_image_url);
  const lastFrame = trimmed(metadata.lastFrame || req.last_frame || req.last_frame_url || req.last_image_url);

  return {
    model, prompt, seconds, ratio, size, resolution, negativePrompt,
    generateAudio, images, videos, audios, firstFrame, lastFrame,
    referenceSeconds: referenceSecondsOf(req, metadata),
  };
}

/** 把秒数钳到该族的合法区间。 */
function clampSeconds(seconds, spec) {
  const value = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : spec.defaultSeconds;
  return Math.max(spec.minSeconds, Math.min(spec.maxSeconds, value));
}

/** 画幅：h3Voucher 只认 horizontal/vertical，其余族透传（adaptive 时不传）。 */
function aspectRatioFor(ratio, spec) {
  if (spec.ratioStyle === "hv") {
    const key = ratio.toLowerCase();
    if (key.includes("9:16") || key.includes("3:4")) return "vertical";
    if (key.includes("16:9") || key.includes("4:3") || key.includes("21:9")) return "horizontal";
    // 文档：该族默认 vertical，且不支持 1:1。
    return "vertical";
  }
  if (!ratio || ratio === "adaptive" || ratio === "auto") return "";
  return ratio;
}

/** 组装 reference_images：首尾帧优先，其次普通参考图（url / base64 原样带 role）。 */
function referenceImagesFor(n, spec) {
  if (n.firstFrame && n.lastFrame) {
    return [
      { url: n.firstFrame, role: "first_frame" },
      { url: n.lastFrame, role: "last_frame" },
    ];
  }
  if (n.firstFrame) return [{ url: n.firstFrame, role: "first_frame" }];
  return n.images.map((item) => Object.assign({}, item, { role: "reference_image" }));
}

/** 把对外展示名换成上游真实模型名。
 *  优先用渠道 model_mapping 解析出的上游名（ctx.upstreamModel，管理员可改，无需动插件），
 *  没配映射时回落到内置表；seedance 族等未登记的模型原样透传。 */
function upstreamModelOf(ctx, model) {
  const mapped = trimmed(ctx && ctx.upstreamModel);
  if (mapped && mapped !== model) return mapped;
  return UPSTREAM_MODEL[model] || model;
}

export function buildSubmitRequest(ctx) {
  const n = normalizeIncoming(ctx.requestBody || {});
  const spec = specOf(n.model);
  const duration = clampSeconds(n.seconds, spec);

  if (requiresReferenceVideo(n.model) && !n.videos.length) {
    throw new Error(n.model + " 是视频参考档，必须提供参考视频（reference_videos）");
  }
  if (!n.prompt) {
    // 对口型档允许省略提示词，其余族必填。
    if (!n.model.toLowerCase().includes("对口型")) throw new Error("field prompt is required");
  }

  const body = { model: upstreamModelOf(ctx, n.model), prompt: n.prompt, duration };

  // 文档：resolution 与 size 二选一。只给 size 时按像素反推档位与画幅，避免丢档。
  const resolution = n.resolution || resolutionFromSize(n.size);
  const ratio = n.ratio || ratioFromSize(n.size);
  const aspectRatio = aspectRatioFor(ratio, spec);
  if (aspectRatio) body.aspect_ratio = aspectRatio;
  if (spec.supportsResolution && resolution) body.resolution = resolution;

  const referenceImages = referenceImagesFor(n, spec);
  if (referenceImages.length) body.reference_images = referenceImages;

  // 文档：mode=ref2v 会把 first_frame/last_frame 角色改回 reference_image，
  // 所以只要有首帧就必须显式 fl2v；只传一张首帧的图生视频同样走 fl2v。
  if (spec.supportsMode) {
    if (n.firstFrame) body.mode = "fl2v";
    else if (referenceImages.length || n.videos.length) body.mode = "ref2v";
    else body.mode = "t2v";
  }

  if (spec.supportsReferenceVideos && n.videos.length) {
    body.reference_videos = n.videos.map((item) => Object.assign({}, item, { role: "reference_video" }));
  }
  if (n.audios.length) body.reference_audios = n.audios.map((item) => Object.assign({}, item));
  if (spec.supportsGenerateAudio && n.generateAudio !== undefined) body.generate_audio = n.generateAudio;
  if (spec.supportsNegativePrompt && n.negativePrompt) body.negative_prompt = n.negativePrompt;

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
  // 上游拒绝时带出状态码即可：原文里可能含上游品牌、内部任务 id 与错误码，
  // 回给客户端等于暴露上游来源（宿主另在服务端日志里记完整原文）。
  if (status < 200 || status > 299) {
    throw new Error("上游拒绝了本次任务提交（HTTP " + status + "）");
  }
  if (!object(body)) throw new Error("upstream submit response must be an object");
  // 提交响应也可能是 {code:"success", data:{...}} 包络，和查询一样要拆。
  const payload = object(body.data) && (body.data.id !== undefined || body.data.task_id !== undefined) ? body.data : body;
  const taskId = payload.id || payload.task_id;
  if (!trimmed(taskId)) throw new Error("task id is empty in upstream submit response");
  return { taskId, taskData: body };
}

export function extractUsage(ctx) {
  const n = normalizeIncoming(ctx.requestBody || {});
  const spec = specOf(n.model);
  // 按次计费的模型必须返回空对象：newapi 会把 extractUsage 返回的数值字段当成乘数
  // （types/price_data.go 的 OtherRatioMultiplier 是所有乘数的乘积），
  // 返回 seconds 会让「单价 × 时长」。按秒计费的族这里返回时长才是对的。
  if (PER_CALL_MODELS.indexOf(n.model) >= 0) return {};
  // 上游对视频参考档按（参考视频时长 + 生成时长）计费，这里合成一个秒数返回。
  // 必须合成：分成 seconds 和 reference_seconds 两个字段会被宿主连乘，金额直接错掉。
  return { seconds: clampSeconds(n.seconds, spec) + n.referenceSeconds };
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

/** 查询响应有两种信封：{code:"success", data:{...}} 与扁平 {id, status, ...}。 */
function unwrapTask(body) {
  if (!object(body)) return null;
  const data = body.data;
  if (object(data) && (data.status !== undefined || data.id !== undefined || data.task_id !== undefined)) return data;
  return body;
}

function videoURLOf(body) {
  if (!object(body)) return "";
  const metadata = object(body.metadata) ? body.metadata : {};
  for (const value of [body.video_url, body.url, metadata.url, metadata.video_url]) {
    if (trimmed(value)) return trimmed(value);
  }
  return "";
}

export function parseTaskResult(_ctx, body) {
  const task = unwrapTask(body);
  if (!object(task)) return { status: "UNKNOWN", reason: "upstream task response must be an object" };
  const statuses = {
    queued: "QUEUED",
    pending: "QUEUED",
    not_start: "QUEUED",
    in_progress: "IN_PROGRESS",
    processing: "IN_PROGRESS",
    running: "IN_PROGRESS",
    completed: "SUCCESS",
    success: "SUCCESS",
    succeeded: "SUCCESS",
    failed: "FAILURE",
    failure: "FAILURE",
    cancelled: "FAILURE",
    canceled: "FAILURE",
  };
  const mapped = statuses[String(task.status || "").toLowerCase()];
  if (!mapped) return { status: "UNKNOWN", reason: "unrecognized upstream status: " + String(task.status || "") };
  const result = { status: mapped };
  const rawProgress = task.progress;
  if (rawProgress !== undefined && rawProgress !== null && trimmed(rawProgress) !== "") {
    const progress = typeof rawProgress === "number" ? rawProgress : Number(String(rawProgress).replace("%", ""));
    if (Number.isFinite(progress) && progress >= 0 && progress <= 100) result.progress = progress + "%";
  }
  if (mapped === "SUCCESS") {
    const url = videoURLOf(task);
    if (url) result.url = url;
  }
  if (mapped === "FAILURE") {
    const error = object(task.error) ? task.error : {};
    // 失败原因会落库并在用户任务日志里展示，这里就脱敏，别等渲染时再处理。
    result.reason = publicFailureMessage(
      trimmed(error.message) || trimmed(task.message) || trimmed(task.reason),
    );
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
      const statuses = {
        NOT_START: "queued",
        SUBMITTED: "queued",
        QUEUED: "queued",
        IN_PROGRESS: "in_progress",
        SUCCESS: "completed",
        FAILURE: "failed",
      };
      const data = object(task.data) ? task.data : {};
      const payload = object(data.data) ? data.data : data;
      const output = {
        id: task.task_id,
        object: "video",
        model: (task.properties || {}).origin_model_name || "",
        status: statuses[task.status] || "unknown",
        progress: Number(String(task.progress || "0").replace("%", "")),
        created_at: Number(task.created_at || 0),
      };
      // 只回白名单字段。上游原始响应里有内部任务号、渠道字段和品牌名，
      // 整体透出等于把来源交给客户端，所以这里逐项挑，不做整体透传。
      for (const field of ["seconds", "duration", "size", "resolution", "aspect_ratio"]) {
        if (payload[field] !== undefined && payload[field] !== null) output[field] = payload[field];
      }
      for (const field of ["generate_audio", "enable_audio"]) {
        if (typeof payload[field] === "boolean") output[field] = payload[field];
      }
      const completedAt = Number(task.finished_at || task.updated_at || 0);
      if (completedAt > 0) output.completed_at = completedAt;
      if (task.status === "FAILURE") {
        output.error = { code: "video_generation_failed", message: publicFailureMessage(task.fail_reason) };
      }
      return output;
    },
  },
};
