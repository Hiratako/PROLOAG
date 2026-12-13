import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { actorNames } from "./common.mjs";
import { home, operations, screens, operation, domain, overviewMap } from "./pages.mjs";
import { operationGraph } from "./graphs.mjs";

const source=fileURLToPath(new URL(".",import.meta.url));
const parent=path.dirname(path.dirname(source.replace(/[\\/]$/,"")));
const namePattern=/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const files=["study","life-knowledge","peripheral","administration"];
const erFiles=["learning","knowledge-life","peripheral","operations"];
const refSyntax=/^([^:\r\n]+):([1-9]\d*)(?:-(?:L)?([1-9]\d*))?$/;

function assert(value,message){
  if(!value)throw new Error(message);
}
async function text(file){return (await readFile(file,"utf8")).replace(/^\uFEFF/,"");}
async function load(base,name){return JSON.parse(await text(path.join(base,name+".json")));}

function validateAndLink(areas,entities,screens) {
  const seenAreas=new Set(),seen=new Set();
  const result=[];
  for(const area of areas){
    assert(namePattern.test(area.id)&&!seenAreas.has(area.id)&&area.title&&area.summary&&area.flows?.length,"領域を確認 "+area.id);
    seenAreas.add(area.id);
    for(const flow of area.flows) {
      assert(namePattern.test(flow.id)&&!seen.has(flow.id)&&flow.title&&flow.summary&&flow.steps?.length,"操作を確認 "+flow.id);
      seen.add(flow.id);
      flow.area=area.id;
      assert(flow.screens?.length&&new Set(flow.screens).size===flow.screens.length,flow.id+" の画面がありません、または重複しています。");
      for(const id of flow.screens)assert(screens.has(id),flow.id+" の対応画面 "+id+" が定義されていません。");
      const steps=new Set(flow.steps.map(s=>s.id));
      assert(steps.size===flow.steps.length,flow.id+" に同じIDの処理があります。");
      const usage=Object.create(null);
      flow.usage=usage;
      for(const step of flow.steps){
        assert(namePattern.test(step.id)&&step.title&&step.detail,flow.id+" の処理を確認 "+step.id);
        assert(step.refs?.length&&step.refs.every(ref=>refSyntax.test(ref)),flow.id+" "+step.id+" の実装参照を確認 "+JSON.stringify(step.refs));
        assert(Array.isArray(step.inputs)&&Array.isArray(step.outputs)&&step.inputs.length+step.outputs.length>0,
          flow.id+" "+step.id+" の入出力を確認");
        for(const [dir,pipes] of [["read",step.inputs],["write",step.outputs]]){
          for(const entry of pipes){
            assert(Array.isArray(entry)&&entry.length===2&&typeof entry[0]==="string"&&typeof entry[1]==="string"&&entry[1].trim(),
              flow.id+" "+step.id+" のデータを確認 "+JSON.stringify(entry));
            const [id,blob]=entry;
            if(id.startsWith("step:")){
              assert(id.slice(5)!==step.id&&steps.has(id.slice(5)),flow.id+" の処理の参照先が見つかりません "+id);
              continue;
            }
            assert(entities.has(id)||Object.hasOwn(actorNames,id),flow.id+" の入出力先が見つかりません "+id);
            if(entities.has(id)){
              usage[id]??={read:[],write:[]};
              if(!usage[id][dir].includes(blob))usage[id][dir].push(blob);
            }
          }
        }
      }
      assert((flow.branches||[]).every(item=>Array.isArray(item)&&item.length===2&&item[0]&&item[1]),flow.id+" の分岐条件を確認");
      result.push(flow);
    }
  }
  for(const [id,page] of screens){
    assert(result.some(op=>op.screens.includes(id)),page.title+" の操作別DFDがありません。");
  }
  return result;
}

