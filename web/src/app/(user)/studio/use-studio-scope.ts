import { useMemo } from "react";
import { studioNamespace } from "@/stores/studio-ledger";
import { useUserStore } from "@/stores/use-user-store";

// 草稿、批次和任务统一使用工作室命名空间，作品沿用执行器的历史记录作用域。
export function useStudioScope() {
    const ready = useUserStore((s) => s.isReady);
    const revision = useUserStore((s) => s.identityRevision);
    const userId = useUserStore((s) => s.user?.id);
    return useMemo(() => {
        const user = useUserStore.getState();
        const current = user.captureAccountSession();
        if (!ready || !current || (user.runtimeMode === "standalone" && user.token && !userId)) return null;
        const namespace = studioNamespace();
        const session = { accountKey: current.accountKey || namespace, namespace, revision };
        // 不在首次 effect 中依赖父组件 mounted ref：React StrictMode 会先运行子 effect 再重跑父 effect。
        const active = () => useUserStore.getState().isAccountSessionCurrent(current);
        return { session, active };
    }, [ready, revision, userId]);
}
export type Scope = NonNullable<ReturnType<typeof useStudioScope>>;
