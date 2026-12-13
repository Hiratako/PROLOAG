import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { domains, kinds, triggers, overview, operationNotes } from "./catalog.mjs";
import { home, domainPage, machinePage, screensPage, operationPage, stateIndex, coverage } from "./pages.mjs";
import { linkNeighbors } from "./link-neighbors.mjs";

const source=fileURLToPath(new URL(".",import.meta.url));
const idPattern=/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;
const referencePattern=/^([^:\r\n]+):([1-9]\d*)(?:-(?:L)?([1-9]\d*))?$/;
const readText=(file)=>readFile(file,"utf8").then(value=>value.replace(/^\uFEFF/,""));
const readJson=(base,file)=>readText(path.join(base,"source","data",file+".json")).then(JSON.parse);
const requireThat=(test,message)=>{ if(!test) throw Error(message); };
function add(map,id,value) {
  if(!map.has(id)) map.set(id,[]);
  map.get(id).push(value);
}

function compile(machines,screens,flows,entities) {
  const byScreen=new Map(), byEntity=new Map(), byFlow=new Map(), machineIds=new Set(), references=new Set();
  for(const m of machines){
    const {id,domain,title,summary,owner,states,transitions,refs}=m;
    requireThat(idPattern.test(id)&&!machineIds.has(id)&&Object.hasOwn(domains,domain)&&title&&summary&&owner,"状態図の定義を確認 "+id);
    machineIds.add(id);
    for(const [label,targets,index,map] of [
      ["画面",m.screens,screens,byScreen],["DFD操作",m.ops,flows,byFlow],["ER実体",m.er,entities,byEntity],
    ]){
      requireThat(Array.isArray(targets)&&new Set(targets).size===targets.length,id+" "+label+" の重複または欠落");
      for(const target of targets){
        requireThat(index.has(target),id+" の "+label+" は未定義 "+target);
        add(map,target,m);
      }
    }
    requireThat(m.screens.length&&states?.length&&transitions?.length&&refs?.length,id+" の状態・遷移・根拠を確認");
    const stateIds=new Set();
    for(const [sid,label,kind,description] of states){
      requireThat(idPattern.test(sid)&&!stateIds.has(sid)&&Object.hasOwn(kinds,kind)&&label&&description,id+" の状態を確認 "+sid);
      stateIds.add(sid);
    }
    for(const [from,to,event,guard,effect,type,ref,op] of transitions){
      requireThat(stateIds.has(from)&&stateIds.has(to)&&event&&guard&&effect&&Object.hasOwn(triggers,type)&&referencePattern.test(ref),
        id+" の遷移を確認 "+JSON.stringify([from,to,event,guard,effect,type,ref]));
      requireThat(!op||flows.has(op),id+" の遷移のDFD参照 "+op);
      references.add(ref);
    }
    for(const ref of refs){
      requireThat(referencePattern.test(ref),id+" の実装参照 "+ref);
      references.add(ref);
    }
  }
  for(const screen of screens.values()) requireThat(byScreen.has(screen.id),"対応する状態図がありません "+screen.id);
  const uncovered=[...flows.keys()].filter(id=>!byFlow.has(id));
  requireThat(uncovered.length===0,"状態図と未対応のDFD操作 "+uncovered.join(" "));
  requireThat(screens.size===33&&screens.has("home")&&screens.has("sidebar"),"全31画面・ホーム・共通サイドバーの対応を確認");
  for(const group of overview) for(const [, , a, , b] of group.relations){
    requireThat(flows.has(a)&&flows.has(b),"機能連動図のDFD参照が見つかりません "+a+" "+b);
  }
  for(const id of Object.keys(operationNotes)) requireThat(flows.has(id),"表示・参照のDFD参照が見つかりません "+id);
  return {machines,screens,flows,entities,byScreen,byEntity,byFlow,references,
    stateCount:machines.reduce((total,x)=>total+x.states.length,0),
    edgeCount:machines.reduce((total,x)=>total+x.transitions.length,0),
    referenceCount:references.size,fileCount:new Set([...references].map(ref=>ref.split(":")[0])).size};
}

async function verifySource(root,data) {
  const refs=new Map();
  for(const ref of data.references){
    const [,file,start,end]=ref.match(referencePattern);
    requireThat(!path.isAbsolute(file)&&!file.split(/[\\/]/).includes(".."),"実装参照が対象外 "+ref);
    if(!refs.has(file)) refs.set(file,[]);
    refs.get(file).push([ref,Number(end||start)]);
  }
  const problems=[];
  await Promise.all([...refs].map(async ([file,entries])=>{
    try {
      const lines=(await readText(path.join(root,file))).split(/\r?\n/);
      for(const [ref,n] of entries) if(n>lines.length) problems.push(ref+" 行は "+lines.length+" まで");
    } catch(error){ problems.push(file+" "+error.code); }
  }));
  requireThat(problems.length===0,problems.join("\n"));
  const nav=await readText(path.join(root,"app_core/navigation.py"));
  const settings=nav.match(/SETTINGS_PAGE_PATH\s*=\s*"([^"]+)"/)?.[1];
  const rows=[...nav.matchAll(/\{"title":\s*"([^"]+)",\s*"path":\s*(?:"([^"]+)"|(SETTINGS_PAGE_PATH))\s*\}/g)];
  const pages=[...data.screens.values()].filter(screen=>/^\d\d$/.test(screen.id));
  requireThat(rows.length===31&&pages.length===31&&rows.every(([,title,file],i)=>
    pages[i].title===title&&pages[i].path===(file||settings)),"現行ナビゲーションとの画面照合");
  await readText(path.join(root,"main.py"));
}