async function verify(root,data){
  const files=new Map();
  const refs=new Set(data.flows.flatMap(flow=>flow.steps.flatMap(step=>step.refs)));
  for(const ref of refs){
    const [,file,start,end]=ref.match(refSyntax);
    assert(!path.isAbsolute(file)&&!file.split(/[\\/]/).includes(".."),"プロジェクト外の参照 "+ref);
    if(!files.has(file)) files.set(file,(await text(path.join(root,file))).split(/\r?\n/).length);
    assert(Number(end||start)<=files.get(file),"実装参照の行が見つかりません "+ref);
  }
  const nav=await text(path.join(root,"app_core/navigation.py"));
  const settings=nav.match(/SETTINGS_PAGE_PATH\s*=\s*"([^"]+)"/)?.[1];
  const rows=[...nav.matchAll(/\{"title":\s*"([^"]+)",\s*"path":\s*(?:"([^"]+)"|(SETTINGS_PAGE_PATH))\s*\}/g)];
  const sourceRows=[...data.screens.values()].filter(entry=>/^\d\d$/.test(entry.id));
  assert(rows.length===31&&sourceRows.length===31&&rows.every(([,title,file],i)=>sourceRows[i].title===title&&sourceRows[i].path===(file||settings)),
    "現行の画面定義と照合してください。");
  await text(path.join(root,"main.py"));
  console.log(refs.size+" 件の実装参照を "+files.size+" ファイルで確認。ホームと31画面を照合しました。");
}

function makeLinks(data) {
  const byEntity={},byScreen={};
  for(const flow of data.flows){
    for(const [id,{read,write}] of Object.entries(flow.usage)){
      (byEntity[id]??=[]).push({id:flow.id,title:flow.title,area:flow.area,read,write});
    }
    for(const id of flow.screens)(byScreen[id]??=[]).push({id:flow.id,title:flow.title});
  }
  return {byEntity,byScreen,total:data.flows.length};
}

async function main(){
  const {values}=parseArgs({options:{repo:{type:"string"},er:{type:"string"},out:{type:"string"},"link-er":{type:"boolean"},help:{type:"boolean"}}});
  if(values.help){
    console.log('node source/build.mjs [--repo "<実装フォルダー>"] [--er "<ER図集フォルダー>"] [--link-er]');
    return;
  }
  const erRoot=values.er?path.resolve(values.er):path.resolve(parent,"PROLOAG-ER");
  const erSource=path.join(erRoot,"source");
  const out=values.out?path.resolve(values.out):path.resolve(source,"..");
  const local=path.join(source,"data");
  const [world,registry,screenRecords]=await Promise.all([
    Promise.all(files.map(file=>load(local,file))),Promise.all(erFiles.map(file=>load(path.join(erSource,"data"),file))),
    load(path.join(erSource,"data"),"screens"),
  ]);
  const areas=world.flat();
  const entities=new Map(registry.flatMap(part=>part.entities.map(record=>[record.id,record])));
  const erDomains=new Map(registry.flatMap(part=>part.domains.map(area=>[area.id,area])));
  const screenIndex=new Map(screenRecords.map(screen=>[screen.id,screen]));
  const flows=validateAndLink(areas,entities,screenIndex);
  const data={areas,entities,erDomains,screens:screenIndex,flows};
  data.arrows=flows.reduce((count,flow)=>count+operationGraph(flow,data,"").edges.length,0);
  if(values.repo)await verify(path.resolve(values.repo),data);
  await Promise.all(["assets","flows","domains"].map(folder=>mkdir(path.join(out,folder),{recursive:true})));
  const erJs=(await text(path.join(erSource,"ui/er.js")))
    .replace('item.a+" ↔ "+item.b','item.a+" → "+item.b')
    .replace('link("対応する画面",item.screens)','link("このデータを使う操作",item.screens)')
    .replace('link("領域別の図で開く",item.area)','link("ERの領域図で開く",item.area)');
  await Promise.all([
    copyFile(path.join(erSource,"ui/er.css"),path.join(out,"assets/er.css")),
    writeFile(path.join(out,"assets/er.js"),erJs),
    ...["dfd.css","dfd.js"].map(file=>copyFile(path.join(source,"ui",file),path.join(out,"assets",file))),
  ]);
  const pages=[
    ["index.html",()=>home(data)],["map.html",()=>overviewMap(data)],["operations.html",()=>operations(data)],["screens.html",()=>screens(data)],
    ...areas.map(area=>["domains/"+area.id+".html",()=>domain(area,data)]),
    ...areas.flatMap(area=>area.flows.map(flow=>["flows/"+flow.id+".html",()=>operation(flow,area,data)])),
  ];
  for(const [file,render] of pages)await writeFile(path.join(out,file),render());
  if(values["link-er"])await writeFile(path.join(erSource,"data","dfd-links.json"),JSON.stringify(makeLinks(data),null,2)+"\n");
  console.log(pages.length+" HTML · "+areas.length+" 領域 · "+flows.length+" 操作別DFD · "+data.arrows+" 詳細図の矢印");
}
main().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
