"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Modal, Typography } from "antd";
import { FileArchive, Import } from "lucide-react";

import { captureAccountSession, isAccountSessionCurrent, useUserStore, type AccountSession } from "@/stores/use-user-store";
import { LegacyImportError, readLegacyArchive, type LegacyItem } from "./legacy-archive";

type LegacyImportProps = { onImport: (items: LegacyItem[]) => Promise<void> };

export function LegacyImport({ onImport }: LegacyImportProps) {
    const [session, setSession] = useState<AccountSession | null>(null);
    const signedIn = useUserStore((state) => state.hasAccountSession());
    const current = useUserStore((state) => state.isAccountSessionCurrent(session));

    return (
        <>
            <Button icon={<Import size={16} />} disabled={!signedIn} title={signedIn ? undefined : "请登录后导入"} onClick={() => setSession(captureAccountSession())}>
                导入旧图像工场
            </Button>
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
        return () => {
            mounted.current = false;
        };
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

    return (
        <Modal
            open
            title="导入旧图像工场"
            okText={result ? "完成" : "确认导入"}
            okButtonProps={{ disabled: !files.length }}
            confirmLoading={busy}
            onOk={result ? close : start}
            cancelText="取消"
            cancelButtonProps={{ disabled: busy, hidden: Boolean(result) }}
            closable={!busy}
            keyboard={!busy}
            mask={{ closable: !busy }}
            onCancel={close}
        >
            {result ? (
                <Alert type="success" showIcon title={result} />
            ) : (
                <div className="flex flex-col gap-3 py-2">
                    <Typography.Text>请在旧图像工场的「设置 → 数据管理」中取消勾选「包含配置」，仅勾选「包含任务和图片」，再点击「导出所选数据」。如有分卷，请一次选中全部 ZIP。</Typography.Text>
                    <Typography.Text type="secondary">只导入生成的原图及其提示词、模型、时间和收藏。多处收藏时保留第一个有效收藏夹。旧数据和备份文件将保持不变。</Typography.Text>
                    <Alert type="warning" showIcon title={`将导入当前账号${account ? `（${account}）` : ""}。备份无法验证归属，请只选择自己的文件。`} />
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            ref={input}
                            type="file"
                            multiple
                            hidden
                            accept=".zip,application/zip"
                            onChange={(event) => {
                                setFiles(Array.from(event.target.files ?? []));
                                event.target.value = "";
                                setError("");
                            }}
                        />
                        <Button icon={<FileArchive size={16} />} disabled={busy} onClick={() => input.current?.click()}>
                            选择 ZIP 备份
                        </Button>
                        <Typography.Text className="break-all" type="secondary">
                            {files.length === 1 ? files[0].name : `已选择 ${files.length} 个文件`}
                        </Typography.Text>
                    </div>
                    {progress && <Typography.Text role="status">{progress}</Typography.Text>}
                    {error && <Alert type="error" showIcon title={error} />}
                </div>
            )}
        </Modal>
    );
}
