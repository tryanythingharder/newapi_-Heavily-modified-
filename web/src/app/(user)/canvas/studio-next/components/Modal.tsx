"use client";

/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Derived from videvo-canvas-source Canvas Studio (Copyright (C) 2023-2026 QuantumNous,
 * AGPL-3.0-or-later; see project NOTICE).
 */
import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

type StudioModalProps = {
    open: boolean;
    title: string;
    description?: string;
    children?: ReactNode;
    footer?: ReactNode;
    onClose: () => void;
    width?: number;
};

/** Small borderless matte dialog matching the Canvas Studio floating menu language. */
export function StudioModal({ open, title, description, children, footer, onClose, width = 400 }: StudioModalProps) {
    const panelRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.stopPropagation();
                onClose();
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, onClose]);
    if (!open) return null;
    return (
        <div
            className="cs-modal-layer"
            role="presentation"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div
                ref={panelRef}
                className="cs-modal"
                role="dialog"
                aria-modal="true"
                aria-label={title}
                style={{ width: `min(${width}px, calc(100vw - 28px))` }}
            >
                <div className="cs-modal-head">
                    <h2 className="cs-modal-title">{title}</h2>
                    <button type="button" className="cs-icon-btn" aria-label="关闭弹窗" onClick={onClose}>
                        <X size={16} strokeWidth={1.8} />
                    </button>
                </div>
                {description ? <p className="cs-modal-desc">{description}</p> : null}
                {children ? <div className="cs-modal-body">{children}</div> : null}
                {footer ? <div className="cs-modal-foot">{footer}</div> : null}
            </div>
        </div>
    );
}
