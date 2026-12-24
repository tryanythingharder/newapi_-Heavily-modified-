// 单独用 bun run 执行，避免替换模块影响其他测试。
import assert from "node:assert/strict";
// @ts-ignore Bun test runtime
import { mock } from "bun:test";
import { act, render } from "@testing-library/react";
import { Window } from "happy-dom";
import { useUserStore, GATEWAY_SESSION_MARKER } from "@/stores/use-user-store";
import { localForageStorage } from "@/lib/localforage-storage";
import axios from "axios";

const dom = new Window();
Object.assign(globalThis, { window: dom, document: dom.document });
const requests: string[] = [];
const assets: unknown[] = [];
let bound = 0;
axios.defaults.adapter = async (config) => {
    requests.push(config.url!);
    const data = config.url!.endsWith("user-config") ? { syncCapabilities: { userData: true } } : [];
    return { data: { code: 0, data, msg: "ok" }, status: 200, statusText: "", headers: {}, config };
};
localForageStorage.getItem = async () => null;
mock.module("next/navigation", () => ({ usePathname: () => "/studio", useRouter: () => ({}) }));
mock.module("@/components/layout/app-top-nav", () => ({ AppTopNav: () => null }));
mock.module("@/components/canvas-onboarding", () => ({ CanvasOnboarding: () => null }));
mock.module("@/components/studio-tasks-tray", () => ({ StudioTasksTray: () => null }));
mock.module("@/app/(user)/studio/shell", () => ({ StudioShell: () => null }));
mock.module("@/stores/studio-tasks", () => ({ bindStudioTasks: () => { bound++; return () => { bound--; }; } }));
mock.module("@/stores/use-asset-store", () => ({
    rehydrateAssetStore: async () => {},
    useAssetStore: { getState: () => ({ hydrateAccountAssets: async (...args: unknown[]) => { assets.push(args); } }) },
}));
const { default: UserLayout } = await import("../../layout");
const view = render(<UserLayout>已就绪</UserLayout>);
assert.equal(bound, 0);
assert.equal(requests.length, 0);
await act(async () => { useUserStore.getState().setGatewaySession("owner"); });
await view.findByText("已就绪");
assert.deepEqual(requests, ["/api/v1/user-config"]);
assert.deepEqual(assets, [[GATEWAY_SESSION_MARKER, true]]);
assert.equal(bound, 1);
view.unmount();
assert.equal(bound, 0);
dom.close();
