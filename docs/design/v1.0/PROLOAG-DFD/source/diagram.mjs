import { routesFor } from "./routes.mjs";
import { h, code, evidence, edgeTypes, kindLabels, recordLink, flowLink, areaLink, truncate } from "./common.mjs";

const w=300,hBox=98,gap=132;
const columnsX=[70,504,938];
function loc(nodes) {
  const columns=[[],[],[]];
  for(const node of nodes) columns[node.column].push(node);
  const tallest=Math.max(...columns.map(group=>group.length));
  const placed=columns.flatMap((group,index)=>group.map((node,i)=>({...node,x:columnsX[index],
    y:64+(index===1&&group.length===1?Math.floor((tallest-1)/2):i)*gap,w,h:hBox})));
  return {W:1305,H:Math.max(...columns.map(c=>c.length),1)*gap+88,nodes:placed,sections:[]};
}

function ports(a,b) {
  if(a.x!==b.x) return a.x<b.x?"RL":"LR";
  if(a.y===b.y)return "TR";
  return a.y<b.y?"BT":"TB";
}

const text=(str,x,y,css,max)=>'<text x="'+x+'" y="'+y+'" class="'+css+'">'+h(truncate(str,max))+'</text>';
function titles(value,x,y) {
  const runs=[...value];
  let used=0,index=0;
  for(;index<runs.length;index++) {
    used += /^[ -~]$/.test(runs[index]) ? .59 : 1;
    if(used>14) break;
  }
  const a=runs.slice(0,index).join("");
  const b=runs.slice(index).join("");
  return text(a,x,y+(b?44:51),"node-title",15)+(b?text(b,x,y+64,"node-title",14):"");
}
function nodeSvg(n) {
  const {x,y,w,h:height}=n;
  const id=h(n.id);
  const tone=n.tone || (n.kind==="actor"?"amber":n.kind==="process"?"blue":n.kind==="runtime"||n.kind==="derived"?"lilac":"pine");
  const isStore=n.kind!=="actor"&&n.kind!=="process"&&n.kind!=="external";
  const box=isStore?'<path class="node-paper" data-shape d="M '+(x+w)+' '+y+' H '+x+' V '+(y+height)+' H '+(x+w)+
    '" fill="white"/><rect class="store-anchor" x="'+x+'" y="'+y+'" width="'+w+'" height="'+height+'" fill="transparent"/>':
    '<rect class="node-paper" x="'+x+'" y="'+y+'" width="'+w+'" height="'+height+'" rx="'+(n.kind==="process"?16:3)+'"/>';
  return '<g role="button" tabindex="0" aria-pressed="false" aria-label="'+h(n.title)+'" class="map-node flow-node '+tone+
    '" data-node="'+id+'"><title>'+h(n.title+"｜"+(n.store||n.summary))+'</title>'+box+
    text(n.subtitle||kindLabels[n.kind]||"データ",x+13,y+20,"node-kind",24)+titles(n.title,x+13,y)+
    text(n.store||n.keyHint||n.summary,x+13,y+85,"node-store",24)+'</g>';
}

function arrows(prefix) {
  return '<defs>'+Object.keys(edgeTypes).map(kind=>'<marker id="'+prefix+'-'+kind+'" viewBox="0 0 12 10" markerWidth="12" markerHeight="10" '+
    'refX="11" refY="5" markerUnits="userSpaceOnUse" orient="auto"><path class="flow-arrow kind-'+kind+'" d="M 0 0 L 12 5 L 0 10 L 2 5 Z"/></marker>').join("")+'</defs>';
}

