import type { ReferenceImage } from "@/types/image";

export type StudioInput = {
    source: "studio" | "ecommerce";
    kind: "image" | "video";
    label: string;
    prompt: string;
    model: string;
    channelId: string;
    size: string;
    quality: string;
    seconds?: number;
    audio?: boolean;
    refs: (ReferenceImage & { role: string; workId?: string })[];
    parentId?: string;
    targetId?: string;
};

export type ExecutionContext = {
    attemptId: string;
    batchId: string;
    accountKey: string;
    active: () => boolean;
    remoteId?: string;
    report: (remoteId: string) => Promise<void>;
    progress: (value: number) => void;
    retain: (save: () => Promise<string>) => void;
};

export type MediaPlan = {
    label: string;
    model: string;
    kind: "image" | "video" | "audio" | "text";
    details: string;
    seconds?: number;
    resolution?: string;
    channelId?: string;
    nodeId?: string;
    projectId?: string;
    run: (report: ExecutionContext["report"]) => Promise<string | void>;
};

export type StudioTask = Omit<MediaPlan, "run"> & {
    accountKey: string;
    tokenId?: number;
    input?: StudioInput;
    batchId: string;
    itemId: string;
    attemptId: string;
    status: "queued" | "submitting" | "running" | "success" | "failed" | "uncertain" | "paused" | "unsaved" | "stopped";
    workId?: string;
    remoteId?: string;
    error?: string;
    createdAt: number;
    progress?: number;
    quote: string;
};
