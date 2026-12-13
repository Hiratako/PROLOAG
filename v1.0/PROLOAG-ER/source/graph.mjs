import { routesFor } from "./routes.mjs";
import { h, truncate, typeFor, kindFor, code, evidence, entityHref } from "./common.mjs";

const cardW = 314;
const cardH = 120;
const stepX = 432;
const stepY = 217;
const palette = ["pine","lilac","blue","amber","slate","sage"];

function columnsOf(items, cols, left = 70, top = 68) {
  return items.map((item, index) => ({
    ...item, x: left + index % cols * stepX, y: top + Math.floor(index / cols) * stepY,
    w: cardW, h: item.isOverview ? 104 : cardH,
  }));
}

function layout(items, mode, domains) {
  if (mode !== "complete") {
    const cols = Math.min(mode === "overview" ? 4 : 3, Math.max(1, Math.ceil(Math.sqrt(items.length))));
    const nodes = columnsOf(items, cols);
    return { nodes, sections: [], W: 28 + (cols - 1) * stepX + cardW + 147,
      H: 115 + (Math.ceil(items.length / cols) - 1) * stepY + cardH };
  }

  const groups = domains.map(domain => ({ domain, items:items.filter(item => item.domain === domain.id) }));
  const nodes = [];
  const sections = [];
  const wide = 944;
  const gutter = 113;
  const cols = Math.min(3, groups.length);
  let y = 40;
  for (let start = 0; start < groups.length; start += cols) {
    const band = groups.slice(start,start + cols);
    const height = Math.max(...band.map(group => Math.ceil(group.items.length / 2) * stepY)) + 50;
    for (const [i, group] of band.entries()) {
      const x = 45 + i * (wide + gutter);
      sections.push({ id:group.domain.id, title:group.domain.title, x, y, w:wide, h:height });
      nodes.push(...columnsOf(group.items,2,x + 91,y + 92));
    }
    y += height + gutter;
  }
  return {nodes,sections,W:90 + (cols - 1) * (wide + gutter) + wide,H:y - gutter + 40};
}

function portsFor(from,to) {
  if (from.id === to.id) return "TR";
  const dx=to.x - from.x;
  const dy=to.y - from.y;
  if (Math.abs(dx) / stepX >= Math.abs(dy) / stepY) return dx > 0 ? "RL" : "LR";
  return dy > 0 ? "BT" : "TB";
}

function markers(id) {
  const crow = '<path d="M 27 3 L 16 11 L 27 19" fill="none"/>';
  const one = '<path d="M 27 3 V 19"/>';
  const required = '<path d="M 12 4 V 18"/>';
  const optional = '<circle cx="11" cy="11" r="4" fill="white"/>';
  const body = [["one",required+one],["optional",optional+one],["many",optional+crow],["required-many",required+crow]];
  return "<defs>" + body.map(([key,shape]) => '<marker id="' + id + '-' + key +
    '" viewBox="0 0 30 22" markerWidth="30" markerHeight="22" refX="29" refY="11" markerUnits="userSpaceOnUse" orient="auto-start-reverse">' +
    '<g class="card-marker">' + shape + '</g></marker>').join("") + '</defs>';
}

const mark = new Map([["1","one"],["0..1","optional"],["0..*","many"],["1..*","required-many"]]);
function edgeMarker(side,card,id) {
  const name=mark.get(card);
  return name ? ' marker-' + side + '="url(#' + id + '-' + name + ')"' : '';
}

function shorts(entity) {
  const fields = entity.fields.filter(field => ["id","ref","key","version"].includes(field[2]));
  return fields.map(field => field[0]);
}
const svgText=(value,x,y,cls,size=100)=>'<text x="'+x+'" y="'+y+'" class="'+cls+'">'+h(truncate(value,size))+'</text>';

