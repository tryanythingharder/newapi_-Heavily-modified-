import { nanoid } from "nanoid";
import { Box, Focus, Images, Image as Landscape, Plus, Shirt, Trash2, UserRound } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { uploadImage } from "@/services/image-storage";
import { MediaPicker } from "../media-picker";
import { Modal, useToast } from "../ui";
import type { Scope } from "../use-studio-scope";
import { pairings, shortName, shotCount, withShots, type Batch, type Shot } from "./plan";
import ui from "../workspace.module.css";
import s from "./shop.module.css";

const icons: Record<string, typeof Box> = { garment: Shirt, model: UserRound, product: Box, detail: Focus };
export const titles: Record<string, string> = {
    garment: "衣服白底图", model: "模特图", background: "背景图", product: "商品主图", detail: "细节实拍",
};
const hints: Record<string, string> = {
    garment: "正面平铺，可多款", model: "面部清晰，可多人", product: "主体完整，光线均匀", detail: "选做细节图时必填",
};
const multi = (role: string) => ["garment", "model", "detail"].includes(role);
const detailOf = (shot: Shot, old: Shot) => shot.role === "detail" && shot.garmentId === old.id;

export function impact(batch: Batch, old: Shot) {
    const details = batch.shots.filter((shot) => old.role === "product" ? shot.role === "detail" : detailOf(shot, old)).length;
    const count = pairings(batch).chosen.filter(({ garment, model }) =>
        old.role === "background" || garment.id === (old.garmentId || old.id) || model.id === old.id).length;
    const affected = batch.flow === "goods" ? "涉及当前套图的 " + shotCount(batch) + " 张" : "影响已选的 " + count + " 组搭配";
    const detailHint = old.role === "product" ? "，保留 " + details + " 张细节实拍，请确认属于同一商品" : "，同时移除关联的 " + details + " 张细节实拍";
    return affected + (details ? detailHint : "") + "。旧结果仍保留在审片中。";
}

export function changeShots(batch: Batch, added: Shot[], old?: Shot) {
    if (!old) return withShots(batch, [...batch.shots, ...added]);
    const next = added[0];
    const shots = batch.shots.filter((shot) => !detailOf(shot, old))
        .flatMap((shot) => shot.id === old.id ? added : [shot]);
    return withShots(batch, shots, next && { oldId: old.id, next });
}

type Slot = { role: string; shot?: Shot; garmentId?: string };
export type ReferenceActions = { open: (role: string) => void };
type Props = { ref: Ref<ReferenceActions>; scope: Scope; batch: Batch; maxRefs: number; patch: (value: Partial<Batch>) => void };

