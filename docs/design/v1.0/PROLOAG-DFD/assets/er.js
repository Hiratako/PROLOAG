(() => {
  "use strict";
  const model = document.getElementById("page-model");
  const data = model ? JSON.parse(model.textContent) : {};
  const params = new URLSearchParams(location.search);
  const $ = (scope, selector) => scope.querySelector(selector);
  const all = (scope, selector) => [...scope.querySelectorAll(selector)];
  const id = name => document.getElementById(name);
  const make = (tag, text, className) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = text;
    return el;
  };
  function link(title, href) {
    const a = make("a",title);
    a.setAttribute("href",href);
    return a;
  }
  function code(value) { return make("code",value); }

  function graph(data) {
    const section = $(document,".graph-section");
    if (!section) return;
    const stage = $(section,".map-stage");
    const svg = $(stage,"svg");
    const output = $(section,"[data-scale]");
    const copy = $(section,".inspector-content");
    const original = [...copy.childNodes].map(node=>node.cloneNode(true));
    const clear = $(section,"[data-action=clear]");
    const selector = new Map(all(svg,"[data-node]").map(node=>[node.dataset.node,node]));
    const edges = new Map(all(svg,"[data-edge]").map(node=>[node.dataset.edge,node]));
    const labels = all(svg,"[data-edge-label]");
    const picker=$(section,"[data-node-picker]");
    const w = Number(svg.dataset.width);
    const h = Number(svg.dataset.height);
    let scale, x, y, fitScale, selected, suppressUntil=0;
    const fingers=new Map();

    function view() {
      svg.style.transform = "translate("+x+"px,"+y+"px) scale("+scale+")";
      output.value = Math.round(scale * 100)+"%";
      output.textContent = output.value;
    }
    function fit() {
      const inset=stage.clientWidth<560?9:21;
      fitScale=Math.min((stage.clientWidth-inset*2)/w,(stage.clientHeight-inset*2)/h);
      scale=Math.max(.015,fitScale);
      x=(stage.clientWidth-w*scale)/2;
      y=(stage.clientHeight-h*scale)/2;
      view();
    }
    function start(){
      fit();
      if(section.dataset.mode!=="domain") return;
      scale=Math.max(scale,Math.min(.91,(stage.clientWidth-32)/w));
      x=(stage.clientWidth-w*scale)/2;
      y=10;
      view();
    }
    function zoom(factor,cx,cy) {
      const next=Math.min(4.75, Math.max(fitScale*.55,scale*factor));
      if (next===scale) return;
      x=cx-(cx-x)*next/scale;
      y=cy-(cy-y)*next/scale;
      scale=next;
      view();
    }
    function center(entity) {
      const shape=entity.querySelector("rect");
      const bx=Number(shape.getAttribute("x"))+Number(shape.getAttribute("width"))/2;
      const by=Number(shape.getAttribute("y"))+Number(shape.getAttribute("height"))/2;
      scale=Math.max(fitScale,Math.min(.88,stage.clientWidth/512));
      x=stage.clientWidth/2-bx*scale;
      y=stage.clientHeight/2-by*scale;
      view();
    }
    function evidence(refs) {
      if (!refs?.length) return;
      const details=make("details",null,"evidence");
      details.append(make("summary","実装の参照箇所"));
      const ul=make("ul");
      for(const ref of refs){
        const li=make("li");
        li.append(code(ref));
        ul.append(li);
      }
      details.append(ul);
      copy.append(details);
    }
    function selection(kind,key) {
      if (!key || !data[kind]?.[key]) { selected=null; }
      else selected={kind,key};
      const endpoints=new Set();
      const adjacent=new Set();
      if(selected?.kind==="nodes"){
        endpoints.add(key);
        for(const [edgeId,edge] of Object.entries(data.edges)){
          if(edge.from===key || edge.to===key){
            adjacent.add(edgeId);
            endpoints.add(edge.from);
            endpoints.add(edge.to);
          }
        }
      } else if(selected?.kind==="edges"){
        const edge=data.edges[key];
        endpoints.add(edge.from);
        endpoints.add(edge.to);
        adjacent.add(key);
      }
      for(const [name,node] of selector){
        const active=selected?.kind==="nodes" && selected.key===name;
        node.setAttribute("aria-pressed",String(active));
        node.classList.toggle("faded",Boolean(selected)&&!endpoints.has(name));
        node.classList.toggle("selected",active);
      }
      for(const [name,edge] of edges){
        const active=selected?.kind==="edges" && selected.key===name;
        edge.setAttribute("aria-pressed",String(active));
        edge.classList.toggle("faded",Boolean(selected)&&!adjacent.has(name));
        edge.classList.toggle("connected",Boolean(selected)&&adjacent.has(name));
      }
      for(const label of labels) label.classList.toggle("faded",Boolean(selected)&&!adjacent.has(label.dataset.edgeLabel));
      clear.hidden=!selected;
      picker.value=selected?.kind==="nodes"?selected.key:"";
      if(!selected){
        copy.replaceChildren(...original.map(node=>node.cloneNode(true)));
        return;
      }

      const item=data[kind][key];
      copy.replaceChildren();
      if(kind==="nodes"){
        copy.append(make("h3",item.title),make("p",item.summary));
        if(item.store){
          const loc=make("div",null,"inspector-location");
          loc.append(make("small","保存先・位置"),code(item.store),code(item.json));
          copy.append(loc);
        }
        if(item.keys.length){
          const set=make("div",null,"inspector-keys");
          for(const [name,url] of item.keys) set.append(link(name,url));
          copy.append(set);
        }
        const actions=make("div",null,"inspector-actions");
        actions.append(link(item.label,item.link));
        if(item.screens) actions.append(link("このデータを使う操作",item.screens));
        if(item.flows) actions.append(link("このデータのフロー",item.flows));
        if(item.area) actions.append(link("ERの領域図で開く",item.area));
        copy.append(actions);
        evidence(item.refs);
      } else {
        copy.append(make("h3",item.kindLabel),make("p",item.a+" → "+item.b,"edge-title"));
        if(item.fromCard!="—" || item.toCard!=="—")
          copy.append(make("p",item.fromCard+" ↔ "+item.toCard,"edge-card"));
        copy.append(code(item.keys),make("p",item.note));
        if(item.related?.length){
          const list=make("ul",null,"inspector-edges");
          for(const [name,url] of item.related){
            const li=make("li");
            li.append(link(name,url));
            list.append(li);
          }
          copy.append(list);
        } else {
          const actions=make("div",null,"inspector-actions");
          actions.append(link(item.a,data.nodes[item.from].link),link(item.b,data.nodes[item.to].link));
          copy.append(actions);
        }
        evidence(item.refs);
      }
    }

    function choose(name,jump=true) {
      const target=selector.get(name);
      if(!target) return;
      selection("nodes",name);
      center(target);
      if(jump) section.scrollIntoView({block:"start"});
    }
    svg.addEventListener("click",event=>{
      if(performance.now()<suppressUntil) return;
      const node=event.target.closest("[data-node]");
      const edge=event.target.closest("[data-edge]");
      if(node) selection("nodes",node.dataset.node);
      else if(edge) selection("edges",edge.dataset.edge);
      else selection();
    });
    svg.addEventListener("keydown",event=>{
      if(!["Enter"," "].includes(event.key)) return;
      const node=event.target.closest("[data-node]");
      const edge=event.target.closest("[data-edge]");
      if(node || edge) {
        event.preventDefault();
        if(node) selection("nodes",node.dataset.node);
        else selection("edges",edge.dataset.edge);
      }
    });
    clear.addEventListener("click",()=>selection());
    picker.addEventListener("change",()=>{ if(picker.value) choose(picker.value,false); else selection(); });
    $(section,"[data-action=labels]")?.addEventListener("click",event=>{
      const hidden=svg.classList.toggle("hide-labels");
      event.currentTarget.setAttribute("aria-pressed",String(!hidden));
    });
    section.addEventListener("click",event=>{
      const zoomKey=event.target.closest("[data-zoom]")?.dataset.zoom;
      if(zoomKey==="fit") fit();
      if(zoomKey==="start") start();
      if(zoomKey==="in" || zoomKey==="out") zoom(zoomKey==="in"?1.32:1/1.32,stage.clientWidth/2,stage.clientHeight/2);
    });
    document.addEventListener("click",event=>{
      const name=event.target.closest("[data-choose-node]")?.dataset.chooseNode;
      if(name) choose(name);
      const relation=event.target.closest("[data-choose-edge]")?.dataset.chooseEdge;
      if(relation) {
        selection("edges",relation);
        const box=edges.get(relation)?.getBBox();
        if(box){
          scale=Math.max(fitScale,Math.min(.85,(stage.clientWidth-42)/Math.max(320,box.width),(stage.clientHeight-42)/Math.max(220,box.height)));
          x=stage.clientWidth/2-(box.x+box.width/2)*scale;
          y=stage.clientHeight/2-(box.y+box.height/2)*scale;
          view();
        }
        section.scrollIntoView({block:"start"});
      }
    });
    stage.addEventListener("keydown",event=>{
      const delta={ArrowLeft:[34,0],ArrowRight:[-34,0],ArrowUp:[0,34],ArrowDown:[0,-34]}[event.key];
      if(delta){ x+=delta[0];y+=delta[1];view();event.preventDefault(); }
      if(["+","=","-","−"].includes(event.key)){
        zoom(event.key==="+"||event.key==="="?1.24:1/1.24, stage.clientWidth/2,stage.clientHeight/2);
        event.preventDefault();
      }
      if(event.key==="0"){fit();event.preventDefault();}
      if(event.key==="Escape") selection();
    });
    stage.addEventListener("wheel",event=>{
      if(!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const box=stage.getBoundingClientRect();
      zoom(Math.exp(-event.deltaY*.003),event.clientX-box.left,event.clientY-box.top);
    },{passive:false});
    stage.addEventListener("pointerdown",event=>{
      if(event.button!==0 || event.target.closest("button")) return;
      fingers.set(event.pointerId,{px:event.clientX,py:event.clientY,x:event.clientX,y:event.clientY,down:false});
    });
    stage.addEventListener("pointermove",event=>{
      const finger=fingers.get(event.pointerId);
      if(!finger) return;
      if(fingers.size===2){
        const other=[...fingers.entries()].find(([id])=>id!==event.pointerId)[1];
        const was=Math.hypot(finger.x-other.x,finger.y-other.y);
        const next=Math.hypot(event.clientX-other.x,event.clientY-other.y);
        const rect=stage.getBoundingClientRect();
        if (was > 8) zoom(next/was,(event.clientX+other.x)/2-rect.left,(event.clientY+other.y)/2-rect.top);
        finger.down=other.down=true;
      } else if(finger.down || Math.hypot(event.clientX-finger.px,event.clientY-finger.py)>5){
        finger.down=true;
        x+=event.clientX-finger.x;
        y+=event.clientY-finger.y;
        view();
      }
      finger.x=event.clientX;
      finger.y=event.clientY;
      if(finger.down) {
        suppressUntil=performance.now()+250;
        stage.classList.add("panning");
        if(!stage.hasPointerCapture(event.pointerId)) stage.setPointerCapture(event.pointerId);
      }
    });
    function end(event){
      fingers.delete(event.pointerId);
      if(!fingers.size) stage.classList.remove("panning");
    }
    stage.addEventListener("pointerup",end);
    stage.addEventListener("pointercancel",end);
    stage.addEventListener("pointerleave",event=>{if(!stage.hasPointerCapture(event.pointerId))end(event);});

    svg.style.width=w+"px";
    svg.style.height=h+"px";
    start();
    const onHash=()=>{
      const hash=location.hash.slice(1);
      if(hash.startsWith("n-")) choose(hash.slice(2));
      else if(edges.has(hash)){
        selection("edges",hash);
        const item=id(hash);
        if(item) {
          const details=item.closest("details");
          if(details) details.open=true;
          item.scrollIntoView({block:"center"});
        }
      }
    };
    onHash();
    if (location.hash.startsWith("#n-")) {
      window.addEventListener("load",()=>requestAnimationFrame(onHash),{once:true});
    }
    window.addEventListener("hashchange",onHash);
    if ("ResizeObserver" in window) {
      let viewport=stage.clientWidth+":"+stage.clientHeight;
      new ResizeObserver(()=>{
        const current=stage.clientWidth+":"+stage.clientHeight;
        if(current===viewport) return;
        viewport=current;
        if(!selected) start();
        else if(selected.kind==="nodes") center(selector.get(selected.key));
      }).observe(stage);
    }
  }

  const norm=value=>String(value??"").normalize("NFKC").toLowerCase();
  function index(mode,names) {
    const form=id("index-search");
    const query=id("index-query");
    const status=id("index-status");
    const empty=id("index-empty");
    if(!form) return;
    const area=id("index-area"),role=id("index-role"),access=id("index-access");
    let record=params.get("record") || "";
    query.value = params.get("q") || "";
    if(area && Array.from(area.options).some(o=>o.value===params.get("area"))) area.value=params.get("area");
    if(role && params.get("view")==="keys") role.value="keys";
    const entryNodes=all(document,"[data-entity]").map(block=>({
      block,meta:norm(block.dataset.meta),
      rows:all(block,"[data-field]").map(node=>({node,text:norm(node.dataset.terms),role:node.dataset.role})),
    }));
    const screenRows=all(document,"[data-screen]").map(row=>({row,text:norm(row.dataset.terms),records:row.dataset.records.split(" ")}));
    const auditRows=all(document,"[data-key-row]").map(row=>[row,norm(row.dataset.terms)]);
    const audit=id("source-key-list");
    const areaBlocks=all(document,"[data-dict-area]");
    const screenGroups=all(document,"[data-screen-group]");
    const filterBanner=$(document,"[data-record-filter]");
    function update() {
      const words=norm(query.value).trim().split(/\s+/).filter(Boolean);
      const find=value=>words.every(word=>value.includes(word));
      let count=0, details=0, trace=0;
      if(mode==="dictionary"){
        const value=role.value;
        for(const item of entryNodes){
          let local=0;
          const rightArea=!area.value || item.block.dataset.domain===area.value;
          for(const row of item.rows){
            const rightRole=!value || row.role===value || (value==="keys" && ["id","ref","key","version","legacy"].includes(row.role));
            const show=rightArea && rightRole && find(item.meta+" "+row.text);
            row.node.hidden=!show;
            if(show) local++;
          }
          item.block.hidden=!local;
          if(local){count++;details+=local;}
        }
        for(const group of areaBlocks) group.hidden=!$(group,"[data-entity]:not([hidden])");
        for(const [row,text] of auditRows){
          row.hidden=Boolean(words.length)&&!find(text);
          if(!row.hidden) trace++;
        }
        if(audit && words.length) audit.open=trace>0 && !details;
        status.value=count+" データ単位 · "+details+" 項目"+ (words.length&&trace ? " · コード中のキー名 "+trace+"件" : "");
        empty.hidden=details>0 || Boolean(words.length&&trace);
      } else {
        for(const item of screenRows){
          const keys=access.value ? item.row.dataset[access.value].split(" ") : item.records;
          const show=find(item.text) && (!record || keys.includes(record)) && (!access.value || keys.some(Boolean));
          item.row.hidden=!show;
          if(show) count++;
        }
        for(const group of screenGroups) group.hidden=!$(group,"[data-screen]:not([hidden])");
        filterBanner.hidden=!record;
        $(filterBanner,"[data-filter-caption]").textContent=record ? "対象データ　"+(names[record] || record) : "";
        status.value=count+" 件"+(record ? "の画面・共通操作" : "（共通操作を含む）");
        empty.hidden=count>0;
      }
      status.textContent=status.value;
    }
    form.addEventListener("submit",event=>event.preventDefault());
    form.addEventListener("input",update);
    form.addEventListener("reset",()=>setTimeout(()=>{record="";update();},0));
    function reveal() {
      const target=id(location.hash.slice(1));
      if(target?.closest("[hidden]")){
        query.value="";
        if(area) area.value="";
        if(role) role.value="";
        if(access) access.value="";
        record="";
        update();
      }
      if(target?.matches("[data-field],[data-entity],[data-screen]")) target.scrollIntoView({block:"start"});
    }
    update();
    reveal();
    window.addEventListener("hashchange",reveal);
  }

  const jump=$(document,"[data-jump-domain]");
  if(jump) jump.addEventListener("change",()=>location.href=jump.value+".html");
  if(data.graph) graph(data.graph);
  if(data.index) index(data.index,data.names || {});
})();
