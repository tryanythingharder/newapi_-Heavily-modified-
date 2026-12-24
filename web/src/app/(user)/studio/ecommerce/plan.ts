import { nanoid } from "nanoid";
import type { StudioInput } from "@/stores/studio-types";

export const shoots = {
    fashion: [
        ['studio','白棚试穿','米白背景，柔光从侧面照亮衣身，清晰呈现肩线、下摆和面料的垂坠感。','2:3'],
        ['paris','法式街拍','浅色石墙和街角，午后斜光，平视跟拍自然步态，留出行进空间。','3:4'],
        ['commute','日系通勤','通透窗光、浅木空间，侧身回眸，柔和低饱和色彩，清晰保留面料质感。','3:4'],
        ['editorial','韩系杂志','浅色单色布景，利落侧光，略低机位，非对称构图与自信姿态。','3:4'],
        ['sport','城市运动','城市运动场，自然硬光，动态跨步，以高速快门定格衣摆。','2:3'],
        ['lookbook','品牌画册','素净建筑背景，柔光，正面平视，人物偏左，右侧预留版面。','3:4'],
        ['fabric','面料特写','微距侧光突出实拍可见的织纹、接缝与光泽，不杜撰材质。','1:1'],
    ],
    goods: [
        ['plain','标准白底','均匀柔光，浅白无缝影棚，商品完整居中，保留自然投影。','1:1'],
        ['plinth','几何展台','暖色几何展台，左上柔光，低机位三分构图，干净的材质反射。','3:4'],
        ['botanical','自然植物','清新绿叶置于后景，斑驳窗光，平视拍摄，不遮挡标签。','3:4'],
        ['home','奶油家居','奶油色家居和亚麻布面，清晨窗光，四十五度俯拍，真实使用情境。','4:3'],
        ['water','清透水感','浅蓝玻璃与水面折射，逆光高光，平视居中，保持商品干燥清晰。','3:4'],
        ['still','杂志静物','对比色纸面，斜向日光，俯拍非对称构图，保持留白。','1:1'],
        ['macro','工艺细节','用实拍特写呈现商品边缘、材质及加工细节，柔和掠射光，微距呈现。','1:1'],
    ],
} as const;

export const templates = {
    fashion: [
        { key: "full", title: "全身试穿", size: "2:3", prompt: "正面自然站姿，从头到脚完整入镜，清晰展示版型、长度和垂坠感。" },
        { key: "half", title: "半身展示", size: "3:4", prompt: "半身近景，柔和侧光，突出服装上身效果，双手不要遮挡服装。" },
        { key: "close", title: "面料细节", size: "1:1", prompt: "只放大衣服实拍图中清晰可见的面料或缝线，保留真实纹理。" },
    ],
    goods: [
        { key: "main", title: "白底主图", size: "1:1", prompt: "纯白背景，商品完整居中，留出均匀边距，只保留自然接触阴影。" },
        { key: "scene", title: "场景图", size: "3:4", prompt: "将商品置于符合实际用途的生活场景，光线自然，道具不要遮盖主体。" },
        { key: "detail", title: "细节图", size: "1:1", prompt: "以商品实拍特写为依据，局部放大清晰可见的材质、结构或工艺。" },
    ],
};
export type Flow = keyof typeof templates;
export type Line = (typeof templates.fashion)[number] & { checked: boolean; count: number };
export type Shot = StudioInput["refs"][number] & { missing?: boolean; garmentId?: string; fit?: string; traits?: Record<string,string>; bytes?: number };
export type IdentityStrength = "strict" | "balanced" | "loose";
export const identityLabel: Record<IdentityStrength, string> = { strict: "严格锁定", balanced: "均衡保持", loose: "宽松参考" };
export type Batch = {
    id: string;
    flow: Flow;
    name: string;
    shots: Shot[];
    scene: string;
    extra: string;
    lines: Line[];
    versions: Record<string, string[]>;
    locked: Record<string, string>;
    selected: string[];
    scheme?: string;
    pairs?: string[];
    notes?: Record<string, string>;
    snapshots?: Record<string, { label: string; refs: Shot[]; line: Line }>;
    identityLock?: boolean;
    identityStrength?: IdentityStrength;
    schema?: 2;
};
export type Attempt = { input?: StudioInput; status: string; workId?: string; createdAt: number; error?: string };
export type Settings = Pick<StudioInput, "model" | "channelId" | "quality"> & { maxRefs: number; sizes: string[]; qualities: string[] };
export type Target = { refs: Shot[]; pair?: string; archived?: boolean; id: string; line: Line; label: string; versions: string[]; lock?: string; latest?: Attempt; blocked: boolean };

