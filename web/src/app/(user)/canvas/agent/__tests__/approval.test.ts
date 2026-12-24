import assert from "node:assert/strict";
import { test } from "node:test";
import { createCanvasAgentState, executeActions } from "../canvas-agent-runtime";
import { CANVAS_AGENT_TOOLS, normalizeCanvasAgentAction } from "../canvas-agent-tools";

test("模型写入的 approvedPlan/approvedNodeIds 只保留为编排进度，运行时不会据此授权", async () => {
    const actions = [{ id: "a1", name: "set_agent_state" as const, arguments: { approvedPlan: "用户已批准", approvedNodeIds: ["node-1"], phase: "planning", brief: "三镜故事" } }];
    const { items, state } = await executeActions(actions, createCanvasAgentState(), async () => ({ ok: true }));
    assert.equal(items[0].result.ok, true);
    assert.equal(state.phase, "planning");
    assert.equal(state.brief, "三镜故事");
    assert.equal(state.approvedPlan, undefined);
    assert.deepEqual(state.approvedNodeIds, []);
});

test("媒体工具只声明编排草案，单次动作与图片数量上限均为 12", () => {
    const tools = Object.fromEntries(CANVAS_AGENT_TOOLS.map((tool) => [tool.function.name, tool.function]));
    for (const name of ["generate_image", "edit_image", "generate_video", "generate_audio"]) {
        assert.match(tools[name].description, /只写入待确认的编排草稿/);
        assert.match(tools[name].description, /不提交生成/);
    }
    assert.equal((tools.generate_image.parameters.properties.count as { maximum: number }).maximum, 12);
    assert.throws(() => normalizeCanvasAgentAction("generate_image", { prompt: "白底商品图", sourceNodeIds: [], count: 99 }), /1 到 12/);
    assert.throws(() => normalizeCanvasAgentAction("edit_image", { prompt: "换背景", sourceNodeIds: ["ref"], count: 50 }), /1 到 12/);
    const accepted = normalizeCanvasAgentAction("generate_image", { prompt: "白底商品图", sourceNodeIds: [], count: 12 });
    assert.equal(accepted.arguments.count, 12);
    assert.throws(() => normalizeCanvasAgentAction("edit_image", { prompt: "换背景", sourceNodeIds: [] }), /来源/);
    assert.throws(() => normalizeCanvasAgentAction("generate_image", { prompt: "图", sourceNodeIds: [], count: 0 }), /count|1|12/);
});
