(() => {
  "use strict";
  const form=document.querySelector("[data-dfd-search]");
  if(!form)return;
  const cfg=JSON.parse(document.getElementById("page-model").textContent);
  const query=document.getElementById("query");
  const area=document.getElementById("area-filter");
  const params=new URLSearchParams(location.search);
  const status=document.querySelector("[data-dfd-status]");
  const empty=document.querySelector("[data-dfd-empty]");
  const banner=document.querySelector("[data-filter-note]");
  const norm=text=>String(text??"").normalize("NFKC").toLowerCase();
  const available=cfg.entities||{};
  let selected=Object.hasOwn(available,params.get("entity")) ? params.get("entity") : "";
  query.value=params.get("q")||"";
  if(area&&[...area.options].some(option=>option.value===params.get("area")))area.value=params.get("area");
  const rows=[...document.querySelectorAll("[data-dfd-item]")].map(node=>({
    node,text:norm(node.dataset.search),entities:(node.dataset.entities||"").split(" "),area:node.dataset.area
  }));
  const groups=[...document.querySelectorAll("[data-screen-group]")];
  function update(){
    const words=norm(query.value).trim().split(/\s+/).filter(Boolean);
    let shown=0;
    for(const item of rows){
      const matches=(!selected||item.entities.includes(selected))&&(!area?.value||item.area===area.value)&&words.every(word=>item.text.includes(word));
      item.node.hidden=!matches;
      if(matches)shown++;
    }
    for(const group of groups)group.hidden=!group.querySelector("[data-dfd-item]:not([hidden])");
    if(banner){
      banner.hidden=!selected;
      banner.querySelector("span").textContent=selected?"ERのデータから表示　"+available[selected]:"";
    }
    empty.hidden=shown>0;
    status.value=shown+(cfg.search==="screens"?" 画面・共通操作":" 操作");
    status.textContent=status.value;
  }
  form.addEventListener("input",update);
  form.addEventListener("submit",event=>event.preventDefault());
  form.addEventListener("reset",()=>setTimeout(()=>{
    selected="";query.value="";if(area)area.value="";update();
  },0));
  update();
  const target=document.getElementById(location.hash.slice(1));
  if(target){
    if(target.closest("[hidden]")){selected="";query.value="";if(area)area.value="";update();}
    target.scrollIntoView({block:"start"});
  }
})();
