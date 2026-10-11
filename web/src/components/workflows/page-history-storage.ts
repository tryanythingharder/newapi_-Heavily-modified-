import type localforage from "localforage";
import { useCallback, useEffect, useRef, useState } from "react";
import { captureAccountSession, isAccountSessionCurrent, type AccountSession } from "@/stores/use-user-store";
import { accountScopedKey, accountStorageKeyName, storageKeyBelongsToAccount } from "@/lib/account-scoped-storage";

type HistoryDriver = Pick<typeof localforage, "getItem" | "setItem" | "removeItem" | "keys">;

/** A page owns a fixed account namespace for its entire lifetime, including queued writes. */
export function createPageHistoryStorage(driver: HistoryDriver, accountKey: string, isCurrent: () => boolean) {
    const storageKey = (key: string) => accountScopedKey(key, accountKey);
    return {
        async getItem<T>(key: string): Promise<T | null> {
            if (!isCurrent()) return null;
            const value = await driver.getItem<T>(storageKey(key));
            return isCurrent() ? value : null;
        },
        async setItem<T>(key: string, value: T): Promise<T> {
            if (isCurrent()) await driver.setItem(storageKey(key), value);
            return value;
        },
        async removeItem(key: string): Promise<void> {
            if (isCurrent()) await driver.removeItem(storageKey(key));
        },
        async keys(): Promise<string[]> {
            if (!isCurrent()) return [];
            const keys = await driver.keys();
            return isCurrent() ? keys.filter((key) => storageKeyBelongsToAccount(key, accountKey)).map((key) => accountStorageKeyName(key, accountKey)!).filter((key) => key !== null) : [];
        },
        async iterate<T, R>(iterator: (value: T, key: string, index: number) => R | void): Promise<R | undefined> {
            const keys = await this.keys();
            for (let index = 0; index < keys.length; index += 1) {
                const value = await this.getItem<T>(keys[index]);
                if (!isCurrent()) return;
                if (value === null) continue;
                const result = iterator(value, keys[index], index + 1);
                if (result !== undefined) return result;
            }
        },
    };
}

export type PageHistoryStorage = ReturnType<typeof createPageHistoryStorage>;

/**
 * 页面级账户作用域。使用方都渲染在身份就绪之后，因此挂载时应能取到快照；万一没取到
 * （身份仍未确认），退化为一个不匹配任何账号的空作用域：所有读写都被 active() 拦下，
 * 绝不落到未分配的全局资料上。
 */
const UNSCOPED_SESSION: AccountSession = { accountKey: "", identityRevision: -1 };

export function usePageHistoryScope() {
    const [session] = useState<AccountSession>(() => captureAccountSession() ?? UNSCOPED_SESSION);
    const mounted = useRef(true);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);
    const active = useCallback(() => mounted.current && isAccountSessionCurrent(session), [session]);
    return { session, active };
}
