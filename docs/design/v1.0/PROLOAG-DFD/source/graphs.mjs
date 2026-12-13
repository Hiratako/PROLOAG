import { actorNames, er, areaLink, flowLink, recordLink, screenLink, kindLabels, classify } from "./common.mjs";

export function dataNode(id,column,data,base) {
  const r=data.entities.get(id);
  if(!r){
    const [title,summary]=actorNames[id];
    return {id,column,title,summary,kind:"actor",tone:["notebooklm","google-docs","google-sheets"].includes(id)?"lilac":"amber"};
  }
  const encoded=encodeURIComponent(id);
  return {id,column,title:r.title,summary:r.summary,kind:r.kind,store:r.storage,json:r.json,link:recordLink(base,id),
    label:"ERのデータ辞書を開く",area:er(base,"domains/"+r.domain+".html#n-"+encoded),
    screens:base+"operations.html?entity="+encoded,refs:r.refs,
    keys:r.fields.flatMap(([name,,role],i)=>["id","ref","key","version"].includes(role)?
      [[name,er(base,"dictionary.html#f-"+encoded+"-"+i)]]:[])};
}

export function operationGraph(flow,data,base) {
  const inIds=new Set(),outIds=new Set();
  const steps=flow.steps.map(step=>({
    id:"step:"+step.id,kind:"process",column:1,title:step.title,summary:step.detail,keyHint:step.when||"操作の詳細",
    link:"#step-"+step.id,label:"この処理の詳しい入出力",refs:step.refs
  }));
  for(const step of flow.steps){
    for(const [id] of step.inputs) if(!id.startsWith("step:")) inIds.add(id);
    for(const [id] of step.outputs) if(!id.startsWith("step:")) outIds.add(id);
  }
  const nodes=[...steps,
    ...[...inIds].filter(id=>!outIds.has(id)).map(id=>dataNode(id,0,data,base)),
    ...[...outIds].map(id=>dataNode(id,2,data,base))];
  const nodeById=new Map(nodes.map(node=>[node.id,node]));
  const seen=new Set();
  const edges=[];
  function add(from,to,content,step,kind) {
    const signature=JSON.stringify([from,to,content]);
    if(seen.has(signature))return;
    seen.add(signature);
    edges.push({id:"a-"+edges.length,from,to,kind,keys:content,note:step.when||step.detail,refs:step.refs});
  }
  for(const step of flow.steps){
    const self="step:"+step.id;
    for(const [other,payload] of step.inputs) add(other,self,payload,step,classify(nodeById.get(other),"in"));
    for(const [other,payload] of step.outputs) add(self,other,payload,step,classify(nodeById.get(other),"out"));
  }
  return {nodes,edges};
}

function groupsFor(flowGraph,data,base) {
  const nodes=new Map(flowGraph.nodes.map(n=>[n.id,n]));
  const groups=new Map();
  const get=(item,direction)=>{
    if(item.kind==="process")return item.id;
    const actor=item.kind==="actor";
    const identity=actor? item.id : data.entities.get(item.id).domain;
    const name=actor? item.title : data.erDomains.get(identity)?.title || "実装の保存先";
    const groupId=(direction==="in"?"input-":"output-")+identity;
    if(!groups.has(groupId)){
      groups.set(groupId,{id:groupId,column:direction==="in"?0:2,kind:actor?"actor":"record",title:name,
        summary:actor?item.summary:"このER領域の保存データ・派生物のうち、関係する項目を表示しています。",
        subtitle:actor?kindLabels.actor:direction==="in"?"ERから読む・参照":"ERへ書く・生成",
        link:actor?null:er(base,"domains/"+identity+".html"),label:"ER領域の詳細を開く",existing:new Set(),keys:[],tone:actor?"amber":"pine"});
    }
    const group=groups.get(groupId);
    if(!actor && !group.existing.has(item.id)){
      group.existing.add(item.id);
      group.keys.push([item.title,item.link]);
    }
    return groupId;
  };
  const endpoints=flowGraph.edges.filter(e=>!(e.from.startsWith("step:")&&e.to.startsWith("step:"))).map(edge=>{
    const input=!edge.from.startsWith("step:");
    const side=nodes.get(input?edge.from:edge.to);
    const group=get(side,input?"in":"out");
    return {group,kind:edge.kind,keys:edge.keys,input};
  });
  return {groups:[...groups.values()].map(({existing,...node})=>node),endpoints};
}

