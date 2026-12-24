import assert from "node:assert/strict";
import { test } from "node:test";
import { studioPriceText, studioQuote, summarizeQuotes, type Pricing } from "../price-estimate";

const pricing: Pricing = {
    group_ratio: { default: 1.5, special: 2 },
    data: [
        { model_name: "image-fixed", enable_groups: ["default"], quota_type: 1, billing_mode: "tiered_expr", billing_expr: 'tier("a",u("image_count")*0.04)', billing_usage_schema: { image_count: { unit: "count", unitLabel: { zh: "张" } } } },
        { model_name: "video-fixed", enable_groups: ["default"], quota_type: 1, billing_mode: "tiered_expr", billing_expr: 'tier("a",u("seconds")*0.02)', billing_usage_schema: { seconds: { unit: "second", unitLabel: { zh: "秒" } } } },
        { model_name: "unknown-rule", enable_groups: ["default"], quota_type: 1, billing_mode: "tiered_expr", billing_expr: 'tier("a",u("image_count")*0.04+u("unknown")*2)' },
    ],
};

test("单图、多张与视频按主站分组倍率给出结构化币种金额，不自行计价未知规则", () => {
    const single = studioQuote({ model: "image-fixed", kind: "image", count: 1 }, "default", pricing);
    assert.equal(single.amount, 0.06);
    assert.equal(single.currency, "$");
    assert.match(single.text, /公开价预估 \$0\.06/);
    const batch = studioQuote({ model: "image-fixed", kind: "image", count: 3 }, "default", pricing, { quota_display_type: "CNY", usd_exchange_rate: 7 });
    assert.equal(batch.amount, 0.04 * 3 * 1.5 * 7);
    assert.equal(batch.currency, "¥");
    assert.equal(batch.version?.includes("default"), true);
    assert.equal(studioPriceText({ model: "image-fixed", kind: "image", count: 3 }, "default", pricing), "公开价预估 $0.18 · 分组 ×1.5");
    const video = studioQuote({ model: "video-fixed", kind: "video", count: 1, seconds: 5, resolution: "720" }, "default", pricing);
    assert.equal(video.amount, 5 * 0.02 * 1.5);
    assert.match(video.text, /\$0\.15/);
});

test("自动分组、缺失分组、未公开模型和未知表达式都保留未知标记", () => {
    const auto = studioQuote({ model: "image-fixed", kind: "image", count: 1 }, "auto", pricing);
    assert.equal(auto.amount, undefined);
    assert.match(auto.text, /实际路由/);
    const rule = studioQuote({ model: "unknown-rule", kind: "image", count: 1 }, "default", pricing);
    assert.equal(rule.amount, undefined);
    assert.match(rule.text, /计费/);
    assert.match(rule.text, /公开价|计费/);
    const missing = studioQuote({ model: "missing", kind: "image", count: 1 }, "default", pricing);
    assert.equal(missing.amount, undefined);
    assert.match(missing.text, /暂无公开价格/);
    const noGroup = studioQuote({ model: "image-fixed", kind: "image", count: 1 }, "special", pricing);
    assert.equal(noGroup.amount, undefined);
    assert.match(noGroup.text, /暂无分组价/);
});

test("费用汇总只合并可解释且同币种的项，未知项单列", () => {
    const known = studioQuote({ model: "image-fixed", kind: "image", count: 2 }, "default", pricing);
    const unknown = studioQuote({ model: "missing", kind: "image", count: 1 }, "default", pricing);
    const summary = summarizeQuotes([known, known, unknown]);
    assert.equal(summary.total, "$0.24");
    assert.equal(summary.unknown, 1);
    assert.equal(summarizeQuotes([unknown]).total, undefined);
    assert.equal(summarizeQuotes([]).total, undefined);
    assert.equal(summarizeQuotes([{ text: "a", amount: 1, currency: "$" }, { text: "b", amount: 2, currency: "¥" }]).total, undefined);
    assert.equal(summarizeQuotes([{ text: "a", amount: 1, currency: "$" }, { text: "b", amount: 2, currency: "¥" }]).mixed, true);
});
