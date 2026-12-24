import type { MediaKind } from "./store";
import type { Scope } from "./use-studio-scope";

type Transfer = { kind: "asset" | "work"; id: string; mode: MediaKind; use: "text" | "reference" | "first_frame" | "settings" };
const owner = ({ session }: Scope) => JSON.stringify([session.namespace, session.revision]);
let pending: { owner: string; item: Transfer } | undefined;

// Only the view preference may survive a reload. The payload lives in this tab until consumed.
export function rememberMode(scope: Scope, mode: MediaKind) {
    if (!scope.active()) return;
    try { sessionStorage.setItem("studio:mode:" + scope.session.namespace, mode); } catch { /* private browsing */ }
}
export function lastMode(scope: Scope): MediaKind {
    try { return scope.active() && sessionStorage.getItem("studio:mode:" + scope.session.namespace) === "video" ? "video" : "image"; }
    catch { return "image"; }
}
export function sendToStudio(scope: Scope, item: Transfer) {
    pending = scope.active() ? { owner: owner(scope), item } : undefined;
    return "/studio?mode=" + item.mode + "&from=" + item.kind;
}
export function takeTransfer(scope: Scope, mode: MediaKind, kind: string) {
    const handoff = pending;
    pending = undefined;
    if (scope.active() && handoff?.owner === owner(scope) && handoff.item.mode === mode && handoff.item.kind === kind) return handoff.item;
}
