import { domains, kinds, triggers, overview, operationNotes } from "./catalog.mjs";

const h = (value) => String(value ?? "").replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const code = (value) => `<code>${h(value)}</code>`;
const key = (text) => String(text ?? "").normalize("NFKC").toLocaleLowerCase("ja");
const link = (href, name, extra = "") => `<a href="${h(href)}"${extra}>${h(name)}</a>`;
const many = (items) => `<div class="chips">${items.join("")}</div>`;
const search = (items) => h(key(items.flat(Infinity).filter(Boolean).join(" ")));
const machineHref = (base, id) => base + "machines/" + id + ".html";
const dfdHref = (base, id) => base + "../PROLOAG-DFD/flows/" + id + ".html";
const erHref = (base, id, field) => base + "../PROLOAG-ER/dictionary.html#" + (field === undefined ? "e-" + id : "f-" + id + "-" + field);
const screenHref = (base, id) => base + "screens.html#screen-" + id;
const pad = (index) => String(index + 1).padStart(2, "0");
const sourceName = (reference) => reference.split(":").at(0);
const intro = (name, text, extra = "") => `<header class="intro"><h1>${h(name)}</h1><p>${h(text)}</p>${extra}</header>`;
const wrap = (body) => `<main id="main" class="frame">${body}</main>`;
const lists = (items) => `<ul class="linked-list">${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;
const nameFor = (data, id) => data.screens.get(id).title;

function shell(title, active, body, base = "") {
  const menus = [
    ["overview", "", "全体図"], ["domains", "index.html#domains", "領域別"],
    ["screens", "screens.html", "画面対応"], ["operations", "operations.html", "操作対応"],
    ["index", "state-index.html", "状態・イベント索引"],
  ];
  const menu = menus.map(([id, href, label]) => link(base + (href || "index.html"), label, active === id ? ' aria-current="page"' : "")).join("");
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${h(title)} | PROLOAG 状態遷移図集</title>
<meta name="description" content="PROLOAG 現行ローカル版の状態、処理分岐、保存、競合、復旧を追う設計図集">
<link rel="stylesheet" href="${base}assets/state.css"><script defer src="${base}assets/state.js"></script></head>
<body><a href="#main" class="skip">本文へ</a>
<header class="top"><div class="frame top-inner">
${link(base + "index.html", "PROLOAG / 状態遷移図集", ' class="brand"')}
<nav aria-label="状態遷移図集">${menu}</nav></div></header>
${body}
<footer class="frame foot"><span>現行ローカル版 · 2026年12月13日</span>
${many([link(base + "../PROLOAG-ER/index.html", "ER図集 ↗"), link(base + "../PROLOAG-DFD/index.html", "データフロー図集 ↗"), link(base + "source/README.md", "実装照合・再生成")])}</footer>
</body></html>
`;
}

function lookup(id, fields, domainsOption = false) {
  return `<form class="lookup" data-filter="${h(id)}" role="search" autocomplete="off">
    <label>検索 <input type="search" name="query" placeholder="名前、実装値、操作ID、ファイル名"></label>
    ${domainsOption ? `<label>領域 <select name="domain"><option value="">すべて</option>${Object.entries(domains).map(([domain, [title]]) => `<option value="${domain}">${h(title)}</option>`).join("")}</select></label>` : ""}
    ${fields.map(([name, label, values]) => `<label>${h(label)} <select name="${name}"><option value="">すべて</option>${Object.entries(values).map(([value, text]) => `<option value="${value}">${h(Array.isArray(text) ? text[0] : text)}</option>`).join("")}</select></label>`).join("")}
    <button type="reset">クリア</button><output data-count aria-live="polite"></output>
  </form>`;
}

