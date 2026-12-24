"use client";

import { useEffect, useState } from "react";
import { emptyDrafts, parseStoredDrafts, safeRefs, type DraftMap, type SavedDrafts } from "./draft-media";

export type DraftAccess = "loading" | "ready" | "memory";
export type DraftIssue = "" | "read" | "invalid" | "write";
export type DraftDriver = {
    getItem(key: string): Promise<unknown>;
    setItem(key: string, value: SavedDrafts): Promise<unknown>;
};
type Notify = (text: string, tone?: "info" | "error" | "success") => void;

// A route change can remount the editor before the last write completes.
const writes = new Map<string, Promise<unknown>>();

// 只有成功读取（或确认没有旧草稿）后才允许写回；读取失败时编辑只留在内存，避免空草稿覆盖原记录。
export function useDraftStorage(storageKey: string, active: () => boolean, toast: Notify, storage: DraftDriver) {
    const [drafts, setDrafts] = useState<DraftMap>(emptyDrafts);
    const [access, setAccess] = useState<DraftAccess>("loading");
    const [issue, setIssue] = useState<DraftIssue>("");

    useEffect(() => {
        let canceled = false;
        setAccess("loading");
        setIssue("");
        setDrafts(emptyDrafts());
        const previous = writes.get(storageKey);
        const read = () => storage.getItem(storageKey);
        void (previous ? previous.catch(() => undefined).then(read) : read()).then((saved) => {
            if (canceled || !active()) return;
            const result = parseStoredDrafts(saved);
            if (result.state === "invalid") {
                setIssue("invalid");
                setAccess("memory");
                toast("本地草稿无法识别，已保留原记录；本次修改仅保留在当前页面", "error");
                return;
            }
            if (result.state === "saved") setDrafts(result.drafts);
            setAccess("ready");
        }).catch(() => {
            if (canceled || !active()) return;
            setIssue("read");
            setAccess("memory");
            toast("本地草稿读取失败，本次修改仅保留在当前页面", "error");
        });
        return () => { canceled = true; };
    }, [storageKey, active, toast, storage]);

    useEffect(() => {
        if (access !== "ready" || !active()) return;
        const saved: SavedDrafts = {
            image: { ...drafts.image, refs: safeRefs(drafts.image.refs) },
            video: { ...drafts.video, refs: safeRefs(drafts.video.refs) },
        };
        let canceled = false;
        const previous = writes.get(storageKey);
        const write = () => active() ? storage.setItem(storageKey, saved) : Promise.resolve();
        const next = previous ? previous.catch(() => undefined).then(write) : write();
        writes.set(storageKey, next);
        void next.then(() => {
            if (!canceled && active()) setIssue((previous) => previous === "write" ? "" : previous);
        }, () => {
            if (!canceled && active()) setIssue("write");
        }).finally(() => { if (writes.get(storageKey) === next) writes.delete(storageKey); });
        return () => { canceled = true; };
    }, [drafts, access, storageKey, active, storage]);

    return { drafts, setDrafts, access, issue, editable: access !== "loading" };
}
