import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import axios from "axios";

import { localForageStorage } from "@/lib/localforage-storage";
import { GATEWAY_SESSION_MARKER, useUserStore } from "@/stores/use-user-store";
import { rehydrateCanvasStore, resetCanvasStore, useCanvasStore } from "./use-canvas-store";

const store = useCanvasStore.getState;
const adapter = axios.defaults.adapter;
const storage = { ...localForageStorage };
const user = useUserStore.getState();
const disk = new Map<string, string>();
const key = "infinite-canvas:canvas_store:gateway:owner";
const legacy = { id: "old", title: "原稿", nodes: [], revision: 7, dirty: true, custom: { note: "保留" } };
const original = JSON.stringify({ state: { projects: [legacy] }, version: 0 });
const requests: string[] = [];
const writes: string[] = [];

beforeEach(() => {
    disk.clear();
    disk.set(key, original);
    requests.length = writes.length = 0;
    localForageStorage.getItem = async (name) => disk.get(name) ?? null;
    localForageStorage.setItem = async (name, value) => { writes.push(name); disk.set(name, value); };
    localForageStorage.removeItem = async (name) => { writes.push(name); disk.delete(name); };
    axios.defaults.adapter = async (config) => {
        requests.push(config.url!);
        const data = config.url!.endsWith("user-config") ? { syncCapabilities: { userData: true } } : [];
        return { data: { code: 0, data, msg: "ok" }, status: 200, statusText: "", headers: {}, config };
    };
    user.setGatewaySession("owner");
});

afterEach(() => {
    resetCanvasStore();
    useUserStore.setState(user);
    axios.defaults.adapter = adapter;
    Object.assign(localForageStorage, storage);
});

test("已登录时仅加载本账号原有草稿，不请求云端、不改写或自动迁移旧数据", async () => {
    await Promise.all([rehydrateCanvasStore(), rehydrateCanvasStore()]);
    assert.deepEqual(requests, []);
    assert.equal(store().hydrated, true);
    assert.deepEqual(store().projects, [legacy]);
    assert.deepEqual(writes, []);
    assert.equal(disk.get(key), original);
});

test("空账号不接收其他账号或未分配的草稿，换回原账号仍可读取", async () => {
    disk.set("infinite-canvas:canvas_store", original);
    user.setGatewaySession("other");
    await rehydrateCanvasStore();
    assert.deepEqual(store().projects, []);
    user.setGatewaySession("owner");
    await rehydrateCanvasStore();
    assert.deepEqual(store().projects, [legacy]);
    assert.deepEqual(requests, []);
    assert.deepEqual(writes, []);
});

test("独立模式按原键读取匿名和登录草稿，不在两者之间迁移", async () => {
    const base = "infinite-canvas:canvas_store";
    const loggedIn = { ...legacy, title: "登录前已存的账号草稿" };
    disk.set(base, original);
    disk.set(base + ":account:local%2Fsession", JSON.stringify({ state: { projects: [loggedIn] }, version: 0 }));
    useUserStore.setState({ runtimeMode: "standalone", gatewayUserId: "", token: "", identityRevision: user.identityRevision + 2 });
    await rehydrateCanvasStore();
    assert.deepEqual(store().projects, [legacy]);
    useUserStore.setState({ token: "local/session", identityRevision: user.identityRevision + 3 });
    await rehydrateCanvasStore();
    assert.deepEqual(store().projects, [loggedIn]);
    assert.deepEqual(requests, []);
    assert.deepEqual(writes, []);
});

test("旧迁移与冲突操作均不能触发远程同步或替换草稿", async () => {
    await rehydrateCanvasStore();
    requests.length = 0;
    await store().syncWithRemote(GATEWAY_SESSION_MARKER, true);
    for (const action of ["reload", "copy", "retry"] as const) {
        await assert.rejects(store().resolveProjectConflict(legacy.id, action), /仅保存在本机/);
    }
    assert.deepEqual(requests, []);
    assert.deepEqual(store().projects, [legacy]);
    assert.deepEqual(writes, []);
});

test("新建、导入、改名、立即保存和删除均只落盘到当前账号", async () => {
    await rehydrateCanvasStore();
    requests.length = 0;
    const id = store().createProject();
    const copy = store().importProject({ title: "导入" });
    store().renameProject(id, "本机画布");
    await store().updateProject(id, { showImageInfo: true }, { immediate: true });
    const saved = JSON.parse(disk.get(key)!).state.projects;
    assert.equal(saved[1].title, "本机画布");
    assert.equal(saved[1].showImageInfo, true);
    assert.deepEqual(saved[2], legacy);
    assert.equal(await store().deleteProjects([copy, legacy.id]), true);
    await new Promise((resolve) => setTimeout(resolve, 450));
    assert.deepEqual(JSON.parse(disk.get(key)!).state.projects, [saved[1]]);
    assert.deepEqual(writes, [key, key]);
    assert.deepEqual(requests, []);
});

test("换号时取消旧账号排队写入，保留原记录且不串号", async () => {
    await rehydrateCanvasStore();
    store().renameProject(legacy.id, "排队中的改动");
    user.setGatewaySession("other");
    await rehydrateCanvasStore();
    await new Promise((resolve) => setTimeout(resolve, 450));
    assert.deepEqual(store().projects, []);
    assert.equal(disk.get(key), original);
    assert.deepEqual(writes, []);
    assert.deepEqual(requests, []);
});
