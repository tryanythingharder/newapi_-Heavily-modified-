"use client";

import localforage from "localforage";
import { nanoid } from "nanoid";
import { create } from "zustand";

import { accountScopedKey, assertAccountSession, requireAccountSession } from "@/lib/account-scoped-storage";
import { AGENT_SKILL_CONTENT_MAX_LENGTH, deleteUserAgentSkill, fetchSystemAgentSkills, fetchUserAgentSkills, saveUserAgentSkill, type AgentSkill } from "@/services/api/agent-skills";
import { deleteStoredImages } from "@/services/image-storage";
import { useUserStore, type AccountSession } from "@/stores/use-user-store";

type AgentSkillStore = {
    systemSkills: AgentSkill[];
    userSkills: AgentSkill[];
    isLoading: boolean;
    loadSkills: () => Promise<void>;
    importSkill: (file: File) => Promise<AgentSkill>;
    updateSkill: (id: string, patch: Pick<AgentSkill, "name" | "description" | "coverUrl" | "coverStorageKey" | "content">) => Promise<AgentSkill>;
    deleteSkill: (id: string) => Promise<void>;
};

const localSkillStore = localforage.createInstance({ name: "infinite-canvas", storeName: "agent_skills" });
const localSkillKey = "items";
let loadedSkillsSession: AccountSession | null = null;
let skillsLoad: { session: AccountSession; promise: Promise<void> } | null = null;
let skillWrites = Promise.resolve();

export function invalidateAgentSkillCache() {
    loadedSkillsSession = null;
}

export function resetAgentSkillStore() {
    invalidateAgentSkillCache();
    useAgentSkillStore.setState({ systemSkills: [], userSkills: [], isLoading: false });
}

function persistSkills(skills: AgentSkill[], session: AccountSession) {
    const key = accountScopedKey(localSkillKey, session.accountKey);
    const next = skillWrites.then(async () => {
        if (!useUserStore.getState().isAccountSessionCurrent(session)) return;
        await localSkillStore.setItem(key, skills);
    });
    skillWrites = next.catch(() => undefined);
    return next;
}

export const useAgentSkillStore = create<AgentSkillStore>((set, get) => ({
    systemSkills: [],
    userSkills: [],
    isLoading: false,
    loadSkills: async () => {
        const session = useUserStore.getState().captureAccountSession();
        if (!session || useUserStore.getState().isAccountSessionCurrent(loadedSkillsSession)) return;
        if (skillsLoad && useUserStore.getState().isAccountSessionCurrent(skillsLoad.session)) return skillsLoad.promise;
        const token = useUserStore.getState().token;
        set({ isLoading: true });
        const promise = (async () => {
            try {
                const cached = await loadLocalAgentSkills(session);
                assertAccountSession(session);
                if (!get().userSkills.length) set({ userSkills: cached });
                const [systemSkills, userSkills] = await Promise.all([fetchSystemAgentSkills(), token ? fetchUserAgentSkills(token) : Promise.resolve(cached)]);
                assertAccountSession(session);
                set({ systemSkills, userSkills });
                await persistSkills(userSkills, session);
                assertAccountSession(session);
                loadedSkillsSession = session;
            } finally {
                if (useUserStore.getState().isAccountSessionCurrent(session)) set({ isLoading: false });
                if (skillsLoad?.session === session) skillsLoad = null;
            }
        })();
        skillsLoad = { session, promise };
        return promise;
    },
    importSkill: async (file) => {
        const session = requireAccountSession();
        const token = useUserStore.getState().token;
        const content = (await file.text()).trim();
        assertAccountSession(session);
        if (!content) throw new Error("Skill 内容不能为空");
        if (Array.from(content).length > AGENT_SKILL_CONTENT_MAX_LENGTH) throw new Error("Skill 内容不能超过 20000 字");
        const name = file.name.replace(/\.(?:md|markdown|txt)$/i, "").trim() || "未命名 Skill";
        const now = new Date().toISOString();
        const skill = token
            ? await saveUserAgentSkill(token, { name, content })
            : { id: `local-skill-${nanoid()}`, ownerUserId: "", source: "user" as const, name, description: "", coverUrl: "", coverStorageKey: "", content, enabled: true, sort: 0, createdAt: now, updatedAt: now };
        assertAccountSession(session);
        const userSkills = [skill, ...get().userSkills.filter((item) => item.id !== skill.id)];
        set({ userSkills });
        await persistSkills(userSkills, session);
        assertAccountSession(session);
        return skill;
    },
    updateSkill: async (id, patch) => {
        const session = requireAccountSession();
        const token = useUserStore.getState().token;
        const existing = get().userSkills.find((item) => item.id === id);
        if (!existing) throw new Error("Skill 不存在");
        const name = patch.name.trim();
        const content = patch.content.trim();
        if (!name) throw new Error("请输入 Skill 名称");
        if (!content) throw new Error("请输入 Skill 内容");
        if (Array.from(content).length > AGENT_SKILL_CONTENT_MAX_LENGTH) throw new Error("Skill 内容不能超过 20000 字");
        const next = { ...existing, ...patch, name, description: patch.description.trim(), coverUrl: patch.coverUrl.trim(), coverStorageKey: patch.coverStorageKey.trim(), content };
        const skill = token ? await saveUserAgentSkill(token, next) : { ...next, updatedAt: new Date().toISOString() };
        assertAccountSession(session);
        const userSkills = get().userSkills.map((item) => item.id === id ? skill : item);
        set({ userSkills });
        await persistSkills(userSkills, session);
        assertAccountSession(session);
        if (existing.coverStorageKey && existing.coverStorageKey !== skill.coverStorageKey) await deleteStoredImages([existing.coverStorageKey]).catch(() => undefined);
        return skill;
    },
    deleteSkill: async (id) => {
        const session = requireAccountSession();
        const token = useUserStore.getState().token;
        const coverStorageKey = get().userSkills.find((item) => item.id === id)?.coverStorageKey;
        if (token) await deleteUserAgentSkill(token, id);
        assertAccountSession(session);
        const userSkills = get().userSkills.filter((item) => item.id !== id);
        set({ userSkills });
        await persistSkills(userSkills, session);
        assertAccountSession(session);
        if (coverStorageKey) await deleteStoredImages([coverStorageKey]).catch(() => undefined);
    },
}));

useUserStore.subscribe((state, previous) => {
    if (state.identityRevision !== previous.identityRevision) resetAgentSkillStore();
});

export async function loadLocalAgentSkills(session = requireAccountSession()) {
    const key = accountScopedKey(localSkillKey, session.accountKey);
    const items = await localSkillStore.getItem<AgentSkill[]>(key);
    assertAccountSession(session);
    return Array.isArray(items) ? items : [];
}
