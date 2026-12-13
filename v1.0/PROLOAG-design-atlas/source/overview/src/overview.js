"use strict";

const data = JSON.parse(document.getElementById("map-data").textContent);
const get = id => document.getElementById(id);
const canvas = get("canvas");
const pageCount = data.nodes.filter(node => node.code).length;
get("edition-count").textContent = pageCount + "画面＋ホーム";
get("index-count").textContent = pageCount;
get("edition-date").textContent = "コード照合　" + data.asOf.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$1年$2月$3日");
const world = get("world");
const shell = get("canvas-shell");
const inspector = get("inspector");
const lightMotion = matchMedia("(prefers-reduced-motion: reduce)");
const namespace = "http://www.w3.org/2000/svg";
const nodeMap = new Map(data.nodes.map(node => [node.id,node]));
const sectionMap = new Map(data.sections.map(section => [section.id,section]));
const kindNames = {write:"保存・生成",read:"読み取り",link:"参照・実行",manual:"手動操作"};
const typeNames = {screen:"画面",store:"正本・履歴",process:"処理",file:"ファイル",external:"外部"};
const nodeElements = new Map();
const wireElements = new Map();
const labels = new Map();
const outgoing = new Map(data.nodes.map(node=>[node.id,[]]));
const incoming = new Map(data.nodes.map(node=>[node.id,[]]));

function svg(name, attributes={}, content) {
  const el = document.createElementNS(namespace,name);
  for (const [key,value] of Object.entries(attributes)) el.setAttribute(key,value);
  if (content !== undefined) el.textContent = content;
  return el;
}
function html(name, className, content) {
  const el = document.createElement(name);
  if (className) el.className = className;
  if (content !== undefined) el.textContent = content;
  return el;
}
function announce(text) {
  get("announcement").textContent = text;
}
function nodeTitle(node) {
  return node.code ? node.code+" "+node.title : node.title;
}

