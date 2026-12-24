import assert from "node:assert/strict";
import { test } from "node:test";
import { studioCapabilities } from "./capabilities";

test("gpt-image-2.6-sunburst 支持工作室画幅、14 张参考图和文档列出的画质", () => {
    const caps = studioCapabilities("image", "gpt-image-2.6-sunburst");
    assert.equal(caps.maxRefs, 14);
    assert.ok(caps.sizes.includes("2:3"));
    assert.ok(caps.sizes.includes("1024x1536"));
    assert.deepEqual(caps.qualities, ["auto", "low", "medium", "high", "xhigh", "max"]);
});
