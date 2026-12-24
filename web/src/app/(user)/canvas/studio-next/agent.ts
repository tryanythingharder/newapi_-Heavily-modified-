/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Derived from videvo-canvas-source Canvas Studio (Copyright (C) 2023-2026 QuantumNous,
 * AGPL-3.0-or-later; see project NOTICE). Original implementation; no paid API calls.
 */
import type { StudioProject } from "./types";

/**
 * Deterministic prototype reply for the Director Agent drawer.
 * Never calls a real model; the reply references real canvas state so the
 * interaction remains meaningful while demonstrating the drawer.
 */
export function buildAgentReply(userText: string, project: Pick<StudioProject, "nodes" | "edges" | "title">): string {
    const text = userText.trim();
    const nodes = project.nodes;
    const counts = {
        text: nodes.filter((node) => node.kind === "text").length,
        image: nodes.filter((node) => node.kind === "image").length,
        video: nodes.filter((node) => node.kind === "video").length,
    };
    const summary = `当前画布共 ${nodes.length} 张卡片（文本 ${counts.text} / 图片 ${counts.image} / 视频 ${counts.video}）、${project.edges.length} 条连线。`;

    if (/分镜|storyboard|镜头|拆解/.test(text)) {
        const textNode = [...nodes].reverse().find((node) => node.kind === "text" && node.text);
        const brief = textNode?.text ? `我已读取「${textNode.title}」的内容。` : "建议先添加一张文本卡片写下脚本。";
        return `${brief}\n\n原型分镜建议：\n1. 开场镜头 · 建立场景与氛围\n2. 主体特写 · 突出产品与材质\n3. 使用场景 · 让人物或环境参与\n4. 收束镜头 · 留白并定格品牌\n\n${summary} 你可以继续用底部提示词条模拟生成，或从模板重新开始。`;
    }
    if (/润色|优化|提示词|prompt/i.test(text)) {
        const target = [...nodes].reverse().find((node) => node.kind !== "text" && node.prompt);
        if (target) {
            return `我找到「${target.title}」的提示词，建议补充镜头语言与光线：\n\n${target.prompt}，电影级构图，浅景深，柔和体积光，细腻材质，高细节。\n\n原型演示不会自动改写卡片，你可以在底部提示词条里直接编辑并模拟生成。`;
        }
        return "目前没有带提示词的图片或视频卡片。先添加一张图片卡片，或在底部提示词条输入描述，我可以按「主体 + 环境 + 光线 + 镜头」的结构帮你扩写。";
    }
    if (/参考|补图|风格|reference/i.test(text)) {
        return `建议以「主视觉」为基准补两张参考：一张定色彩（低饱和、暖金点缀），一张定材质（粗陶、亚麻、纸张肌理）。在左侧工具条添加图片卡片，再从右侧「资产」抽屉插入素材即可。${summary}`;
    }
    if (/导出|保存|备份/.test(text)) {
        return "点击左上角项目名打开菜单，选择「导出 JSON」即可把当前画布保存为 .canvas.json 文件；所有改动也会自动保存在本机浏览器（localStorage）。";
    }
    if (/你好|hi|hello|在吗/i.test(text)) {
        return `你好，我在。${summary} 你可以让我拆解分镜、润色提示词，或生成下一镜。`;
    }
    return `收到：「${text.slice(0, 40)}」。\n\n这是原型 Agent 的演示回复：真实接入后我会调用画布工具创建、连线并整理卡片。${summary} 你也可以直接选中卡片，用底部提示词条模拟生成。`;
}
