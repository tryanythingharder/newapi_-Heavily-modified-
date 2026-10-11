const WIDE_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"];
const GOOGLE_RATIOS = ["16:9", "9:16"];
const GROK_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3"];
const RESOLUTION_EDGE = { 360: "360p", 480: "480p", 720: "720p", 768: "768p", 1080: "1080p", 1440: "2k", 2160: "4k" };
const RESOLUTION_RANK = { "360p": 1, "480p": 2, "720p": 3, "768p": 3.5, "1080p": 4, "2k": 5, "4k": 6 };
const MODELS = {
  "gemini-omni-flash": {
    family: "omni",
    seconds: 3,
    min: 3,
    max: 10,
    resolutions: ["720p"],
    resolution: "720p",
    ratios: GOOGLE_RATIOS,
    ratio: "16:9",
    images: 10,
    videos: 1,
    audios: 0,
    audioField: true,
  },
  "gemini-omni-flash-1.1": {
    family: "omni",
    seconds: 3,
    min: 3,
    max: 10,
    resolutions: ["720p", "1080p", "4k"],
    resolution: "720p",
    ratios: GOOGLE_RATIOS,
    ratio: "16:9",
    images: 10,
    videos: 3,
    audios: 0,
    audioField: true,
  },
  "grok-imagine-video": {
    family: "grok",
    seconds: 8,
    min: 1,
    max: 15,
    resolutions: ["480p", "720p"],
    resolution: "720p",
    ratios: GROK_RATIOS,
    ratio: "16:9",
    images: 1,
    videos: 0,
    audios: 0,
  },
  "grok-imagine-video-1.5": {
    family: "grok",
    seconds: 8,
    min: 1,
    max: 15,
    resolutions: ["480p", "720p", "1080p"],
    resolution: "720p",
    ratios: GROK_RATIOS,
    ratio: "16:9",
    images: 1,
    videos: 0,
    audios: 0,
  },
  "kling-3.0-turbo": {
    family: "kling",
    seconds: 5,
    min: 4,
    max: 15,
    resolutions: ["720p", "1080p", "2k", "4k"],
    resolution: "720p",
    ratios: ["16:9", "9:16", "1:1"],
    ratio: "16:9",
    images: 30,
    videos: 10,
    audios: 0,
    audioSwitch: true,
    prompt: true,
  },
  minimax_h3: {
    family: "minimax",
    seconds: 5,
    min: 4,
    max: 15,
    resolutions: ["480p", "768p", "1080p", "2k", "4k"],
    resolution: "480p",
    ratios: GROK_RATIOS.concat("21:9"),
    ratio: "16:9",
    images: 9,
    videos: 3,
    audios: 3,
    total: 12,
  },
  "minimax-h3-768p": {
    family: "minimax-fixed",
    seconds: 4,
    min: 4,
    max: 15,
    resolutions: ["768p"],
    resolution: "768p",
    ratios: ["16:9", "9:16", "1:1"],
    ratio: "16:9",
    images: 1,
    videos: 0,
    audios: 0,
  },
  "SD2.0": {
    family: "sd",
    seconds: 5,
    min: 4,
    max: 15,
    resolutions: ["480p", "720p", "1080p", "4k"],
    resolution: "480p",
    ratios: WIDE_RATIOS,
    ratio: "1:1",
    images: 9,
    videos: 3,
    audios: 3,
    total: 12,
  },
  "SD2.5": {
    family: "sd",
    seconds: 5,
    min: 4,
    max: 30,
    resolutions: ["480p", "720p", "1080p"],
    resolution: "480p",
    ratios: WIDE_RATIOS,
    images: 30,
    videos: 10,
    audios: 10,
    audioSwitch: true,
    prompt: true,
  },
  "seedance-2.0-fast官方版": {
    family: "seedance",
    seconds: 4,
    min: 4,
    max: 15,
    resolutions: ["720p"],
    resolution: "720p",
    ratios: WIDE_RATIOS,
    ratio: "16:9",
    images: 9,
    videos: 3,
    audios: 3,
    prompt: true,
  },
  "seedance-2.0-mini官方版": {
    family: "seedance",
    seconds: 5,
    min: 4,
    max: 15,
    resolutions: ["480p", "720p"],
    resolution: "480p",
    ratios: WIDE_RATIOS,
    ratio: "16:9",
    images: 9,
    videos: 3,
    audios: 3,
    prompt: true,
    noFrames: true,
  },
  "seedance-2.0官方版": {
    family: "seedance",
    seconds: 4,
    min: 4,
    max: 15,
    resolutions: ["720p"],
    resolution: "720p",
    ratios: WIDE_RATIOS,
    ratio: "16:9",
    images: 9,
    videos: 3,
    audios: 3,
    prompt: true,
  },
  "seedance-2.5官方版": {
    family: "seedance",
    seconds: 4,
    min: 4,
    max: 30,
    resolutions: ["720p"],
    resolution: "720p",
    ratios: WIDE_RATIOS,
    ratio: "16:9",
    images: 30,
    videos: 10,
    audios: 10,
    prompt: true,
  },
  "veo-3.1": {
    family: "veo",
    seconds: 8,
    min: 4,
    max: 8,
    durations: [4, 6, 8],
    resolutions: ["720p", "1080p", "4k"],
    resolution: "720p",
    ratios: GOOGLE_RATIOS,
    ratio: "16:9",
    images: 3,
    videos: 0,
    audios: 0,
    audioField: true,
    audioSwitch: true,
  },
  "veo-3.1-fast": {
    family: "veo",
    seconds: 8,
    min: 4,
    max: 8,
    durations: [4, 6, 8],
    resolutions: ["720p", "1080p", "4k"],
    resolution: "720p",
    ratios: GOOGLE_RATIOS,
    ratio: "16:9",
    images: 3,
    videos: 0,
    audios: 0,
    audioField: true,
    audioSwitch: true,
  },
  "wan3.0-video": {
    family: "wan",
    seconds: 5,
    min: 2,
    max: 30,
    resolutions: ["480p", "720p", "1080p"],
    resolution: "1080p",
    ratios: ["adaptive"].concat(WIDE_RATIOS),
    ratio: "adaptive",
    images: 10,
    videos: 0,
    audios: 5,
    mediaArray: true,
  },
  "wan3.0-video-prime": {
    family: "wan",
    seconds: 5,
    min: 2,
    max: 30,
    resolutions: ["480p", "720p", "1080p"],
    resolution: "1080p",
    ratios: ["adaptive"].concat(WIDE_RATIOS),
    ratio: "adaptive",
    images: 10,
    videos: 0,
    audios: 5,
    mediaArray: true,
  },
};
const SECONDS_FIELD = { type: "number", unit: "second", description: { en: "Video generation unit price", zh: "视频生成单价" } };
const RESOLUTION_DESCRIPTION = { en: "Output video resolution", zh: "输出视频分辨率" };
const AUDIO_FIELD = { type: "boolean", description: { en: "Whether audio is generated (Veo)", zh: "是否生成音频（Veo）" } };