function riskLabel(trigger) {
  return `<span class="trigger ${trigger}">${h(triggers[trigger])}</span>`;
}
function stateKind(kind) {
  return `<span class="state-kind ${kind}">${h(kinds[kind][0])}</span>`;
}
function areaHref(domain, base = "") {
  return base + "domains/" + domain + ".html";
}
function counts(machine) {
  return `<span class="count-line">${machine.states.length} 状態 · ${machine.transitions.length} 遷移</span>`;
}
function relatedNames(data, items, base = "") {
  return many(items.map((item) => link(machineHref(base, item.id), item.title)));
}
function sources(refs) {
  return lists([...new Set(refs)].map((ref) => code(ref)));
}
function machineCard(machine, data, base = "") {
  return `<article class="machine-card" data-item data-domain="${machine.domain}" data-search="${search([
    machine.id, machine.title, machine.summary, machine.owner, machine.refs, machine.states, machine.transitions, machine.ops,
    machine.screens.map((id) => nameFor(data, id))
  ])}">
    <p class="card-kicker">${h(domains[machine.domain][0])}</p>
    <h2>${link(machineHref(base, machine.id), machine.title)}</h2><p>${h(machine.summary)}</p>
    <div class="card-meta">${counts(machine)} <span>${machine.screens.map((id) => id === "home" ? "ホーム" : id === "sidebar" ? "共通" : id).join(" · ")}</span></div>
  </article>`;
}

export function home(data) {
  const scope = Object.entries(domains).map(([id, [title, desc]]) => {
    const machines = data.machines.filter((m) => m.domain === id);
    return `<article class="domain-card"><h3>${link(areaHref(id), title)}</h3><p>${h(desc)}</p><span>${machines.length} 詳細図</span></article>`;
  }).join("");
  const flow = overview.map((group) => `<section class="relation-group"><header><h3>${h(group.title)}</h3><p>${h(group.subtitle)}</p></header>
      ${group.relations.map(([from, condition, a, to, b]) => `<div class="relation">
        ${link("operations.html#op-" + a, from, ' class="relation-node"')}
        <div class="relation-edge"><span>${h(condition)}</span><span class="arrow-line" aria-hidden="true"></span></div>
        ${link("operations.html#op-" + b, to, ' class="relation-node"')}</div>`).join("")}</section>`).join("");
  const outline = Object.entries(kinds).map(([id, [, hint]]) => `<div>${stateKind(id)}<p>${h(hint)}</p></div>`).join("");
  return shell("全体図", "overview", wrap(`
    <section class="hero">
      <div><h1>PROLOAGの<br>状態遷移図集</h1>
      <p>入力してから確定するまで、処理が止まったとき、別の機能が動き出す条件をたどれます。</p>
      ${many([link("screens.html", "画面から探す"), link("state-index.html", "状態・イベントを検索"), link("operations.html", "DFDの操作から探す")])}</div>
      <dl class="metrics">
        ${[[data.machines.length,"詳細図"],[data.stateCount,"状態"],[data.edgeCount,"遷移"],[data.flows.size,"DFD操作"],[32,"画面・ホーム"],[1,"共通サイドバー"]].map(([n,label])=>`<div><dt>${label}</dt><dd>${n}</dd></div>`).join("")}</dl>
    </section>
    <section id="domains"><h2>領域別の詳細図</h2><div class="domain-grid">${scope}</div></section>
    <section id="relations"><h2>機能をまたぐ状態変化</h2>${flow}</section>
    <section><h2>状態の種類</h2><div class="legend-grid">${outline}</div></section>
    <section class="audit-summary"><h2>収録範囲と照合</h2>
    <p>状態、実装参照、登録画面、DFD操作とER参照の検査結果を収録範囲ページで確認できます。</p>
    ${link("coverage.html", "収録範囲・照合結果を見る")}</section>`));
}

export function domainPage(data, domain) {
  const [title, desc] = domains[domain];
  const items = data.machines.filter((item) => item.domain === domain);
  return shell(title, "domains", wrap(intro(title, desc, link("../index.html#domains", "領域一覧へ")) +
    lookup("domain-list",[]) + `<div id="domain-list" class="card-grid">${items.map((item) => machineCard(item, data, "../")).join("")}</div>`), "../");
}