function drawZones() {
  const zones = get("zones");
  zones.append(
    svg("rect",{x:40,y:46,width:3919,height:2290,rx:32,class:"pc-border"}),
    svg("rect",{x:42,y:47,width:3915,height:2288,rx:32,fill:"url(#graph-paper)",opacity:".5"}),
    svg("text",{x:94,y:94,class:"pc-header"},"Windows PC"),
    svg("text",{x:371,y:92,class:"pc-subtitle"},"ローカルの画面・処理・保存先"),
    svg("path",{d:"M 3977 49 V 2335",class:"external-rule"})
  );
  const mini = get("mini-zones");
  mini.append(svg("rect",{x:40,y:46,width:3919,height:2290,rx:40,fill:"#f6f8fc",stroke:"#8199b7","stroke-width":18}));
  for (const section of data.sections) {
    const {id,x,y,w,h,title,copy,color,tint} = section;
    const area = svg("g",{"data-section":id,style:"--zone:"+color});
    area.append(
      svg("rect",{x,y,width:w,height:h,rx:23,class:"section-bg",fill:tint}),
      svg("rect",{x:x+21,y:y+21,width:7,height:33,rx:3.5,class:"section-rule"}),
      svg("text",{x:x+43,y:y+54,class:"section-title"},title),
      svg("text",{x:x+(id==="runtime"?255:43),y:y+(id==="runtime"?54:80),class:"section-copy"},copy)
    );
    zones.append(area);
    mini.append(svg("rect",{x,y,width:w,height:h,rx:26,fill:color,opacity:".24"}));
  }
}
function drawWires() {
  const colors = {write:"#2661ab",read:"#126b60",link:"#5b627f",manual:"#994d24"};
  for (const [kind,color] of Object.entries(colors)) {
    const marker = svg("marker",{id:"arrow-"+kind,markerWidth:18,markerHeight:16,refX:14,refY:8,
      viewBox:"0 0 18 16",markerUnits:"userSpaceOnUse",orient:"auto"});
    marker.append(svg("path",{d:"M 1 1 L 15 8 L 1 15 L 4 8 Z",fill:color}));
    get("defs").append(marker);
  }
  for (const edge of data.edges) {
    outgoing.get(edge.from).push(edge);
    incoming.get(edge.to).push(edge);
    const group = svg("g",{class:"wire"+(edge.main?"":" secondary"),"data-kind":edge.kind,"data-edge":edge.id});
    group.append(
      svg("path",{class:"halo",d:edge.d}),
      svg("path",{class:"flow",d:edge.d,"marker-end":"url(#arrow-"+edge.kind+")"})
    );
    get("wires").append(group);
    wireElements.set(edge.id,group);
    if (edge.annotation) {
      const a = edge.annotation;
      const tag = svg("g",{class:"wire-label","data-kind":edge.kind});
      tag.append(
        svg("rect",{x:a.x,y:a.y,width:a.w,height:a.h,rx:6}),
        svg("text",{x:a.x+a.w/2,y:a.y+19},a.title)
      );
      get("wire-labels").append(tag);
      labels.set(edge.id,tag);
    }
  }
}
function fitText(el, width, defaultSize, minSize) {
  const original = el.getComputedTextLength();
  if (original <= width || !original) return;
  el.style.fontSize = Math.max(minSize,defaultSize*width/original)+"px";
  if (el.getComputedTextLength() <= width) return;
  const chars = Array.from(el.textContent);
  while (chars.length && el.getComputedTextLength()>width) {
    chars.pop();
    el.textContent = chars.join("")+"…";
  }
}
function drawNodes() {
  const layer = get("boxes");
  const mini = get("mini-zones");
  for (const node of data.nodes) {
    const {x,y,w,h,id,title,subtitle,code,kind,region} = node;
    const zone = sectionMap.get(region);
    const group = svg("g",{class:"node",role:"button",tabindex:"0","aria-label":nodeTitle(node),
      "aria-pressed":"false","data-id":id,"data-type":kind,transform:"translate("+x+" "+y+")",
      style:"--zone:"+zone.color});
    group.append(
      svg("title",{},nodeTitle(node)+"　"+subtitle),
      svg("rect",{class:"card",width:w,height:h,rx:12}),
      svg("rect",{class:"stripe",x:4,y:9,width:6,height:h-18,rx:3})
    );
    if (code) {
      group.append(svg("rect",{class:"code-bg",x:21,y:14,width:39,height:22,rx:5}));
      group.append(svg("text",{class:"code-label",x:40.5,y:31},code));
    }
    const mode = svg("text",{class:"node-kind",x:code?70:22,y:31},typeNames[kind]);
    const heading = svg("text",{class:"node-title",x:21,y:65},title);
    const descriptor = svg("text",{class:"node-subtitle",x:21,y:91},subtitle);
    group.append(mode,heading,descriptor);
    layer.append(group);
    fitText(heading,w-40,29,22);
    fitText(descriptor,w-41,20,15);
    group.addEventListener("click",event=>{
      if (event.detail===0) selectNode(id,{keyboard:true});
    });
    group.addEventListener("keydown",event=>{
      if ((event.key==="Enter" || event.key===" ") && !event.repeat) {
        event.preventDefault();
        selectNode(id,{keyboard:true});
      }
    });
    nodeElements.set(id,group);
    mini.append(svg("rect",{x,y,width:w,height:h,rx:11,fill:zone.color,opacity:".61"}));
  }
}

drawZones();
drawWires();
drawNodes();

let selected = null;
let traced = null;
let route = null;
let showAll = false;
const routeButtons = new Map();

function refreshEmphasis() {
  const routeIds = route ? new Set(route.ids) : null;
  const relatedIds = new Set(selected?[selected]:[]);
  const around = new Set();
  const chain = new Set();
  if (traced) {
    around.add(traced.id);
    relatedIds.add(traced.from);
    relatedIds.add(traced.to);
  } else if (selected) {
    for (const edge of [...incoming.get(selected),...outgoing.get(selected)]) {
      around.add(edge.id);
      relatedIds.add(edge.from);
      relatedIds.add(edge.to);
    }
  } else if (route) {
    for (let i=1;i<route.chain.length;i++) chain.add(route.chain[i-1]+"/"+route.chain[i]);
  }

  for (const node of data.nodes) {
    const el = nodeElements.get(node.id);
    const picked = selected===node.id;
    el.classList.toggle("is-selected",picked);
    el.classList.toggle("is-neighbor",Boolean(selected && !picked && relatedIds.has(node.id)));
    el.classList.toggle("is-dim",selected?!relatedIds.has(node.id):Boolean(routeIds&&!routeIds.has(node.id)));
    el.setAttribute("aria-pressed",String(picked));
  }

  const highlighted = [];
  for (const edge of data.edges) {
    const el = wireElements.get(edge.id);
    const isChain = chain.has(edge.from+"/"+edge.to);
    const active = selected ? around.has(edge.id) : Boolean(routeIds && routeIds.has(edge.from) && routeIds.has(edge.to));
    const dim = Boolean((selected||route) && !active);
    el.classList.toggle("is-visible",showAll||around.has(edge.id)||isChain);
    el.classList.toggle("is-active",active && (Boolean(selected)||isChain));
    el.classList.toggle("is-dim",dim);
    labels.get(edge.id)?.classList.toggle("is-dim",dim);
    if (active && (Boolean(selected)||isChain)) highlighted.push(el);
  }
  get("wires").append(...highlighted);
  for (const button of get("detail-relations").querySelectorAll(".trace-button")) {
    button.setAttribute("aria-pressed",String(button.dataset.connection===traced?.id));
  }
  get("all-lines").setAttribute("aria-pressed",String(showAll));
  for (const [id,button] of routeButtons) button.setAttribute("aria-pressed",String(id===(route?.id ?? "overview")));
}

