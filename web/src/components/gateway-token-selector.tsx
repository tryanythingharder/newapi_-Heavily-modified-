"use client";

import { useId } from "react";
import { App, Button, Select } from "antd";
import { RefreshCw } from "lucide-react";

import { gatewayTokenId } from "@/lib/gateway-models";
import { selectableChannelModels, useConfigStore, type ModelCapability } from "@/stores/use-config-store";

const capabilityNames = { image: "图片", video: "视频", text: "文本", audio: "音频" };

export function GatewayTokenSelector({ capability, compact = false, disabled = false }: { capability?: ModelCapability; compact?: boolean; disabled?: boolean }) {
    const { message } = App.useApp();
    const statusId = useId();
    const gateway = useConfigStore((state) => state.gateway);
    const loading = useConfigStore((state) => state.gatewayLoading);
    const error = useConfigStore((state) => state.gatewayError);
    const channelId = useConfigStore((state) => capability ? state.config[`${capability}ChannelId`] : "");
    const tokenId = gatewayTokenId(channelId);
    const catalog = useConfigStore((state) => tokenId ? state.gatewayCatalogs[tokenId] : undefined);
    const channel = useConfigStore((state) => state.config.localChannels.find((item) => item.id === channelId));
    const refreshGateway = useConfigStore((state) => state.refreshGateway);
    const selectGatewayToken = useConfigStore((state) => state.selectGatewayToken);
    const loadGatewayModels = useConfigStore((state) => state.loadGatewayModels);
    const openConfigDialog = useConfigStore((state) => state.openConfigDialog);
    if (gateway && !gateway.embedded) return null;

    const selected = gateway?.tokens.find((token) => token.id === tokenId);
    const availableCount = capability && channel ? selectableChannelModels(channel, capability).length : 0;
    let status = "";
    let statusTone: "muted" | "warning" = "muted";
    if (loading || !gateway && !error) status = "正在更新调用令牌…";
    else if (error) { status = "调用令牌加载失败，请重试"; statusTone = "warning"; }
    else if (!gateway?.authenticated) status = "请先在主站登录";
    else if (!gateway.tokens.length) { status = "暂无可用令牌，请在主站创建或启用"; statusTone = "warning"; }
    else if (capability && channelId && !selected) { status = "所选令牌已不可用，请重新选择"; statusTone = "warning"; }
    else if (catalog?.status === "loading") status = "正在加载此令牌的模型…";
    else if (catalog?.status === "error") { status = catalog.error || "模型加载失败，请重试"; statusTone = "warning"; }
    else if (catalog?.status === "ready" && !catalog.models.length) { status = "此令牌暂无可用模型，请换一枚令牌"; statusTone = "warning"; }
    else if (capability && catalog?.status === "ready" && !availableCount) { status = `此令牌没有可用的${capabilityNames[capability]}模型，请换一枚令牌`; statusTone = "warning"; }
    else if (capability && !compact && availableCount) status = `可用${capabilityNames[capability]}模型 ${availableCount} 个`;

    return (
        <div className="min-w-0 space-y-1" data-canvas-no-zoom onPointerDown={(event) => event.stopPropagation()} onMouseDown={(event) => event.stopPropagation()}>
            <div className="flex min-w-0 flex-wrap items-center gap-1">
                {capability ? (
                    <Select<number>
                        aria-label={`${capabilityNames[capability]}调用令牌`}
                        aria-describedby={status ? statusId : undefined}
                        className="min-w-0 flex-1"
                        size={compact ? "small" : "middle"}
                        showSearch={{ optionFilterProp: "label" }}
                        placeholder="选择令牌／分组"
                        value={selected?.id}
                        status={channelId && !selected && !loading ? "error" : undefined}
                        options={(gateway?.tokens || []).map((token) => ({ value: token.id, label: `${token.name || "未命名令牌"} · ${token.group}` }))}
                        loading={loading}
                        disabled={disabled || !gateway?.authenticated || !gateway.tokens.length}
                        notFoundContent="暂无可用令牌"
                        onChange={(id) => void selectGatewayToken(capability, id).catch((error) => message.error(error instanceof Error ? error.message : "切换令牌失败"))}
                    />
                ) : (
                    <Button type="text" size={compact ? "small" : "middle"} onClick={() => openConfigDialog(false)} disabled={disabled}>分类模型设置</Button>
                )}
                <Button
                    type="text"
                    size={compact ? "small" : "middle"}
                    icon={<RefreshCw className="size-3.5" />}
                    aria-label={capability ? `刷新${capabilityNames[capability]}令牌与模型` : "刷新令牌和模型"}
                    loading={loading || catalog?.status === "loading"}
                    disabled={disabled}
                    onClick={async () => {
                        try {
                            await refreshGateway();
                            await loadGatewayModels(tokenId, true);
                        } catch (error) {
                            message.error(error instanceof Error ? error.message : "刷新失败，请重试");
                        }
                    }}
                >
                    {compact ? null : "刷新"}
                </Button>
                {!compact && !capability ? <Button type="link" onClick={() => window.parent.postMessage({ type: "canvas:host-navigate", target: "keys" }, window.location.origin)}>管理主站令牌</Button> : null}
            </div>
            {status && !compact ? <p id={statusId} role={statusTone === "warning" ? "alert" : "status"} className={statusTone === "warning" ? "text-xs text-amber-600 dark:text-amber-500" : "text-xs text-[var(--ant-color-text-secondary)]"}>{status}</p> : null}
        </div>
    );
}
