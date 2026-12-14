import type localforage from "localforage";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useUserStore, type AccountSession } from "@/stores/use-user-store";
import { accountScopedKey, accountStorageKeyName } from "@/lib/account-scoped-storage";

type HistoryDriver = Pick<typeof localforage, "getItem" | "setItem" | "removeItem" | "keys">;

/** A page owns a fixed account namespace for its entire lifetime, including queued writes. */
export function createPageHistoryStorage(driver: HistoryDriver, accountKey: string, isCurrent: () => boolean) {
    // 账号键为空时一律视为不可用：既不读别人的资料，也不写到未分配的全局键上。
    const usable = () => Boolean(accountKey) && isCurrent();
    const storageKey = (key: string) => accountScopedKey(key, accountKey);
    return {
        async getItem<T>(key: string): Promise<T | null> {
            if (!usable()) return null;
            const value = await driver.getItem<T>(storageKey(key));
            return usable() ? value : null;
        },
        async setItem<T>(key: string, value: T): Promise<T> {
            if (usable()) await driver.setItem(storageKey(key), value);
            return value;
        },
        async removeItem(key: string): Promise<void> {
            if (usable()) await driver.removeItem(storageKey(key));
        },
        async keys(): Promise<string[]> {
            if (!usable()) return [];
            const keys = await driver.keys();
            return usable() ? keys.map((key) => accountStorageKeyName(key, accountKey)).filter((key): key is string => key !== null) : [];
        },
        async iterate<T, R>(iterator: (value: T, key: string, index: number) => R | void): Promise<R | undefined> {
            const keys = await this.keys();
            for (let index = 0; index < keys.length; index += 1) {
                const value = await this.getItem<T>(keys[index]);
                if (!usable()) return;
                if (value === null) continue;
                const result = iterator(value, keys[index], index + 1);
                if (result !== undefined) return result;
            }
        },
    };
}

export type PageHistoryStorage = ReturnType<typeof createPageHistoryStorage>;

/** 同账号续期保留会话，退出或换号后即使切回原账号也不能复用旧的异步操作。 */
export function usePageHistoryScope() {
    const accountKey = useUserStore((state) => state.accountSessionKey());
    const identityRevision = useUserStore((state) => state.identityRevision);
    const isReady = useUserStore((state) => state.isReady);
    const mounted = useRef(true);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);
    const session = useMemo<AccountSession>(() => ({ accountKey, identityRevision }), [accountKey, identityRevision]);
    const active = useCallback(
        () => mounted.current && isReady && Boolean(accountKey) && useUserStore.getState().isAccountSessionCurrent(session),
        [accountKey, isReady, session],
    );
    return { session, active };
}
