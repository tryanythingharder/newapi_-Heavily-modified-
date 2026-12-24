"use client";

import { useEffect, useRef, useState } from "react";
import { FileArchive, Import } from "lucide-react";

import { captureAccountSession, isAccountSessionCurrent, useUserStore, type AccountSession } from "@/stores/use-user-store";
import { LegacyImportError, readLegacyArchive, type LegacyItem } from "./legacy-archive";
import { btn, cn, Modal } from "./ui";

type LegacyImportProps = { onImport: (items: LegacyItem[]) => Promise<void> };

export function LegacyImport({ onImport }: LegacyImportProps) {
    const [session, setSession] = useState<AccountSession | null>(null);
    const signedIn = useUserStore((state) => state.hasAccountSession());
    const current = useUserStore((state) => state.isAccountSessionCurrent(session));

    return (
        <>
            <button type="button" className={btn.outline} disabled={!signedIn} title={signedIn ? undefined : "请登录后导入"} onClick={() => setSession(captureAccountSession())}>
                <Import className="size-3.5" />导入旧图像工场
            </button>
            {session && signedIn && current && <LegacyDialog session={session} onImport={onImport} close={() => setSession(null)} />}
        </>
    );
}

function LegacyDialog({ session, onImport, close }: LegacyImportProps & { session: AccountSession; close: () => void }) {
    const account = useUserStore((state) => state.gatewayUserId || state.user?.username);
    const input = useRef<HTMLInputElement>(null);
    const mounted = useRef(true);
    const [files, setFiles] = useState<File[]>([]);
    const [progress, setProgress] = useState("");
    const [error, setError] = useState("");
    const [result, setResult] = useState("");
    const busy = Boolean(progress);

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    async function start() {
        if (busy || !files.length || !isAccountSessionCurrent(session)) return;
        setError("");
        let saving = false;
        try {
            const { items, missing, duplicates } = await readLegacyArchive(files, (text) => {
                if (!mounted.current || !isAccountSessionCurrent(session)) throw new LegacyImportError("账号已切换，导入已停止。");
                setProgress(text);
            });
            if (!mounted.current || !isAccountSessionCurrent(session)) return;
            saving = true;
            setProgress("正在保存到作品库…");
            await onImport(items);
            if (!mounted.current || !isAccountSessionCurrent(session)) return;
            setResult([`已处理 ${items.length} 张作品，作品库会自动去重。`, missing && `已跳过 ${missing} 张原图缺失或无效的作品。`, duplicates && `已忽略 ${duplicates} 条重复记录。`].filter(Boolean).join(""));
        } catch (cause) {
            if (!mounted.current || !isAccountSessionCurrent(session)) return;
            setError(saving ? "保存失败，请检查可用存储空间后重试。" : cause instanceof LegacyImportError ? cause.message : "无法读取备份，请检查 ZIP 是否完整后重试。");
        } finally {
            if (mounted.current) setProgress("");
        }
    }

    const footer = result
        ? <button type="button" className={btn.primary} onClick={close}>完成</button>
        : <>
            <button type="button" className={btn.ghost} disabled={busy} onClick={close}>取消</button>
            <button type="button" className={btn.primary} disabled={!files.length || busy} onClick={() => void start()}>{busy ? "处理中…" : "确认导入"}</button>
        </>;

    return (
        <Modal open title="导入旧图像工场" onClose={close} busy={busy} footer={footer}>
            {result ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-700 dark:text-emerald-300">{result}</div>
            ) : (
                <div className="flex flex-col gap-3">
                    <p>请在旧图像工场的「设置 → 数据管理」中取消勾选「包含配置」，仅勾选「包含任务和图片」，再点击「导出所选数据」。如有分卷，请一次选中全部 ZIP。</p>
                    <p className="text-muted-foreground">只导入生成的原图及其提示词、模型、时间和收藏。多处收藏时保留第一个有效收藏夹。旧数据和备份文件将保持不变。</p>
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-amber-700 dark:text-amber-300">将导入当前账号{account ? `（${account}）` : ""}。备份无法验证归属，请只选择自己的文件。</div>
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            ref={input}
                            type="file"
                            multiple
                            className="sr-only"
                            aria-label="选择 ZIP 备份文件"
                            accept=".zip,application/zip"
                            onChange={(event) => {
                                setFiles(Array.from(event.target.files ?? []));
                                event.target.value = "";
                                setError("");
                            }}
                        />
                        <button type="button" className={btn.outline} disabled={busy} onClick={() => input.current?.click()}><FileArchive className="size-3.5" />
                            选择 ZIP 备份
                        </button>
                        <span className="break-all text-xs text-muted-foreground">
                            {files.length === 1 ? files[0].name : `已选择 ${files.length} 个文件`}
                        </span>
                    </div>
                    {progress && <p role="status" className="text-xs text-muted-foreground">{progress}</p>}
                    {error && <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-red-600 dark:text-red-300">{error}</div>}
                </div>
            )}
        </Modal>
    );
}
