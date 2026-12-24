"use client";

import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useUserStore } from "@/stores/use-user-store";
import type { Scope } from "./use-studio-scope";
import s from "./library.module.css";

// 每个库只保存当前会话的一份视图，离开页面后仍监听身份变化。不要缓存媒体或账号密钥。
export function createLibraryView<T>() {
    let saved: { namespace: string; revision: number; view: T; top: number; anchor: string; offset: number } | undefined;
    if (typeof window !== "undefined") useUserStore.subscribe((next, prev) => {
        if (next.identityRevision !== prev.identityRevision) saved = undefined;
    });
    return function useLibraryView(scope: Scope, initial: T, ready: boolean, remember = true) {
        const { namespace, revision } = scope.session;
        const [entry] = useState(() => remember && saved?.namespace === namespace && saved.revision === revision
            ? saved : { namespace, revision, view: initial, top: 0, anchor: "", offset: 0 });
        const [view, setView] = useState(entry.view);
        const ref = useRef<HTMLElement>(null);
        useLayoutEffect(() => {
            if (!remember || !scope.active()) return;
            entry.view = view;
            saved = entry;
        }, [remember, scope, entry, view]);
        useLayoutEffect(() => {
            const root = ref.current;
            if (!root || !ready || !remember) return;
            const anchor = Array.from(root.querySelectorAll<HTMLElement>("[data-library-id]")).find(node => node.dataset.libraryId === entry.anchor);
            root.scrollTop = anchor ? root.scrollTop + anchor.getBoundingClientRect().top - root.getBoundingClientRect().top - entry.offset : entry.top;
        }, [entry, ready, remember]);
        function onScroll() {
            const root = ref.current;
            if (!root || !ready || !scope.active()) return;
            const top = root.getBoundingClientRect().top;
            const anchor = Array.from(root.querySelectorAll<HTMLElement>("[data-library-id]")).find(node => node.getBoundingClientRect().bottom > top);
            entry.top = root.scrollTop;
            entry.anchor = anchor?.dataset.libraryId || "";
            entry.offset = anchor ? anchor.getBoundingClientRect().top - top : 0;
        }
        function change(patch: Partial<T>, resetScroll = false) {
            if (resetScroll) {
                entry.anchor = "";
                entry.top = 0;
                if (ref.current) ref.current.scrollTop = 0;
            }
            setView(current => ({ ...current, ...patch }));
        }
        return { view, change, viewport: { ref, onScroll } };
    };
}

export function LibrarySearch({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
    return <label className={s.search}>
        <Search size={16} />
        <input type="search" value={value} aria-label={label} placeholder={label} onChange={event => onChange(event.target.value)} />
    </label>;
}

export function LibraryPager({ page, pages, onChange, children }: { page: number; pages: number; onChange: (page: number) => void; children?: ReactNode }) {
    return <nav aria-label="分页" className={s.pager}>
        <button type="button" className={s.action} disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={15} />上一页</button>
        <span>{page} / {pages}</span>
        <button type="button" className={s.action} disabled={page >= pages} onClick={() => onChange(page + 1)}>下一页<ChevronRight size={15} /></button>
        {children}
    </nav>;
}

type PreviewProps = {
    title: string; media: ReactNode; children: ReactNode; onClose: () => void;
    step?: (amount: number) => void; index?: number; total?: number;
};

export function LibraryPreview({ title, media, children, onClose, step, index = 0, total = 1 }: PreviewProps) {
    const dialog = useRef<HTMLDialogElement>(null);
    useLayoutEffect(() => {
        const node = dialog.current!;
        const opener = node.closest("main")?.querySelector<HTMLElement>('[data-opener="true"]');
        node.showModal();
        return () => {
            node.close();
            opener?.focus({ preventScroll: true });
        };
    }, []);
    return <dialog ref={dialog} className={s.dialog} aria-label={title}
        onCancel={event => { event.preventDefault(); onClose(); }}
        onClick={event => { if (event.target === event.currentTarget) onClose(); }}
        onKeyDown={event => {
            if (event.key === "Escape") { event.preventDefault(); onClose(); return; }
            if (!step || (event.target as HTMLElement).closest("video, audio") || event.altKey || event.metaKey || event.ctrlKey) return;
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                event.preventDefault();
                step(event.key === "ArrowLeft" ? -1 : 1);
            }
        }}>
        <div className={s.dialogBody}>
            <header className={s.dialogHead}>
                <h2>{title}</h2>
                {step && total > 1 && <>
                    <button type="button" className={s.icon} aria-label="上一件作品" disabled={index === 0} onClick={() => step(-1)}><ChevronLeft size={18} /></button>
                    <span aria-live="polite">{index + 1} / {total}</span>
                    <button type="button" className={s.icon} aria-label="下一件作品" disabled={index === total - 1} onClick={() => step(1)}><ChevronRight size={18} /></button>
                </>}
                <button type="button" className={s.icon} aria-label="关闭预览" onClick={onClose} autoFocus><X size={19} /></button>
            </header>
            <div className={s.split} key={index}>
                <div className={s.screen}>{media}</div>
                <section className={s.details}>{children}</section>
            </div>
        </div>
    </dialog>;
}
