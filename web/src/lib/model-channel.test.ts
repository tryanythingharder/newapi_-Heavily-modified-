import assert from "node:assert/strict";
import test from "node:test";
import { directAIProviderForProtocol, modelChannelDefaultBaseUrls, modelChannelProtocolOptions } from "./model-channel";

test("channel dropdown only offers generic protocols", () => {
    assert.deepEqual(modelChannelProtocolOptions, [
        { label: "OpenAI", value: "openai" },
        { label: "Gemini", value: "gemini" },
        { label: "Grok2API", value: "grok2api" },
        { label: "ComfyUI", value: "comfyui" },
    ]);
});

test("built-in protocols retain all existing default URLs", () => {
    assert.deepEqual(modelChannelDefaultBaseUrls, {
        openai: "https://relaycat.best",
        gemini: "https://generativelanguage.googleapis.com",
        grok2api: "",
        comfyui: "",
        minimax: "",
        apimart: "",
        runninghub: "",
        autodl: "",
        ark: "",
        kie: "",
        mimo: "",
        "88api": "",
        tokendance: "",
    });
});

test("public parameter translation eligibility keeps exact protocol matching", () => {
    assert.equal(directAIProviderForProtocol("kie"), "kie");
    assert.equal(directAIProviderForProtocol("apimart"), "apimart");
    assert.equal(directAIProviderForProtocol("autodl"), "autodl");
    assert.equal(directAIProviderForProtocol("ark"), "ark");
    assert.equal(directAIProviderForProtocol("tokendance"), "tokendance");
    for (const protocol of ["openai", "gemini", "grok2api", "minimax", "mimo", "88api", "KIE", " kie ", "APIMart", "ARK", " ark ", "", "unknown"]) {
        assert.equal(directAIProviderForProtocol(protocol), null, protocol);
    }
});