async function verifyLinks(pages,out,neighborRoots) {
  const lookup=new Map(pages.map(([file,html])=>[path.resolve(out,file),html]));
  const anchors=new Map();
  const hasAnchor=(file,html,id)=>{
    if(!anchors.has(file)) anchors.set(file,new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(match=>match[1])));
    return anchors.get(file).has(id);
  };
  const problems=new Set();
  for(const [file,html] of pages){
    for(const [,href] of html.matchAll(/\shref="([^"]+)"/g)){
      const [location,fragment]=href.split("#",2);
      const target=location.split("?")[0];
      const targetFile=target ? path.resolve(path.dirname(path.join(out,file)),target) : path.resolve(out,file);
      if(!lookup.has(targetFile)){
        try { lookup.set(targetFile,await readText(targetFile)); }
        catch { problems.add(file+" → "+href); continue; }
      }
      if(fragment&&!hasAnchor(targetFile,lookup.get(targetFile),fragment)) problems.add(file+" → "+href);
    }
  }
  for(const dir of neighborRoots){
    for(const file of ["index.html","screens.html",...dir.includes("ER")?["dictionary.html"]:["flows/sheets-publish.html"]]){
      const html=await readText(path.join(dir,file));
      requireThat(html.includes("proloag-state:begin"),file+" の戻りリンクを検証できません。");
    }
  }
  requireThat(problems.size===0,"リンク切れ "+[...problems].slice(0,30).join("\n"));
}

async function main(){
  const {values}=parseArgs({options:{repo:{type:"string"},link:{type:"boolean"},help:{type:"boolean"}}});
  if(values.help||!values.repo){
    console.log('node source/build.mjs --repo "<PROLOAGの実装フォルダー>" [--link]');
    if(!values.help) process.exitCode=1;
    return;
  }
  const out=path.dirname(source.replace(/[\\/]$/,""));
  const er=path.join(path.dirname(out),"PROLOAG-ER"),dfd=path.join(path.dirname(out),"PROLOAG-DFD");
  const [all,screens,flows,entities]=await Promise.all([
    Promise.all(["study","knowledge-life","peripheral","administration"].map(file=>import("./data/"+file+".mjs").then(m=>m.default))),
    readJson(er,"screens"),
    Promise.all(["study","life-knowledge","peripheral","administration"].map(file=>readJson(dfd,file))),
    Promise.all(["learning","knowledge-life","peripheral","operations"].map(file=>readJson(er,file))),
  ]);
  const index=(records)=>new Map(records.map(item=>[item.id,item]));
  const data=compile(all.flat(),index(screens),index(flows.flatMap(part=>part.flatMap(area=>area.flows))),
    index(entities.flatMap(part=>part.entities)));
  await verifySource(path.resolve(values.repo),data);
  const pages=[
    ["index.html",home(data)],["screens.html",screensPage(data)],["operations.html",operationPage(data)],
    ["state-index.html",stateIndex(data)],["coverage.html",coverage(data)],
    ...Object.keys(domains).map(id=>["domains/"+id+".html",domainPage(data,id)]),
    ...data.machines.map(m=>["machines/"+m.id+".html",machinePage(data,m)]),
  ];
  await Promise.all(["assets","domains","machines"].map(folder=>mkdir(path.join(out,folder),{recursive:true})));
  await Promise.all(["state.js","state.css"].map(file=>copyFile(path.join(source,"ui",file),path.join(out,"assets",file))));
  await verifyLinks(pages,out,[]);
  await Promise.all(pages.map(([file,html])=>writeFile(path.join(out,file),html.replace(/^[\t ]+$/gm,""))));
  let back;
  if(values.link){
    back=await linkNeighbors(out,data);
    await verifyLinks(pages,out,[er,dfd]);
  }
  console.log(JSON.stringify({html:pages.length,machines:data.machines.length,states:data.stateCount,transitions:data.edgeCount,
    screens:data.screens.size,dfd:data.byFlow.size,er:data.byEntity.size,references:data.referenceCount,files:data.fileCount,back},null,2));
}
main().catch(error=>{console.error(error.stack);process.exitCode=1;});