function makeRelation(edge, inbound) {
  const target = nodeMap.get(inbound?edge.from:edge.to);
  const button = html("button","relation");
  button.type = "button";
  button.dataset.kind = edge.kind;
  button.dataset.target = target.id;
  const heading = html("span","relation-head");
  heading.append(html("strong","",nodeTitle(target)),html("span","relation-kind",kindNames[edge.kind]));
  button.append(heading,html("span","relation-label",edge.label));
  if (edge.note) button.append(html("small","relation-note",edge.note));
  button.addEventListener("click",()=>{
    selectNode(target.id,{keyboard:document.activeElement===button});
  });
  const preview = html("button","trace-button","線");
  preview.type = "button";
  preview.title = "この接続を図に表示";
  preview.dataset.connection = edge.id;
  preview.setAttribute("aria-label",nodeTitle(nodeMap.get(edge.from))+"から"+nodeTitle(nodeMap.get(edge.to))+"への線を表示");
  preview.setAttribute("aria-pressed","false");
  preview.addEventListener("click",()=>showConnection(edge));
  const row = html("div","relation-row");
  row.dataset.kind = edge.kind;
  row.append(button,preview);
  return row;
}
function relationSection(title, edges, inbound) {
  if (!edges.length) return null;
  const section = html("section","detail-section");
  const list = html("div","relations");
  const sorted = [...edges].sort((a,b)=>Number(b.main)-Number(a.main));
  for (const edge of sorted) list.append(makeRelation(edge,inbound));
  section.append(html("h3","",title+"（"+edges.length+"）"),list);
  return section;
}
function renderInspector(node) {
  const section = sectionMap.get(node.region);
  get("detail-kicker").textContent = [typeNames[node.kind],node.menu||section.title].join(" / ");
  get("detail-title").textContent = nodeTitle(node);
  get("detail-description").textContent = node.detail;
  const paths = get("detail-paths");
  paths.replaceChildren();
  for (const path of node.path.split("\n").filter(Boolean)) paths.append(html("code","",path));
  paths.hidden = !node.path;
  const relations = get("detail-relations");
  relations.replaceChildren();
  const sections = [relationSection("入ってくる接続",incoming.get(node.id),true),
    relationSection("ここからの接続",outgoing.get(node.id),false)].filter(Boolean);
  relations.append(...sections);
  const refs = get("detail-refs");
  refs.replaceChildren(html("h3","","実装・仕様の参照先"),...node.refs.map(ref=>html("code","",ref)));
  inspector.hidden = false;
  get("inspector-body").scrollTop = 0;
}
function showConnection(edge) {
  traced=edge;
  get("trace-label").textContent=nodeTitle(nodeMap.get(edge.from))+" → "+nodeTitle(nodeMap.get(edge.to));
  get("trace-status").hidden=false;
  refreshEmphasis();
  syncViewport();
  const line=wireElements.get(edge.id).querySelector(".flow").getBBox();
  const boxes=[nodeMap.get(edge.from),nodeMap.get(edge.to),{x:line.x,y:line.y,w:line.width,h:line.height}];
  const x=Math.min(...boxes.map(box=>box.x))-22;
  const y=Math.min(...boxes.map(box=>box.y))-32;
  const right=Math.max(...boxes.map(box=>box.x+box.w))+22;
  const bottom=Math.max(...boxes.map(box=>box.y+box.h))+32;
  fitCamera([x,y,right-x,bottom-y],true);
  announce(edge.label+"の線を表示しました。");
}
function resetConnection() {
  traced=null;
  get("trace-status").hidden=true;
}
get("clear-trace").addEventListener("click",()=>{
  if(!selected) return;
  resetConnection();
  refreshEmphasis();
  focusNode(nodeMap.get(selected));
  get("close-detail").focus({preventScroll:true});
});
function selectNode(id,{keyboard=false}={}) {
  const node = nodeMap.get(id);
  if (!node) return;
  document.dispatchEvent(new Event("diagram:show-overview"));
  resetConnection();
  selected = id;
  if (route && !route.ids.includes(id)) setRouteNote(null);
  renderInspector(node);
  document.dispatchEvent(new CustomEvent("diagram:map-selected", {detail:id}));
  refreshEmphasis();
  announce(nodeTitle(node)+"。接続先を表示しました。");
  requestAnimationFrame(()=>{
    if (selected!==id) return;
    syncViewport();
    focusNode(node);
    if (keyboard) get("close-detail").focus({preventScroll:true});
  });
}
function clearSelection({refocus=false}={}) {
  const previous = selected;
  resetConnection();
  selected = null;
  inspector.hidden = true;
  refreshEmphasis();
  if (previous && refocus) nodeElements.get(previous).focus({preventScroll:true});
}
get("close-detail").addEventListener("click",()=>clearSelection({refocus:true}));