function svgNode(entity,tone) {
  const {x,y,w,h:height}=entity;
  const cls = "map-node "+tone+(entity.isRemote ? " off-area" : "");
  const keys=entity.isOverview ? entity.summaryRows || [] : shorts(entity);
  const extra = keys.length>2 ? " ほか" + (keys.length-2) + "項目" : "";
  return '<g class="' + cls + '" data-node="' + h(entity.id) + '" role="button" tabindex="0" aria-pressed="false" aria-label="' +
    h(entity.title) + '"><title>' + h(entity.isOverview ? entity.title : entity.title + "｜" + entity.storage) + '</title><rect x="'+x+
    '" y="'+y+'" width="'+w+'" height="'+height+'" rx="8" class="node-paper"/><path d="M '+(x+8)+' '+(y+5)+' H '+(x+w-8)+'" class="node-line"/>'+
    svgText(entity.isOverview ? entity.kicker : kindFor(entity.kind)+(entity.isRemote ? " ／ 領域外" : ""),x+15,y+25,"node-kind",43)+
    svgText(entity.title,x+15,y+50,"node-title",29)+
    svgText(keys[0] || (entity.isOverview ? "" : entity.json),x+15,y+72,"node-key",51)+
    svgText((keys[1] || "")+extra,x+15,y+88,"node-key",51)+
    (entity.isOverview ? "" : svgText(entity.storage,x+15,y+107,"node-store",53))+'</g>';
}

function legend() {
  return '<div class="legend" aria-label="関係線の凡例">' + Object.entries(typeFor).map(([id,label]) =>
    '<span><i class="legend-line kind-'+id+'"></i>'+h(label)+'</span>').join("") +
    '<span class="card-guide"><strong>端の記号</strong> ○ 任意　｜ 1　分岐 多</span></div>';
}

function groupsSvg(sections) {
  return sections.map(({ title,x,y,w,h:height }) =>
    '<g class="map-group"><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+height+'" rx="16"/>'+
    svgText(title,x+24,y+38,"group-title",38)+'</g>').join("");
}

export function figure({id,items,edges,mode,base,domains,domain,caption}) {
  const colors = new Map(domains.map((area,index)=>[area.id,palette[index % palette.length]]));
  const data = layout(items,mode,domains);
  const lookup=new Map(data.nodes.map(node=>[node.id,node]));
  const routing=edges.map(edge=>({...edge,ports:portsFor(lookup.get(edge.from),lookup.get(edge.to)),
    main:["contains","ref","external"].includes(edge.kind),
    overviewLabel: mode==="complete" ? "" : truncate(edge.label || edge.keys,23)}));
  const paths=routesFor({...data,edges:routing});
  const edgeSvg=routing.map(edge=>{
    const path=paths[edge.id];
    const cls = "map-edge kind-"+edge.kind;
    return '<g class="'+cls+'" data-edge="'+h(edge.id)+'" role="button" tabindex="0" aria-pressed="false" aria-label="'+
      h(typeFor[edge.kind]+" "+edge.keys)+'"><title>'+h(edge.keys)+'</title><path class="edge-hit" d="'+path.d+'"/><path class="edge-stroke" d="'+path.d+'"'+
      edgeMarker("start",edge.fromCard,id)+edgeMarker("end",edge.toCard,id)+'/></g>';
  }).join("");
  const captionSvg = routing.map(edge=>{
    const q=paths[edge.id].annotation;
    return q ? '<g aria-hidden="true" class="edge-label kind-'+edge.kind+'" data-edge-label="'+h(edge.id)+'"><rect x="'+q.x+'" y="'+q.y+
      '" width="'+q.w+'" height="'+q.h+'" rx="5"/><text x="'+(q.x+q.w/2)+'" y="'+(q.y+18)+'" text-anchor="middle">'+h(q.title)+'</text></g>' : "";
  }).join("");
  const chooser = '<select data-node-picker aria-label="図からデータを選ぶ"><option value="">箱を探す</option>' + items.map(entity => '<option value="'+entity.id+'">'+h(entity.title)+'</option>').join("") + '</select>';
  const canLabel = Object.values(paths).some(path => path.annotation);
  return '<section class="graph-section" id="'+id+'" data-mode="'+mode+'"><div class="graph-grid"><div class="graph-frame">'+
    '<div class="graph-bar"><span>'+h(caption)+'</span><div class="graph-controls">'+chooser+'<button type="button" data-zoom="out" aria-label="縮小">−</button>'+
    '<output data-scale aria-label="拡大率">100%</output><button type="button" data-zoom="in" aria-label="拡大">＋</button>'+
    '<button type="button" data-zoom="fit">全体</button>'+(mode==="domain"?'<button type="button" data-zoom="start">先頭</button>':"")+
    (canLabel?'<button type="button" data-action="labels" aria-pressed="true">線のラベル</button>':"")+'</div></div>'+
    '<div class="map-stage" tabindex="0" aria-label="ER図。ドラッグ、矢印キーで移動。プラスとマイナスで拡大縮小"><svg xmlns="http://www.w3.org/2000/svg" '+
    'class="map-svg" data-width="'+data.W+'" data-height="'+data.H+'" viewBox="0 0 '+data.W+' '+data.H+'" role="group" aria-label="'+h(caption)+'"><title>'+h(caption)+'</title>'+
    markers(id)+groupsSvg(data.sections)+edgeSvg+data.nodes.map(entity=>svgNode(entity,colors.get(entity.domain || entity.id))).join("")+captionSvg+
    '</svg></div><p class="graph-help">ドラッグ・矢印キーで移動。Ctrl＋ホイールまたは＋／−で拡大。箱や線を選ぶと詳細を表示します。</p></div>'+
    '<aside class="graph-details"><div class="inspector-top"><strong>図の詳細</strong><button data-action="clear" type="button" hidden>選択解除</button></div>'+
    '<div class="inspector-content"><p>箱を選ぶと保存先とキーが、線を選ぶと結合条件と実装参照が表示されます。</p>'+
    '<a href="'+base+'dictionary.html">キーと保存先を検索</a></div></aside></div>'+legend()+'</section>';
}

