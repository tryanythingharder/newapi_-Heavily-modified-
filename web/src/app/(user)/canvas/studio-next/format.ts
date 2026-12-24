/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Derived from videvo-canvas-source Canvas Studio (Copyright (C) 2023-2026 QuantumNous,
 * AGPL-3.0-or-later; see project NOTICE). Original implementation; no paid API calls.
 */
export function formatRelativeTime(iso: string, now: number = Date.now()): string {
    const time = new Date(iso).getTime();
    if (!Number.isFinite(time)) return "刚刚";
    const diff = Math.max(0, now - time);
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return "刚刚";
    if (minutes < 60) return `${minutes} 分钟前`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} 小时前`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days} 天前`;
    const date = new Date(time);
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}/${month}/${day}`;
}

export function formatClockTime(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function truncateText(text: string, max: number): string {
    const clean = text.replace(/\s+/g, " ").trim();
    if (clean.length <= max) return clean;
    return `${clean.slice(0, Math.max(1, max - 1))}…`;
}

export function sanitizeFileName(name: string): string {
    return (name || "canvas").replace(/[\\/:*?"<>|]/g, "_").slice(0, 60) || "canvas";
}
