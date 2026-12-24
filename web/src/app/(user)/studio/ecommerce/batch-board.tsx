"use client";

import { useState } from "react";
import { identityLabel, identityOf, pairings, pairKey, shortName, shotCount, type Batch, type Shot, type Target } from "./plan";
import s from "./shop.module.css";

type Props = { batch: Batch; patch: (value: Partial<Batch>) => void; items?: Target[] };

export function BatchBoard({ batch, patch, items = [] }: Props) {
    const [only, setOnly] = useState(false);
    const [focus, setFocus] = useState("");
    const { garments, models, chosen, all } = pairings(batch);
    const perPair = shotCount(batch);
    const selected = new Set(chosen.map((pair) => pair.key));
    const focusPair = chosen.find((pair) => pair.key === focus) || chosen[0];
    const identity = identityOf(batch);

    if (batch.flow === "goods") return <section className={s.board} aria-label="套图预览">
        <h2 className={s.boardTitle}>套图预览<span>共 {perPair} 张 · 仅场景图使用所选布景</span></h2>
        <div className={s.goodsLines}>
            {batch.lines.map((line) => <div key={line.key} data-on={line.checked}>
                <span>{line.title}</span><b>{line.checked ? line.count + " 张" : "未勾选"}</b><small>{line.size}</small>
            </div>)}
        </div>
    </section>;
    if (!all.length) return null;

    const progress = new Map<string, number>();
    for (const item of items) {
        if (item.pair && !item.archived && item.line.checked && item.versions.length)
            progress.set(item.pair, (progress.get(item.pair) || 0) + 1);
    }
    function toggle(keys: string[]) {
        const remove = keys.every((key) => selected.has(key));
        for (const key of keys) { if (remove) selected.delete(key); else selected.add(key); }
        if (!remove) setFocus(keys[0]);
        patch({ pairs: [...selected] });
    }
    function axis(shot: Shot, keys: string[]) {
        const pressed = keys.every((key) => selected.has(key));
        return <button type="button" className={s.axis} title={shot.name} onClick={() => toggle(keys)} aria-pressed={pressed} aria-label={"切换整组 " + shot.name}>
            {shot.dataUrl ? <img src={shot.dataUrl} alt="" /> : <span className={s.axisFallback}>失效</span>}
            <span>{shortName(shot)}</span>
            <small>{pressed ? "取消" : "选"}{shot.role === "garment" ? "整行" : "整列"}</small>
        </button>;
    }
    return <section className={s.board} aria-label="批量矩阵">
        <header className={s.boardHead}>
            <h2 className={s.boardTitle}>搭配矩阵<span>{garments.length} 款 × {models.length} 位模特 · 每组 {perPair} 张</span></h2>
            <div className={s.boardActions} role="group" aria-label="批量选择">
                <button type="button" className={s.chipBtn} onClick={() => patch({ pairs: all.map((pair) => pair.key) })}>一键全选</button>
                <button type="button" className={s.chipBtn} onClick={() => { setOnly(false); patch({ pairs: [] }); }}>清空</button>
                <button type="button" className={s.chipBtn} aria-pressed={only} onClick={() => setOnly(!only)}>仅看已选</button>
            </div>
        </header>
        <div className={s.matrixScroll}>
            <table className={s.matrix} aria-label="批量搭配">
                <thead><tr>
                    <th className={s.corner} scope="col">款式 / 模特</th>
                    {models.map((model) => <th key={model.id} scope="col">{axis(model, garments.map((garment) => pairKey(garment, model)))}</th>)}
                </tr></thead>
                <tbody>
                    {garments.map((garment) => <tr key={garment.id}>
                        <th scope="row">{axis(garment, models.map((model) => pairKey(garment, model)))}</th>
                        {models.map((model) => {
                            const key = pairKey(garment, model);
                            const on = selected.has(key);
                            return <td key={key} data-empty={only && !on}>
                                {(!only || on) && <label className={s.cell} data-on={on} title={garment.name + " × " + model.name}>
                                    <input type="checkbox" aria-label={garment.name + " × " + model.name} checked={on} onChange={() => toggle([key])} />
                                    <span className={s.cellModel}>{model.dataUrl && <img src={model.dataUrl} alt="" />}<span>{shortName(model)}</span></span>
                                    <span className={s.cellMeta}>
                                        <b>{perPair ? perPair + " 张" : "未选镜头"}</b>
                                        <small>{on ? "已出 " + (progress.get(key) || 0) + "/" + perPair : "点击选择"}</small>
                                    </span>
                                </label>}
                            </td>;
                        })}
                    </tr>)}
                </tbody>
            </table>
        </div>
        {focusPair ? <div className={s.boardFoot}>
            <div className={s.previewPair}>
                {[focusPair.garment, focusPair.model].map((shot) => shot.dataUrl && <img key={shot.id} src={shot.dataUrl} alt={shot.name} />)}
            </div>
            <div className={s.previewText}>
                <select aria-label="预览输入组合" value={focusPair.key} onChange={(e) => setFocus(e.target.value)}>
                    {chosen.map((p) => <option key={p.key} value={p.key}>{shortName(p.garment)} × {shortName(p.model)}</option>)}
                </select>
                <span>输入素材预览 · 模特身份约束{identity.locked ? " · " + identityLabel[identity.strength] : "已关闭"}</span>
            </div>
        </div> : <p className={s.hint}>尚未选择搭配。可点击款式、模特或单格进行选择。</p>}
    </section>;
}
