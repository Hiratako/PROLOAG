import { h, words, evidence, heading, shell, er, recordLink, screenLink, areaLink, flowLink, indexFilter, actorNames } from "./common.mjs";
import { diagram, arrowsTable } from "./diagram.mjs";
import { aggregate, operationGraph, boundary } from "./graphs.mjs";

const crumb=["全体図","index.html"];
const chips=links=>'<div class="dfd-chips">'+links.map(([text,link])=>'<a href="'+h(link)+'">'+h(text)+'</a>').join("")+'</div>';
const panelStats=(total,kind)=>'<div class="counter-strip"><span><b>'+total+'</b> '+h(kind)+'</span></div>';
const counts=(data)=>'<dl class="hero-counts"><div><dt>領域</dt><dd>'+data.areas.length+'</dd></div><div><dt>操作別DFD</dt><dd>'+data.flows.length+
  '</dd></div><div><dt>データの受け渡し</dt><dd>'+data.arrows+'</dd></div><div><dt>画面</dt><dd>31<span> ＋ ホーム</span></dd></div></dl>';

function overviewCore() {
  return '<div class="hero-core dfd-core"><div class="core-title">保存したデータの行き先</div>'+
    '<a href="screens.html"><i></i><strong>利用者の入力・選択</strong><code>画面から探す</code></a><span class="core-segment"></span>'+
    '<a href="operations.html"><i></i><strong>確認・保存・変換</strong><code>操作別DFD</code></a><span class="core-segment"></span>'+
    '<a href="'+er("")+'"><i></i><strong>ファイル・履歴・成果物</strong><code>ER図集</code></a>'+
    '<div class="core-more"><a href="#overview">領域間の受け渡しを見る ↓</a></div></div>';
}

function areaCards(data) {
  return data.areas.map((area,i)=>'<a class="domain-card tone-'+i%6+'" href="'+areaLink("",area.id)+'"><div><h3>'+h(area.title)+
    '</h3><span aria-hidden="true">↗</span></div><p>'+h(area.summary)+'</p><small>'+area.flows.length+' 操作別DFD</small></a>').join("");
}

export function home(data) {
  const layout=boundary(data);
  const graph=diagram({name:"overview-graph",...layout,base:"",mode:"overview",caption:"利用者・PC・外部サービスのデータの流れ",wide:true});
  const body='<main id="main"><section class="hero"><div class="wrap hero-grid"><div class="hero-intro"><p class="edition">現行ローカル版</p>'+
    '<h1>PROLOAG の<br>データの流れ</h1><p class="hero-lead">入力から保存・計算・出力へ。画面・操作・保存データのどこからでもたどれます。</p>'+
    '<div class="callouts"><a class="button primary" href="#overview">全体図を見る</a><a class="button inverse" href="operations.html">操作を検索</a></div></div>'+
    overviewCore()+'</div><div class="wrap">'+counts(data)+'</div></section>'+
    '<div class="wrap home-body"><section id="overview" class="section"><div class="section-head"><div><h2>全体図</h2>'+
    '<p>アプリとその周囲でデータを受け渡す先を示します。領域別の全体図と、各矢印に対応する操作別DFDへ進めます。</p></div>'+
    '<a class="button subtle" href="map.html">領域ごとの全体図 ↗</a></div>'+graph.body+
    arrowsTable(layout.edges,layout.nodes,{title:"アプリの境界を越える受け渡し",expanded:false})+'</section>'+
    '<section id="domains" class="section"><div class="section-head"><div><h2>領域別の図</h2><p>各領域の操作と、使う保存データ・外部サービスの関係を開きます。</p></div></div>'+
    '<div class="domain-grid">'+areaCards(data)+'</div></section><section class="section routes"><h2>別の入口</h2><div>'+
    '<a href="operations.html"><strong>操作別の詳細図</strong><span>入力・保存・集計・送信を操作名やキーで検索</span></a>'+
    '<a href="'+er("","dictionary.html")+'"><strong>ERのデータ辞書</strong><span>保存先・キーと、そのデータを使う処理から逆引き</span></a>'+
    '</div></section></div></main>';
  return shell("全体図",body,{model:{graph:graph.model}});
}

function operationCard(flow,area,data,base="",filter=false) {
  const outputs=Object.keys(flow.usage);
  const dictionary=outputs.flatMap(id=>{
    const entity=data.entities.get(id);
    return entity ? [entity.title,entity.storage,entity.fields.map(f=>f[0])] : [];
  });
  const screenNames=flow.screens.map(id=>data.screens.get(id).title);
  const filters=' data-dfd-item data-area="'+h(area.id)+'" data-entities="'+h(outputs.join(" "))+'" '+
    'data-search="'+h(words([flow.id,flow.title,flow.summary,area.title,dictionary,screenNames,flow.steps.flatMap(s=>[s.title,s.inputs.map(a=>a[1]),s.outputs.map(a=>a[1])])]))+'"';
  return '<article class="operation-card"'+(filter?filters:"")+'><h3><a href="'+flowLink(base,flow.id)+'">'+h(flow.title)+'</a></h3><p>'+h(flow.summary)+
    '</p><div class="operation-card-footer"><small>'+h(area.title)+'</small>'+
    chips(flow.screens.map(id=>[data.screens.get(id).title,base+"screens.html#screen-"+id]))+'</div></article>';
}