export function newBatch(flow: Flow): Batch {
    return {
        schema: 2, id: nanoid(), flow, name: "", shots: [], scene: "", extra: "", versions: {}, locked: {}, selected: [],
        identityLock: true, identityStrength: "strict",
        lines: templates[flow].map((line) => ({ ...line, checked: line.key !== "detail", count: 1 })),
    };
}

export const roles = { fashion: ["garment", "model", "background"], goods: ["product", "detail"] };

export function orderedShots(batch: Batch) {
    return roles[batch.flow].flatMap((role) => batch.shots.filter((shot) => shot.role === role));
}

export function pairKey(garment: Shot, model: Shot) {
    return JSON.stringify([garment.id, model.id]);
}

export function pairings(batch: Batch) {
    const garments = batch.shots.filter(s => s.role === 'garment');
    const models = batch.shots.filter(s => s.role === 'model');
    const all = garments.flatMap(garment => models.map(model => ({ garment, model, key: pairKey(garment, model) })));
    const keys = new Set(batch.pairs ?? all.slice(0, 1).map(p => p.key));
    return { garments, models, all, chosen: all.filter(pair => keys.has(pair.key)) };
}

export function withShots(batch: Batch, shots: Shot[], replacement?: { oldId: string; next: Shot }) {
    if (batch.flow === 'goods') return { shots, schema: 2 as const };
    const before = pairings(batch);
    const next = pairings({ ...batch, shots });
    const updated = (shot: Shot) => replacement && replacement.oldId === shot.id ? replacement.next : shot;
    const selected = new Set(before.chosen.map(({garment,model}) => pairKey(updated(garment),updated(model))));
    const keys = before.all.length ? next.all.filter(p => selected.has(p.key)) : next.all.slice(0,1);
    return { shots, schema: 2 as const, pairs: keys.map(k => k.key) };
}

export const shortName = (shot: Shot) => shot.name.replace(/\.[^.]+$/, '').slice(0,28);

// 旧批次没有一致性字段时默认锁定；非法强度回落到严格锁定。
export function identityOf(batch: Batch) {
    const strength = batch.identityStrength && batch.identityStrength in identityLabel ? batch.identityStrength : "strict";
    return { locked: batch.identityLock !== false, strength: strength as IdentityStrength };
}

// 每组搭配按已勾选镜头与张数计算的出图总数。
export function shotCount(batch: Batch) {
    return batch.lines.reduce((total, line) => total + (line.checked ? line.count : 0), 0);
}