export function graphModel(items,edges,base,allEntities,dfd) {
  return {
    nodes:Object.fromEntries(items.map(entity=>[entity.id,entity.isOverview ?
      {title:entity.title,summary:entity.summary,link:base+"domains/"+entity.id+".html",label:"この領域の詳細ER図",keys:[],refs:[]} :
      {title:entity.title,summary:entity.summary,store:entity.storage,json:entity.json,link:entityHref(base,entity),
        label:"データ辞書を開く",area:base+"domains/"+entity.domain+".html#n-"+entity.id,
        screens:base+"screens.html?record="+entity.id,
        flows:dfd?.byEntity[entity.id]?.length?base+"../PROLOAG-DFD/operations.html?entity="+entity.id:null,
        keys:entity.fields.flatMap((field,index)=>
          ["id","ref","key","version"].includes(field[2]) ? [[field[0],entityHref(base,entity,index)]] : []),
        refs:entity.refs }])),
    edges:Object.fromEntries(edges.map(edge=>[edge.id,{...edge,kindLabel:typeFor[edge.kind],
      a:allEntities.get(edge.from)?.title || items.find(node=>node.id===edge.from)?.title,
      b:allEntities.get(edge.to)?.title || items.find(node=>node.id===edge.to)?.title}]))
  };
}

export function relationRows(edges,entities,base,domain) {
  return edges.map(edge=>{
    const from=entities.get(edge.from),to=entities.get(edge.to);
    return '<tr id="'+h(edge.id)+'" data-rel-row><td><a href="'+entityHref(base,from)+'">'+h(from.title)+'</a></td>'+
      '<td><span class="relation-kind">'+h(typeFor[edge.kind])+'</span><span class="relation-card">'+h(edge.fromCard+' ↔ '+edge.toCard)+'</span><button class="inline-node" type="button" data-choose-edge="'+edge.id+'">図で選ぶ</button></td>'+
      '<td><a href="'+entityHref(base,to)+'">'+h(to.title)+'</a></td><td>'+code(edge.keys)+'<small>'+h(edge.note)+'</small>'+
      evidence(edge.refs,"実装の参照箇所")+'</td></tr>';
  }).join("");
}