function usageProfile(model) {
  const spec = MODELS[model];
  const field = spec.family === "minimax-fixed" ? "output_resolution" : "resolution";
  const values = spec.family === "wan" ? spec.resolutions.map((value) => value.toUpperCase()) : spec.resolutions;
  const schema = { seconds: SECONDS_FIELD };
  schema[field] = { enum: values, description: RESOLUTION_DESCRIPTION };
  if (spec.audioField) schema.generate_audio = AUDIO_FIELD;
  return { models: [model], schema };
}

export const meta = {
  apiVersion: 1,
  key: "88api-video",
  name: "88API Video",
  icon: "text:88",
  version: "1.3.0",
  author: { name: "ZCode (AI-assisted)" },
  website: "https://88api.ai/zh/docs/api/video/video-api-standard/",
  baseUrl: "https://api.88api.ai",
  description: {
    en: "88API fixed-duration video tasks; no automatic duration, video edits/extensions, or Wan video references",
    zh: "88API 固定时长视频任务；不支持自动时长、视频编辑/延长及万相参考视频",
  },
  models: [
    "gemini-omni-flash",
    "gemini-omni-flash-1.1",
    "grok-imagine-video",
    "grok-imagine-video-1.5",
    "kling-3.0-turbo",
    "minimax_h3",
    "minimax-h3-768p",
    "SD2.0",
    "SD2.5",
    "seedance-2.0-fast官方版",
    "seedance-2.0-mini官方版",
    "seedance-2.0官方版",
    "seedance-2.5官方版",
    "veo-3.1",
    "veo-3.1-fast",
    "wan3.0-video",
    "wan3.0-video-prime",
  ],
  fetchMode: "per_task",
  // Both the provider and a New API gateway expose this host-owned protocol.
  upstreams: ["vendor", "new_api"],
  protocols: ["openai_video"],
  usageSchema: { seconds: SECONDS_FIELD },
  usageProfiles: Object.keys(MODELS).map(usageProfile),
};

function object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function modelIdentity(ctx) {
  const name = ctx.upstreamModel || ctx.model;
  if (typeof name !== "string") throw new Error("model is required");
  const model = Object.keys(MODELS).find((candidate) => candidate.toLowerCase() === name.toLowerCase());
  if (!model) throw new Error("model is not supported by the 88API Video plugin");
  return model;
}

// Reads the first defined alias across the request and its metadata, and
// rejects two aliases that disagree. Unknown fields are ignored: the canvas and
// other New API clients send their own extras, and nothing outside this list is
// ever forwarded upstream.
function readAlias(sources, names) {
  let found;
  let foundName = "";
  for (const source of sources) {
    if (!object(source)) continue;
    for (const name of names) {
      const value = source[name];
      if (value === undefined || value === null || value === "") continue;
      if (found !== undefined) {
        if (found !== value) throw new Error("conflicting " + foundName + "/" + name + " values");
        continue;
      }
      found = value;
      foundName = name;
    }
  }
  return found;
}

function asInteger(value, label) {
  if (value === undefined) return undefined;
  const number = typeof value === "string" && /^-?\d+$/.test(value.trim()) ? Number(value.trim()) : value;
  if (typeof number !== "number" || !Number.isFinite(number) || !Number.isSafeInteger(number)) throw new Error(label + " must be a finite integer");
  return number;
}