export function References({ ref, scope, batch, maxRefs, patch }: Props) {
    const toast = useToast();
    const input = useRef<HTMLInputElement>(null);
    const upload = useRef<Slot | null>(null);
    const latest = useRef<Batch | null>(batch);
    useEffect(() => {
        latest.current = batch;
        return () => { latest.current = null; };
    }, [batch]);
    const [picker, setPicker] = useState<Slot>();
    const [preview, setPreview] = useState<Shot>();
    const [change, setChange] = useState<{ old: Shot; added: Shot[] }>();
    const [saving, setSaving] = useState(false);
    const fashion = batch.flow === "fashion";
    const ofRole = (role: string) => batch.shots.filter((shot) => shot.role === role);
    const garments = ofRole("garment");
    const extras = batch.shots.filter((shot) => fashion && ["background", "detail"].includes(shot.role));
    const background = ofRole("background")[0];
    const full = (slot: Slot, count = 1) => !fashion && !slot.shot && batch.shots.length + count > maxRefs;
    const limit = "当前模型最多支持 " + maxRefs + " 张参考图，请移除多余图片或切换模型";
    useImperativeHandle(ref, () => ({
        open(role: string) {
            if (saving) return;
            const slot = { role, shot: ofRole(role).find((shot) => !shot.dataUrl) };
            if (full(slot)) return toast(limit, "error");
            setPicker(slot);
        },
    }));

    function put(slot: Slot, shots: Shot[]) {
        const now = latest.current;
        if (!now || !scope.active()) return;
        if (full(slot, shots.length)) return toast(limit, "error");
        const added = shots.map((shot) => ({ ...shot, role: slot.role, id: nanoid(), garmentId: slot.garmentId || slot.shot?.garmentId }));
        if (slot.shot) setChange({ old: slot.shot, added });
        else patch(changeShots(now, added));
    }
    async function attach(files: File[], slot: Slot | null) {
        if (!slot || !files.length || saving || !scope.active()) return;
        if (files.some((f) => !["image/png", "image/jpeg", "image/webp"].includes(f.type))) return toast("请选择 PNG、JPEG 或 WebP 图片", "error");
        if (files.length > 1 && (!multi(slot.role) || slot.shot)) return toast("这个位置只能放一张图", "error");
        if (full(slot, files.length)) return toast(limit, "error");
        setSaving(true);
        try {
            const shots = await Promise.all(files.map(async (file) => {
                const img = await uploadImage(file, { localOnly: true });
                return { role: slot.role, id: img.storageKey, name: file.name, bytes: file.size, type: img.mimeType, storageKey: img.storageKey, dataUrl: img.url };
            }));
            put(slot, shots);
        } catch { if (scope.active()) toast("图片保存失败，请检查图片和本地空间", "error"); }
        finally { setSaving(false); }
    }
    function choose(slot: Slot) {
        upload.current = slot;
        setPicker(undefined);
        if (!input.current) return;
        input.current.value = "";
        input.current.multiple = multi(slot.role) && !slot.shot;
        input.current.click();
    }
    function thumbnail(shot: Shot) {
        const garment = shot.garmentId && garments.find((g) => g.id === shot.garmentId);
        const name = (garment ? shortName(garment) + " · " : "") + shot.name;
        return <div className={s.thumbnail} key={shot.id}>
            <button type="button" className={s.thumbImage} aria-label={"预览" + name} disabled={!shot.dataUrl} onClick={() => setPreview(shot)}>
                {shot.dataUrl ? <img src={shot.dataUrl} alt={name} /> : shot.missing ? "原图失效" : "读取中…"}
            </button>
            <span title={name}>{name}</span>
            <div>
                <button type="button" aria-label={"替换" + name} onClick={() => setPicker({ role: shot.role, shot })}>{shot.missing ? "补图" : "替换"}</button>
                <button type="button" aria-label={"移除" + name} onClick={() => setChange({ old: shot, added: [] })}><Trash2 size={15} /></button>
            </div>
        </div>;
    }
    return <fieldset className={s.references} aria-label="商品与参考" disabled={saving}>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden
            onChange={(e) => { void attach(Array.from(e.target.files || []), upload.current); }} />
        <div className={s.slots}>
            {(fashion ? ["garment", "model"] : ["product", "detail"]).map((role) => {
                const shots = ofRole(role);
                const slot = { role, shot: multi(role) ? undefined : shots[0] };
                const disabled = full(slot);
                const Icon = icons[role];
                return <div key={role} className={s.slot} data-filled={!!shots.length} onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => { e.preventDefault(); void attach(Array.from(e.dataTransfer.files), slot); }}>
                    {shots.length ? <>
                        <strong>{titles[role]} · {shots.length}</strong>
                        <div className={s.thumbs}>{shots.map(thumbnail)}</div>
                    </> : <label className={s.drop}>
                        <input type="file" aria-label={"上传" + titles[role]} accept="image/png,image/jpeg,image/webp" multiple={multi(role)} disabled={disabled}
                            onChange={(e) => { void attach(Array.from(e.target.files || []), slot); e.target.value = ""; }} />
                        <span className={s.dropIcon}><Icon size={26} strokeWidth={1.6} /><Plus size={16} strokeWidth={2.5} /></span>
                        <strong>{titles[role]}</strong>
                        <small>{disabled ? (maxRefs ? "参考图已满" : "请切换模型") : hints[role]}</small>
                    </label>}
                    {(!shots.length || multi(role)) && <div className={s.slotActions}>
                        <button type="button" disabled={disabled} onClick={() => choose(slot)}>{shots.length ? "继续添加" : "本地上传"}</button>
                        <button type="button" aria-label={"从素材库选择" + titles[role]} disabled={disabled} onClick={() => setPicker(slot)}><Images size={15} />素材库</button>
                    </div>}
                </div>;
            })}
        </div>
        {fashion && <div className={s.supplements}>
            <button type="button" onClick={() => setPicker({ role: "background", shot: background })}><Landscape size={15} />{background ? "替换背景" : "添加背景"}</button>
            <details className={s.options}>
                <summary><Focus size={15} />同款细节{ofRole("detail").length > 0 && " · " + ofRole("detail").length}</summary>
                {!garments.length && <p className={s.hint}>先添加衣服，再按款补充细节实拍。</p>}
                {garments.map((g) => <button type="button" key={g.id} onClick={() => setPicker({ role: "detail", garmentId: g.id })}>
                    <Plus size={15} />给 {shortName(g)} 补图
                </button>)}
            </details>
            <span className={s.hint}>选填</span>
        </div>}
        {!!extras.length && <div className={s.thumbs}>{extras.map(thumbnail)}</div>}
        {saving && <p role="status">正在保存图片…</p>}
        <Modal open={!!preview} title="预览参考图" onClose={() => setPreview(undefined)}>
            {preview && <img className="max-h-[64dvh] w-full object-contain" alt={preview.name} src={preview.dataUrl} />}
        </Modal>
        {picker && <MediaPicker scope={scope} title={(picker.shot ? "替换" : "添加") + titles[picker.role]}
            used={fashion || picker.shot ? 0 : batch.shots.length} max={fashion || picker.shot ? 1 : maxRefs}
            onFile={() => choose(picker)} onClose={() => setPicker(undefined)}
            onPick={(image) => { put(picker, [image]); setPicker(undefined); }} />}
        {change && <Modal open title={change.added.length ? "确认替换素材" : "确认移除素材"} onClose={() => setChange(undefined)}
            footer={<>
                <button type="button" className={ui.secondary} onClick={() => setChange(undefined)}>取消</button>
                <button type="button" className={ui.action} onClick={() => {
                    if (scope.active()) patch(changeShots(batch, change.added, change.old));
                    setChange(undefined);
                }}>{change.added.length ? "确认替换" : "确认移除"}</button>
            </>}>
            <p className={s.fileInfo}>{change.old.name}{change.added.length > 0 && " → " + change.added[0].name}</p>
            <p>{impact(batch, change.old)}</p>
        </Modal>}
    </fieldset>;
}