function graph(machine, positions) {
  const count = machine.states.length;
  const [w,hgt] = count > 7 ? [1400, 760] : count > 3 ? [1120, 600] : [940, 365];
  const radiusX = w/2 - 155, radiusY = hgt/2 - 90;
  const width = 181;
  const height = 56;
  for (const [index, [id]] of machine.states.entries()) {
    const fraction = index / machine.states.length;
    const a = fraction * Math.PI * 2 + Math.PI;
    positions.set(id, [w/2 + radiusX*Math.cos(a), hgt/2 + radiusY*Math.sin(a)]);
  }
  const groups = new Map();
  for (const [i, row] of machine.transitions.entries()) {
    const [from,to,,,,type] = row;
    const id = from+"~"+to;
    if(!groups.has(id)) groups.set(id,{from,to,items:[]});
    groups.get(id).items.push([i,row[2],type]);
  }
  function clip(x,y,dx,dy,margin=0) {
    const ratio=Math.max(Math.abs(dx)/(width/2+margin),Math.abs(dy)/(height/2+margin));
    return [x+dx/ratio,y+dy/ratio];
  }
  const drawn = [...groups.values()].map(({from,to,items})=>{
    const [sx,sy] = positions.get(from), [tx,ty] = positions.get(to);
    const number = items.map(([n])=>pad(n));
    const header = number.length > 3 ? number[0] + " +" + (number.length-1) : number.join("·");
    const type = items.some(([, , type]) => type==="blocked") ? "blocked" :
      items.some(([, , type]) => type==="recovery") ? "recovery" : "normal";
    let d, bx, by;
    if(from===to){
      const outside = sy < hgt/2 ? -1 : 1;
      const pinY = sy+outside*height/2;
      d = `M ${sx-32} ${pinY} C ${sx-59} ${pinY+outside*64} ${sx+59} ${pinY+outside*64} ${sx+32} ${pinY}`;
      bx = sx;
      by = pinY+outside*49;
    } else {
      const dx = tx-sx, dy = ty-sy, len = Math.hypot(dx,dy);
      const reverse = groups.has(to+"~"+from);
      const shift = reverse ? 38 : 0;
      const cx = (sx+tx)/2 - dy/len*shift, cy = (sy+ty)/2+dx/len*shift;
      const [x1,y1] = clip(sx,sy,cx-sx,cy-sy);
      const [x2,y2] = clip(tx,ty,cx-tx,cy-ty,5);
      d = `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`;
      bx=(x1+x2)/4+cx/2; by=(y1+y2)/4+cy/2;
    }
    const label = items.map(([n,title])=>pad(n)+" "+title).join("／");
    return `<a href="#t-${number[0]}" data-graph-edge data-from="${from}" data-to="${to}" data-types="${[...new Set(items.map(x=>x[2]))].join(" ")}"
      aria-label="${h(label)}" class="graph-edge ${type}"><title>${h(label)}</title>
      <path class="hit" d="${d}"/><path class="curve" d="${d}" marker-end="url(#arrow-${type})"/>
      <rect x="${bx-25}" y="${by-10}" width="50" height="20" rx="6"/><text class="edge-num" x="${bx}" y="${by+4}">${h(header)}</text></a>`;
  }).join("");
  const nodes = machine.states.map(([id,label,kind])=>{
    const [x,y]=positions.get(id);
    const lines = label.length > 12 ? [label.slice(0,12),label.slice(12)] : [label];
    return `<a href="#s-${id}" data-graph-node data-state="${id}" class="graph-node g-${kind}" aria-label="${h(label + " " + kinds[kind][0])}">
      <rect class="node-box" x="${x-width/2}" y="${y-height/2}" width="${width}" height="${height}" rx="11"/>
      <text class="node-title" x="${x}" y="${y-(lines.length===2?8:2)}">${lines.map((line,i)=>`<tspan x="${x}" dy="${i*16}">${h(line)}</tspan>`).join("")}</text>
      <text class="node-kind" x="${x}" y="${y+19}">${h(kinds[kind][0])}</text></a>`;
  }).join("");
  const marker = (type) => `<marker id="arrow-${type}" class="${type}" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto"><path d="M 0,0 L 9,4.5 L 0,9 Z"/></marker>`;
  return `<div class="graph-scroll" data-graph-viewport tabindex="0" aria-label="状態図のスクロール領域">
    <svg class="state-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${hgt}" width="${w}" height="${hgt}" aria-label="${h(machine.title)}の状態遷移。矢印の番号から遷移の詳細へ移動します。">
    <defs>${["normal","blocked","recovery"].map(marker).join("")}</defs>
    <g class="graph-edges">${drawn}</g><g class="graph-nodes">${nodes}</g></svg></div>`;
}

