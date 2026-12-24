import assert from "node:assert/strict";
import { test } from "node:test";
import { createZip } from "@/lib/zip";
import { CanvasNodeType as Kind } from "../../types";
import { checkLimits, connect, fromDocument, needsFullEditor, orderedRefs, restoreResult, setRole, syncReferences, toDocument } from "../graph";
import { createJsonBackup, createZipBackup, readCanvasBackup } from "../backup";
import { createEmptyCanvasDocument } from "../schema";
import { buildStarterTemplateGraph } from "../lib/templates";
import type { CanvasDocumentV1, CanvasNodeKind, CanvasPersistedNode } from "../types";

function fixture(): CanvasDocumentV1 {
    const kinds: CanvasNodeKind[] = ["text", "image", "image", "video", "audio", "video", "group", "text"];
    const nodes: CanvasPersistedNode[] = kinds.map((type, i) => ({
        id: String(i), type, position:{x:i*43, y:i*21}, width:200, height:150,
        data: {kind:type, title:"卡片" + i, groupId:i < 6 ? "6" : undefined},
    }));
    Object.assign(nodes[0].data, {text:"第一幕", textVariant:"script"});
    Object.assign(nodes[7].data, {text:"便签", textVariant:"note"});
    nodes[6].data.groupColor = "violet";
    nodes[1].data.media = {source:"local-blob",blobId:"image:one",name:"一.png",mimeType:"image/png",bytes:3};
    nodes[2].data.media = {source:"external-url",url:"/image.png"};
    nodes[3].data.videoDuration = 3.25;
    nodes[4].data.audioDuration = 1.5;
    const data = nodes[5].data;
    Object.assign(data, {status:"succeeded", taskId:"existing", clientRequestId:"request", startedAt:100, progress:100,
        actualQuota:10, estimatedCost:2, refundHint:false, billingStatus:"settled", pickStatus:"pick", stylePreset:"film",
        media:{source:"task-artifact",taskId:"task",artifactKey:"result",cachedUrl:"/task.mp4",fromLibrary:true},
        genParams:{kind:"v",groupId:"studio",modelId:"model",modelName:"名称",mode:"keyframes",prompt:"@图片1",negativePrompt:"模糊",ratioId:"4:3",resolutionId:"720p",duration:5,generateAudio:true,count:2},
        refOrder:["inline:a", "edge:4", "edge:1", "edge:2"],
        inlineRefs:[{id:"a", kind:"image",role:"reference",title:"附件",media:nodes[1].data.media}],
        resultHistory:[{id:"h",createdAt:1,status:"succeeded",media:{source:"local-blob",blobId:"video:old",name:"old.mp4",mimeType:"video/mp4",bytes:3}}],
    });
    return {...createEmptyCanvasDocument("测试", "local"), version:8, stylePreset:"cinematic", nodes,
        edges: (["prompt","first_frame","last_frame","continuation","reference"] as const).map((role,i) => ({role,id:String(i),source:String(i),target:"5"}))};
}
const save = async (key: string) => "blob:" + key;
const serialized = (v:unknown) => JSON.parse(JSON.stringify(v));

test("原版图与宿主无损往返，五种边、音视频、便签剧本、结算、历史、混合引用顺序和项目修订号均保留", () => {
    const doc = fixture(), project = fromDocument(doc);
    assert.deepEqual(serialized(toDocument(project)), serialized(doc));
    assert.equal(project.nodes[5].metadata?.firstFrameNodeId, "1");
    assert.equal(project.nodes[5].metadata?.lastFrameNodeId, "2");
    assert.deepEqual(orderedRefs(project,project.nodes[5]).map(r => r.key), doc.nodes[5].data.refOrder!);
    project.nodes[0].metadata!.content = "第二幕";
    assert.equal(toDocument(project).nodes[0].data.text,"第二幕");
});

test("JSON 单独导入两次分配独立项目和素材键，缺失提示涵盖历史与内联且不重复计数", async () => {
    const original = fromDocument(fixture());
    const {blob, missing} = createJsonBackup(original);
    assert.equal(missing,2);
    const a = await readCanvasBackup(blob,save), b = await readCanvasBackup(blob,save);
    const project = a.projects[0];
    assert.equal(a.missing,2);
    assert.notEqual(project.id,b.projects[0].id);
    assert.notEqual(project.nodes[1].metadata?.storageKey, b.projects[0].nodes[1].metadata?.storageKey);
    assert.equal(project.revision,undefined);
    assert.equal(project.nodes[5].metadata?.videvo?.billingStatus,"settled");
});