export function operations(data) {
  const body='<main id="main" class="wrap book">'+heading("操作別の詳細図",
    "操作名、画面名、データ名で検索できます。検索結果から、実際に渡すデータと保存先を開けます。",
    [crumb,["操作別の詳細図",null]])+indexFilter("操作・データを検索",data.areas,"例　タイマー、OCR、task_id、共有")+
    '<div class="operation-grid">'+data.areas.flatMap(area=>area.flows.map(flow=>operationCard(flow,area,data,"",true))).join("")+'</div></main>';
  return shell("操作別の詳細図",body,{active:"operations",model:{search:"operations",entities:Object.fromEntries(
    [...data.entities].map(([id,item])=>[id,item.title]))}});
}

export function domain(area,data) {
  const base="../";
  const layout=aggregate("domain",[area],data,base);
  const graph=diagram({name:"domain-graph",...layout,base,caption:area.title});
  const cards=area.flows.map(flow=>operationCard(flow,area,data,base)).join("");
  const body='<main id="main" class="wrap book">'+heading(area.title,area.summary,
    [crumb,["領域別","index.html#domains"],[area.title,null]],base,panelStats(area.flows.length,"操作別DFD"))+
    graph.body+arrowsTable(layout.edges,layout.nodes,{title:"受け渡すデータと関連操作",expanded:false})+
    '<section class="section"><div class="section-head"><div><h2>操作別の詳細図</h2>'+
    '<p>各図でデータの内容、保存場所、失敗時の扱いまで確認できます。</p></div></div><div class="operation-grid">'+cards+'</div></section></main>';
  return shell(area.title,body,{base,active:"domains",model:{graph:graph.model}});
}

function operationSteps(flow,layout) {
  const nodeMap=new Map(layout.nodes.map(n=>[n.id,n]));
  const describe=(edges,other)=>edges.map(edge=>{
    const source=nodeMap.get(edge[other]);
    return '<li>'+(source.link?'<a href="'+h(source.link)+'">'+h(source.title)+'</a>':'<strong>'+h(source.title)+'</strong>')+
      ' <span>'+h(edge.keys)+'</span></li>';
  }).join("");
  return '<ol class="operation-steps">'+flow.steps.map(step=>{
    const id="step:"+step.id;
    const ins=describe(layout.edges.filter(e=>e.to===id),"from");
    const outs=describe(layout.edges.filter(e=>e.from===id),"to");
    return '<li id="step-'+step.id+'"><h3>'+h(step.title)+'</h3>'+ (step.when?'<p class="trigger">きっかけ '+h(step.when)+'</p>':"")+
      '<p>'+h(step.detail)+'</p><div class="step-payloads"><div><h4>受け取るデータ</h4><ul>'+(ins||'<li>図の処理内で生成</li>')+
      '</ul></div><div><h4>渡すデータ</h4><ul>'+(outs||'<li>処理内で利用</li>')+'</ul></div></div>'+
      evidence(step.refs)+'</li>';
  }).join("")+'</ol>';
}

export function operation(flow,area,data) {
  const base="../";
  const layout=operationGraph(flow,data,base);
  const graph=diagram({name:"operation-graph",...layout,base,caption:flow.title});
  const scope=chips(flow.screens.flatMap(id=>[[data.screens.get(id).title,base+"screens.html#screen-"+id],
    ["ERの画面対応",screenLink(base,id)]]));
  const branches=flow.branches?.length?'<section class="section exceptions"><h2>分岐と中断時の扱い</h2><dl>'+
    flow.branches.map(([condition,note])=>'<div><dt>'+h(condition)+'</dt><dd>'+h(note)+'</dd></div>').join("")+'</dl></section>':"";
  const neighbors=area.flows.filter(item=>item.id!==flow.id).slice(0,6);
  const body='<main id="main" class="wrap book">'+heading(flow.title,flow.summary,[crumb,[area.title,"domains/"+area.id+".html"],
    [flow.title,null]],base,'<div class="scope-note"><strong>対応画面</strong>'+scope+'</div>')+graph.body+arrowsTable(layout.edges,layout.nodes)+
    '<section class="section"><div class="section-head"><h2>処理ごとの入出力</h2></div>'+operationSteps(flow,layout)+'</section>'+
    branches+(neighbors.length?'<section class="section"><h2>同じ領域の操作</h2>'+chips(neighbors.map(op=>[op.title,flowLink(base,op.id)]))+'</section>':"")+'</main>';
  return shell(flow.title,body,{base,active:"operations",model:{graph:graph.model}});
}

