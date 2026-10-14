"use client";

import { useEffect, useState } from "react";
import { App, Button, Checkbox, Modal } from "antd";

import { accountScopedKey } from "@/lib/account-scoped-storage";
import { useUserStore } from "@/stores/use-user-store";

/** 顶栏等入口用它重新打开引导；沿用项目里已有的 window 事件约定。 */
export const CANVAS_ONBOARDING_EVENT = "canvas-onboarding-open";

const ONBOARDING_SEEN_KEY = "infinite-canvas:onboarding_seen";

export function openCanvasOnboarding() {
    window.dispatchEvent(new CustomEvent(CANVAS_ONBOARDING_EVENT));
}

const steps = [
    {
        title: "从「我的画布」开始",
        body: "顶栏「我的画布」→「新建画布」。把文本、图片、视频、音频节点放到画布上，用连线把它们串成一条工作流，前一步的产出会直接喂给下一步。",
    },
    {
        title: "也可以直接用工作台",
        body: "不想搭流程就用「生图工作台」或「视频创作台」：填一句描述、点生成即可。提示词库和我的素材可以随时取用，生成结果也能一键丢回画布。",
    },
    {
        title: "用站点账号直接创作",
        body: "无限画布是本站的内置功能，不需要二次登录，也不需要复制 API Key 或填写中转地址。",
    },
    {
        title: "按类型选择令牌与分组",
        body: "图片、视频、文本、音频可以各用一枚令牌；令牌的分组、额度与可用模型都由主站管理。整站默认值在「创作偏好」里设置，单个节点也能单独指定。",
    },
    {
        title: "生成和计费都在主站",
        body: "生成请求走站点中转，消耗主站余额。作品保存在当前账号下：换号不会串作品，换设备登录同一账号也能看到。",
    },
];

/**
 * 首次进入时展示一次新手引导，之后可以从顶栏重新打开。
 * 是否已读按账号记录，换号后新账号会重新看到一次。
 */
export function CanvasOnboarding() {
    const { message } = App.useApp();
    const [open, setOpen] = useState(false);
    const [dontShowAgain, setDontShowAgain] = useState(true);
    const runtimeMode = useUserStore((state) => state.runtimeMode);
    const isReady = useUserStore((state) => state.isReady);
    const identityRevision = useUserStore((state) => state.identityRevision);
    const accountKey = useUserStore((state) => state.accountSessionKey());

    useEffect(() => {
        if (!isReady || runtimeMode === "pending") return;
        let seen = "1";
        try {
            seen = window.localStorage.getItem(accountScopedKey(ONBOARDING_SEEN_KEY, accountKey)) || "";
        } catch {
            // 身份未确认或本地存储不可用时按未读处理，只在本次会话展示。
        }
        if (!seen) setOpen(true);
    }, [accountKey, identityRevision, isReady, runtimeMode]);

    useEffect(() => {
        const onOpen = () => {
            setDontShowAgain(true);
            setOpen(true);
        };
        window.addEventListener(CANVAS_ONBOARDING_EVENT, onOpen);
        return () => window.removeEventListener(CANVAS_ONBOARDING_EVENT, onOpen);
    }, []);

    const close = () => {
        if (dontShowAgain) {
            try {
                window.localStorage.setItem(accountScopedKey(ONBOARDING_SEEN_KEY, accountKey), "1");
            } catch {
                message.warning("无法记录引导状态，下次进入可能再次显示");
            }
        }
        setOpen(false);
    };

    return (
        <Modal
            open={open}
            width={640}
            centered
            title={
                <div>
                    <div className="text-lg font-semibold">开始使用无限画布</div>
                    <div className="mt-1 text-xs font-normal text-muted-foreground">用本站账号和额度创作，无需任何额外配置</div>
                </div>
            }
            onCancel={close}
            styles={{ body: { maxHeight: "70vh", overflowY: "auto" } }}
            footer={
                <div className="flex items-center justify-between gap-3">
                    <Checkbox checked={dontShowAgain} onChange={(event) => setDontShowAgain(event.target.checked)}>
                        不再自动显示
                    </Checkbox>
                    <Button type="primary" onClick={close}>
                        开始创作
                    </Button>
                </div>
            }
        >
            <ol className="space-y-4 pt-1">
                {steps.map((step, index) => (
                    <li key={step.title} className="flex gap-3">
                        <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-stone-100 text-xs font-medium text-stone-700 dark:bg-stone-800 dark:text-stone-200">
                            {index + 1}
                        </span>
                        <div className="min-w-0">
                            <div className="text-sm font-medium">{step.title}</div>
                            <div className="mt-1 text-xs leading-relaxed text-muted-foreground">{step.body}</div>
                        </div>
                    </li>
                ))}
            </ol>
            <div className="mt-5 rounded-lg bg-stone-50 p-3 text-xs leading-relaxed text-stone-600 dark:bg-stone-900 dark:text-stone-300">
                如果看到「所选模型不可用」，说明当前令牌没有这一类模型：到「创作偏好」里给这一类换一枚令牌即可。
            </div>
        </Modal>
    );
}