// 图号只由单个搭配决定，重排素材不改变组合或结果归属。
export function targets(batch: Batch, tasks: Attempt[]): Target[] {
    const history = new Map<string, Attempt[]>();
    for (const t of tasks.filter(t => t.input?.source === 'ecommerce' && t.input.targetId?.startsWith(batch.id + ':')).sort((a,b) => b.createdAt - a.createdAt)) {
        const id = t.input!.targetId!;
        if (!history.has(id)) history.set(id, []);
        history.get(id)!.push(t);
    }
    function result(id: string, line: Line, refs: Shot[], label: string, pair?: string, archived = false): Target {
        const attempts = history.get(id) || [];
        const versions = [...new Set([...attempts.flatMap(t => t.status === 'success' && t.workId ? [t.workId] : []), ...(batch.versions[id] || [])])];
        // 同一目标可能有多条请求。任何未决请求都必须先核实，不能被较新的失败记录掩盖。
        const unresolved = attempts.find(task => !['success', 'failed', 'stopped'].includes(task.status));
        const latest = unresolved ?? attempts[0];
        const blocked = Boolean(unresolved);
        return { id, line, refs, label, pair, archived, versions, lock: batch.locked[id], latest, blocked };
    }
    const groups = batch.flow === 'goods' ? [{ pair: '', label: '', refs: orderedShots(batch) }] : pairings(batch).chosen.map(({garment,model,key}) => ({
        pair: key, label: shortName(garment) + ' × ' + shortName(model) + ' · ',
        refs: [garment,model,...batch.shots.filter(s => s.role === 'detail' && s.garmentId === garment.id),...batch.shots.filter(s => s.role === 'background')],
    }));
    const list = groups.flatMap(({refs,label,pair}) => batch.lines.flatMap(line => Array.from({length:line.count},(_,i) => {
        // 白底、实拍细节不使用布景，换景不能把已完成的两类镜头重新计入费用。
        const scheme = batch.flow === 'goods' && line.key !== 'scene' ? 'plain' : batch.scheme || shoots[batch.flow][0][0];
        const key = batch.schema === 2 ? [JSON.stringify([refs.map(s=>s.id),scheme])] : [];
        const id = [batch.id,...key,line.key,i].join(':');
        return result(id,line,refs,label+line.title+(line.count>1?' '+(i+1):''),pair);
    })));
    const present = new Set(list.map(t=>t.id));
    for (const id of new Set([...history.keys(), ...Object.keys(batch.versions)])) {
        if (present.has(id)) continue;
        const snapshot = batch.snapshots?.[id];
        const input = history.get(id)?.[0].input;
        const line = snapshot?.line || batch.lines.find(l=>id.split(':').at(-2)===l.key) || batch.lines[0];
        list.push(result(id, line, snapshot?.refs || input?.refs || [], snapshot?.label || input?.label || line.title, undefined, true));
    }
    return list;
}

export function pending(items: Target[]) {
    return items.filter((item) => !item.archived && item.line.checked && !item.lock && !item.blocked && !item.versions.length && item.latest?.status !== "success");
}

export function sizeFor(line: Line, sizes: string[]) {
    if (sizes.includes(line.size)) return line.size;
    const [w, h] = line.size.split(":").map(Number);
    return sizes.find((s) => {
        const [x, y] = s.split("x").map(Number);
        return w * y === h * x;
    }) || sizes[0] || "";
}

// 模特身份锚点：同一模特的全部服装/镜头共用其主图，跨服装与跨镜头都不得换人。
function identityPrompt(batch: Batch, refs: Shot[]) {
    const index = refs.findIndex((r) => r.role === "model");
    const { locked, strength } = identityOf(batch);
    if (index < 0 || !locked) return "";
    const anchor = "图" + (index + 1);
    const detail = strength === "strict"
        ? "严格复刻" + anchor + "的脸型、五官比例、发型、肤色与身形，禁止美颜改脸、改变年龄感或替换为其他人物。"
        : strength === "balanced"
            ? "保持" + anchor + "的脸型、五官比例、发型、肤色与身形，只允许光影与妆容带来的自然差异。"
            : "保持" + anchor + "的整体辨识度，表情、妆造与姿态可自由发挥，但脸型、发型与肤色特征不得明显改变。";
    return "【模特身份锁定】" + anchor + "（模特主图）是该模特在本次全部服装与全部镜头中唯一的身份锚点：" + detail + "不同服装、场景或镜头都不得更换模特身份，禁止混入其他模特的脸部或身体特征。";
}

