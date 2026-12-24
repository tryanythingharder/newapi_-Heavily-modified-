/*
 * Canvas Studio Next — prototype tests rebuilt for infinite-canvas, 2026-12-16.
 * Covers template graph coordinates/edges, mini-board cover bounds, legacy adapter,
 * JSON import/export normalization and prototype Agent replies (no DOM required).
 */

// @ts-ignore Bun supplies its test API at runtime.
import { describe, expect, test } from "bun:test";

import { buildAgentReply } from "../agent";
import { formatRelativeTime, sanitizeFileName, truncateText } from "../format";
import { adaptLegacyProject } from "../legacy";
import { buildMiniBoard, MINI_BOARD_HEIGHT, MINI_BOARD_WIDTH, miniBoardPath } from "../mini-board";
import { parseStudioImport, serializeStudioProject } from "../project-io";
import { STUDIO_TEMPLATES, buildComposerGraph, buildTemplateGraph, deriveProjectTitle } from "../templates";
import type { StudioProject } from "../types";

describe("starter templates", () => {
    test("three named templates exist with brand-board, product-storyboard, narrative-ad", () => {
        expect(STUDIO_TEMPLATES.map((item) => item.id)).toEqual(["brand-board", "product-storyboard", "narrative-ad"]);
        expect(STUDIO_TEMPLATES.map((item) => item.name)).toEqual(["品牌视觉板", "商品分镜", "叙事广告"]);
    });

    test("template graphs have expected node/edge counts and valid references", () => {
        const expectations = [
            { id: "brand-board" as const, nodes: 6, edges: 7 },
            { id: "product-storyboard" as const, nodes: 6, edges: 8 },
            { id: "narrative-ad" as const, nodes: 5, edges: 6 },
        ];
        for (const expected of expectations) {
            const graph = buildTemplateGraph(expected.id);
            expect(graph.nodes.length).toBe(expected.nodes);
            expect(graph.edges.length).toBe(expected.edges);
            const ids = new Set(graph.nodes.map((node) => node.id));
            expect(ids.size).toBe(graph.nodes.length);
            for (const edge of graph.edges) {
                expect(ids.has(edge.source)).toBe(true);
                expect(ids.has(edge.target)).toBe(true);
                expect(edge.source).not.toBe(edge.target);
            }
            for (const selected of graph.selectedIds) expect(ids.has(selected)).toBe(true);
            for (const node of graph.nodes) {
                expect(node.width).toBeGreaterThanOrEqual(160);
                expect(node.height).toBeGreaterThanOrEqual(100);
                if (node.kind === "text") {
                    expect(typeof node.text).toBe("string");
                    expect((node.text ?? "").length).toBeGreaterThan(10);
                } else {
                    expect(node.thumb).toBeTruthy();
                    expect(node.status).not.toBe("generating");
                }
            }
        }
    });

    test("composer graph adds a brief, image, video and uploaded references", () => {
        const base = buildComposerGraph({ prompt: "清晨薄雾里的茶山", mode: "agent" });
        expect(base.nodes.map((node) => node.kind)).toEqual(["text", "image", "video"]);
        expect(base.edges.length).toBe(3);
        expect(base.selectedIds).toEqual([base.nodes[0].id]);
        expect(base.nodes[0].text).toContain("清晨薄雾里的茶山");

        const withRefs = buildComposerGraph({
            prompt: "",
            mode: "image",
            attachments: [
                { id: "a1", name: "packshot.png", dataUrl: "data:image/png;base64,AAAA" },
                { id: "a2", name: "mood.jpg" },
            ],
        });
        expect(withRefs.nodes.length).toBe(5);
        const upload = withRefs.nodes[3];
        expect(upload.mediaUrl).toBe("data:image/png;base64,AAAA");
        expect(upload.status).toBe("done");
        expect(withRefs.nodes[4].status).toBe("idle");
        expect(withRefs.edges.length).toBe(3 + 4);
        const ids = new Set(withRefs.nodes.map((node) => node.id));
        for (const edge of withRefs.edges) expect(ids.has(edge.source) && ids.has(edge.target)).toBe(true);
    });

    test("derived project titles collapse whitespace and clamp length", () => {
        expect(deriveProjectTitle("  清晨   薄雾里的茶山  ", "fallback")).toBe("清晨 薄雾里的茶山");
        expect(deriveProjectTitle("把灵感铺陈成一张无限画布并让画面与镜头自然生长", "fallback")).toBe("把灵感铺陈成一张无限画布并让画面与镜…");
        expect(deriveProjectTitle("   ", "未命名画布 1")).toBe("未命名画布 1");
    });
});

