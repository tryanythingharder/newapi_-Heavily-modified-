import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef, useState } from 'react';
import { withBasePath } from '@/lib/base-path';
import { shoots, shortName, type Batch } from './plan';
import s from './shop.module.css';
import ui from '../workspace.module.css';

type Props = { batch: Batch; patch: (data: Partial<Batch>) => void };

export function currentShoot(batch: Batch) {
    const choices = shoots[batch.flow];
    return choices.find(([id]) => id === batch.scheme) ?? choices[0];
}

export function ShootPicker({ batch, patch }: Props) {
    const [expanded, setExpanded] = useState(false);
    const [editor, setEditor] = useState<"scene" | "extra" | "">("");
    const strip = useRef<HTMLDivElement>(null);
    const choices = shoots[batch.flow];
    const [preview, setPreview] = useState("");
    const applied = currentShoot(batch);
    const custom = !!batch.scene.trim() && batch.scene.trim() !== applied[2];
    const [id, title, description, ratio] = (custom && choices.find(([key]) => key === preview)) || applied;
    const index = choices.findIndex(([key]) => key === id);
    function apply(key: string, scene: string) {
        setPreview("");
        patch({ schema: 2, scheme: key, scene });
    }
    function choose(n: number) {
        const i = (n + choices.length) % choices.length;
        const next = choices[i];
        // 自定义场景预览不改变方案编号，避免把已出图的目标重新计入补齐清单。
        if (custom) setPreview(next[0]);
        else apply(next[0], next[2]);
        if (!expanded) strip.current?.children[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    return <section aria-label="摄影风格" data-flow={batch.flow} className={s.shoots}>
        <header className={s.galleryHead}>
            <h2>拍摄场景</h2>
            <span>{batch.flow === 'fashion' ? '选择预设或自定义场景' : '仅应用于场景图'}</span>
            <div className={s.arrows}>
                <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "收起" : "查看全部"}</button>
                <button type="button" aria-label="上个风格" onClick={() => choose(index - 1)}><ChevronLeft size={17} /></button>
                <button type="button" aria-label="下个风格" onClick={() => choose(index + 1)}><ChevronRight size={17} /></button>
            </div>
        </header>
        <div ref={strip} className={s.strip} data-expanded={expanded}>
            {choices.map(([key, name, hint, aspect], i) => <button key={key} type="button" aria-label={name} aria-pressed={id === key} title={hint} onClick={() => choose(i)}>
                <img src={withBasePath('/studio/shoots/' + key + '.webp')} alt={name + '摄影示例'} />
                {id === key && <Check size={18} strokeWidth={3} />}
                <span>{name}<small>{aspect}</small></span>
                {expanded && <p>{hint}</p>}
            </button>)}
        </div>
        <div className={s.caption} aria-live="polite">
            <strong>{title} · 建议画幅 {ratio}</strong><span>{description}</span>
            {custom && <span>保留自定义场景</span>}
            {custom && <button type="button" className={s.apply} onClick={() => apply(id, description)}>用此方案替换自定义场景</button>}
        </div>
        <div className={s.promptHead}>
            <button type="button" aria-expanded={editor === 'scene'} onClick={() => setEditor(editor === 'scene' ? '' : 'scene')}>{custom ? '编辑自定义场景' : '编辑场景描述'}</button>
            <button type="button" aria-expanded={editor === 'extra'} onClick={() => setEditor(editor === 'extra' ? '' : 'extra')}>补充要求{batch.extra.trim() && ' · 已填写'}</button>
        </div>
        {editor === 'scene' && <textarea autoFocus className={ui.field} rows={3} aria-label="场景要求" placeholder={description} value={batch.scene} onChange={(e) => patch({ scene: e.target.value })} />}
        {editor === 'extra' && <textarea autoFocus className={ui.field} rows={3} aria-label="补充要求" placeholder={batch.flow === 'fashion' ? '例如，手臂不要遮挡衣服' : '例如，保留原包装上的字样'} value={batch.extra} onChange={(e) => patch({ extra: e.target.value })} />}
    </section>;
}

const traits = [['类别','上衣','外套','连衣裙','半身裙','裤装'],['版型','宽松','修身','直筒','A 字形','廓形'],['衣长','短款','常规','中长','长款'],['袖型','无袖','短袖','长袖','落肩'],['领型','圆领','V 领','翻领','高领']];
export function FitEditor({batch,patch}:{batch:Batch;patch:(data:Partial<Batch>)=>void}) {
    return <details className={s.options}><summary>商品版型 <span className={s.hint}>按款设置 · 默认以商品图为准</span></summary>
        {batch.shots.filter(g=>g.role==='garment').map(g=>{
            const update=(values:Partial<typeof g>)=>patch({shots:batch.shots.map(x=>x.id===g.id?{...x,...values}:x)});
            return <div key={g.id} className={s.fit}><strong>{shortName(g)}</strong>
                {traits.map(([label,...opts])=><label key={label}>{label}<select className={ui.field} value={g.traits?.[label]||''} onChange={e=>update({traits:{...g.traits,[label]:e.target.value}})}><option value="">跟随实拍</option>{opts.map(o=><option key={o}>{o}</option>)}</select></label>)}
                <input className={ui.field} aria-label={'重点保留 '+g.name} placeholder="重点保留，如落肩、刺绣、下摆开衩" value={g.fit||''} onChange={e=>update({fit:e.target.value})}/>
            </div>;
        })}
    </details>;
}
