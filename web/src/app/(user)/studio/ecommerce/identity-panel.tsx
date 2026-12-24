"use client";

import { AlertTriangle, Images, Lock, UserRound } from "lucide-react";
import { identityLabel, identityOf, pairings, shortName, shotCount, type Batch, type IdentityStrength, type Target } from "./plan";
import s from "./shop.module.css";

const strengths: { key: IdentityStrength; hint: string }[] = [
    { key: "strict", hint: "严格复刻脸型、五官比例与肤色，禁止美颜改脸" },
    { key: "balanced", hint: "保持同一身份，允许光影与妆容的自然差异" },
    { key: "loose", hint: "保留整体辨识度，造型与表情更自由" },
];

export function IdentityPanel({ batch, patch, items }: { batch: Batch; patch: (value: Partial<Batch>) => void; items: Target[] }) {
    if (batch.flow !== "fashion") return null;
    const { locked, strength } = identityOf(batch);
    const { models, chosen, all } = pairings(batch);
    const perPair = shotCount(batch);
    const flaggedFor = (modelId: string) => items.filter((item) => item.refs.some((ref) => ref.id === modelId) && item.versions.some((version) => batch.notes?.[version] === "人物变化")).length;

    return <aside className={s.identity} aria-label="模特一致性">
        <h2 className={s.panelTitle}>模特身份约束</h2>
        <label className={s.lockToggle}>
            <input type="checkbox" role="switch" aria-label="保持同一模特身份" checked={locked} onChange={(event) => patch({ identityLock: event.target.checked })} />
            <span className={s.toggleTrack} aria-hidden="true"><i /></span>
            <span>
                <strong>保持同一模特身份</strong>
                <small>生成时以对应的模特主图为参考，尽量保持不同款式与镜头中的长相一致。</small>
            </span>
        </label>
        <div className={s.strengths} role="radiogroup" aria-label="一致性强度">
            <span className={s.groupLabel}>一致性强度</span>
            {strengths.map(({ key, hint }) => <button key={key} type="button" role="radio" aria-checked={locked && strength === key} disabled={!locked} className={s.strength} onClick={() => patch({ identityStrength: key })}>
                <span><strong>{identityLabel[key]}</strong>{locked && strength === key && <em>当前</em>}</span>
                <small>{hint}</small>
            </button>)}
        </div>
        <p className={s.anchorSource}>
            <Lock size={13} />
            <span>身份约束影响生成提示词。审片时的「锁定此版」会保留所选结果，防止该项重复提交。</span>
        </p>
        <div className={s.modelList} aria-label="每位模特的一致性状态">
            {models.length ? models.map((model) => {
                const mine = all.filter((pair) => pair.model.id === model.id);
                const picked = chosen.filter((pair) => pair.model.id === model.id);
                const flagged = flaggedFor(model.id);
                return <article key={model.id} className={s.modelCard} data-locked={locked}>
                    <div className={s.modelThumb}>{model.dataUrl ? <img src={model.dataUrl} alt={model.name} /> : <UserRound size={18} />}</div>
                    <div className={s.modelInfo}>
                        <strong title={model.name}>{shortName(model)}</strong>
                        <small>{locked ? identityLabel[strength] + " · 使用模特主图" : "未启用身份约束"}</small>
                        <p>{mine.length ? `已选 ${picked.length} / ${mine.length} 组 · ${picked.length * perPair} 张` : "尚未配对"}</p>
                        {flagged > 0 && <p className={s.modelFlag}><AlertTriangle size={12} />审片标记「人物变化」{flagged} 处</p>}
                    </div>
                </article>;
            }) : <p className={s.panelEmpty}><Images size={15} />添加模特图后，这里会逐个显示每位模特的身份设置与搭配数量。</p>}
        </div>
    </aside>;
}
