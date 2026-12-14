"use client";

import { withBasePath } from "@/lib/base-path";
import { useEffect, useId, useMemo, useState } from "react";
import { Cpu } from "lucide-react";

import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { useAutoDLWorkflowNames } from "@/hooks/use-autodl-workflow";
import { isWorkflowProtocol } from "@/lib/model-channel";
import { cn } from "@/lib/utils";
import type { WorkflowRef } from "@/lib/workflow-channel";
import { normalizeLocalChannels, selectableChannelModels, useConfigStore, type AiConfig, type ModelCapability } from "@/stores/use-config-store";
import { useUserStore } from "@/stores/use-user-store";

type ModelPickerProps = {
    config: AiConfig;
    value?: string;
    channelId?: string;
    capability?: ModelCapability;
    onChange: (model: string, channelId?: string) => void;
    workflowRef?: WorkflowRef;
    onWorkflowChange?: (ref?: WorkflowRef) => void;
    className?: string;
    fullWidth?: boolean;
    placeholder?: string;
    onMissingConfig?: () => void;
    /**
     * 这一行已经有独立的令牌选择器时置为 true：模型只列当前令牌的，避免同一个模型
     * 因为多枚令牌都有而重复出现，也避免两处控件表达同一个选择。
     */
    tokenScoped?: boolean;
    /** 紧凑输入区只显示模型名，令牌/渠道名放到配置入口里。 */
    hideChannelName?: boolean;
};

type PickerBase = { key: string; channelId?: string; channelName: string; protocol?: string; baseUrl?: string };
type PickerOption = (PickerBase & { model: string }) | (PickerBase & { model: ""; workflowRef: WorkflowRef; label: string });