function setRouteNote(next) {
  route = next;
  const note = get("route-note");
  note.hidden = !route;
  if (!route) return;
  get("route-note-title").textContent = route.title;
  get("route-note-summary").textContent = route.summary;
  const chain = get("route-chain");
  chain.replaceChildren();
  for (const id of route.chain) {
    if (chain.childElementCount) chain.append(html("span","","›"));
    const button = html("button","",nodeMap.get(id).title);
    button.type = "button";
    button.addEventListener("click",()=>selectNode(id));
    chain.append(button);
  }
}
function setRoute(next) {
  setRouteNote(next);
  clearSelection();
  requestAnimationFrame(()=>{
    syncViewport();
    fitCamera(route?.fit || [0,0,data.W,data.H],true);
    announce(route ? route.title+"の経路を表示しました。" : "全体を表示しました。");
  });
}
for (const choice of [{id:"overview",title:"全体"},...data.routes]) {
  const button = html("button","",choice.title);
  button.type = "button";
  button.dataset.route = choice.id;
  button.setAttribute("aria-pressed",String(choice.id==="overview"));
  button.addEventListener("click",()=>setRoute(choice.id==="overview"?null:choice));
  routeButtons.set(choice.id,button);
  get("route-tabs").append(button);
}
get("all-lines").addEventListener("click",()=>{
  showAll = !showAll;
  refreshEmphasis();
  announce(showAll?"すべての接続を表示しました。":"主要な接続を表示しました。");
});


const viewport = {w:1,h:1};
let camera = {x:0,y:0,scale:1};
let motion = 0;
let fitted = [0,0,data.W,data.H];

