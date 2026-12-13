import { h, code, evidence, heading, shell, entityHref, districtHref, kindFor, dateLabel, truncate } from "./common.mjs";
import { figure, graphModel, relationRows } from "./graph.mjs";

function count(entities, edges) {
  return '<div class="counter-strip"><span><b>'+entities+'</b> データ単位</span><span><b>'+edges+'</b> 関係</span></div>';
}

function core(entityMap) {
  const sequence=[
    ["roadmap-item","工程","items[].id"],["allocation","日別割当","item_id / id"],
    ["task","日別タスク","date + task_id"],["session","勉強セッション","session_id"],
  ];
  return '<div class="hero-core"><div class="core-title">計画と実績を結ぶキー</div>'+
    sequence.map(([id,title,key],i)=>'<a href="'+districtHref("",entityMap.get(id))+'"><i aria-hidden="true"></i><strong>'+
      h(title)+'</strong>'+code(key)+'</a>'+ (i+1===sequence.length?"":'<span class="core-segment" aria-hidden="true"></span>')).join("")+
    '<div class="core-more"><a href="'+districtHref("",entityMap.get("note"))+'">ノートとの参照を見る ↗</a></div></div>';
}

function overviewEdges(entities, relations) {
  const pairs = new Map();
  for(const relation of relations){
    const left=entities.get(relation.from).domain, right=entities.get(relation.to).domain;
    if(left===right) continue;
    const tag=left+"--"+right;
    if(!pairs.has(tag))pairs.set(tag,{from:left,to:right,names:[]});
    pairs.get(tag).names.push(relation);
  }
  return [...pairs.values()].map(({from,to,names},index)=>{
    const kinds = new Set(names.map(item=>item.kind));
    const kind = kinds.size===1 ? kinds.values().next().value : "ref";
    return {id:"cross-"+index,from,to,kind,fromCard:"—",toCard:"—",label:names.length+"関係",
      keys:names.map(item=>entities.get(item.from).title+" → "+entities.get(item.to).title).join(" ／ "),
      note:"各関係のキーと多重度は領域別の詳細から確認できます。",refs:[],
      related:names.map(item=>[entities.get(item.from).title+" → "+entities.get(item.to).title,
        "domains/"+entities.get(item.from).domain+".html#"+item.id])};
  });
}

function shortcuts(domains,entities,relations) {
  return domains.map((domain,i)=>{
    const chosen=entities.filter(e=>e.domain===domain.id);
    const origins=new Set(chosen.map(e=>e.id));
    const edges=relations.filter(e=>origins.has(e.from)||origins.has(e.to));
    return '<a class="domain-card tone-'+i%6+'" href="domains/'+domain.id+'.html"><div><h3>'+
      h(domain.title)+'</h3><span aria-hidden="true">↗</span></div><p>'+h(domain.summary)+
      '</p><small>'+chosen.length+' データ単位 · '+edges.length+' 関係</small></a>';
  }).join("");
}

export function home(data) {
  const {domains,entities,relations,index}=data;
  const items=domains.map(domain=>{
    const list=entities.filter(entity=>entity.domain===domain.id);
    const examples=list.filter(entity=>entity.kind==="record").map(entity=>entity.title);
    return {...domain,isOverview:true,kicker:list.length+" データ単位",summaryRows:(examples.length?examples:list.map(e=>e.title)).slice(0,2)};
  });
  const edges=overviewEdges(index,relations);
  const body='<main id="main"><section class="hero"><div class="wrap hero-grid"><div class="hero-intro"><p class="edition">現行ローカル版 <span>'+
    h(dateLabel)+'</span></p><h1>PROLOAG の<br>データ構造</h1><p class="hero-lead">学習計画と日々の記録が、どのファイルに保存され、何のキーでつながるか。</p>'+
    '<div class="callouts"><a class="button primary" href="#overview">全体図を見る</a><a class="button inverse" href="dictionary.html?view=keys">キーを探す</a></div></div>'+
    core(index)+'</div><div class="wrap"><dl class="hero-counts"><div><dt>領域</dt><dd>'+domains.length+'</dd></div><div><dt>データ単位</dt><dd>'+
    entities.length+'</dd></div><div><dt>関係</dt><dd>'+relations.length+'</dd></div><div><dt>画面</dt><dd>31<span> ＋ ホーム</span></dd></div></dl></div></section>'+
    '<div class="wrap home-body"><section id="overview" class="section"><div class="section-head"><div><h2>全体図</h2>'+
    '<p>箱はデータの領域です。線を選ぶと、領域をまたぐ関係を個別に開けます。</p></div><a class="button subtle" href="map.html">全データ単位のER図 ↗</a></div>'+
    figure({id:"overview-graph",items,edges,mode:"overview",base:"",domains,caption:"領域間の関係"})+'</section>'+
    '<section class="section" id="domains"><div class="section-head"><div><h2>領域別の詳細図</h2><p>箱を開くと保存先・キーの一覧、線を開くと結合条件と実装への参照箇所を確認できます。</p></div></div>'+
    '<div class="domain-grid">'+shortcuts(domains,entities,relations)+'</div></section>'+
    '<section class="section routes"><h2>データを探す</h2><div><a href="dictionary.html"><strong>キー索引・データ辞書</strong><span>同名のID、型、旧名、JSON内の場所、参照元を検索</span></a>'+
    '<a href="screens.html"><strong>画面とデータの対応表</strong><span>全31画面とホームの参照・保存・表示・出力を確認</span></a></div></section></div></main>';
  return shell("全体図",body,{hasDfd:Boolean(data.dfd),model:{graph:graphModel(items,edges,"",index,data.dfd)}});
}

