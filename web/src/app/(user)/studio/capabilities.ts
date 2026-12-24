/** 只声明当前适配器明确实现过的选项；目录中无此模型时由费用流程再次用主站目录取交集。 */
export type StudioCapabilities = { maxRefs: number; firstFrame: boolean; lastFrame: boolean; audio: boolean; sizes: string[]; qualities: string[]; seconds: number[] };
const horizontal = ["16:9", "9:16"];
const square = [...horizontal, "1:1"];
const wide = [...square, "4:3", "3:4", "21:9"];
const hd = ["720", "1080"];
const standard = ["480", ...hd];
const range = (min: number, max: number) => Array.from({ length: max - min + 1 }, (_, i) => min + i);

export function studioCapabilities(kind: "image" | "video", model: string): StudioCapabilities {
    const key = model.trim().toLowerCase();
    const none = { maxRefs: 0, firstFrame: false, lastFrame: false, audio: false, sizes: [], qualities: [], seconds: [] };
    if (kind === "image") {
        const qualities = ["auto", "low", "medium", "high"];
        const pixels = ["1024x1024", "1536x1024", "1024x1536"];
        if (key === "gpt-image-2") return { ...none, maxRefs: 4, sizes: ["1:1", "3:2", "2:3", "4:3", "3:4", ...horizontal, "21:9", "auto", ...pixels, "2048x2048", "2048x1152", "1152x2048", "3840x2160", "2160x3840"], qualities };
        if (key === "gpt-image-2.6-sunburst") return { ...none, maxRefs: 14, sizes: ["1:1", "3:2", "2:3", "4:3", "3:4", "4:5", "5:4", ...horizontal, "2:1", "1:2", "21:9", "9:21", "auto", ...pixels], qualities: ["auto", "low", "medium", "high", "xhigh", "max"] };
        if (["gpt-image-1", "gpt-image-1-mini", "gpt-image-1.5"].includes(key)) return { ...none, maxRefs: 4, sizes: ["auto", ...pixels], qualities };
        if (["agnes-image-2.1", "agnes-image-2.5"].includes(key)) return { ...none, sizes: [...wide, "2:3", "3:2"], qualities };
        return none;
    }
    // 对齐主站 plugins/external/88api-video/plugin.js v1.3.0。尺寸为比例，分辨率单独发送。
    const video = (maxRefs: number, sizes: string[], qualities: string[], seconds: number[], firstFrame = true, lastFrame = true, audio = false) =>
        ({ maxRefs, sizes: [...sizes], qualities: [...qualities], seconds, firstFrame, lastFrame, audio });
    switch (key) {
        case "gemini-omni-flash": return video(10, horizontal, ["720"], range(3, 10));
        case "gemini-omni-flash-1.1": return video(10, horizontal, [...hd, "4k"], range(3, 10));
        case "grok-imagine-video":
        case "grok-imagine-video-1.5": return video(1, [...square, "4:3", "3:4", "3:2", "2:3"], key.endsWith("1.5") ? standard : ["480", "720"], range(1, 15), false, false);
        case "kling-3.0-turbo": return video(30, square, [...hd, "2k", "4k"], range(4, 15), true, true, true);
        case "minimax_h3": return video(9, wide, ["480", "768", "1080", "2k", "4k"], range(4, 15));
        case "minimax-h3-768p": return video(1, square, ["768"], range(4, 15), true, false);
        case "sd2.0": return video(9, wide, [...standard, "4k"], range(4, 15));
        case "sd2.5": return video(30, wide, standard, range(4, 30), true, true, true);
        case "seedance-2.0-fast官方版":
        case "seedance-2.0官方版": return video(9, wide, ["720"], range(4, 15));
        case "seedance-2.0-mini官方版": return video(9, wide, ["480", "720"], range(4, 15), false, false);
        case "seedance-2.5官方版": return video(30, wide, ["720"], range(4, 30));
        case "veo-3.1":
        case "veo-3.1-fast": return video(3, horizontal, [...hd, "4k"], [4, 6, 8], true, true, true);
        case "wan3.0-video":
        case "wan3.0-video-prime": return video(10, [...wide, "adaptive"], standard, range(2, 30));
        default: return none;
    }
}
