/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Original implementation. Renders the studio as a modal <dialog> so the
 * fullscreen dark canvas sits in the browser top layer above the site chrome
 * and any legacy antd overlays without modifying shared layout files.
 */
"use client";

import { useEffect, useRef, type ReactNode } from "react";

type FullscreenStageProps = {
    className: string;
    ariaLabel?: string;
    children: ReactNode;
};

export function FullscreenStage({ className, ariaLabel = "Canvas Studio", children }: FullscreenStageProps) {
    const dialogRef = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (!dialog.open) {
            try {
                dialog.showModal();
            } catch {
                dialog.setAttribute("open", "");
            }
        }
        const frame = requestAnimationFrame(() => {
            if (!dialog.isConnected) return;
            if (!dialog.open) {
                try {
                    dialog.showModal();
                } catch {
                    dialog.setAttribute("open", "");
                }
            }
        });
        return () => {
            cancelAnimationFrame(frame);
            if (dialog.open) {
                try {
                    dialog.close();
                } catch {
                    dialog.removeAttribute("open");
                }
            }
        };
    }, []);

    return (
        <dialog
            ref={dialogRef}
            className={className}
            aria-label={ariaLabel}
            onCancel={(event) => {
                // Escape closes our own popovers/drawers via the key handler, never the whole stage.
                event.preventDefault();
            }}
        >
            {children}
        </dialog>
    );
}
