import { nanoid } from "nanoid";
import { useEffect, useState } from "react";
import { Modal } from "../ui";
import type { LibraryItem } from "../works-library";
import { roles, type Batch, type Flow, type Shot } from "./plan";
import { changeShots, impact, titles } from "./references";
import type { useBatches } from "./use-batches";
import s from "./shop.module.css";
import ui from "../workspace.module.css";

type Props = {
    candidate: LibraryItem | null | undefined;
    active: () => boolean;
    book: Pick<ReturnType<typeof useBatches>, "batches" | "patch" | "switchTo" | "create">;
    batch: Batch;
    maxRefs: number;
    onClose: (flow: Flow) => void;
};

export function IncomingWork({ candidate, active, book, batch, maxRefs, onClose }: Props) {
    const { batches, patch, switchTo, create } = book;
    const [flow, setFlow] = useState(batch.flow);
    const [batchId, setBatchId] = useState(batch.id);
    const [role, setRole] = useState("");
    const [garmentId, setGarmentId] = useState("");
    const [request, setRequest] = useState<{ shot: Shot; before: string[]; old?: Shot }>();
    const [closed, setClosed] = useState(false);
    const destination = batches.find((b) => b.id === batchId && b.flow === flow);
    const garments = destination?.shots.filter((shot) => shot.role === "garment") || [];
    const choices = flow === "fashion" && garments.length ? [...roles.fashion, "detail"] : roles[flow];
    const old = ["product", "background"].includes(role) ? destination?.shots.find((s) => s.role === role) : undefined;
    const full = flow === "goods" && !old && (destination?.shots.length || 0) >= maxRefs;
    const needsGarment = flow === "fashion" && role === "detail";

    const usable = candidate?.kind === "image" && !!candidate.url;

    // 只在确认后切换。create 使用当前流程，跨流程时先等 switchTo 完成。
    useEffect(() => {
        if (!request || closed || !active() || batch.flow !== flow) return;
        if (batchId && batch.id !== batchId) return;
        if (!batchId && request.before.includes(batch.id)) { create(); return; }
        patch(changeShots(batch, [request.shot], request.old));
        setClosed(true);
        onClose(flow);
    }, [request, batch, batchId, flow, active, closed, create, patch, onClose]);

    function confirm() {
        if (!active() || !usable || request || full || !choices.includes(role) || (batchId && !destination)) return;
        if (needsGarment && !garments.some((g) => g.id === garmentId)) return;
        const index = (destination?.shots.filter((shot) => shot.role === role).length || 0) + (old ? 0 : 1);
        const shot = {
            id: nanoid(), role, name: titles[role] + " " + index, type: candidate.mimeType || "image/png",
            dataUrl: candidate.url, storageKey: candidate.storageKey, workId: candidate.id,
            garmentId: needsGarment ? garmentId : undefined,
        };
        setRequest({ shot, before: batches.map((b) => b.id), old });
        if (destination) switchTo(flow, destination.id);
        else if (batch.flow !== flow) switchTo(flow);
        else create();
    }
    function cancel() { setClosed(true); onClose(batch.flow); }
    return <Modal open={!closed} busy={!!request} title="带入图片作品" onClose={cancel}
        footer={<>
            <button type="button" className={ui.secondary} disabled={!!request} onClick={cancel}>取消</button>
            <button type="button" className={ui.action} disabled={!usable || !role || full || !!request || (needsGarment && !garmentId)} onClick={confirm}>
                {old ? "确认替换并带入" : "确认带入"}
            </button>
        </>}>
        {!usable ? <p role="status">{candidate !== undefined ? "找不到当前账号下的图片作品，请返回作品库重新选择。" : "正在读取作品…"}</p> :
            <fieldset className={s.incoming} disabled={!!request}>
                <img alt="待带入作品" src={candidate.url} />
                <label>摄影流程<select className={ui.field} value={flow} onChange={(e) => {
                    const next = e.target.value as Flow;
                    setFlow(next);
                    setBatchId(next === batch.flow ? batch.id : batches.find((b) => b.flow === next)?.id || "");
                    setRole(""); setGarmentId("");
                }}><option value="fashion">批量换装</option><option value="goods">批量商品图</option></select></label>
                <label>目标批次<select className={ui.field} value={batchId} onChange={(e) => { setBatchId(e.target.value); setRole(""); setGarmentId(""); }}>
                    {batches.map((b, i) => b.flow === flow && <option key={b.id} value={b.id}>{b.name || "批次 " + (batches.length - i)}</option>)}
                    <option value="">新建批次</option>
                </select></label>
                <label>图片用途<select className={ui.field} value={role} onChange={(e) => setRole(e.target.value)}>
                    <option value="">选择用途</option>
                    {choices.map((key) => <option key={key} value={key}>{titles[key]}</option>)}
                </select></label>
                {needsGarment && <label>所属款式<select className={ui.field} value={garmentId} onChange={(e) => setGarmentId(e.target.value)}>
                    <option value="">选择款式</option>{garments.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select></label>}
                {old && destination && <p role="alert" className={s.alert}>将替换已有的{titles[role]}「{old.name}」。{impact(destination, old)}</p>}
                {full && <p role="alert" className={s.alert}>当前模型的参考图位置已满，请更换批次或调整模型后重试。</p>}
            </fieldset>}
    </Modal>;
}
