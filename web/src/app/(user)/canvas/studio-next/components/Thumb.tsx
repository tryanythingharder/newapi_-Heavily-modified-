"use client";

/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Derived from videvo-canvas-source Canvas Studio (Copyright (C) 2023-2026 QuantumNous,
 * AGPL-3.0-or-later; see project NOTICE).
 */
import { Film, Image as ImageIcon, Music2, Play } from "lucide-react";

import { THUMB_PRESETS } from "../presets";
import type { StudioNodeKind, StudioThumbPreset } from "../types";

type ThumbProps = {
    preset?: StudioThumbPreset;
    mediaUrl?: string;
    kind: StudioNodeKind;
    className?: string;
    showPlay?: boolean;
};

/** Gradient-art thumbnail or uploaded image, used by canvas cards, library and covers. */
export function Thumb({ preset, mediaUrl, kind, className, showPlay = true }: ThumbProps) {
    const spec = THUMB_PRESETS[preset ?? "mono"];
    return (
        <div
            className={`cs-thumb ${className ?? ""}`}
            data-kind={kind}
            style={mediaUrl ? undefined : { background: spec.background }}
        >
            {mediaUrl ? <img src={mediaUrl} alt="" draggable={false} className="cs-thumb-img" /> : null}
            {!mediaUrl && kind === "video" && showPlay ? (
                <span className="cs-thumb-play" aria-hidden="true">
                    <Play size={16} fill="currentColor" strokeWidth={0} />
                </span>
            ) : null}
            {!mediaUrl && kind === "audio" ? (
                <span className="cs-thumb-play" aria-hidden="true">
                    <Music2 size={18} />
                </span>
            ) : null}
            {!mediaUrl && kind === "image" ? (
                <span className="cs-thumb-art-icon" aria-hidden="true">
                    <ImageIcon size={16} />
                </span>
            ) : null}
            {!mediaUrl && kind === "video" ? (
                <span className="cs-thumb-art-icon" aria-hidden="true">
                    <Film size={15} />
                </span>
            ) : null}
        </div>
    );
}