export function aggregate(mode,regions,data,base) {
  const nodes=new Map(),arch=new Map();
  for(const region of regions){
    for(const operation of region.flows){
      const graph=operationGraph(operation,data,base);
      const layer=groupsFor(graph,data,base);
      for(const group of layer.groups){
        const current=nodes.get(group.id);
        if(current){
          const names=new Set(current.keys.map(item=>item[0]));
          for(const label of group.keys) if(!names.has(label[0])){
            current.keys.push(label);
            names.add(label[0]);
          }
        }else nodes.set(group.id,group);
      }
      const pid=mode==="overview"?region.id:operation.id;
      if(!nodes.has(pid)) nodes.set(pid,{
        id:pid,column:1,kind:"process",title:mode==="overview"?region.title:operation.title,
        summary:mode==="overview"?region.summary:operation.summary,
        keyHint:mode==="overview"?region.flows.length+" 操作":operation.steps.length+" 処理",
        link:mode==="overview"?areaLink(base,region.id):flowLink(base,operation.id),
        label:mode==="overview"?"領域別の図を開く":"操作別の詳細図を開く",
        keys:[]
      });
      for(const e of layer.endpoints){
        const from=e.input?e.group:pid;
        const to=e.input?pid:e.group;
        const k=JSON.stringify([from,to,e.kind]);
        if(!arch.has(k)) arch.set(k,{from,to,kind:e.kind,labels:new Set(),operations:new Map()});
        const t=arch.get(k);
        t.labels.add(e.keys);
        t.operations.set(operation.id,[operation.title,flowLink(base,operation.id)]);
      }
    }
  }
  const edges=[...arch.values()].map((e,i)=>({id:"a-"+i,from:e.from,to:e.to,kind:e.kind,
    label:e.operations.size>1?e.operations.size+" 操作":[...e.labels][0],
    keys:[...e.labels].join(" ／ "),
    note:"記載されたデータを受け渡す操作を詳細図から開けます。",
    related:[...e.operations.values()],refs:[]}));
  return {nodes:[...nodes.values()],edges};
}

export function boundary(data) {
  const layout=aggregate("overview",data.areas,data,"");
  const nodes=new Map();
  const byId=new Map(layout.nodes.map(node=>[node.id,node]));
  const descriptions={
    "input-person":["利用者・ブラウザー","入力フォーム、画面操作、貼り付け、設定の選択を受け取る。"],
    "input-files":["利用者のファイル・端末入力","CSV・JSON・Markdown・画像・PDF・音声、現在日時、マイク音声を処理に渡す。"],
    "input-stores":["PCとブラウザーの保存データ","正本、作業中の設定、キャッシュ、元ファイルと操作履歴を読み込む。"],
    "input-remote":["外部サービスからの応答","Google・NotebookLMの外部IDや照合結果、生成音声を受け取る。"],
    "output-person":["画面・手動受け渡し","集計、エラー、確認結果、利用者がコピーする相談資料を表示する。"],
    "output-files":["利用者の出力先","CSV・ZIP・TXT・音声・変換結果を保存先またはブラウザーへ渡す。"],
    "output-stores":["PCとブラウザーの保存データ","正本、下書き、ジョブ、受領履歴や画面設定を作成・更新する。"],
    "output-remote":["Google・NotebookLM","利用者が選択や確認を行った共有内容、接続情報、対象記事の情報を外部へ渡す。"],
    "app":["PROLOAG ローカル版","操作の受付、形式・ID・版の確認、保存、集計、可視化、外部との照合、復旧を行う。"],
    "input-workers":["ローカルワーカーの結果","PC内のプロセスから状態や処理結果を受け取る。"],
    "output-workers":["ローカルワーカーへ渡す設定","PC内で扱う原本、出力条件、録音・認識・変換の指示を渡す。"]
  };
  function fold(node){
    let label;
    if(node.kind==="process")label="app";
    else{
      const [direction,...parts]=node.id.split("-");
      const name=parts.join("-");
      if(name==="local-worker")label=direction+"-workers";
      else if(["notebooklm","google-docs","google-sheets"].includes(name))label=direction+"-remote";
      else if(node.kind==="record")label=direction+"-stores";
      else if(["local-input","local-output","windows-mic","clock"].includes(name))label=direction+"-files";
      else label=direction+"-person";
    }
    if(!nodes.has(label)){
      const [title,summary]=descriptions[label];
      const app=label==="app";
      nodes.set(label,{id:label,title,summary,column:app?1:label.startsWith("input")?0:2,kind:app?"process":label.endsWith("-stores")?"record":"actor",
        link:app?"map.html":label.endsWith("-stores")?er("","dictionary.html"):null,
        label:app?"領域ごとの全体図":label.endsWith("-stores")?"ERのデータ辞書":null,keys:[]});
    }
    return label;
  }
  const passed=new Map();
  for(const edge of layout.edges){
    const from=fold(byId.get(edge.from)),to=fold(byId.get(edge.to));
    const key=from+"|"+to+"|"+edge.kind;
    if(!passed.has(key))passed.set(key,{from,to,kind:edge.kind,list:new Set(),refs:new Map()});
    const e=passed.get(key);
    for(const label of edge.keys.split(" ／ "))e.list.add(label);
    for(const r of edge.related)e.refs.set(r[1],r);
  }
  return {nodes:[...nodes.values()],edges:[...passed.values()].map((e,i)=>({
    id:"a-"+i,from:e.from,to:e.to,kind:e.kind,label:e.refs.size+" 操作",
    keys:[...e.list].slice(0,6).join(" ／ "),
    note:"ここに示した受け渡しの詳細を、操作別DFDで確認できます。",
    related:[...e.refs.values()],refs:[]
  }))};
}