function asBoolean(value, label) {
  if (value === undefined) return undefined;
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new Error(label + " must be a boolean");
}

function asText(value, label) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !value.trim()) throw new Error(label + " must be a non-empty string");
  return value.trim();
}

// New API clients send resolution as "480p", "1080P", "4K", or a legacy
// low/medium/high/auto quality word.
function normalizeResolutionText(value) {
  const text = String(value).trim().toLowerCase();
  if (text === "low") return "480p";
  if (["medium", "high", "auto", "hd"].includes(text)) return "720p";
  if (/^\d+$/.test(text)) return text + "p";
  return text;
}

function isMediaReference(value, allowImageData) {
  if (/^https:\/\/[^/?#@\s\\]+(?:[/?#][^\s\\]*)?$/.test(value)) return true;
  if (!allowImageData) return false;
  return /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value) || /^[A-Za-z0-9+/]{32,}={0,2}$/.test(value);
}

// A media entry is normally a URL string; some clients wrap it in an object.
function mediaItem(value) {
  if (typeof value === "string") return value;
  if (object(value)) {
    if (typeof value.url === "string") return value.url;
    if (object(value.image_url) && typeof value.image_url.url === "string") return value.image_url.url;
    if (object(value.video_url) && typeof value.video_url.url === "string") return value.video_url.url;
    if (object(value.audio_url) && typeof value.audio_url.url === "string") return value.audio_url.url;
  }
  return undefined;
}

function collectMedia(value, label, allowImageData) {
  if (value === undefined || value === null || value === "") return [];
  const values = Array.isArray(value) ? value : [value];
  const result = [];
  for (const entry of values) {
    // Host file placeholders ({__fileRef, encoding, ...}) are opaque; they are
    // counted as one media item each and passed through untouched.
    if (object(entry) && typeof entry.__fileRef === "string" && entry.__fileRef) {
      if (!result.some((item) => object(item) && item.__fileRef === entry.__fileRef)) result.push(entry);
      continue;
    }
    const item = mediaItem(entry);
    if (item === undefined || !item || item !== item.trim()) throw new Error(label + " must contain non-empty media references");
    if (!isMediaReference(item, allowImageData)) throw new Error(label + " requires a public HTTPS URL" + (allowImageData ? " or supported image data" : ""));
    if (!result.includes(item)) result.push(item);
  }
  return result;
}

// Snaps a requested aspect ratio to the nearest ratio the model documents, so a
// pixel size such as 864x496 still resolves to 16:9 instead of failing.
function nearestRatio(value, ratios) {
  if (!(value > 0) || !Number.isFinite(value)) return undefined;
  let best;
  let bestDiff = Infinity;
  for (const candidate of ratios) {
    if (candidate === "adaptive") continue;
    const pair = candidate.split(":");
    const diff = Math.abs(Number(pair[0]) / Number(pair[1]) - value);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = candidate;
    }
  }
  return best !== undefined && bestDiff / value <= 0.06 ? best : undefined;
}

function ratioNumber(text) {
  const match = /^(\d+):(\d+)$/.exec(String(text));
  return match ? Number(match[1]) / Number(match[2]) : undefined;
}

// A client can send a tier the model does not document (for example 360p from a
// Google client or a legacy 4k value). The nearest documented tier is used so
// the task still runs and is charged on a tier the model actually publishes.
function snapResolution(text, resolutions) {
  if (resolutions.includes(text)) return text;
  const rank = (value) => RESOLUTION_RANK[value];
  if (rank(text) === undefined) return undefined;
  let best;
  let bestDiff = Infinity;
  for (const candidate of resolutions) {
    const diff = Math.abs((rank(candidate) ?? 0) - rank(text));
    if (diff < bestDiff) {
      bestDiff = diff;
      best = candidate;
    }
  }
  return best;
}

// A New API client sends `size` as "1280x720" pixels, an "a:b" ratio, or a tier
// name such as "720p".
function sizeHints(size, spec) {
  const text = String(size).trim().toLowerCase();
  const tier = normalizeResolutionText(text);
  if (RESOLUTION_RANK[tier] !== undefined) return { resolution: snapResolution(tier, spec.resolutions) };
  const ratioMatch = /^(\d+):(\d+)$/.exec(text);
  if (ratioMatch) return { ratio: nearestRatio(ratioNumber(text), spec.ratios) };
  const dimensions = /^(\d+)x(\d+)$/.exec(text);
  if (!dimensions) return {};
  const width = Number(dimensions[1]);
  const height = Number(dimensions[2]);
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width > 8192 || height > 8192) return {};
  return {
    resolution: snapResolution(RESOLUTION_EDGE[Math.min(width, height)], spec.resolutions),
    ratio: nearestRatio(width / height, spec.ratios),
  };
}

// Multipart fields that clients may repeat once per reference.
const REPEATED_MEDIA_FIELDS = ["input_reference[]", "image[]", "images[]", "video_reference[]", "audio_reference[]"];

