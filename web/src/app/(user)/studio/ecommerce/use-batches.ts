import localforage from "localforage";
import { useEffect, useMemo, useState, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { createPageHistoryStorage } from "@/components/workflows/page-history-storage";
import type { Scope } from "../use-studio-scope";
import { resolveImageUrl } from "@/services/image-storage";
import { useStudioTasks } from "@/stores/studio-tasks";
import { resolveWork, type LibraryItem } from "../works-library";
import { newBatch, targets, type Batch, type Flow, type Shot } from "./plan";

const driver = localforage.createInstance({ name: "infinite-canvas", storeName: "studio_ecommerce" });
type Book = { current: string; batches: Batch[] };

function createBook(flow: Flow, batches: Batch[] = []): Book {
    const batch = newBatch(flow);
    return { current: batch.id, batches: [batch, ...batches] };
}

export function useBatches({ session, active }: Scope) {
    const storage = useMemo(() => createPageHistoryStorage(driver, session.namespace, active), [session, active]);
    const flow = useSearchParams().get("flow");
    const writes = useRef(Promise.resolve());
    const [book, setBook] = useState<Book>();
    const [error, setError] = useState("");
    const tasks = useStudioTasks((s) => s.tasks);
    const { namespace } = session;
    const own = useMemo(() => tasks.filter((task) => task.accountKey === namespace), [tasks, namespace]);
    const batch = book?.batches.find((b) => b.id === book.current);
    const items = useMemo(() => batch ? targets(batch, own) : [], [batch, own]);

    useEffect(() => {
        let cancelled = false;
        if (active()) void storage.getItem<Book>("book").then((saved) => {
            if (cancelled || !active()) return;
            if (saved && (!Array.isArray(saved.batches) || !saved.batches.some(b=>b.id===saved.current) || saved.batches.some(b=>
                !['fashion','goods'].includes(b.flow) || !Array.isArray(b.shots) || !b.shots.every(s=>s && typeof s.id==='string' && typeof s.name==='string') ||
                !Array.isArray(b.lines) || !b.lines.length || !b.lines.every(l=>l && typeof l.prompt==='string' && Number.isInteger(l.count) && l.count>=1 && l.count<=3) ||
                !b.versions || !b.locked || !Array.isArray(b.selected) || [b.name,b.extra,b.scene].some(v=>typeof v!=='string') || (b.pairs!==undefined && !Array.isArray(b.pairs))))) {
                setError('本地批次资料不完整，已停止自动写入，请保留原数据。'); return;
            }
            setBook(saved || createBook(flow === 'goods' ? 'goods' : 'fashion'));
        }).catch(() => { if (active()) setError("无法读取本地批次，请检查浏览器存储后刷新。"); });
        return () => { cancelled = true; };
    }, [storage, active]);

    useEffect(() => {
        if (flow !== "goods" && flow !== "fashion") return;
        setBook((old) => {
            if (!old || old.batches.find((b) => b.id === old.current)?.flow === flow) return old;
            const next = old.batches.find((b) => b.flow === flow);
            return next ? { ...old, current: next.id } : createBook(flow, old.batches);
        });
    }, [flow, Boolean(book)]);

    function patch(change: Partial<Batch>) {
        setBook((old) => old && { ...old, batches: old.batches.map((b) => b.id === batch?.id ? { ...b, ...change } : b) });
    }

    function switchTo(flow: Flow, id?: string) {
        if (!book) return;
        const current = id ?? book.batches.find((b) => b.flow === flow)?.id;
        setBook(current ? { ...book, current } : createBook(flow, book.batches));
    }

    // 仅保留原图索引，跨页面或刷新后按当前账号重新读取。缺图保留槽位，禁止静默漏传。
    useEffect(() => {
        if (!batch || !batch.shots.some((s) => !s.dataUrl && !s.missing)) return;
        let cancelled = false;
        async function restore(shot: Shot) {
            if (shot.dataUrl) return shot;
            const dataUrl = shot.workId ? (await resolveWork(shot.workId, session.accountKey, active).catch(() => null))?.url
                : await resolveImageUrl(shot.storageKey).catch(() => "");
            return { ...shot, dataUrl: dataUrl || "", missing: !dataUrl };
        }
        void Promise.all(batch.shots.map(restore)).then((shots) => {
            if (!cancelled && active()) patch({ shots });
        });
        return () => { cancelled = true; };
    }, [batch?.shots, session, active]);

    // 保存作品 ID，任务列表被清理后仍可找回旧版。
    useEffect(() => {
        if (!batch) return;
        const additions = items.filter((t) => t.versions.length > (batch.versions[t.id]?.length || 0));
        const fresh = items.filter(t => t.latest?.input && !batch.snapshots?.[t.id]);
        if (additions.length || fresh.length) patch({ snapshots: { ...batch.snapshots, ...Object.fromEntries(fresh.map(t=>[t.id,{
            label: t.label, line: t.line, refs: t.latest!.input!.refs.map(ref=>({...ref,dataUrl:'',url:undefined}))
        }])) }, versions: { ...batch.versions, ...Object.fromEntries(additions.map((t) => [t.id, t.versions])) } });
    }, [batch, items]);

    async function save() {
        if (!book || !active()) return false;
        const batches = book.batches.map((b) => ({ ...b, shots: b.shots.map(({ missing, ...ref }) => ({ ...ref, dataUrl: "", url: undefined })) }));
        try {
            const write = writes.current.then(async () => { if (active()) await storage.setItem('book',{ ...book,batches }); });
            writes.current = write.catch(()=>undefined);
            await write;
            if (active()) setError("");
            return active();
        } catch {
            if (active()) setError("批次未保存，请检查本地空间后重试。");
            return false;
        }
    }
    useEffect(() => { void save(); }, [book]);
    return { batch, items, batches: book?.batches || [], patch, switchTo, create: () => book && batch && setBook(createBook(batch.flow, book.batches)), save, error };
}

export function useResults(ids: string[], { session, active }: Scope) {
    const [works, setWorks] = useState<Record<string, LibraryItem | null>>({});
    const [revision, refresh] = useState(0);
    const key = JSON.stringify(ids);
    useEffect(() => {
        let cancelled = false;
        void Promise.all(ids.map(async (id) => {
            const work = await resolveWork(id, session.accountKey, active).catch(() => null);
            return [id, work?.kind === "image" && (work.url || work.storageKey) ? work : null] as const;
        })).then((entries) => { if (!cancelled && active()) setWorks(Object.fromEntries(entries)); });
        return () => { cancelled = true; };
    }, [key, revision, session, active]);
    return { works, reload: () => refresh((value) => value + 1) };
}