function lazyRelationships(edges,index,base,open=false) {
  return '<details class="relation-details"'+(open?" open":"")+'><summary>結合キーと多重度の一覧 <span>'+edges.length+' 関係</span></summary>'+
    '<div class="table-scroll" tabindex="0" role="region" aria-label="結合キーと多重度"><table class="data-table relation-table"><thead><tr>'+
    '<th scope="col">左のデータ</th><th scope="col">関係・多重度</th><th scope="col">右のデータ</th><th scope="col">結合キーと条件</th>'+
    '</tr></thead><tbody>'+relationRows(edges,index,base)+'</tbody></table></div></details>';
}

export function complete(data) {
  const {domains,entities,relations,index}=data;
  const body='<main id="main" class="wrap book">'+heading("全データ単位のER図",
    "全領域のデータ単位と関係を一枚に配置しました。箱と線は拡大して選べます。結合キーの一覧も開けます。",
    [["全体図","index.html"],["全データ単位",null]],"",count(entities.length,relations.length))+
    figure({id:"whole-graph",items:entities,edges:relations,mode:"complete",base:"",domains,caption:"全領域 · 全データ単位"})+
    lazyRelationships(relations,index,"")+'</main>';
  return shell("全データ単位",body,{hasDfd:Boolean(data.dfd),model:{graph:graphModel(entities,relations,"",index,data.dfd)}});
}

export function detail(domain,data) {
  const {domains,entities,relations,index}=data;
  const base="../";
  const main=entities.filter(e=>e.domain===domain.id);
  const ids=new Set(main.map(entity=>entity.id));
  const edges=relations.filter(edge=>ids.has(edge.from)||ids.has(edge.to));
  const keys=[...new Set(edges.flatMap(e=>[e.from,e.to]).filter(id=>!ids.has(id)))];
  const other=keys.map(id=>({...index.get(id),isRemote:true}));
  const items=[...main,...other];
  const cards=main.map(entity=>{
    const ids=entity.fields.filter(field=>["id","key","ref"].includes(field[2])).map(field=>field[0]);
    return '<li id="n-'+entity.id+'"><div><span class="kind">'+h(kindFor(entity.kind))+'</span>'+
      '<button type="button" class="inline-node" data-choose-node="'+entity.id+'">図で選ぶ</button></div>'+
      '<h3><a href="'+entityHref(base,entity)+'">'+h(entity.title)+'</a></h3><p>'+h(entity.summary)+'</p>'+
      '<div class="storage-path">'+code(entity.storage)+'</div><p class="entity-key-list">'+
      (ids.length ? ids.map(code).join(" ") : code(entity.json))+'</p><a class="small-link" href="'+entityHref(base,entity)+'">全項目を開く ↗</a></li>';
  }).join("");
  const next=domains.map(d=>'<option value="'+d.id+'"'+(d.id===domain.id?" selected":"")+'>'+h(d.title)+'</option>').join("");
  const body='<main id="main" class="wrap book">'+heading(domain.title,domain.summary,[["全体図","index.html"],["領域別","index.html#domains"],[domain.title,null]],base,
    '<div class="section-head domain-meta">'+count(main.length,edges.length)+'<label>別の領域<select data-jump-domain>'+next+'</select></label></div>')+
    figure({id:"domain-graph",items,edges,mode:"domain",base,domains,domain:domain.id,caption:domain.title})+
    lazyRelationships(edges,index,base,true)+'<section class="section"><div class="section-head"><div><h2>この領域のデータ</h2>'+
    '<p>図中の箱は保存場所と主なキーを表示します。データ辞書には全掲載項目と、読む画面・書く画面を収録しています。</p></div>'+
    '<a class="button subtle" href="'+base+'dictionary.html?area='+domain.id+'">領域のデータ辞書</a></div><ul class="entity-grid">'+cards+
    '</ul></section></main>';
  return shell(domain.title,body,{base,active:"domains",hasDfd:Boolean(data.dfd),model:{graph:graphModel(items,edges,base,index,data.dfd)}});
}