function fileFieldCategory(field) {
  if (["first_frame", "first_frame_url"].includes(field)) return "first";
  if (["last_frame", "last_frame_url"].includes(field)) return "last";
  if (["input_reference", "input_reference[]", "image", "image[]", "images", "images[]"].includes(field)) return "image";
  if (["video", "videos", "video_reference", "video_reference[]", "audio_reference", "audio_reference[]"].includes(field)) return "media";
  return "";
}

function normalizedRequest(ctx, input, files) {
  if (!object(input)) throw new Error("request body must be an object");
  const model = modelIdentity(ctx);
  const spec = MODELS[model];
  const google = spec.family === "veo" || spec.family === "omni";
  if (input.metadata !== undefined && !object(input.metadata)) throw new Error("metadata must be an object");
  const metadata = object(input.metadata) ? input.metadata : {};
  const sources = [input, metadata];

  let prompt = asText(input.prompt, "prompt");
  // MiniMax's native client shape carries text and media in a `content` array.
  const content = Array.isArray(input.content) ? input.content : undefined;
  const contentImages = [];
  let contentFirst = "";
  let contentLast = "";
  const contentVideos = [];
  const contentAudios = [];
  if (content) {
    const texts = [];
    for (const part of content) {
      if (!object(part)) continue;
      const role = typeof part.role === "string" ? part.role : "";
      const url = object(part.image_url)
        ? part.image_url.url
        : object(part.video_url)
          ? part.video_url.url
          : object(part.audio_url)
            ? part.audio_url.url
            : undefined;
      if (part.type === "text" && typeof part.text === "string" && part.text.trim()) texts.push(part.text.trim());
      else if (part.type === "image_url" && typeof url === "string") {
        if (role === "first_frame") contentFirst = url;
        else if (role === "last_frame") contentLast = url;
        else contentImages.push(url);
      } else if (part.type === "video_url" && typeof url === "string") contentVideos.push(url);
      else if (part.type === "audio_url" && typeof url === "string") contentAudios.push(url);
    }
    if (!prompt && texts.length) prompt = texts.join("\n");
  }

  const requestedSeconds = asInteger(readAlias(sources, ["duration", "seconds"]), "duration");
  if (requestedSeconds === -1) throw new Error("automatic duration is unavailable without documented upstream billing usage");
  // A client may send a length the model does not offer. Clamp into the model's
  // range and snap to the closest documented step so the task still runs and is
  // charged for the length actually requested upstream.
  let seconds = requestedSeconds ?? spec.seconds;
  seconds = Math.min(Math.max(seconds, spec.min), spec.max);
  if (spec.durations) {
    seconds = spec.durations.reduce((best, item) => (Math.abs(item - seconds) < Math.abs(best - seconds) ? item : best), spec.durations[0]);
  }
  const n = asInteger(readAlias(sources, ["n"]), "n");
  if (n !== undefined && n !== 1) throw new Error("n must be 1 for a video task");
  const task = asText(readAlias(sources, ["task"]), "task");
  const normalizedTask = task === undefined ? undefined : task.toLowerCase();
  if (normalizedTask !== undefined && !["text_to_video", "image_to_video", "reference_to_video"].includes(normalizedTask)) {
    throw new Error("video editing and extension are unavailable without documented upstream billing usage");
  }
  if (normalizedTask !== undefined && !google) throw new Error("task is only supported for Google video generation modes");
  const videoMode = asText(metadata.video_mode, "video_mode");
  if (videoMode !== undefined && spec.family !== "veo") throw new Error("video_mode is only supported by Veo");

  let resolution = readAlias(sources, ["resolution", "resolution_name", "vquality", "quality"]);
  if (resolution !== undefined) resolution = normalizeResolutionText(resolution);
  let ratio = readAlias(sources, ["ratio", "aspect_ratio"]);
  if (ratio !== undefined) ratio = asText(ratio, "ratio").toLowerCase();
  const size = asText(readAlias(sources, ["size"]), "size");
  if (size !== undefined) {
    const hints = sizeHints(size, spec);
    if (hints.resolution !== undefined && resolution === undefined) resolution = hints.resolution;
    if (hints.ratio !== undefined && ratio === undefined) ratio = hints.ratio;
  }
  // Kling clients send a quality preset instead of a resolution.
  if (resolution === undefined && spec.family === "kling") {
    const mode = asText(readAlias(sources, ["mode"]), "mode");
    if (mode !== undefined) resolution = { std: "720p", pro: "1080p", "4k": "4k" }[mode.toLowerCase()];
  }
  if (resolution === undefined) resolution = spec.resolution;
  resolution = snapResolution(resolution, spec.resolutions) ?? spec.resolution;
  if (ratio === undefined) ratio = spec.ratio;
  if (ratio === undefined || !spec.ratios.includes(ratio)) {
    ratio = nearestRatio(ratioNumber(ratio), spec.ratios) ?? spec.ratio ?? spec.ratios.find((candidate) => candidate !== "adaptive");
  }
  // MiniMax does not offer 3:2 or 2:3 at 768p.
  if (spec.family === "minimax" && resolution === "768p" && ["3:2", "2:3"].includes(ratio)) ratio = "16:9";
  if (videoMode !== undefined && !["frames", "reference"].includes(videoMode)) throw new Error("video_mode must be frames or reference");

  // `images`/`image` are the documented top-level field (frames for MiniMax and
  // Wan); `input_reference` is the New API client alias for a reference image.
  // New API client alias for a reference image. MiniMax and Wan read ordinary
  // references from metadata.referenceImages, every other family from `images`.
  const declaredImages = collectMedia(readAlias(sources, ["images", "image", "reference_images"]), "images", google);
  const inputReferences = collectMedia(readAlias(sources, ["input_reference", "input_reference[]"]), "input_reference", google);
  const metadataImages = collectMedia(metadata.referenceImages, "referenceImages", false);
  const usesMetadataImages = ["minimax", "minimax-fixed", "wan"].includes(spec.family);
  const images = declaredImages.slice();
  const references = [];
  if (google) {
    if (metadataImages.length) throw new Error("Google uses top-level images/video/videos, not metadata reference fields");
    images.push(...inputReferences);
  } else if (usesMetadataImages) {
    // A MiniMax native `content` array carries reference images, not frames.
    references.push(...metadataImages, ...inputReferences, ...contentImages);
  } else {
    images.push(...metadataImages, ...inputReferences, ...contentImages);
  }
  // Google reads reference videos from the top-level field; other families take
  // the same client aliases as documented reference metadata.
  const declaredVideos = collectMedia(readAlias(sources, ["videos", "video", "video_reference[]", "video_reference"]), "videos", false).concat(contentVideos);
  const referenceVideos = collectMedia(metadata.referenceVideos, "referenceVideos", false).concat(google ? [] : declaredVideos);
  const audios = collectMedia(readAlias(sources, ["audio_reference", "audio_reference[]", "audios"]), "audio_reference", false).concat(
    collectMedia(metadata.referenceAudios, "referenceAudios", false),
    contentAudios
  );
  const first = collectMedia(readAlias(sources, ["first_frame", "first_frame_url", "firstFrame"]), "first_frame", google).concat(
    contentFirst ? [contentFirst] : []
  );
  const last = collectMedia(readAlias(sources, ["last_frame", "last_frame_url", "lastFrame"]), "last_frame", google).concat(contentLast ? [contentLast] : []);
  if (first.length > 1 || last.length > 1) throw new Error("first and last frame must each be provided once");
  // A client may send frame nodes to a model that documents only reference
  // images. Those images are used as ordinary references instead of failing.
  if ((spec.noFrames || spec.family === "grok") && (first.length || last.length)) {
    const moved = first.concat(last);
    first.length = 0;
    last.length = 0;
    (usesMetadataImages ? references : images).push(...moved);
  }
  if (google && (references.length || referenceVideos.length)) throw new Error("Google uses top-level images/video/videos, not metadata reference fields");
  const videos = (google ? declaredVideos : []).concat(referenceVideos);

  // Local files arrive as opaque references; their field name carries the role.
  // Google documents data-URI images, so its local files ride inside the JSON
  // body. Every other family accepts a single multipart file, because 88API
  // reads exactly one local reference file per request.
  let fileImages = 0;
  for (const file of files || []) {
    const category = fileFieldCategory(file.field);
    if (category === "media") throw new Error("this model does not accept local video or audio files; provide public HTTPS URLs");
    if (category !== "first" && category !== "last" && category !== "image") throw new Error("unsupported file field: " + file.field);
    if (typeof file.ref !== "string" || !file.ref) throw new Error("file reference is required");
    if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size > 20 * 1024 * 1024) throw new Error("image file must contain 1 to 20 MiB");
    if (file.mimeType && !["image/png", "image/jpeg", "image/webp"].includes(file.mimeType)) throw new Error("unsupported image MIME type");
    if (spec.family === "veo" && file.mimeType === "image/webp") throw new Error("Veo supports JPEG and PNG images");
    if (google) {
      const target = category === "first" ? first : category === "last" ? last : images;
      const placeholder = { __fileRef: file.ref, encoding: "dataUrl" };
      if (file.mimeType) placeholder.mimeType = file.mimeType;
      if (!target.some((item) => object(item) && item.__fileRef === file.ref)) target.push(placeholder);
      continue;
    }
    if (category !== "image") throw new Error("this model does not accept local frame files; provide first/last frames as public HTTPS URLs");
    fileImages++;
  }
  if (fileImages > 1)
    throw new Error("88API accepts at most one local reference file per request; provide the remaining reference images as public HTTPS URLs");
  if (fileImages && (images.length || references.length)) throw new Error("image files cannot be combined with image URL fields");
  if (first.length > 1 || last.length > 1) throw new Error("first and last frame must each be provided once");

  let imageCount = images.length + references.length + fileImages;
  let firstCount = first.length;
  let lastCount = last.length;
  if (input.media !== undefined) {
    if (!spec.mediaArray || !Array.isArray(input.media)) throw new Error("media must be a Wan media array");
    if (imageCount || firstCount || lastCount || videos.length || audios.length) throw new Error("media cannot be combined with other media fields");
    for (const item of input.media) {
      if (!object(item) || Object.keys(item).some((key) => !["type", "url"].includes(key))) throw new Error("invalid Wan media entry");
      if (item.url === undefined) throw new Error("media.url is required");
      collectMedia(item.url, "media.url", false);
      if (item.type === "first_frame") firstCount++;
      else if (item.type === "last_frame") lastCount++;
      else if (item.type === "reference_image") imageCount++;
      else if (item.type === "reference_video") videos.push(item.url);
      else if (item.type === "reference_audio") audios.push(item.url);
      else throw new Error("unsupported Wan media type");
    }
  }
  // MiniMax and Wan read top-level images as frames, not ordinary references.
  if ((spec.family === "minimax" || spec.family === "wan") && images.length) {
    if (firstCount || lastCount || images.length > 2) throw new Error("use metadata.referenceImages for ordinary references instead of mixing frame fields");
    firstCount = 1;
    lastCount = images.length === 2 ? 1 : 0;
    imageCount -= images.length;
  }
  if (spec.family === "wan" && videos.length) throw new Error("Wan reference video billing requires undocumented actual input/output duration");
  if (firstCount > 1 || lastCount > 1 || (lastCount && !firstCount)) throw new Error("last frame requires exactly one first frame");
  if (spec.noFrames && (firstCount || lastCount)) throw new Error("first/last frames are not documented for this model");
  if (spec.family === "grok" && (firstCount || lastCount)) throw new Error("Grok does not support first/last frame fields");
  if (spec.family === "minimax-fixed" && (videos.length || audios.length || lastCount || imageCount + firstCount > 1)) {
    throw new Error("minimax-h3-768p advanced media requires its complete upstream contract");
  }
  const hasFrames = firstCount + lastCount > 0;
  if (hasFrames && spec.family !== "kling" && (imageCount || videos.length || audios.length))
    throw new Error("first/last frames cannot be combined with reference media");
  if (imageCount + firstCount + lastCount > spec.images || videos.length > spec.videos || audios.length > spec.audios)
    throw new Error("reference media exceeds the model limit");
  if (spec.total && imageCount + firstCount + lastCount + videos.length + audios.length > spec.total)
    throw new Error("combined reference media exceeds the model limit");
  if (spec.family === "omni" && videos.length && imageCount === 0)
    throw new Error("video-only input is unavailable without documented video edit billing usage");
  const hasMedia = imageCount + firstCount + lastCount + videos.length + audios.length > 0;
  if (!prompt && (spec.prompt || !hasMedia)) throw new Error("prompt is required for this request");

  let action = hasMedia ? "reference_to_video" : "text_to_video";
  if (hasFrames || (imageCount === 1 && !videos.length && !audios.length)) action = "image_to_video";
  if (normalizedTask === "text_to_video" && hasMedia) throw new Error("text_to_video cannot include reference media");
  if ((normalizedTask === "image_to_video" || normalizedTask === "reference_to_video") && !hasMedia) throw new Error("the selected task requires input media");
  if (spec.family === "veo") {
    const reference = normalizedTask === "reference_to_video" || videoMode === "reference" || (!hasFrames && imageCount === 3);
    if ((normalizedTask === "reference_to_video" && videoMode === "frames") || (normalizedTask === "image_to_video" && reference) || (hasFrames && reference)) {
      throw new Error("conflicting Veo frame/reference modes");
    }
    if (reference && (seconds !== 8 || imageCount === 0)) throw new Error("Veo reference generation requires images and duration 8");
    if (videoMode === "frames" && imageCount > 2) throw new Error("Veo frame generation accepts at most two images");
    if (reference) action = "reference_to_video";
    else if (hasMedia) action = "image_to_video";
  }
  if (normalizedTask !== undefined) action = normalizedTask;

  const audio = asBoolean(readAlias(sources, ["generate_audio", "generateAudio", "video_generate_audio"]), "generate_audio");
  const negative = asText(readAlias(sources, ["negative_prompt", "negativePrompt"]), "negative_prompt");
  const seed = asInteger(readAlias(sources, ["seed"]), "seed");
  // Clients such as the infinite canvas always send the audio switch and any
  // negative prompt they hold. A model whose audio is fixed, or that does not
  // document the parameter, ignores the value instead of failing the task;
  // nothing unsupported is forwarded upstream.
  const tunable = ["veo", "wan", "kling", "sd", "seedance"].includes(spec.family);
  if (tunable && spec.family === "veo" && negative !== undefined && negative.length > 2000) {
    throw new Error("negative_prompt must not exceed 2000 characters");
  }
  if (
    tunable &&
    seed !== undefined &&
    ((spec.family === "veo" && (seed < 0 || seed > 4294967295)) || (spec.family === "wan" && (seed < -1 || seed > 2147483647)))
  ) {
    throw new Error("seed is outside the model range");
  }
  const temperature = readAlias(sources, ["temperature"]);
  const topP = readAlias(sources, ["top_p"]);
  if (spec.family === "omni" && temperature !== undefined && (typeof temperature !== "number" || temperature < 0 || temperature > 2)) {
    throw new Error("temperature must be between 0 and 2");
  }
  if (spec.family === "omni" && topP !== undefined && (typeof topP !== "number" || topP < 0 || topP > 1)) throw new Error("top_p must be between 0 and 1");
  const promptExtend = asBoolean(readAlias(sources, ["prompt_extend"]), "prompt_extend");
  const watermark = asBoolean(readAlias(sources, ["watermark", "video_watermark"]), "watermark");
  const camera = readAlias(sources, ["camera_control"]);
  if (camera !== undefined && !object(camera)) throw new Error("camera_control must be an object");

  // Build the upstream body from scratch so no client-only field is forwarded.
  const body = { model: ctx.model, duration: seconds };
  if (prompt) body.prompt = prompt;
  // Host request validation compares this value with the usage enum.
  body.resolution = spec.family === "wan" ? resolution.toUpperCase() : resolution;
  body.ratio = ratio;
  if (images.length) body.images = images;
  if (google && videos.length) body.video = videos[0];
  if (normalizedTask !== undefined) body.task = normalizedTask;
  if (tunable && negative !== undefined) body.negative_prompt = negative;
  if (tunable && seed !== undefined) body.seed = seed;
  if (spec.audioSwitch && audio !== undefined) body.generate_audio = audio;
  else if (spec.audioSwitch && (spec.family === "veo" || model === "SD2.5")) body.generate_audio = true;
  if (spec.family === "omni" && temperature !== undefined) body.temperature = temperature;
  if (spec.family === "omni" && topP !== undefined) body.top_p = topP;
  if (spec.family === "wan" && promptExtend !== undefined) body.prompt_extend = promptExtend;
  if (spec.family === "wan" && watermark !== undefined) body.watermark = watermark;
  if (spec.family === "kling" && camera !== undefined) body.camera_control = camera;
  if (input.media !== undefined) body.media = input.media;
  const outgoingMetadata = {};
  // Wan documents one media array; when it is used, media entries must not be
  // repeated as metadata reference fields.
  if (input.media === undefined) {
    if (first.length) outgoingMetadata.firstFrame = first[0];
    if (last.length) outgoingMetadata.lastFrame = last[0];
    if (references.length) outgoingMetadata.referenceImages = references;
    if (videos.length && !google) outgoingMetadata.referenceVideos = videos;
    if (audios.length) outgoingMetadata.referenceAudios = audios;
  }
  if (videoMode !== undefined) outgoingMetadata.video_mode = videoMode;
  if (google && negative !== undefined) outgoingMetadata.negativePrompt = negative;
  if (Object.keys(outgoingMetadata).length) body.metadata = outgoingMetadata;
  return { model, spec, body, action, seconds, resolution: body.resolution, files: files || [] };
}