export function diagram({name,nodes,edges,mode="domain",base="",caption,wide=false}) {
  const current=loc(nodes);
  const locations=new Map(current.nodes.map(item=>[item.id,item]));
  const routed=edges.map(edge=>({...edge,ports:ports(locations.get(edge.from),locations.get(edge.to)),
    overviewLabel: edges.length>57 ? "" : truncate(edge.label||edge.keys,22),
    main:!["memory","manual"].includes(edge.kind)}));
  const paths=routesFor({...current,edges:routed});
  const edgeMarkup=routed.map(edge=>{
    const p=paths[edge.id];
    return '<g class="map-edge kind-'+edge.kind+'" data-edge="'+h(edge.id)+'" role="button" tabindex="0" aria-pressed="false" aria-label="'+h(edge.keys)+
      '"><title>'+h(edge.keys)+'</title><path class="edge-hit" d="'+p.d+'"/><path class="edge-stroke" d="'+p.d+'" marker-end="url(#'+name+'-'+edge.kind+')"/></g>';
  }).join("");
  const labels=routed.map(edge=>{
    const a=paths[edge.id].annotation;
    return a?'<g class="edge-label" data-edge-label="'+h(edge.id)+'" aria-hidden="true"><rect x="'+a.x+'" y="'+a.y+'" width="'+a.w+'" height="'+a.h+'"/>'+
      '<text x="'+(a.x+a.w/2)+'" y="'+(a.y+18)+'" text-anchor="middle">'+h(a.title)+'</text></g>':"";
  }).join("");
  const labelButton=labels?'<button type="button" data-action="labels" aria-pressed="true">矢印のラベル</button>':"";
  const picker='<select data-node-picker aria-label="図から箱を選ぶ"><option value="">箱を探す</option>'+
    nodes.map(n=>'<option value="'+h(n.id)+'">'+h(n.title)+'</option>').join("")+'</select>';
  const heads=["入力・参照元","処理","出力・更新先"].map((t,i)=>text(t,columnsX[i]+10,35,"flow-column",30)).join("");
  const body='<section class="graph-section dfd-graph'+(wide?' dfd-graph-wide':'')+'" id="'+name+'" data-mode="'+mode+'">'+
    '<div class="graph-grid"><div class="graph-frame"><div class="graph-bar"><span>'+h(caption)+'</span><div class="graph-controls">'+picker+
    '<button type="button" data-zoom="out" aria-label="縮小">−</button><output data-scale aria-label="拡大率">100%</output>'+
    '<button type="button" data-zoom="in" aria-label="拡大">＋</button><button type="button" data-zoom="fit">全体</button>'+
    (mode==="domain"?'<button type="button" data-zoom="start">先頭</button>':"")+labelButton+
    '</div></div><div class="map-stage" tabindex="0" aria-label="DFD。ドラッグ、矢印キーで移動。プラスとマイナスで拡大縮小">'+
    '<svg xmlns="http://www.w3.org/2000/svg" class="map-svg" data-width="'+current.W+'" data-height="'+current.H+'" viewBox="0 0 '+current.W+' '+current.H+
    '" role="group" aria-label="'+h(caption)+'"><title>'+h(caption)+'</title>'+arrows(name)+heads+edgeMarkup+current.nodes.map(nodeSvg).join("")+labels+
    '</svg></div><p class="graph-help">ドラッグで移動。Ctrl＋ホイールまたは＋／−で拡大。箱と矢印を選ぶと詳細を表示します。</p></div>'+
    '<aside class="graph-details"><div class="inspector-top"><strong>データの受け渡し</strong><button type="button" data-action="clear" hidden>選択解除</button></div>'+
    '<div class="inspector-content"><p>箱は処理・入出力先・保存データです。矢印を選ぶと、渡す内容と根拠を確認できます。</p>'+
    '<a href="'+base+'operations.html">操作別の索引を開く</a></div></aside></div>'+
    '<div class="legend" aria-label="矢印の凡例">'+Object.entries(edgeTypes).map(([id,title])=>
      '<span><i class="legend-line kind-'+id+'"></i>'+h(title)+'</span>').join("")+'</div></section>';
  const byNode=new Map(nodes.map(item=>[item.id,item]));
  const model={
    nodes:Object.fromEntries(nodes.map(n=>[n.id,{title:n.title,summary:n.summary,store:n.store,json:n.json,link:n.link||"#arrow-list",
      label:n.label||"入出力の一覧",area:n.area,screens:n.screens,keys:n.keys||[],refs:n.refs||[]}])),
    edges:Object.fromEntries(edges.map(e=>[e.id,{...e,kindLabel:edgeTypes[e.kind],a:byNode.get(e.from).title,b:byNode.get(e.to).title,
      fromCard:"—",toCard:"—",note:e.note||"",refs:e.refs||[]}]))
  };
  return {body,model};
}

export function arrowsTable(edges,nodes,{title="矢印に載せたデータ",expanded=true}={}) {
  const idx=new Map(nodes.map(n=>[n.id,n]));
  const endpoint=n=>n.link?'<a href="'+h(n.link)+'">'+h(n.title)+'</a>':h(n.title);
  const related=e=>e.related?.length ? '<details class="evidence"><summary>操作を開く</summary><ul>'+
    e.related.map(([title,file])=>'<li><a href="'+h(file)+'">'+h(title)+'</a></li>').join("")+'</ul></details>' : "";
  const rows=edges.map(e=>'<tr id="'+h(e.id)+'"><td>'+endpoint(idx.get(e.from))+'</td><td><span class="field-role kind-'+
    e.kind+'">'+h(edgeTypes[e.kind])+'</span><button class="inline-node" data-choose-edge="'+h(e.id)+'" type="button">図で選ぶ</button></td>'+
    '<td>'+endpoint(idx.get(e.to))+'</td><td>'+code(e.keys)+(e.note?'<small>'+h(e.note)+'</small>':'')+evidence(e.refs)+related(e)+'</td></tr>').join("");
  return '<details class="relation-details" id="arrow-list"'+(expanded?' open':'')+'><summary>'+h(title)+' <span>'+edges.length+
    ' 本</span></summary><div class="table-scroll" tabindex="0" role="region" aria-label="矢印と受け渡すデータ"><table class="data-table relation-table">'+
    '<thead><tr><th scope="col">送り元</th><th scope="col">受け渡し</th><th scope="col">受け手</th><th scope="col">データ・条件・根拠</th>'+
    '</tr></thead><tbody>'+rows+'</tbody></table></div></details>';
}