export function ModelPicker({ config, value, channelId, capability, onChange, workflowRef, onWorkflowChange, className, fullWidth = false, placeholder = "选择模型", onMissingConfig, tokenScoped = false, hideChannelName = false }: ModelPickerProps) {
    const pickerId = useId();
    const [open, setOpen] = useState(false);
    const token = useUserStore((state) => state.token);
    const userReady = useUserStore((state) => state.isReady);
    const embedded = useUserStore((state) => state.runtimeMode !== "standalone");
    const publicSettings = useConfigStore((state) => state.publicSettings);
    const gateway = useConfigStore((state) => state.gateway);
    const catalogs = useConfigStore((state) => state.gatewayCatalogs);
    const loadGatewayModels = useConfigStore((state) => state.loadGatewayModels);
    const workflowEnabled = !embedded && Boolean(onWorkflowChange && capability && capability !== "text");
    const channelOptions = useMemo<PickerOption[]>(() => {
        const allChannels =
            config.channelMode === "remote"
                ? config.publicChannels.map((channel) => ({ ...channel, name: channel.name || "云端渠道", models: channel.models || [], workflows: channel.workflows || [] }))
                : normalizeLocalChannels(config).map((channel) => ({ ...channel, name: channel.name || "本地渠道", workflows: channel.workflowSummaries || [] }));
        const channels = tokenScoped ? allChannels.filter((channel) => channel.id === channelId) : allChannels;
        const filtered = channels.filter((channel) => !isWorkflowProtocol(channel.protocol || "")).flatMap((channel) => selectableChannelModels(channel, capability).map((model) => ({ key: `${channel.id}::${model}`, channelId: channel.id, channelName: channel.name, protocol: channel.protocol, baseUrl: channel.baseUrl, model })));
        if (!workflowEnabled || !token) return filtered;
        const scope = config.channelMode === "remote" ? "system" : "personal";
        return [...filtered, ...channels.flatMap((channel) => isWorkflowProtocol(channel.protocol || "") ? channel.workflows.filter((entry) => entry.enabled && entry.capability === capability && entry.provider === channel.protocol).map((entry) => {
            const ref: WorkflowRef = { scope, channelId: channel.id || "", kind: entry.kind, workflowId: entry.workflowId };
            return { key: `workflow:${JSON.stringify([ref.scope, ref.channelId, ref.kind, ref.workflowId])}`, channelId: channel.id, channelName: channel.name, protocol: channel.protocol, baseUrl: channel.baseUrl, model: "", workflowRef: ref, label: entry.title || entry.workflowId };
        }) : [])];
    }, [capability, channelId, config, token, tokenScoped, workflowEnabled]);
    const modelLabel = useAutoDLWorkflowNames(channelOptions);
    const currentOption = useMemo<PickerOption | undefined>(() => {
        if (workflowRef && workflowEnabled) return channelOptions.find((item) => "workflowRef" in item && item.key === `workflow:${JSON.stringify([workflowRef.scope, workflowRef.channelId, workflowRef.kind, workflowRef.workflowId])}`);
        if (!value) return undefined;
        return channelOptions.find((item) => item.model === value && item.channelId === channelId) || (!embedded ? channelOptions.find((item) => item.model === value) : undefined);
    }, [channelId, channelOptions, embedded, value, workflowEnabled, workflowRef]);
    const options = channelOptions;
    const current = workflowRef && workflowEnabled ? (currentOption && "label" in currentOption ? currentOption.label : "") : value || "";
    const currentValue = current && currentOption ? currentOption.key : "";
    const modelLoading = embedded && Object.values(catalogs).some((catalog) => catalog.status === "loading");
    const modelError = embedded && Object.values(catalogs).some((catalog) => catalog.status === "error");
    // 目录还在加载时不能判定失效，否则会闪一下红色的“不可用”。
    const missingSelection = embedded && Boolean(value) && !currentOption && !modelLoading;

    useEffect(() => {
        if (!open || !embedded || !gateway?.authenticated) return;
        for (const token of gateway.tokens) void loadGatewayModels(token.id);
    }, [embedded, gateway?.authenticated, gateway?.tokens, loadGatewayModels, open]);

	useEffect(() => {
		if (workflowRef && workflowEnabled) {
			const workflowOptionsReady = workflowRef.scope === "system"
				? publicSettings !== null
				: config.workflowSyncTouched === true;
			if (token && userReady && workflowOptionsReady && !currentOption && channelOptions.some((item) => !("workflowRef" in item))) {
				onWorkflowChange?.(undefined);
            }
            return;
        }
        if (value && currentOption?.channelId && !("workflowRef" in currentOption) && channelId !== currentOption.channelId) onChange(value, currentOption.channelId);
	}, [channelId, channelOptions, config.workflowSyncTouched, currentOption, onChange, onWorkflowChange, publicSettings, token, userReady, value, workflowEnabled, workflowRef]);

    useEffect(() => {
        const closeOtherPicker = (event: Event) => {
            if ((event as CustomEvent<string>).detail !== pickerId) setOpen(false);
        };
        window.addEventListener("model-picker-open", closeOtherPicker);
        return () => window.removeEventListener("model-picker-open", closeOtherPicker);
    }, [pickerId]);

    return (
        <Select
            open={open}
            value={current ? currentValue : ""}
            onOpenChange={(nextOpen) => {
                if (nextOpen && !embedded && !options.length && config.channelMode === "local") {
                    onMissingConfig?.();
                    return;
                }
                if (nextOpen) window.dispatchEvent(new CustomEvent("model-picker-open", { detail: pickerId }));
                setOpen(nextOpen);
            }}
            onValueChange={(nextValue) => {
                const option = options.find((item) => item.key === nextValue);
                if (!option) return;
                if ("workflowRef" in option) onWorkflowChange?.(option.workflowRef);
                else { onChange(option.model, option.channelId); if (workflowRef) onWorkflowChange?.(undefined); }
            }}
        >
            <SelectTrigger
                className={cn(
                    "canvas-composer-model-picker h-8 w-fit max-w-full gap-2 rounded-full border border-input bg-transparent px-3 text-sm font-normal shadow-sm transition-colors",
                    fullWidth ? "w-full min-w-0 justify-start" : "min-w-[9rem] justify-start",
                    "data-[state=open]:border-ring data-[state=open]:ring-2 data-[state=open]:ring-ring/20",
                    className,
                )}
                onMouseDown={(event) => event.stopPropagation()}
                onPointerDown={(event) => event.stopPropagation()}
                aria-label={embedded ? "选择模型及调用令牌" : placeholder}
                aria-invalid={missingSelection || undefined}
                title={missingSelection ? "所选令牌或模型不可用，请重新选择" : workflowRef && workflowEnabled && !currentOption ? "工作流已停用、未公开或删除，请重新选择" : current || placeholder}
            >
                <ModelIcon model={current} />
                <span className="canvas-model-picker-text min-w-0 flex-1 truncate text-left">{missingSelection ? "所选模型不可用" : workflowRef && workflowEnabled ? current || "工作流已停用、未公开或删除，请重新选择" : modelLabel(current, currentOption) || placeholder}</span>
                {embedded && !tokenScoped && !hideChannelName && currentOption?.channelName ? <span className="max-w-28 truncate text-xs text-muted-foreground">{currentOption.channelName}</span> : null}
            </SelectTrigger>
            <SelectContent
                data-canvas-no-zoom
                className="z-[1200] w-80 max-w-[calc(100vw-24px)] rounded-xl border border-border/70 bg-popover p-1 shadow-xl"
                position="popper"
                align="start"
                side="bottom"
                sideOffset={6}
                onPointerDown={(event) => event.stopPropagation()}
                onMouseDown={(event) => event.stopPropagation()}
            >
                {options.length ? (
                    options.map((option) => (
                        <SelectItem key={option.key} value={option.key} textValue={`${"workflowRef" in option ? option.label : modelLabel(option.model, option)} ${option.model} ${option.channelName}`}>
                            <ModelLabel model={"workflowRef" in option ? option.workflowRef.workflowId : option.model} label={"workflowRef" in option ? `工作流 · ${option.label}` : modelLabel(option.model, option)} channelName={tokenScoped ? undefined : option.channelName} />
                        </SelectItem>
                    ))
                ) : (
                    <SelectItem value="__empty__" disabled>
                        {embedded ? modelLoading ? "正在加载可用模型…" : modelError ? "模型加载失败，请重新展开重试" : tokenScoped ? "此令牌没有可用的该类模型，请换一枚令牌" : "此类型暂无可用模型或令牌" : config.channelMode === "remote" ? "暂无可用模型" : "请先到配置里拉取模型列表"}
                    </SelectItem>
                )}
            </SelectContent>
        </Select>
    );
}

