import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

const access=(file)=>readFile(file,"utf8");
const htmlEscape=(value)=>value.replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
const markerStart="<!-- proloag-state:begin -->", markerEnd="<!-- proloag-state:end -->";
const previous=/<!-- proloag-state:begin -->[\s\S]*?<!-- proloag-state:end -->/g;
const marked=(html)=>markerStart+html+markerEnd;
const anchor=(url,label,css="")=>'<a '+(css?'class="'+css+'" ':'')+'href="'+url+'">'+htmlEscape(label)+'</a>';
const backwards=(html,type,item,base,data)=>{
  if(type==="dfd" && item.startsWith("flows/")){
    const id=path.basename(item,".html");
    const matches=data.byFlow.get(id)||[];
    if(matches.length){
      const href=base+"operations.html#op-"+id;
      const chips=matches.map(machine=>anchor(base+"machines/"+machine.id+".html",machine.title)).join("");
      return html.replace("</h1>", '</h1>'+marked('<div class="screen-chips" data-proloag-state>'+chips+anchor(href,"状態遷移との対応 ↗")+"</div>"));
    }
  }
  if(item==="screens.html"){
    return html.replace(/(<tr id="screen-([a-z0-9-]+)"[^>]*>[\s\S]*?)(<\/tr>)/g,
      (_,head,id,tail)=>{
        if (!data.byScreen.has(id)) return head+tail;
        const index=head.lastIndexOf("</td>");
        if(index<0) throw Error("状態遷移図の画面リンクの位置 "+id);
        return head.slice(0,index)+marked('<div class="screen-chips">'+anchor(base+"screens.html#screen-"+id,"状態遷移を見る ↗")+"</div>")+head.slice(index)+tail;
      });
  }
  if(type==="er" && item==="dictionary.html"){
    return html.replace(/(<article class="dictionary-entry" id="e-([a-z0-9-]+)"[^>]*>[\s\S]*?)(<\/article>)/g,
      (_,head,id,tail)=>{
        const machines=data.byEntity.get(id)||[];
        if (!machines.length) return head+tail;
        const links=machines.map(machine=>anchor(base+"machines/"+machine.id+".html",machine.title));
        return head+marked('<div class="er-dfd-links" data-proloag-state><h3>この実体に関わる状態遷移</h3><div class="screen-chips">'+links.join("")+"</div></div>")+tail;
      });
  }
  return html;
};

export async function linkNeighbors(output, data) {
  const parent=path.dirname(output);
  const [er,dfd]=["PROLOAG-ER","PROLOAG-DFD"].map(folder=>path.join(parent,folder));
  const targets = [
    ["er",er,"index.html"],["er",er,"map.html"],["er",er,"dictionary.html"],["er",er,"screens.html"],
    ["dfd",dfd,"index.html"],["dfd",dfd,"map.html"],["dfd",dfd,"operations.html"],["dfd",dfd,"screens.html"],
    ...[...data.flows.keys()].map(id=>["dfd",dfd,"flows/"+id+".html"]),
  ];
  for(const [type,folder] of [["er",er],["dfd",dfd]]){
    const files=await readdir(path.join(folder,"domains"),{withFileTypes:true});
    targets.push(...files.filter(entry=>entry.isFile()&&entry.name.endsWith(".html"))
      .map(entry=>[type,folder,"domains/"+entry.name]));
  }
  const edits=[];
  for(const [type,folder,item] of targets){
    const file=path.join(folder,item);
    const original=await access(file);
    const clean=original.replace(previous,"");
    const from=path.relative(path.dirname(file),output).split(path.sep).join("/")+"/";
    const tag=type==="er"?'<nav aria-label="ER図集">':'<nav aria-label="データフロー図集">';
    if(!clean.includes(tag)) throw Error("隣接図集のナビゲーションがありません "+file);
    const nav=clean.replace(tag,tag+marked(anchor(from+"index.html","状態遷移図 ↗","companion")));
    const newHtml=backwards(nav,type,item,from,data);
    if(newHtml!==original) edits.push([file,newHtml]);
  }
  for(const [file,html] of edits) await writeFile(file,html);
  return {count:targets.length, edited:edits.length};
}
