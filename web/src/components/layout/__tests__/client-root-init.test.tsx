import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { Window } from "happy-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { cleanup, render } from "@testing-library/react";
import { useConfigStore } from "@/stores/use-config-store";
import { ClientRootInit, isCanvasConsoleEmbed, isCanvasHostMessage, requestCanvasHostNavigation } from "../client-root-init";

const origin = "http://localhost";
const originalConfig = useConfigStore.getState();
const previous = { window: globalThis.window, document: globalThis.document };
let child: Window;
let messages: unknown[][];
const host = { location: new URL(origin), postMessage: (...args: unknown[]) => messages.push(args) };

beforeEach(() => {
    messages = [];
    child = new Window({ url: origin + "/canvas/studio?mode=image#composer" });
    host.location = new URL("/infinite-canvas", origin);
    Object.defineProperty(child, "parent", { configurable: true, value: host });
    Object.assign(globalThis, { window: child, document: child.document });
    useConfigStore.setState({ gateway: null, refreshGateway: async () => {}, loadPublicSettings: async () => {} });
});

afterEach(() => {
    cleanup();
    useConfigStore.setState(originalConfig);
    Object.assign(globalThis, previous);
    child.close();
});

test("Next 同一路径仅改变查询参数时同步完整路径和锚点", () => {
    const client = new QueryClient();
    const view = () => (
        <QueryClientProvider client={client}>
            <PathnameContext.Provider value="/studio">
                <SearchParamsContext.Provider value={new URLSearchParams(child.location.search)}>
                    <ClientRootInit>{null}</ClientRootInit>
                </SearchParamsContext.Provider>
            </PathnameContext.Provider>
        </QueryClientProvider>
    );
    const ui = render(view());
    assert.deepEqual(messages.at(-1), [{ type: "canvas:navigate", path: "/canvas/studio?mode=image#composer" }, origin]);
    child.history.replaceState(null, "", "?mode=video&view=recent#composer");
    ui.rerender(view());
    assert.deepEqual(messages.at(-1), [{ type: "canvas:navigate", path: "/canvas/studio?mode=video&view=recent#composer" }, origin]);
    child.history.replaceState(null, "", "#result");
    child.dispatchEvent(new child.Event("hashchange"));
    assert.deepEqual(messages.at(-1), [{ type: "canvas:navigate", path: "/canvas/studio?mode=video&view=recent#result" }, origin]);
});

test("仅同源控制台父页面采用紧凑布局", () => {
    assert.equal(isCanvasConsoleEmbed(), false);
    host.location = new URL("/playground-canvas/?canvasPath=/canvas/studio", origin);
    assert.equal(isCanvasConsoleEmbed(), true);
    host.location = new URL("https://example.org/playground-canvas");
    assert.equal(isCanvasConsoleEmbed(), false);
    Object.defineProperty(child, "parent", { value: { get location() { throw new Error("Cross origin"); } } });
    assert.equal(isCanvasConsoleEmbed(), false);
});

test("只接受同源父窗口通知且导航只发给当前源", () => {
    assert.equal(isCanvasHostMessage({ origin, source: window.parent }), true);
    assert.equal(isCanvasHostMessage({ origin, source: window }), false);
    assert.equal(isCanvasHostMessage({ origin: "https://example.org", source: window.parent }), false);
    for (const target of ["return", "usage", "tasks"] as const) {
        requestCanvasHostNavigation(target);
        assert.deepEqual(messages.at(-1), [{ type: "canvas:host-navigate", target }, origin]);
    }
    Object.defineProperty(child, "parent", { value: child });
    requestCanvasHostNavigation("return");
    assert.equal(messages.length, 3);
    assert.equal(isCanvasHostMessage({ origin, source: window }), false);
});
