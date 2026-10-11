import { useUserStore, type AccountSession } from "@/stores/use-user-store";

/** 排队前传入捕获的 accountKey；身份待定时绝不回退到未分配的旧全局资料。 */
export function accountScopedKey(name: string, accountKey = useUserStore.getState().accountSessionKey()) {
    if (accountKey) return `${name}:${accountKey.startsWith("gateway:") ? accountKey : `account:${encodeURIComponent(accountKey)}`}`;
    if (useUserStore.getState().runtimeMode === "standalone") return name;
    throw new Error("账号身份尚未确认");
}

export function requireAccountSession(): AccountSession {
    const session = useUserStore.getState().captureAccountSession();
    if (!session) throw new Error("账号身份尚未确认");
    return session;
}

export function assertAccountSession(session: AccountSession | null): asserts session is AccountSession {
    if (!useUserStore.getState().isAccountSessionCurrent(session)) throw new Error("登录状态已变化，请重试");
}

/** 扫描本地库时只识别当前账号的物理键；不把未分配的全局资料导入账号。 */
export function accountStorageKeyName(key: string, accountKey: string): string | null {
    if (!accountKey) return key.includes(":gateway:") || key.includes(":account:") ? null : key;
    const suffix = accountScopedKey("", accountKey);
    return key.endsWith(suffix) ? key.slice(0, -suffix.length) : null;
}

export function storageKeyBelongsToAccount(key: string, accountKey: string): boolean {
    return accountStorageKeyName(key, accountKey) !== null;
}
