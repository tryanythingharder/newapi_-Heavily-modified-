import type { StudioInput, StudioTask } from "@/stores/studio-types";
import { submitStudio, useStudioTasks } from "@/stores/studio-tasks";
import type { MediaKind } from "./store";

export type CreationBatch = { id: string; mode: MediaKind; attempts: string[] };

// Match the exact frozen payload used by submitStudio, including each slot's label.
export function frozenInput(input?: StudioInput) {
    if (!input || input.source !== "studio") return "";
    return JSON.stringify({ ...input, refs: input.refs.map(ref => ref.storageKey ? { ...ref, dataUrl: "", url: undefined } : ref) });
}

export function batchSlots(batch: CreationBatch, tasks: StudioTask[], namespace: string) {
    const items = new Map(tasks.filter(t => t.accountKey === namespace && t.batchId === batch.id && t.kind === batch.mode && t.input?.source === "studio")
        .map(t => [t.attemptId, t]));
    const seen = new Set<string>();
    return batch.attempts.map(id => {
        const task = items.get(id);
        if (task?.status !== "success" || !task.workId) return task;
        if (seen.has(task.workId)) return { ...task, workId: undefined };
        seen.add(task.workId);
        return task;
    });
}

/** Only the review opened by this call can supply the batch id. A missing match is never guessed. */
export async function submitCreation(inputs: StudioInput[], namespace: string, valid: () => boolean, signal: AbortSignal) {
    const initial = useStudioTasks.getState();
    if (initial.review || !inputs.length || signal.aborted || !valid()) return { ok: false };
    const signatures = inputs.map(frozenInput);
    const eligible = () => !signal.aborted && valid();
    let reviewId: string | undefined;
    let approved = false;
    let batch: CreationBatch | undefined;
    const stop = useStudioTasks.subscribe(({ review, tasks }, previous) => {
        if (!eligible()) return;
        if (!reviewId && review && !previous.review && !review.busy && review.items.length === signatures.length &&
            review.items.every((item, i) => frozenInput(item.input) === signatures[i])) reviewId = review.id;
        if (!reviewId) return;
        if (review?.id === reviewId && review.busy) approved = true;
        if (!approved || batch || previous.review?.id !== reviewId || review) return;
        const added = tasks.filter(t => t.batchId === reviewId && t.accountKey === namespace);
        if (added.length === signatures.length && new Set(added.map(t => t.attemptId)).size === added.length &&
            added.every((t, i) => t.kind === inputs[i].kind && frozenInput(t.input) === signatures[i])) {
            batch = { id: reviewId, mode: inputs[0].kind, attempts: added.map(t => t.attemptId) };
        }
    });
    const abort = () => {
        stop();
        const review = useStudioTasks.getState().review;
        if (review && !review.busy && review.id === reviewId) review.answer(false);
    };
    signal.addEventListener("abort", abort, { once: true });
    try {
        const ok = await submitStudio(inputs, eligible);
        return { ok, batch: ok ? batch : undefined };
    } finally {
        signal.removeEventListener("abort", abort);
        stop();
    }
}