function clamp(value,min,max) { return Math.max(min,Math.min(max,value)); }
function syncViewport() {
  const bounds = canvas.getBoundingClientRect();
  if (bounds.width<1 || bounds.height<1) return;
  if (viewport.w===bounds.width && viewport.h===bounds.height) return;
  const centerX = (viewport.w/2-camera.x)/camera.scale;
  const centerY = (viewport.h/2-camera.y)/camera.scale;
  viewport.w = bounds.width;
  viewport.h = bounds.height;
  canvas.setAttribute("viewBox","0 0 "+viewport.w+" "+viewport.h);
  camera.x = viewport.w/2-centerX*camera.scale;
  camera.y = viewport.h/2-centerY*camera.scale;
}
function baseScale() {
  return Math.max(.025,Math.min((viewport.w-30)/data.W,(viewport.h-83)/data.H));
}
function sizeLimits() {
  return {min:baseScale()*.75,max:2.3};
}
function renderCamera() {
  const {x,y,scale} = camera;
  world.setAttribute("transform","translate("+x+" "+y+") scale("+scale+")");
  const frame = get("mini-camera");
  const left = clamp(-x/scale,0,data.W);
  const top = clamp(-y/scale,0,data.H);
  frame.setAttribute("x",left);
  frame.setAttribute("y",top);
  frame.setAttribute("width",Math.max(0,clamp((viewport.w-x)/scale,0,data.W)-left));
  frame.setAttribute("height",Math.max(0,clamp((viewport.h-y)/scale,0,data.H)-top));
  get("zoom-label").value = Math.round(scale/baseScale()*100)+"%";
  const limits = sizeLimits();
  get("zoom-in").disabled = scale>=limits.max-.001;
  get("zoom-out").disabled = scale<=limits.min+.001;
}
function withinWorld(target) {
  const edgeX = Math.min(134,viewport.w/4);
  const edgeY = Math.min(125,viewport.h/4);
  return {
    scale:target.scale,
    x:clamp(target.x,edgeX-data.W*target.scale,viewport.w-edgeX),
    y:clamp(target.y,edgeY-data.H*target.scale,viewport.h-edgeY),
  };
}
function setCamera(target,{animate=false}={}) {
  cancelAnimationFrame(motion);
  const next = withinWorld(target);
  if (!animate || lightMotion.matches) {
    camera = next;
    renderCamera();
    return;
  }
  const before = {...camera};
  const start = performance.now();
  const duration = 235;
  function frame(now) {
    const t = clamp((now-start)/duration,0,1);
    const ease = 1-(1-t)**3;
    camera = {
      x:before.x+(next.x-before.x)*ease,
      y:before.y+(next.y-before.y)*ease,
      scale:before.scale+(next.scale-before.scale)*ease,
    };
    renderCamera();
    if (t<1) motion = requestAnimationFrame(frame);
  }
  motion = requestAnimationFrame(frame);
}
function fitCamera(bounds,animate=false) {
  fitted = [...bounds];
  const [x,y,w,h] = bounds;
  const all = w===data.W && h===data.H;
  const margin = viewport.w<640?11:15;
  const note = get("route-note");
  const top = all?margin:Math.max(52,note.offsetHeight+(note.offsetHeight?18:0));
  const bottom = all?83-margin:Math.max(44,(shell.clientWidth<730?31:57));
  const scale = Math.min(1.5,Math.max(.025,Math.min(
    (viewport.w-2*margin)/w,(viewport.h-top-bottom)/h
  )));
  setCamera({
    x:viewport.w/2-(x+w/2)*scale,
    y:(viewport.h+top-bottom)/2-(y+h/2)*scale,
    scale
  },{animate});
}
function focusNode(node) {
  fitted = null;
  const desired = Math.max(.91,camera.scale);
  const scale = clamp(Math.min(desired,(viewport.w-43)/(node.w+15),1.45),sizeLimits().min,sizeLimits().max);
  const note = get("route-note");
  const top = Math.min(viewport.h*.35,Math.max(48,note.offsetHeight+(note.offsetHeight?21:0)));
  const bottom = 46;
  setCamera({
    scale,
    x:viewport.w/2-(node.x+node.w/2)*scale,
    y:(viewport.h+top-bottom)/2-(node.y+node.h/2)*scale
  },{animate:true});
}
function zoomAt(factor,x=viewport.w/2,y=viewport.h/2) {
  fitted = null;
  const {min,max} = sizeLimits();
  const scale = clamp(camera.scale*factor,min,max);
  setCamera({scale,x:x-(x-camera.x)*scale/camera.scale,y:y-(y-camera.y)*scale/camera.scale});
}
function showOverview() {
  setRoute(null);
}
get("zoom-in").addEventListener("click",()=>zoomAt(1.32));
get("zoom-out").addEventListener("click",()=>zoomAt(1/1.32));
get("fit").addEventListener("click",showOverview);

syncViewport();
fitCamera([0,0,data.W,data.H]);
new ResizeObserver(()=>{
  if (canvas.clientWidth<1 || canvas.clientHeight<1) return;
  syncViewport();
  if (fitted) fitCamera(fitted);
  else {
    if (selected && viewport.w<640 && (camera.scale*nodeMap.get(selected).w>viewport.w-24)) {
      focusNode(nodeMap.get(selected));
    } else renderCamera();
  }
}).observe(shell);

canvas.addEventListener("wheel",event=>{
  event.preventDefault();
  const rect = canvas.getBoundingClientRect();
  const amount = event.deltaY * (event.deltaMode===1 ? 16 : event.deltaMode===2 ? viewport.h : 1);
  zoomAt(Math.exp(clamp(-amount*.0018,-.4,.4)),event.clientX-rect.left,event.clientY-rect.top);
},{passive:false});

