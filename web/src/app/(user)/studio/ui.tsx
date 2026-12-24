"use client";

import { X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export function cn(...parts: (string | false | null | undefined)[]) {
    return parts.filter(Boolean).join(" ");
}

type Toast = { id: number; text: string; tone: "info" | "error" | "success" };
const ToastContext = createContext<(text: string, tone?: Toast["tone"]) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
    const [list, setList] = useState<Toast[]>([]);
    const push = useCallback((text: string, tone: Toast["tone"] = "info") => {
        const id = Date.now() + Math.random();
        setList((v) => [...v, { id, text, tone }]);
        window.setTimeout(() => setList((v) => v.filter((t) => t.id !== id)), 4200);
    }, []);
    const value = useMemo(() => push, [push]);
    return (
        <ToastContext.Provider value={value}>
            {children}
            <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[2000] flex flex-col items-center gap-2">
                {list.map((t) => (
                    <div key={t.id} role="status" className={cn(
                        "pointer-events-auto max-w-[min(90vw,32rem)] rounded-xl border px-4 py-2 text-sm shadow-lg backdrop-blur",
                        t.tone === "error" ? "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-300"
                            : t.tone === "success" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                : "border-foreground/10 bg-background text-foreground")}>
                        {t.text}
                    </div>
                ))}
            </div>
        </ToastContext.Provider>
    );
}

export function useToast() {
    return useContext(ToastContext);
}

export function Modal({ open, title, onClose, children, footer, busy }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; busy?: boolean }) {
    useEffect(() => {
        if (!open || busy) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, busy, onClose]);
    if (!open) return null;
    return (
        <div className="fixed inset-0 z-[1500] grid place-items-center bg-black/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={title}
            onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
            <div className="flex max-h-[86dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-foreground/10 bg-background text-foreground shadow-2xl">
                <header className="flex items-center justify-between border-b border-foreground/10 px-5 py-3.5">
                    <h2 className="text-sm font-semibold">{title}</h2>
                    <button type="button" aria-label="关闭" disabled={busy} onClick={onClose} className="grid size-8 place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-40"><X className="size-4" /></button>
                </header>
                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 text-sm">{children}</div>
                {footer && <footer className="flex justify-end gap-2 border-t border-foreground/10 px-5 py-3">{footer}</footer>}
            </div>
        </div>
    );
}

export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string }) {
    return (
        <div role="tablist" className={cn("inline-flex items-center gap-1 rounded-xl border border-foreground/10 bg-muted/50 p-1", className)}>
            {options.map((o) => (
                <button key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
                    className={cn("inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition",
                        value === o.value ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                    {o.label}
                </button>
            ))}
        </div>
    );
}

export function Empty({ text }: { text: string }) {
    return <div className="grid min-h-40 place-items-center rounded-2xl border border-dashed border-foreground/15 p-6 text-sm text-muted-foreground">{text}</div>;
}

export const btn = {
    primary: "inline-flex items-center justify-center gap-2 rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background! transition hover:opacity-85 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground!",
    ghost: "inline-flex items-center justify-center gap-2 rounded-full px-3 py-2 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-40",
    outline: "inline-flex items-center justify-center gap-2 rounded-full border border-foreground/15 px-3 py-1.5 text-xs transition hover:border-foreground/35 hover:bg-muted disabled:opacity-40",
};