export function overviewMap(data) {
  const layout=aggregate("overview",data.areas,data,"");
  const graph=diagram({name:"area-map",...layout,mode:"domain",caption:"処理領域・保存データ・入出力先",wide:true});
  const body='<main id="main" class="wrap book">'+heading("領域ごとの全体図",
    "中央の処理領域と、左右の入出力先を結びます。矢印を選ぶと具体的な操作別DFDを開けます。",
    [crumb,["領域ごとの全体図",null]])+graph.body+arrowsTable(layout.edges,layout.nodes,{expanded:false})+"</main>";
  return shell("領域ごとの全体図",body,{model:{graph:graph.model}});
}

export function screens(data) {
  const sections=[...new Set([...data.screens.values()].map(page=>page.group))];
  const entitiesList=entities=>entities.length?'<ul class="screen-records">'+entities.map(([id,r])=>
    '<li><a href="'+recordLink("",id)+'">'+h(r.title)+'</a><small>'+h(r.storage)+'</small></li>').join("")+'</ul>':'<p class="muted">画面上の入出力</p>';
  const listActors = actors=>actors.length ? '<ul class="screen-records screen-actors">'+actors.map(([name,values])=>
    '<li><strong>'+h(actorNames[name][0])+'</strong><small>'+h(values.join(" ／ "))+'</small></li>').join("")+'</ul>' : "";
  const table=sections.map(section=>{
    const group=[...data.screens.values()].filter(page=>page.group===section);
    return '<tbody data-screen-group><tr class="table-group"><th scope="colgroup" colspan="4">'+h(section)+'</th></tr>'+
      group.map(page=>{
        const flows=data.flows.filter(flow=>flow.screens.includes(page.id));
        const keys=new Map();
        for(const flow of flows)for(const [id,roles] of Object.entries(flow.usage)){
          if(!keys.has(id))keys.set(id,{read:false,write:false});
          const k=keys.get(id);Object.assign(k,{read:k.read||roles.read.length>0,write:k.write||roles.write.length>0});
        }
        const outOfStore = mode=>{
          const byName=new Map();
          for(const op of flows)for(const step of op.steps)for(const [id,payload] of step[mode]){
            if(!Object.hasOwn(actorNames,id))continue;
            if(!byName.has(id))byName.set(id,new Set());
            byName.get(id).add(payload);
          }
          return [...byName].map(([id,values])=>[id,[...values]]);
        };
        const incoming=outOfStore("inputs"),outgoing=outOfStore("outputs");
        const records=[...keys.keys()].map(id=>[id,data.entities.get(id)]);
        const inputs=records.filter(([id])=>keys.get(id).read);
        const outputs=records.filter(([id])=>keys.get(id).write);
        const ops='<ul class="screen-flows">'+flows.map(flow=>'<li><a href="'+flowLink("",flow.id)+'">'+h(flow.title)+'</a></li>').join("")+'</ul>';
        return '<tr id="screen-'+page.id+'" data-dfd-item data-search="'+h(words([page.id,page.title,page.path,page.note,section,
          flows.map(f=>f.title),records.flatMap(([_,e])=>[e.title,e.storage,e.fields.map(f=>f[0])])]))+'"><th scope="row">'+
          '<span class="screen-code">'+h(page.id==="home"?"ホーム":page.id==="sidebar"?"共通":page.id)+'</span> <strong>'+h(page.title)+
          '</strong><small>'+h(page.path)+'</small><a href="'+screenLink("",page.id)+'">ERの画面対応 ↗</a></th><td>'+ops+'</td><td>'+
          '<details class="evidence"><summary>'+inputs.length+' データ単位 · '+incoming.length+' 入力先</summary>'+(inputs.length?entitiesList(inputs):"")+listActors(incoming)+'</details>'+
          '</td><td><details class="evidence"><summary>'+outputs.length+' データ単位 · '+outgoing.length+' 出力先</summary>'+(outputs.length?entitiesList(outputs):"")+listActors(outgoing)+'</details></td></tr>';
      }).join("")+'</tbody>';
  }).join("");
  const body='<main id="main" class="wrap book">'+heading("画面とデータフローの対応表",
    "31画面＋ホームと、共通サイドバーの復旧操作を掲載しています。操作名から詳細図へ、データ名からERへ移れます。",
    [crumb,["画面対応表",null]])+indexFilter("画面・操作・データを検索",[],"例　秒給、Google、カテゴリ、session_id")+
    '<div class="table-scroll" tabindex="0" role="region" aria-label="全画面のデータフロー対応表"><table class="data-table screens-table dfd-screens">'+
    '<thead><tr><th scope="col">画面</th><th scope="col">該当する操作別DFD</th><th scope="col">入力・読み込むデータ</th>'+
    '<th scope="col">保存・画面・外部への出力</th></tr></thead>'+table+'</table></div></main>';
  return shell("画面対応表",body,{active:"screens",model:{search:"screens"}});
}