const pointers = new Map();
let gesture = null;
function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {x:event.clientX-rect.left,y:event.clientY-rect.top};
}
function pinch() {
  const [a,b] = Array.from(pointers.values());
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
}
canvas.addEventListener("pointerdown",event=>{
  if (event.pointerType==="mouse" && event.button!==0) return;
  if (pointers.size>=2) return;
  cancelAnimationFrame(motion);
  const point = canvasPoint(event);
  pointers.set(event.pointerId,point);
  canvas.setPointerCapture(event.pointerId);
  if (pointers.size===1) {
    gesture = {origin:point,camera:{...camera},node:event.target.closest(".node")?.dataset.id,moved:false};
  } else {
    const p = pinch();
    gesture = {moved:true,pinch:p,camera:{...camera}};
    shell.classList.add("moving");
  }
});
canvas.addEventListener("pointermove",event=>{
  if (!pointers.has(event.pointerId) || !gesture) return;
  const point = canvasPoint(event);
  pointers.set(event.pointerId,point);
  if (pointers.size===2) {
    const p = pinch(), original = gesture.pinch;
    const {min,max}=sizeLimits();
    const scale=clamp(gesture.camera.scale*p.distance/original.distance,min,max);
    fitted = null;
    setCamera({scale,
      x:p.x-(original.x-gesture.camera.x)*scale/gesture.camera.scale,
      y:p.y-(original.y-gesture.camera.y)*scale/gesture.camera.scale});
    return;
  }
  const dx=point.x-gesture.origin.x,dy=point.y-gesture.origin.y;
  if(Math.hypot(dx,dy)<5 && !gesture.moved) return;
  gesture.moved = true;
  fitted = null;
  shell.classList.add("moving");
  setCamera({x:gesture.camera.x+dx,y:gesture.camera.y+dy,scale:gesture.camera.scale});
});
function endPointer(event) {
  if(!pointers.has(event.pointerId)) return;
  pointers.delete(event.pointerId);
  if(pointers.size) {
    gesture={origin:Array.from(pointers.values())[0],camera:{...camera},moved:true};
    return;
  }
  const completed=gesture;
  gesture=null;
  shell.classList.remove("moving");
  if (!completed || completed.moved || event.type!=="pointerup") return;
  if (completed.node) selectNode(completed.node);
  else if (selected) clearSelection();
}
for(const type of ["pointerup","pointercancel","lostpointercapture"]) canvas.addEventListener(type,endPointer);

let miniPan=false;
function panFromMini(event) {
  const mini=get("minimap");
  const point=mini.createSVGPoint();
  point.x=event.clientX;
  point.y=event.clientY;
  const local=point.matrixTransform(mini.getScreenCTM().inverse());
  fitted = null;
  setCamera({scale:camera.scale,x:viewport.w/2-local.x*camera.scale,y:viewport.h/2-local.y*camera.scale});
}
get("minimap").addEventListener("pointerdown",event=>{
  if(event.button!==0) return;
  miniPan=true;
  get("minimap").setPointerCapture(event.pointerId);
  panFromMini(event);
});
get("minimap").addEventListener("pointermove",event=>{if(miniPan) panFromMini(event);});
for(const event of ["pointerup","pointercancel","lostpointercapture"]) {
  get("minimap").addEventListener(event,()=>{miniPan=false;});
}
get("minimap").addEventListener("keydown",event=>{
  if(event.key==="Enter" || event.key===" "){
    event.preventDefault();
    showOverview();
  }
});