function ModelLabel({ model, label, channelName }: { model: string; label?: string; channelName?: string }) {
    return (
        <span className="flex min-w-0 items-center gap-2">
            <ModelIcon model={model} />
            <span className="truncate" title={model}>{label || model}</span>
            {channelName ? <span className="ml-auto max-w-24 shrink-0 truncate text-xs opacity-50">{channelName}</span> : null}
        </span>
    );
}

function ModelIcon({ model }: { model: string }) {
    const icon = resolveModelIcon(model);
    return icon ? <img src={icon} alt="" className="size-4 shrink-0 dark:invert" /> : <Cpu className="size-4 shrink-0 opacity-70" />;
}

function resolveModelIcon(model: string) {
    const name = model.toLowerCase();
    if (name.includes("claude") || name.includes("anthropic")) return withBasePath("/icons/claude.svg");
    if (name.includes("gemini") || name.includes("google")) return withBasePath("/icons/gemini.svg");
    if (name.includes("gpt") || name.includes("openai")) return withBasePath("/icons/openai.svg");
    if (name.includes("grok") || name.includes("grok")) return withBasePath("/icons/grok.svg");
    if (name.includes("deepseek") || name.includes("deepseek")) return withBasePath("/icons/deepseek.svg");
    if (name.includes("glm") || name.includes("glm")) return withBasePath("/icons/glm.svg");
    return "";
}