function relevantFields(entity, machine) {
  const control = /^(?:status|stage|state|revision|model_revision|is_active|is_archived|schedule_status|pending_session|running|start_at|show_answer|operation_id|start_operation_id|job_id|task_id|tx_id|txt_synced|txt_revision|desired|connection_id|payload_hash|snapshot_id|request_fingerprint|version|.*_at)$/;
  const surface = [machine.owner,...machine.states.flat(),...machine.transitions.flat()].join(" ");
  const matches = [];
  for (const [i,[fields]] of entity.fields.entries()){
    const values = fields.split(/\s*(?:[／/、]|\s+)\s*/).filter((field)=>field.length>2 && /^[a-z_]+$/.test(field));
    const exists = (field) => new RegExp("(^|[^a-z0-9_])"+field+"($|[^a-z0-9_])","i").test(surface);
    if(values.some((field)=>control.test(field)&&exists(field))) matches.push([i,fields]);
  }
  return matches;
}

function flowReferences(data, machine, explicit, reference) {
  if(explicit) return [explicit];
  if(machine.ops.length<2) return machine.ops;
  const [file] = reference.split(":");
  const narrow = machine.ops.filter(id =>
    data.flows.get(id).steps.some(step=>step.refs.some(ref=>sourceName(ref)===file)));
  return narrow.length ? narrow : machine.ops;
}

export function machinePage(data, m) {
  const base="../";
  const states = new Map(m.states.map((row)=>[row[0],row]));
  const stateSelect = m.states.map(([id,label])=>`<option value="${id}">${h(label)}</option>`).join("");
  const typeSelect = Object.entries(triggers).map(([id,label])=>`<option value="${id}">${h(label)}</option>`).join("");
  const storeLinks=m.er.map((id)=>{
    const entity=data.entities.get(id);
    const fields=relevantFields(entity,m).map(([index,name])=>link(erHref(base,id,index),name));
    return `<li>${link(erHref(base,id),entity.title)} <span class="loc">${code(entity.storage)}</span>
      ${fields.length ? many(fields) : ""}</li>`;
  }).join("");
  const stateCards=m.states.map(([id,label,kind,note])=>`<article id="s-${id}" class="state-note">
    <div>${stateKind(kind)} <span>${code(id)}</span></div><h3>${h(label)}</h3><p>${h(note)}</p></article>`).join("");
  const related = data.machines.filter((other)=>other.id!==m.id && other.ops.some((id)=>m.ops.includes(id)));
  const transitions=m.transitions.map(([from,to,event,guard,effect,type,ref,op], i)=>{
    const number=pad(i), selected=flowReferences(data,m,op,ref);
    const anchors=selected.map((id)=>link(dfdHref(base,id),data.flows.get(id).title)).join("");
    return `<tr id="t-${number}" data-transition data-from="${from}" data-to="${to}" data-trigger="${type}">
      <th scope="row"><a class="edge-id" href="#t-${number}">${number}</a> ${h(event)}<br>${riskLabel(type)}</th>
      <td>${link("#s-"+from,states.get(from)[1])}<span class="mini-arrow" aria-label="から"> → </span>${link("#s-"+to,states.get(to)[1])}</td>
      <td>${h(guard)}</td><td>${h(effect)}</td><td class="refs">${code(ref)}${anchors ? many([anchors]) : ""}</td></tr>`;
  }).join("");
  return shell(m.title,"domains",wrap(
    `<nav class="crumb" aria-label="現在地">${link(base+"index.html","全体図")} <span>／</span> ${link(areaHref(m.domain,base),domains[m.domain][0])}</nav>`+
    intro(m.title,m.summary,counts(m))+
    `<dl class="machine-meta"><div><dt>状態の場所・実装値</dt><dd>${h(m.owner)}</dd></div>
      <div><dt>対応する画面</dt><dd>${many(m.screens.map((id)=>link(screenHref(base,id),nameFor(data,id))))}</dd></div></dl>
    <section data-machine>
      <h2>遷移図</h2>
      <div class="graph-toolbar" aria-label="状態遷移図の表示設定">
        <label>状態 <select data-state-filter><option value="">すべて</option>${stateSelect}</select></label>
        <label>きっかけ <select data-trigger-filter><option value="">すべて</option>${typeSelect}</select></label>
        <div class="zoom-buttons" aria-label="拡大と縮小">
          <button data-scale="out" type="button" aria-label="縮小">−</button><button data-scale="in" type="button" aria-label="拡大">＋</button>
          <button data-scale="fit" type="button">全体表示</button><output data-zoom></output></div>
        <a href="#transition-table">遷移表へ</a>
      </div>
      ${graph(m,new Map())}
      <p class="graph-note">矢印の番号を選ぶと遷移表へ移動します。複数のイベントが同じ状態間を移動する場合、矢印を共有します。点線には拒否・競合・失敗の経路を含みます。</p>
      <h2 id="transition-table">遷移表 <output data-transition-count aria-live="polite"></output></h2>
      <div class="table-scroll"><table class="transition-table"><thead><tr><th scope="col">イベント</th><th scope="col">状態の移動</th><th scope="col">成立条件</th><th scope="col">結果・書き込み・保持</th><th scope="col">実装・DFD</th></tr></thead><tbody>${transitions}</tbody></table></div>
    </section>
    <section><h2>状態の意味</h2><div class="state-grid">${stateCards}</div></section>
    <section class="related"><div><h2>ER図の保存先・項目</h2>${storeLinks ? `<ul class="linked-list">${storeLinks}</ul>` :
      "<p>この図の画面内・処理中の状態は上の実装箇所からたどれます。</p>"}</div>
      <div><h2>関連するデータフロー</h2>${lists(m.ops.map((id)=>link(dfdHref(base,id),data.flows.get(id).title)))}</div></section>
    ${related.length ? `<section><h2>同じ操作に関わる状態図</h2>${relatedNames(data,related,base)}</section>` : ""}
    <details><summary>実装参照</summary>${sources(m.refs)}</details>`),base);
}