const search = get("search");
const searchResults = get("search-results");
const normalize = value => value.normalize("NFKC").toLocaleLowerCase("ja").replace(/秒級/g,"秒給").trim();
const searchRows = data.nodes.map(node=>({
  node,
  title:normalize(nodeTitle(node)),
  haystack:normalize([nodeTitle(node),node.subtitle,node.path,node.menu||"",...node.refs].join(" ")),
}));
function itemButton(node,className,pick) {
  const button=html("button",className);
  button.type="button";
  const body=html("span","");
  body.append(html("strong","",node.title),html("small","",node.subtitle));
  button.append(html("span","result-code",node.code ?? (node.id==="home"?"":typeNames[node.kind].slice(0,2))),body);
  button.addEventListener("click",pick);
  return button;
}
function closeSearch() {
  searchResults.hidden=true;
  search.setAttribute("aria-expanded","false");
}
function openSearch() {
  const query=normalize(search.value);
  if(!query){closeSearch();return;}
  const words=query.split(/\s+/);
  const matched=searchRows.filter(row=>words.every(word=>row.haystack.includes(word)))
    .sort((a,b)=>Number(b.title.includes(query))-Number(a.title.includes(query))).slice(0,14);
  const matches=matched.map(({node})=>itemButton(node,"",()=>{
    closeSearch();
    search.value="";
    selectNode(node.id,{keyboard:true});
  }));
  searchResults.replaceChildren(...(matches.length?matches:[html("div","empty-search","該当する画面や保存先が見つかりません。")]));
  searchResults.hidden=false;
  search.setAttribute("aria-expanded","true");
}
search.addEventListener("input",openSearch);
search.addEventListener("focus",openSearch);
search.addEventListener("keydown",event=>{
  if(event.isComposing) return;
  const first=searchResults.querySelector("button");
  if(event.key==="Escape" && !searchResults.hidden) {
    closeSearch(); event.stopPropagation();
  } else if(!searchResults.hidden && first && (event.key==="ArrowDown" || event.key==="Enter")) {
    event.preventDefault();
    if(event.key==="ArrowDown") first.focus();
    else first.click();
  }
});
searchResults.addEventListener("keydown",event=>{
  const items=[...searchResults.querySelectorAll("button")];
  const index=items.indexOf(document.activeElement);
  if(event.key==="Escape"){
    event.stopPropagation();
    search.focus();closeSearch();
  } else if(event.key==="ArrowDown" || event.key==="ArrowUp"){
    event.preventDefault();
    const next=index+(event.key==="ArrowDown"?1:-1);
    if(next<0) search.focus();
    else items[Math.min(next,items.length-1)]?.focus();
  }
});
document.addEventListener("pointerdown",event=>{
  if(!event.target.closest(".search")) closeSearch();
});

const indexDialog=get("index-dialog");
const menuLabels={
  "Study Management":"学習管理",
  "Knowledge & Review":"知識・復習",
  "Life & Healthcare":"生活・健康",
  "Hobby & Tools":"趣味・ツール",
  "Administration":"管理",
};
for(const [menu,label] of Object.entries({"Home":"ポータル",...menuLabels})){
  const category=html("section","index-group");
  category.append(html("h3","",label));
  const members=data.nodes.filter(node=>menu==="Home"?node.id==="home":node.menu===menu)
    .sort((a,b)=>Number(a.code||0)-Number(b.code||0));
  for(const node of members){
    const button=itemButton(node,"index-item",()=>{
      indexDialog.close();
      selectNode(node.id,{keyboard:true});
    });
    category.append(button);
  }
  get("index-list").append(category);
}
get("open-index").addEventListener("click",()=>indexDialog.showModal());
indexDialog.addEventListener("click",event=>{
  if(event.target!==indexDialog) return;
  const rect=indexDialog.getBoundingClientRect();
  if(event.clientX<rect.left || event.clientX>rect.right ||
     event.clientY<rect.top || event.clientY>rect.bottom) indexDialog.close();
});

document.addEventListener("keydown",event=>{
  if(event.defaultPrevented || event.isComposing || indexDialog.open || get("overview-workspace").hidden) return;
  if(event.key==="Escape" && selected){
    clearSelection({refocus:true});
    return;
  }
  if(event.target instanceof HTMLInputElement ||
     event.target instanceof HTMLTextAreaElement || event.target.isContentEditable ||
     event.altKey || event.ctrlKey || event.metaKey) return;
  if(event.key==="/"){
    event.preventDefault();search.focus();search.select();return;
  }
  if(event.key==="0") showOverview();
  if(event.key==="+" || event.key==="=") zoomAt(1.32);
  if(event.key==="-") zoomAt(1/1.32);
  if (!canvas.contains(document.activeElement)) return;
  const arrows={ArrowLeft:[80,0],ArrowRight:[-80,0],ArrowUp:[0,80],ArrowDown:[0,-80]};
  if(arrows[event.key]){
    event.preventDefault();
    const [dx,dy]=arrows[event.key];
    fitted=null;
    setCamera({...camera,x:camera.x+dx,y:camera.y+dy});
  }
});