export function promptFor(batch: Batch, line: Line, refs: Shot[]) {
    const fashion = batch.flow === 'fashion';
    const background = refs.findIndex(r => r.role === 'background');
    const preset = shoots[batch.flow].find(s=>s[0]===batch.scheme);
    const scene = batch.scene.trim() || preset?.[2] || (batch.schema===2?shoots[batch.flow][0][2]:'');
    return [
        fashion ? '图1是商品服装，是裁剪结构和版型的唯一主依据。图2仅为人物参考，保留图2的脸、发型、肤色、身体比例与姿态。完整替换目标部位原衣物，禁止沿用图2原服的剪裁、轮廓、颜色、纹理和印花。按图1重建肩线、领型、门襟、纽扣、袖长袖口、腰线、裤腿或裙摆、衣长与下摆。允许宽松衣身、长袖及下摆超出原衣物区域，保持商品原有松量、垂坠、色彩和图案位置。' : '图1是商品主体。'+(refs.length>1?'图2起为同一商品的多角度和细节实拍。':'')+'不添加人物，保持商品外形、比例、包装、颜色和标识。',
        fashion && Object.entries(refs[0]?.traits || {}).filter(([,v])=>v).map(([k,v])=>k+'：'+v).join('，'),
        fashion && refs[0]?.fit?.trim() && '商品版型补充：'+refs[0].fit.trim(),
        fashion && refs.map((r,i)=>r.role==='detail'?'图'+(i+1)+'为图1同款补充实拍，仅补充真实细节。':'').join(''),
        fashion && identityPrompt(batch, refs),
        fashion && background>=0 && '仅采用图'+(background+1)+'的背景环境。',
        (fashion || line.key==='scene') && (scene || (fashion && background<0?'简洁影棚背景。':'')),
        line.prompt.trim(),batch.extra.trim(),
        '镜头要求优先于场景描述。仅呈现实拍中可见的细节，不臆造不可见的结构、文字、配件或功能，不添加水印、宣传语或新标志。',
    ].filter(Boolean).join('\n');
}

export function problem(batch: Batch, items: Target[], settings: Settings) {
    if (batch.flow==='fashion' && (!batch.shots.some(s=>s.role==='garment') || !batch.shots.some(s=>s.role==='model'))) return '请先添加衣服白底图和模特图';
    if (batch.flow==='goods' && !batch.shots.some(s=>s.role==='product')) return '请先添加商品主图';
    if (!items.length) return '请勾选搭配和镜头';
    if (!settings.model || !settings.sizes.length || !settings.qualities.includes(settings.quality)) return '请选择支持出图的模型、比例和画质';
    for (const item of items) {
        const refs = item.refs;
        if (item.archived || item.lock || item.blocked) return '请先解锁或确认已有任务的状态';
        if (refs.some(r=>!r.dataUrl)) return item.label+' 的参考图已失效，请替换或移除';
        if (refs.length>settings.maxRefs) return item.label+' 每次最多支持 '+settings.maxRefs+' 张参考图，请移除多余补图或更换模型';
        if (refs.reduce((n,r)=>n+(r.bytes||0),0)>24*1024*1024) return item.label+' 的参考图合计超过 24 MB';
        if (item.line.key==='detail' && !refs.some(r=>r.role==='detail')) return '细节图需要另加实拍特写，请补图或取消勾选细节图';
        if (!item.line.prompt.trim()) return '请填写所选模板的提示词';
    }
    return '';
}

export function buildInputs(batch: Batch, items: Target[], settings: Settings): StudioInput[] {
    const error = problem(batch,items,settings);
    if (error) throw new Error(error);
    const {model,channelId,quality}=settings;
    return items.map(({line,label,id,versions,refs})=>({
        kind:'image',source:'ecommerce',targetId:id,label:[batch.name.trim(),label].filter(Boolean).join(' · '),
        prompt:promptFor(batch,line,refs),model,channelId,quality,size:sizeFor(line,settings.sizes),refs,
        parentId:versions[0] || refs[0].workId,
    }));
}