test("ZIP 导入不覆盖原图，保留高级节点与嵌套本地文件，同一素材的所有引用指向副本", async () => {
    const original = fromDocument(fixture());
    original.nodes.push({...original.nodes[0],id:"advanced",type:Kind.Director,metadata:{directorProject:{tracks:[1,2]}}});
    assert.equal(needsFullEditor(original),true);
    assert.throws(() => createJsonBackup(original),/ZIP/);
    const {blob, missing} = await createZipBackup([original],async k => new Blob(["abc"],{type:k.startsWith("image:")?"image/png":"video/mp4"}));
    assert.equal(missing,0);
    const saved = new Map<string,Blob>();
    const result = await readCanvasBackup(blob,async (key,data) => { saved.set(key,data); return save(key); });
    const project = result.projects[0];
    assert.equal(result.missing,0);
    assert.equal(saved.size,2);
    const key = project.nodes[1].metadata!.storageKey!;
    assert.notEqual(key,"image:one");
    assert.equal(await saved.get(key)?.text(),"abc");
    assert.equal(saved.get(key)?.type,"image/png");
    const ref = project.nodes[5].metadata!.videvo!.inlineRefs![0];
    assert.equal(ref.media.source === "local-blob" && ref.media.blobId,key);
    assert.deepEqual(project.nodes.at(-1)?.metadata?.directorProject,{tracks:[1,2]});
    assert.equal(original.nodes[1].metadata?.storageKey,"image:one");
});

test("错误版本、损坏图、非法地址在写入素材前拒绝，缺少文件时返回警告",async () => {
    const project = fromDocument(fixture());
    let writes = 0;
    const never = async () => { writes++; return ""; };
    const backup = await createZipBackup([project],async () => null);
    assert.equal((await readCanvasBackup(backup.blob,never)).missing,2);
    const invalid = await createZip([{name:"projects.json", data:JSON.stringify({app:"infinite-canvas",version:3,projects:[{project,files:[]},{project:{...project,nodes:[]},files:[]}]})}]);
    await assert.rejects(readCanvasBackup(invalid,never));
    for (const input of [{schemaVersion:2}, {app:"unknown"}, {...fixture(),nodes:[{...fixture().nodes[1],data:{kind:"image",media:{source:"external-url",url:"javascript:bad"}}}]}]) {
        await assert.rejects(readCanvasBackup(new Blob([JSON.stringify(input)]),never));
    }
    assert.equal(writes,0);
});

test("节点、连线、混合引用、历史上限，拒绝环和音频接图，删除时清理顺序，首尾帧排他", () => {
    const p = fromDocument(fixture());
    assert.throws(() => checkLimits({...p,nodes:Array(501).fill(p.nodes[0])}),/500/);
    assert.throws(() => checkLimits({...p,connections:Array(2001).fill(p.connections[0])}),/2000/);
    assert.throws(() => checkLimits({...p,connections:Array(80).fill(p.connections[1])}),/80/);
    assert.throws(() => connect(p,"5","1"),/循环/);
    assert.throws(() => connect(p,"4","1"),/不支持/);
    const next = setRole(p,"5","inline:a","first_frame");
    assert.equal(next.connections[1].role,"reference");
    assert.equal(next.nodes[5].metadata?.firstFrameNodeId,undefined);
    assert.deepEqual(syncReferences({...p,connections:[]}).nodes[5].metadata?.videvo?.refOrder,["inline:a"]);
    const item = p.nodes[5].metadata!.videvo!.resultHistory![0];
    assert.equal(restoreResult(p.nodes[5],item).metadata?.storageKey,"video:old");
    assert.notEqual(restoreResult(p.nodes[5],item,true).id,"5");
    p.nodes[5].metadata!.videvo!.resultHistory = Array(17).fill(item);
    assert.throws(() => checkLimits(p),/16/);
});

test("三个原版开局模板可直接转为宿主项目并备份", () => {
    for (const name of ["first-last-transition", "style-quad-draw", "three-shot-ad"] as const) {
        const graph = buildStarterTemplateGraph(name);
        const project = fromDocument({...createEmptyCanvasDocument(name), ...graph});
        assert.equal(toDocument(project).edges.length,graph.edges.length);
        assert.ok(project.nodes.some(n => n.type === Kind.Group));
    }
});