describe("mini board cover layout", () => {
    test("empty graph reports empty layout", () => {
        const layout = buildMiniBoard([], []);
        expect(layout.empty).toBe(true);
        expect(layout.nodes.length).toBe(0);
    });

    test("projects all template nodes inside the view box and keeps valid edges", () => {
        for (const template of STUDIO_TEMPLATES) {
            const graph = buildTemplateGraph(template.id);
            const layout = buildMiniBoard(graph.nodes, graph.edges);
            expect(layout.empty).toBe(false);
            expect(layout.nodes.length).toBe(graph.nodes.length);
            expect(layout.edges.length).toBe(graph.edges.length);
            for (const node of layout.nodes) {
                expect(node.x).toBeGreaterThanOrEqual(0);
                expect(node.y).toBeGreaterThanOrEqual(0);
                expect(node.x + node.width).toBeLessThanOrEqual(MINI_BOARD_WIDTH + 0.01);
                expect(node.y + node.height).toBeLessThanOrEqual(MINI_BOARD_HEIGHT + 0.01);
            }
            for (const edge of layout.edges) {
                expect(Number.isFinite(edge.x1) && Number.isFinite(edge.y2)).toBe(true);
                expect(miniBoardPath(edge).startsWith("M ")).toBe(true);
            }
        }
    });

    test("drops edges whose endpoints are missing", () => {
        const graph = buildTemplateGraph("brand-board");
        const layout = buildMiniBoard(graph.nodes, [...graph.edges, { id: "dangling", source: "missing", target: graph.nodes[0].id }]);
        expect(layout.edges.length).toBe(graph.edges.length);
    });
});

