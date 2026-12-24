import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildInputs, pairings, newBatch, targets, pending, withShots, type Shot } from './plan';
const config={model:'gpt-image-2',channelId:'test',maxRefs:4,quality:'medium',sizes:['1:1','2:3','3:4'],qualities:['medium']};
const shot=(role:string,id:string):Shot=>({role,id,name:id,type:'image/png',dataUrl:'blob:'+id});
function grid(){
    const batch=newBatch('fashion');
    batch.shots=[...['a','b','c'].map(k=>shot('garment',k)),...['1','2','3','4'].map(k=>shot('model',k))];
    return batch;
}
test('单衣多模、单模多衣、全选与手动选配，指定试样后只补缺项',()=>{
    const b=grid(); const {all}=pairings(b);
    assert.equal(pending(targets(b,[])).length,3);
    b.pairs=all.map(p=>p.key);const full=buildInputs(b,targets(b,[]),config);
    assert.equal(full.length,36);assert.equal(new Set(full.map(i=>i.targetId)).size,36);
    assert.ok(full.every(i=>i.refs.length===2 && i.refs[0].role==='garment' && i.refs[1].role==='model'));
    b.pairs=all.filter(p=>p.garment.id==='b').map(p=>p.key);assert.equal(targets(b,[]).length,12);
    b.pairs=all.filter(p=>p.model.id==='2').map(p=>p.key);assert.equal(targets(b,[]).length,9);
    b.pairs=all.slice(0,7).map(p=>p.key);const list=targets(b,[]);assert.equal(list.length,21);
    const [input]=buildInputs(b,[list[8]],config);const success={createdAt:1,input,status:'success',workId:'w'};
    b.shots.reverse();assert.equal(pending(targets(b,[success])).length,20);
    b.pairs=[];const history=targets(b,[success]);assert.equal(pending(history).length,0);assert.equal(history[0].archived,true);
    assert.throws(()=>buildInputs(b,history,config));
});
test('单次请求按款带入补图、版型和背景，不混入其它款',()=>{
    const b=grid();b.shots[0].traits={'版型':'宽松','袖型':'长袖'};
    b.shots.push({...shot('detail','a2'),garmentId:'a'},{...shot('detail','b2'),garmentId:'b'},shot('background','bg'));
    const [one]=buildInputs(b,targets(b,[]),config);
    assert.deepEqual(one.refs.map(r=>r.id),['a','1','a2','bg']);
    assert.match(one.prompt,/图3为图1同款/);assert.match(one.prompt,/图4的背景/);assert.match(one.prompt,/禁止沿用图2/);assert.match(one.prompt,/宽松/);
    b.shots.push({...shot('detail','a3'),garmentId:'a'});assert.throws(()=>buildInputs(b,targets(b,[]),config),/最多支持/);
    b.pairs=[pairings(b).all[4].key];assert.deepEqual(buildInputs(b,targets(b,[]),config)[0].refs.map(r=>r.id),['b','1','b2','bg']);
});
test('替换或切换方案后保留旧版和锁，旧数据不重复生成',()=>{
    const b=grid();delete b.schema;b.shots=[b.shots[0],b.shots[3]];
    const key=b.id+':full:0';b.versions[key]=['old'];b.locked[key]='old';
    assert.equal(targets(b,[])[0].lock,'old');assert.equal(pending(targets(b,[])).length,2);
    Object.assign(b,withShots(b,[shot('garment','x'),b.shots[1]]));b.pairs=pairings(b).all.map(p=>p.key);
    const next=targets(b,[]);assert.equal(pending(next).length,3);assert.equal(next.find(t=>t.id===key)?.archived,true);
    b.scheme='paris';assert.notEqual(targets(b,[])[0].id,next[0].id);
});

test('替换模特保持手选关系，目标换号，清空后不擅自勾选',()=>{
    const b=grid(); const {all}=pairings(b);
    b.pairs=[all[0].key,all[4].key,all[7].key];
    const before=targets(b,[]).map(t=>t.id);
    const replace=(oldId:string,next:Shot)=>Object.assign(b,withShots(b,b.shots.map(s=>s.id===oldId?next:s),{oldId,next}));
    replace('1',shot('model','X'));
    assert.deepEqual(pairings(b).chosen.map(p=>p.garment.id+p.model.id),['aX','bX','b4']);
    assert.equal(targets(b,[]).filter(t=>before.includes(t.id)).length,3);
    b.pairs=[];replace('b',shot('garment','D'));assert.equal(pairings(b).chosen.length,0);
});

test('商品换景仅计入受影响镜头，主图和细节的已完成版本继续有效',()=>{
    const b=newBatch('goods');b.shots=[shot('product','bag'),shot('detail','detail')];b.lines[2].checked=true;
    for(const t of targets(b,[])) b.versions[t.id]=[t.line.title];
    b.scheme='botanical';
    assert.deepEqual(pending(targets(b,[])).map(t=>t.line.key),['scene']);
});