function table(headers, rows) {
  return `<div class="table-scroll"><table class="index-table"><thead><tr>${headers.map(name=>`<th scope="col">${h(name)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

export function screensPage(data) {
  const rows=[...data.screens.values()].map((screen)=>{
    const {id,title,path,note,group}=screen;
    const linked=data.byScreen.get(id)||[];
    const ops=[...data.flows.values()].filter((flow)=>flow.screens.includes(id));
    return `<tr id="screen-${id}" data-item data-search="${search([id,title,path,note,group,linked.map(m=>[m.title,m.owner,m.states]),ops.map(x=>x.title)])}">
      <th scope="row">${h(id==="home"?"ホーム":id==="sidebar"?"共通":id)} <strong>${h(title)}</strong><small>${code(path)}</small></th>
      <td>${h(note)}</td><td>${relatedNames(data,linked)}</td>
      <td>${many([link("operations.html?screen="+id,"DFD操作 "+ops.length+"件"),
        link("../PROLOAG-ER/screens.html#screen-"+id,"ER"),link("../PROLOAG-DFD/screens.html#screen-"+id,"DFD")])}</td></tr>`;
  });
  return shell("全31画面＋ホームの対応表","screens",wrap(intro("全31画面＋ホームの対応表","共通サイドバーの復旧を含め、各画面から関係する状態図と操作を引けます。")+
    lookup("screens-list",[]) + `<section id="screens-list">${table(["画面・実装","画面の役割","状態の変更・参照に関係する図","既存図との対応"],rows)}</section>`));
}

export function operationPage(data) {
  const rows=[...data.flows.values()].map((flow)=>{
    const items=data.byFlow.get(flow.id)||[];
    return `<tr id="op-${flow.id}" data-item data-screen="${flow.screens.join(" ")}" data-domain="${[...new Set(items.map(x=>x.domain))].join(" ")}"
      data-search="${search([flow.id,flow.title,flow.summary,flow.screens.map((id)=>nameFor(data,id)),items.map(m=>[m.title,m.owner,m.states])])}">
      <th scope="row">${link(dfdHref("",flow.id),flow.title)}<small>${code(flow.id)}</small></th>
      <td>${many(flow.screens.map(id=>link(screenHref("",id),nameFor(data,id))))}</td>
      <td>${relatedNames(data,items)}${operationNotes[flow.id]?`<p class="cell-note">${h(operationNotes[flow.id])}</p>`:""}</td></tr>`;
  });
  return shell("DFD操作と状態の対応","operations",wrap(intro("DFD操作と状態の対応","操作別DFDの全"+data.flows.size+"件から、対応する状態・条件を確認できます。")+
    lookup("operation-list",[],true)+`<section id="operation-list">${table(["DFD操作","画面","状態図または参照・表示の扱い"],rows)}</section>`));
}

export function stateIndex(data) {
  const records=data.machines.flatMap((m)=>[
    ...m.states.map(([id,label,kind,note])=>
      [m,kind,"state",label,note,"s-"+id,[id,...m.er]]),
    ...m.transitions.map(([from,to,event,guard,effect,trigger,ref,op],i)=>
      [m,trigger,"event",event,guard+" ／ "+effect,"t-"+pad(i),[from,to,ref,op]]),
  ]);
  const rows=records.map(([m,type,mode,name,note,anchor,keys])=>`<tr data-item data-domain="${m.domain}" data-mode="${mode}" data-type="${type}"
    data-search="${search([name,note,type,m.title,m.id,m.owner,m.refs,keys,m.ops])}">
    <th scope="row">${link(machineHref("",m.id)+"#"+anchor,name)}</th>
    <td>${mode==="state" ? stateKind(type) : riskLabel(type)}</td><td>${link(machineHref("",m.id),m.title)}</td><td>${h(note)}</td></tr>`);
  return shell("状態・イベント索引","index",wrap(intro("状態・イベント索引","実装名、画面上の表示、保存先、エラー時の条件から、該当する状態や遷移に移動できます。")+
    lookup("state-index",[["mode","項目",{state:"状態",event:"イベント"}],["type","状態の種類・きっかけ",{...kinds,...triggers}]],true) +
    `<section id="state-index">${table(["状態・イベント","種別","詳細図","意味・条件・結果"],rows)}</section>`));
}

export function coverage(data) {
  const statesByKind=Object.keys(kinds).map((kind)=>[kinds[kind][0],data.machines.reduce((acc,x)=>acc+x.states.filter(s=>s[2]===kind).length,0)]);
  const eventsByType=Object.keys(triggers).map((type)=>[triggers[type],data.machines.reduce((acc,x)=>acc+x.transitions.filter(e=>e[5]===type).length,0)]);
  const list = (items) => lists(items.map(([name,count])=>h(name)+" "+count+" 件"));
  return shell("収録範囲と照合","overview",wrap(intro("収録範囲と照合","現行ローカル版の画面登録、既存の操作別DFDと、実装参照を照合した結果です。")+
    `<section class="related"><div><h2>画面・保存先・操作</h2>${list([
      ["ホーム込みの画面",32],["共通サイドバー",1],["操作別DFD",data.byFlow.size],["状態図から参照するER実体",data.byEntity.size],
      ["実装参照",data.referenceCount],["実装参照のファイル数",data.fileCount],
    ])}</div><div><h2>状態の種類</h2>${list(statesByKind)}<h2>遷移のきっかけ</h2>${list(eventsByType)}</div></section>
    <section><h2>収録の単位</h2><p>保存形式の状態値、編集・確認・同期・待機、ワーカー、外部処理、条件で変わる表示や操作権限を扱います。表示のみの処理と旧値の受入はそれぞれ対応表・詳細図で確認できます。</p>
    <p>実装参照の照合では、相対パスと行の存在を確認しています。現行データへの書き込みや外部サービスへの送信を伴う実機検証は含みません。</p>
    ${many([link("screens.html","画面対応"),link("operations.html","DFD操作対応"),link("state-index.html","状態・イベント索引")])}</section>`));
}