describe("legacy adaptation and JSON import", () => {
    test("adapts legacy canvas nodes/connections into studio-next nodes", () => {
        const adapted = adaptLegacyProject({
            id: "legacy-1",
            title: "旧版画布",
            updatedAt: "2026-12-14T10:00:00.000Z",
            nodes: [
                { id: "n1", type: "text", title: "脚本", position: { x: 10, y: 20 }, width: 300, height: 200, metadata: { content: "镜头一：晨雾" } },
                { id: "n2", type: "image", title: "参考图", position: { x: 400, y: 20 }, width: 280, height: 300, metadata: { status: "loading", content: "data:image/png;base64,AAAA" } },
                { id: "g1", type: "group", title: "分组", position: { x: 0, y: 0 }, width: 800, height: 500 },
                { id: "n3", type: "video", title: "镜头", position: { x: 800, y: 40 }, width: 340, height: 220, metadata: { status: "idle" } },
            ],
            connections: [
                { id: "c1", fromNodeId: "n1", toNodeId: "n3", role: "prompt" },
                { id: "c2", fromNodeId: "n2", toNodeId: "g1" },
                { id: "c3", fromNodeId: "n2", toNodeId: "n3", role: "reference" },
                { id: "c4", fromNodeId: "n2", toNodeId: "n3", role: "reference" },
            ],
        });
        expect(adapted).not.toBeNull();
        expect(adapted!.id).toBe("legacy-1");
        expect(adapted!.templateId).toBe("legacy");
        expect(adapted!.nodes.map((node) => node.kind)).toEqual(["text", "image", "video"]);
        const [textNode, imageNode, videoNode] = adapted!.nodes;
        expect(textNode.text).toBe("镜头一：晨雾");
        expect(imageNode.status).toBe("generating");
        expect(imageNode.mediaUrl).toBe("data:image/png;base64,AAAA");
        expect(videoNode.status).toBe("idle");
        expect(adapted!.edges.length).toBe(2);
        const roles = adapted!.edges.map((edge) => edge.role);
        expect(roles).toContain("prompt");
        expect(roles).toContain("reference");
        for (const edge of adapted!.edges) {
            const ids = new Set(adapted!.nodes.map((node) => node.id));
            expect(ids.has(edge.source) && ids.has(edge.target)).toBe(true);
        }
    });

    test("studio-next export round-trips with a fresh project id", () => {
        const graph = buildTemplateGraph("narrative-ad");
        const project: StudioProject = {
            id: "project-source",
            title: "夜行 · 叙事广告",
            createdAt: "2026-12-15T00:00:00.000Z",
            updatedAt: "2026-12-15T01:00:00.000Z",
            nodes: graph.nodes,
            edges: graph.edges,
            templateId: "narrative-ad",
            origin: "studio-next",
            backgroundMode: "dots",
            showEdges: true,
            minimapOpen: true,
            selectedIds: graph.selectedIds,
            chat: [{ id: "m1", role: "assistant", text: "你好", createdAt: "2026-12-15T00:00:00.000Z" }],
        };
        const json = serializeStudioProject(project, Date.UTC(2026, 11, 16));
        const parsed = parseStudioImport(JSON.parse(json), Date.UTC(2026, 11, 16));
        expect(parsed.ok).toBe(true);
        if (!parsed.ok) return;
        expect(parsed.project.id).not.toBe("project-source");
        expect(parsed.project.title).toBe("夜行 · 叙事广告");
        expect(parsed.project.nodes.length).toBe(5);
        expect(parsed.project.edges.length).toBe(6);
        expect(parsed.project.backgroundMode).toBe("dots");
    });

    test("legacy JSON project imports as an adapted copy and invalid payloads are rejected", () => {
        const parsed = parseStudioImport({
            title: "旧备份",
            nodes: [{ id: "a", type: "text", title: "便签", position: { x: 0, y: 0 }, width: 300, height: 200, metadata: { content: "内容" } }],
            connections: [],
        });
        expect(parsed.ok).toBe(true);
        if (parsed.ok) {
            expect(parsed.project.title).toBe("旧备份");
            expect(parsed.project.nodes.length).toBe(1);
            expect(parsed.project.templateId).toBe("imported");
        }
        expect(parseStudioImport({ hello: "world" }).ok).toBe(false);
        expect(parseStudioImport(null).ok).toBe(false);
    });

    test("normalization clamps malformed nodes and drops dangling edges", () => {
        const parsed = parseStudioImport(
            {
                title: "导入",
                nodes: [
                    { id: "a", kind: "image", title: "图", x: 10, y: 20, width: 99999, height: -5, status: "weird", thumb: "dune" },
                    { id: "a", kind: "text", title: "重复 id", x: 0, y: 0 },
                    { id: "b", kind: "unknown" },
                ],
                edges: [
                    { id: "e1", source: "a", target: "missing" },
                ],
                backgroundMode: "weird",
            },
            Date.UTC(2026, 11, 16),
        );
        expect(parsed.ok).toBe(true);
        if (!parsed.ok) return;
        expect(parsed.project.nodes.length).toBe(2);
        expect(new Set(parsed.project.nodes.map((node) => node.id)).size).toBe(2);
        expect(parsed.project.nodes[0].width).toBeLessThanOrEqual(720);
        expect(parsed.project.nodes[0].height).toBeGreaterThanOrEqual(100);
        expect(parsed.project.nodes[0].status).toBe("idle");
        expect(parsed.project.edges.length).toBe(0);
        expect(parsed.project.backgroundMode).toBe("dots");
    });
});

describe("agent replies and formatting helpers", () => {
    test("storyboard reply references the current canvas counts", () => {
        const graph = buildTemplateGraph("brand-board");
        const reply = buildAgentReply("帮我把这些拆成分镜", { title: "测试画布", nodes: graph.nodes, edges: graph.edges });
        expect(reply).toContain("分镜");
        expect(reply).toContain("6 张卡片");
        expect(reply).toContain("7 条连线");
        expect(reply).toContain("品牌命题");
        expect(buildAgentReply("润色提示词", { title: "t", nodes: graph.nodes, edges: graph.edges })).toContain("主视觉");
    });

    test("relative time and file name helpers", () => {
        const now = Date.UTC(2026, 11, 16, 12, 0, 0);
        expect(formatRelativeTime(new Date(now - 30 * 1000).toISOString(), now)).toBe("刚刚");
        expect(formatRelativeTime(new Date(now - 12 * 60 * 1000).toISOString(), now)).toBe("12 分钟前");
        expect(formatRelativeTime(new Date(now - 3 * 3600 * 1000).toISOString(), now)).toBe("3 小时前");
        expect(formatRelativeTime(new Date(now - 2 * 86400 * 1000).toISOString(), now)).toBe("2 天前");
        expect(sanitizeFileName("a/b:c*?")).toBe("a_b_c__");
        expect(truncateText("一二三四五六", 4)).toBe("一二三…");
    });
});
