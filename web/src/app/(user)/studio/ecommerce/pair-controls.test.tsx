import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { useState } from 'react';
import { Window } from 'happy-dom';
import { newBatch, pairings, pending, targets, type Batch } from './plan';
import { PairGrid, ReviewGrid } from './pair-grid';
import { ShootPicker } from './shoot-picker';
import { BatchBoard } from './batch-board';
import { IdentityPanel } from './identity-panel';
import { IncomingWork } from './incoming-work';
import { changeShots, impact } from './references';
import { studioTheme } from '@/stores/use-theme-store';

const window = new Window({url:'http://localhost/studio/ecommerce'});
const globals = {window,document:window.document,HTMLElement:window.HTMLElement,Node:window.Node,IS_REACT_ACT_ENVIRONMENT:true};
const descriptors = Object.keys(globals).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)] as const);
Object.assign(globalThis,globals);
after(()=>{
    window.close();
    for(const [k,descriptor] of descriptors) {
        if(descriptor) Object.defineProperty(globalThis,k,descriptor);
        else Reflect.deleteProperty(globalThis,k);
    }
});
const {render,fireEvent}=await import('@testing-library/react/pure');
function sample() {
    const batch=newBatch('fashion');
    batch.shots=['大衣','衬衣','甲','乙','丙'].map((name,i)=>({name,id:name,role:i<2?'garment':'model',dataUrl:'blob:'+name,type:'image/png'}));
    return batch;
}

test('勾选单格、按行列、仅看已选、全选及清空按对应搭配更新出图数量',()=>{
    function Demo(){
        const [batch,set]=useState(sample);
        return <><PairGrid batch={batch} patch={(p:Partial<Batch>)=>set({...batch,...p})}/>
            <output>{pending(targets(batch,[])).length}</output></>;
    }
    const view=render(<Demo/>);
    const count=()=>Number(view.container.querySelector('output')?.textContent);
    try {
        assert.equal(count(),3);
        fireEvent.click(view.getByLabelText('衬衣 × 丙'));assert.equal(count(),6);
        fireEvent.click(view.getByLabelText('切换整组 大衣'));assert.equal(count(),12);
        fireEvent.click(view.getByLabelText('切换整组 丙'));assert.equal(count(),6);
        fireEvent.click(view.getByText('仅看已选'));assert.equal(view.getAllByRole('checkbox').length,2);
        fireEvent.click(view.getByText('一键全选'));assert.equal(count(),18);
        fireEvent.click(view.getByText('清空'));assert.equal(count(),0);
    } finally {view.unmount();}
});

test('审片矩阵按款式和模特分组，三类镜头在同一个格内',()=>{
    const batch=sample();batch.pairs=pairings(batch).all.map(p=>p.key);
    const view=render(<ReviewGrid view="矩阵" items={targets(batch,[])}>{t=><article key={t.id}>{t.label}</article>}</ReviewGrid>);
    try {
        assert.equal(view.container.querySelectorAll('tbody tr').length,2);
        assert.equal(view.container.querySelectorAll('tbody td').length,6);
        for (const cell of view.container.querySelectorAll('td')) assert.equal(cell.children[0].children.length,3);
    } finally {view.unmount();}
});

test('灵感卡跟随摄影流程，切换时保留自定义场景，主动应用后才替换', () => {
    function Demo({ flow }: { flow: Batch['flow'] }) {
        const [batch, set] = useState(() => ({ ...newBatch(flow), scene: '海边傍晚', extra: '保留原色' }));
        return <><ShootPicker batch={batch} patch={(data) => set({ ...batch, ...data })} /><output data-scheme={batch.scheme || ""}>{batch.scene}</output></>;
    }
    for (const flow of ['fashion', 'goods'] as const) {
        const view = render(<Demo flow={flow} />);
        const scene = () => view.container.querySelector('output')?.textContent;
        try {
            const cards = view.getAllByRole('img');
            assert.equal(cards.length, 7);
            assert.equal(new Set(cards.map((img) => img.getAttribute('src'))).size, 7);
            for (const card of cards) assert.match(card.getAttribute('src')!, /\/studio\/shoots\/\w+\.webp$/);
            const choice = view.getByRole('button', { name: flow === 'fashion' ? '法式街拍' : '几何展台' });
            fireEvent.click(view.getByText('查看全部'));
            assert.equal(view.getByText('收起').getAttribute('aria-expanded'), 'true');
            fireEvent.click(choice);
            assert.equal(choice.getAttribute('aria-pressed'), 'true');
            fireEvent.click(view.getByText('收起'));
            fireEvent.click(view.getByText(/补充要求 · 已填写/));
            assert.equal((view.getByLabelText('补充要求') as HTMLTextAreaElement).value, '保留原色');
            assert.equal(scene(), '海边傍晚');
            assert.equal(view.container.querySelector('output')?.dataset.scheme, '');
            fireEvent.click(view.getByText('用此方案替换自定义场景'));
            assert.equal(scene(), choice.title);
            fireEvent.click(view.getByLabelText('上个风格'));
            assert.notEqual(scene(), choice.title);
            fireEvent.click(view.getByLabelText('下个风格'));
            assert.equal(scene(), choice.title);
        } finally { view.unmount(); }
    }
});