function apiRoot(ctx) {
  const base = typeof ctx.baseUrl === "string" ? ctx.baseUrl.replace(/\/+$/, "").replace(/\/v1$/, "") : "";
  if (!/^https:\/\/[^/?#@\s\\]+(?:\/[^?#\s\\]*)?$/.test(base)) throw new Error("Base URL must be absolute HTTPS without credentials, query, or fragment");
  return base;
}

function bearer(ctx) {
  if (typeof ctx.apiKey !== "string" || !ctx.apiKey || /[\r\n]/.test(ctx.apiKey)) throw new Error("a valid channel API key is required");
  return "Bearer " + ctx.apiKey;
}

function taskID(value) {
  if (typeof value !== "string" || !value || value.length > 2048 || value !== value.trim() || value === "." || value === "..") {
    throw new Error("upstream task id is invalid");
  }
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code < 32 || code === 127) throw new Error("upstream task id is invalid");
  }
  return value;
}

function videoURL(body) {
  if (!object(body)) return "";
  for (const value of [body.url, body.video_url, body.result_url]) {
    if (typeof value === "string" && /^https:\/\/[^/?#@\s\\]+(?:[/?#][^\s\\]*)?$/.test(value)) return value;
  }
  return "";
}

export function buildSubmitRequest(ctx) {
  const normalized = normalizedRequest(ctx, ctx.requestBody, ctx.files || []);
  const body = normalized.body;
  // The gateway resolves channel model_mapping into the machine identity; the
  // client-facing alias stays the billing identity and is never sent upstream.
  const upstreamModel = typeof ctx.upstreamModel === "string" && ctx.upstreamModel.trim() ? ctx.upstreamModel.trim() : body.model;
  body.model = upstreamModel;
  const headers = { Authorization: bearer(ctx), Accept: "application/json" };
  const url = apiRoot(ctx) + "/v1/videos";
  // Google files were inlined as data-URI placeholders; only other families
  // forward a single local file as multipart input_reference.
  const google = normalized.spec.family === "veo" || normalized.spec.family === "omni";
  if (normalized.files.length && !google) {
    const parts = [];
    for (const key of Object.keys(body)) {
      const value = body[key];
      parts.push({ name: key, value: object(value) ? JSON.stringify(value) : String(value) });
    }
    for (const file of normalized.files) parts.push({ name: "input_reference", fileRef: file.ref, filename: file.filename });
    return { url, method: "POST", headers, bodyType: "multipart", parts };
  }
  headers["Content-Type"] = "application/json";
  return { url, method: "POST", headers, body };
}

export function parseSubmitResponse(_ctx, response) {
  const body = response.body;
  const status = typeof response.statusCode === "number" ? response.statusCode : 0;
  if (status < 200 || status > 299) {
    // The host hands every status to this hook, so a rejection must carry its
    // reason instead of leaving the caller with a bare status code.
    const detail =
      object(body) && object(body.error) && typeof body.error.message === "string"
        ? body.error.message
        : object(body) && typeof body.message === "string"
          ? body.message
          : object(body) && typeof body.msg === "string"
            ? body.msg
            : typeof body === "string" && body.trim()
              ? body.trim()
              : "";
    throw new Error("upstream rejected the submission (" + status + ")" + (detail ? ": " + detail : ""));
  }
  if (!object(body)) throw new Error("upstream submit response must be an object");
  const result = { taskId: taskID(body.id), taskData: body };
  if (body.status === "completed" || body.status === "failed") {
    const terminal = parseTaskResult({}, body);
    if (terminal.status === "SUCCESS" || terminal.status === "FAILURE") result.immediate = terminal;
  }
  return result;
}

export function extractUsage(ctx) {
  const normalized = normalizedRequest(ctx, ctx.requestBody, ctx.files || []);
  const facts = { seconds: normalized.seconds };
  if (ctx.usagePurpose === "billing_ratios") return facts;
  facts[normalized.spec.family === "minimax-fixed" ? "output_resolution" : "resolution"] = normalized.resolution;
  if (normalized.spec.audioField) facts.generate_audio = normalized.spec.family === "veo" ? normalized.body.generate_audio : false;
  return facts;
}

export function extractUsageOnComplete(_task, _result, _body) {
  // Public task responses do not document measured billing facts. Fixed-duration
  // requests retain their frozen facts; task timestamps and MP4 length are not usage.
  return {};
}

export function buildQueryRequest(ctx) {
  return {
    url: apiRoot(ctx) + "/v1/videos/" + encodeURIComponent(taskID(ctx.taskId)),
    method: "GET",
    headers: { Authorization: bearer(ctx), Accept: "application/json" },
  };
}

export function parseTaskResult(_ctx, body) {
  if (!object(body)) return { status: "UNKNOWN", reason: "upstream task response must be an object" };
  const statuses = { queued: "QUEUED", in_progress: "IN_PROGRESS", completed: "SUCCESS", failed: "FAILURE" };
  const status = Object.prototype.hasOwnProperty.call(statuses, body.status) ? statuses[body.status] : "UNKNOWN";
  if (status === "UNKNOWN") return { status, reason: "unrecognized upstream video status" };
  if (status === "SUCCESS" && !videoURL(body)) return { status: "UNKNOWN", reason: "completed task has no usable HTTPS video URL" };
  const result = { status };
  if (typeof body.progress === "number" && Number.isFinite(body.progress) && body.progress >= 0 && body.progress <= 100) result.progress = body.progress + "%";
  if (status === "FAILURE") result.reason = object(body.error) && typeof body.error.message === "string" ? body.error.message : "video generation failed";
  return result;
}

export function listArtifacts(task) {
  return task.status === "SUCCESS" && videoURL(task.data) ? [{ key: "video", type: "video", mimeType: "video/mp4" }] : [];
}

export function buildContentRequest(ctx) {
  if (ctx.artifactKey !== "video") throw new Error("artifact_not_found");
  const url = videoURL(ctx.data);
  if (!url) throw new Error("artifact_not_found");
  if (!ctx.clientRequest || !["GET", "HEAD"].includes(ctx.clientRequest.method)) throw new Error("video content only supports GET and HEAD");
  return { url, method: ctx.clientRequest.method, credentialless: true };
}

export const protocols = {
  openai_video: {
    decodeRequest(ctx) {
      if (!ctx.body || !["json", "multipart"].includes(ctx.body.kind)) throw new Error("JSON or multipart body required");
      let req = ctx.body.value;
      const files = ctx.body.kind === "multipart" ? ctx.body.files || [] : [];
      if (ctx.body.kind === "multipart") {
        req = {};
        for (const key of Object.keys(ctx.body.fields || {})) {
          const values = ctx.body.fields[key];
          // Clients append one field per reference; repeated media fields carry
          // the whole URL list.
          if (REPEATED_MEDIA_FIELDS.includes(key)) {
            if (!Array.isArray(values) || !values.length || values.some((value) => typeof value !== "string" || !value.trim())) {
              throw new Error(key + " must contain non-empty reference values");
            }
            req[key] = values.slice();
            continue;
          }
          if (!Array.isArray(values) || values.length !== 1 || typeof values[0] !== "string") throw new Error(key + " must be provided once");
          let value = values[0];
          if (["metadata", "images", "videos", "media", "camera_control", "content"].includes(key)) {
            try {
              value = JSON.parse(value);
            } catch {
              value = undefined;
            }
            if (value === undefined) throw new Error(key + " must contain valid JSON");
          }
          req[key] = value;
        }
      }
      const normalized = normalizedRequest(ctx, req, files);
      return { kind: "submit", model: ctx.model, action: normalized.action, requestBody: normalized.body };
    },
    render(_ctx, task) {
      return object(task.data) ? task.data : {};
    },
  },
};