test('批量矩阵清空后可重新单选，切换身份锁不改变所选搭配', () => {
    function Demo() {
        const [batch, set] = useState(sample);
        const props = { batch, patch: (data: Partial<Batch>) => set({ ...batch, ...data }), items: targets(batch, []) };
        return <><BatchBoard {...props} /><IdentityPanel {...props} /><output>{pending(props.items).length}</output></>;
    }
    const view = render(<Demo />);
    const count = () => Number(view.container.querySelector('output')?.textContent);
    try {
        fireEvent.click(view.getByText('一键全选'));
        assert.equal(count(), 18);
        fireEvent.click(view.getByText('仅看已选'));
        fireEvent.click(view.getByText('清空'));
        assert.equal(count(), 0);
        fireEvent.click(view.getByLabelText('衬衣 × 丙'));
        assert.equal(count(), 3);
        const lock = view.getByRole('switch') as HTMLInputElement;
        assert.equal(lock.checked, true);
        fireEvent.click(lock);
        assert.equal(lock.checked, false);
        assert.ok(view.getAllByRole('radio').every((button) => button.hasAttribute('disabled')));
        fireEvent.click(lock);
        fireEvent.click(view.getByRole('radio', { name: /均衡保持/ }));
        assert.equal(view.getByRole('radio', { name: /均衡保持/ }).getAttribute('aria-checked'), 'true');
        assert.equal(count(), 3);
    } finally { view.unmount(); }
});

test('更换款式前说明影响，保留手选搭配、其它款的补图和旧版', () => {
    const batch = sample();
    const [first, other] = batch.shots;
    const detail = (id: string) => ({ ...first, id: id + '-detail', role: 'detail', garmentId: id });
    batch.shots.push(detail(first.id), detail(other.id));
    batch.pairs = pairings(batch).all.map((p) => p.key);
    const old = targets(batch, [])[0];
    batch.versions[old.id] = ['旧版'];
    assert.match(impact(batch, first), /3 组搭配.*1 张细节实拍/);
    const updated = { ...batch, ...changeShots(batch, [{ ...first, id: '新款' }], first) };
    assert.equal(pairings(updated).chosen.length, 6);
    assert.deepEqual(updated.shots.filter((s) => s.role === 'detail'), [detail(other.id)]);
    assert.ok(targets(updated, []).some((t) => t.archived && t.versions.includes('旧版')));
});

test('作品带入在确认前不切换批次，取消不写入，跨流程新建不覆盖旧稿', () => {
    const fashion = sample();
    const goods = newBatch('goods');
    goods.shots = [{ ...fashion.shots[0], role: 'product' }, { ...fashion.shots[1], role: 'detail' }];
    const candidate = { id: 'work', kind: 'image' as const, createdAt: 1, status: '成功', model: 'test', prompt: '', url: 'blob:work' };
    for (const action of ['取消', '新建', '替换', '账号已切换']) {
        let last: Batch[] = [];
        function Demo() {
            const [batches, setBatches] = useState([fashion, goods]);
            const [current, setCurrent] = useState(fashion.id);
            const batch = batches.find((b) => b.id === current)!;
            last = batches;
            const book = {
                batches,
                switchTo: (flow: Batch['flow'], id?: string) => setCurrent(id || batches.find((b) => b.flow === flow)!.id),
                create: () => {
                    const next = newBatch(batch.flow);
                    setCurrent(next.id);
                    setBatches([next, ...batches]);
                },
                patch: (value: Partial<Batch>) => setBatches(batches.map((b) => b.id === batch.id ? { ...b, ...value } : b)),
            };
            return <><output>{current}</output><IncomingWork active={() => action !== '账号已切换'} candidate={candidate} book={book} batch={batch} maxRefs={4} onClose={() => {}} /></>;
        }
        const view = render(<Demo />);
        try {
            fireEvent.change(view.getByRole('combobox', { name: '摄影流程' }), { target: { value: 'goods' } });
            if (action === '新建') fireEvent.change(view.getByRole('combobox', { name: '目标批次' }), { target: { value: '' } });
            fireEvent.change(view.getByRole('combobox', { name: '图片用途' }), { target: { value: 'product' } });
            assert.equal(view.container.querySelector('output')?.textContent, fashion.id);
            if (action !== '新建') assert.match(view.getByRole('alert').textContent || '', /将替换已有的商品主图/);
            fireEvent.click(view.getByText(action === '新建' ? '确认带入' : action === '取消' ? '取消' : '确认替换并带入'));
            if (action === '新建') {
                assert.equal(last.length, 3);
                assert.equal(last[0].flow, 'goods');
                assert.equal(last[0].shots[0].workId, 'work');
                assert.deepEqual(last.slice(1), [fashion, goods]);
            } else if (action === '替换') {
                assert.equal(last[1].shots[0].workId, 'work');
                assert.equal(last[1].shots[1], goods.shots[1]);
                assert.equal(last[0], fashion);
            } else {
                assert.equal(view.container.querySelector('output')?.textContent, fashion.id);
                assert.deepEqual(last, [fashion, goods]);
            }
        } finally { view.unmount(); }
    }
});

test('工作室无偏好时用浅色，只有主站或明确选择暗色时才用深色',()=>{
    const initial={theme:'dark' as const,hasPreference:false,setTheme:()=>{}};
    assert.equal(studioTheme(initial),'light');
    assert.equal(studioTheme({...initial,theme:'light'}),'light');
    assert.equal(studioTheme({...initial,hasPreference:true,theme:'light'}),'light');
    assert.equal(studioTheme({...initial,hasPreference:true,theme:'dark'}),'dark');
    assert.equal(studioTheme({...initial,hasPreference:true,theme:'light',hostTheme:'dark'}),'dark');
});
