import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { typeFor, roleFor } from "./common.mjs";
import { home, complete, detail } from "./diagram-pages.mjs";
import { dictionary, screensPage } from "./index-pages.mjs";

const source = fileURLToPath(new URL(".", import.meta.url));
const idPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const entityKinds = new Set(["record","history","setting","external","derived","runtime","file"]);
const cardinalities = new Set(["1","0..1","0..*","1..*","—"]);
const referencePattern = /^([^:\r\n]+):([1-9]\d*)(?:-(?:L)?([1-9]\d*))?$/;
const roles = ["read","write","derived"];
const parts = ["learning","knowledge-life","peripheral","operations"];
const reads = name => readFile(path.join(source,name),"utf8").then(value=>value.replace(/^\uFEFF/,""));
const load = name => reads("data/"+name+".json").then(JSON.parse);

function assert(valid,message) {
  if(!valid) throw new Error(message);
}

function unique(records,label) {
  const result=new Map();
  for(const item of records) {
    assert(idPattern.test(item.id)&&!result.has(item.id),label+" の識別子が無効または重複しています。 "+item.id);
    result.set(item.id,item);
  }
  return result;
}

function checkRefs(refs,context) {
  assert(Array.isArray(refs)&&refs.length&&refs.every(ref=>referencePattern.test(ref)),context+" の参照形式を確認してください。 "+JSON.stringify(refs));
}
function validate(data) {
  const {domains,entities,relations,index,screens,candidates}=data;
  const areas=unique(domains,"領域");
  for(const entity of entities) {
    assert(areas.has(entity.domain),entity.id+" の領域がありません。");
    assert(entity.title && entity.storage && entity.json && entity.summary,entity.id+" のタイトル、保存先、位置、説明が必要です。");
    assert(entityKinds.has(entity.kind),entity.id+" のデータ種別を確認してください。 "+entity.kind);
    assert(Array.isArray(entity.fields)&&entity.fields.length,entity.id+" の項目がありません。");
    for(const field of entity.fields) {
      assert(Array.isArray(field)&&field.length>=4&&field[0]&&field[1]&&Object.hasOwn(roleFor,field[2])&&field[3],
        entity.id+" の項目書式を確認してください。 "+JSON.stringify(field));
    }
    checkRefs(entity.refs,entity.id);
  }
  for(const rel of relations) {
    assert(index.has(rel.from)&&index.has(rel.to),"関係の両端に実体が必要です。 "+rel.id);
    assert(Object.hasOwn(typeFor,rel.kind)&&cardinalities.has(rel.fromCard)&&cardinalities.has(rel.toCard),"関係または多重度の種別を確認してください。 "+rel.id);
    assert(rel.keys && rel.note,"関係のキーと意味が必要です。 "+rel.id);
    checkRefs(rel.refs,rel.id);
  }
  const screenIds=new Set();
  for(const screen of screens) {
    assert(!screenIds.has(screen.id)&&screen.title&&screen.path&&screen.note,"画面データを確認してください。 "+screen.id);
    for(const role of roles) for(const entity of screen[role]) {
      assert(index.has(entity),screen.id+" の "+role+" に未定義のデータ "+entity+" があります。");
    }
    checkRefs(screen.refs,screen.id);
    screenIds.add(screen.id);
  }
  assert(screens.filter(screen=>/^\d\d$/.test(screen.id)).length===31&&screenIds.has("home"),"画面登録とホームを確認してください。");
  assert(Number.isInteger(candidates.files),"キー名索引の集計を確認してください。");
  for(const item of candidates.items) checkRefs(item.refs,item.name);
}

async function verify(root,data) {
  const size=new Map();
  const refs=new Set([
    ...data.entities,...data.relations,...data.screens,...data.candidates.items,
  ].flatMap(item=>item.refs));
  for(const ref of refs) {
    const [,relative,start,end]=ref.match(referencePattern);
    assert(!path.isAbsolute(relative)&&!relative.split(/[\\/]/).includes(".."),"相対参照を確認してください。 "+ref);
    if(!size.has(relative)) size.set(relative,(await readFile(path.join(root,relative),"utf8")).split(/\r?\n/).length);
    assert(Number(end||start)<=size.get(relative),"実装参照の行が見つかりません。 "+ref);
  }
  const nav=await readFile(path.join(root,"app_core/navigation.py"),"utf8");
  const target=nav.match(/SETTINGS_PAGE_PATH\s*=\s*"([^"]+)"/)?.[1];
  const rows=[...nav.matchAll(/\{"title":\s*"([^"]+)",\s*"path":\s*(?:"([^"]+)"|(SETTINGS_PAGE_PATH))\s*\}/g)];
  const parsed=data.screens.filter(item=>/^\d\d$/.test(item.id));
  assert(rows.length===parsed.length&&rows.every(([,title,file],i)=>title===parsed[i].title&&(file||target)===parsed[i].path),
    "画面の順序・タイトル・ファイルを実装と照合してください。");
  console.log("実装照合 "+refs.size+" 参照箇所・"+size.size+" ファイル、31画面とホーム");
}

function normalizeRelations(parts) {
  const counts=new Map();
  return parts.flatMap(part=>part.relations).map(rel=>{
    const group=rel.from+"--"+rel.to;
    const serial=(counts.get(group)||0)+1;
    counts.set(group,serial);
    return {...rel,id:"r-"+group+"-"+serial,keys:Array.isArray(rel.keys)?rel.keys.join(" ／ "):rel.keys};
  });
}

async function main() {
  const {values}=parseArgs({options:{repo:{type:"string"},out:{type:"string"},help:{type:"boolean"}}});
  if(values.help){
    console.log('node source/build.mjs [--repo "<現行ソースのフォルダー>"] [--out "<出力フォルダー>"]');
    return;
  }
  const output=values.out?path.resolve(values.out):path.resolve(source,"..");
  const [descriptions,screens,coverage,candidates,dfd]=await Promise.all([
    Promise.all(parts.map(load)),load("screens"),load("screen-links"),load("key-candidates"),
    load("dfd-links").catch(error=>{if(error.code==="ENOENT") return null; throw error; }),
  ]);
  for(const screen of screens){
    for(const role of roles) screen[role]=[...new Set([...screen[role],...(coverage[screen.id]?.[role]||[])])];
  }
  const domainRank=["classification","roadmap","study","rough-study","knowledge","life","statistics","learning-imports",
    "article-english","media","consultation","preferences","operations","analysis"];
  const order=id=>domainRank.includes(id)?domainRank.indexOf(id):domainRank.length;
  const domains=descriptions.flatMap(part=>part.domains).sort((a,b)=>order(a.id)-order(b.id));
  const entities=descriptions.flatMap(part=>part.entities).sort((a,b)=>order(a.domain)-order(b.domain));
  const data={domains,entities,relations:normalizeRelations(descriptions),index:unique(entities,"データ"),screens,candidates,dfd};
  validate(data);
  if(values.repo) await verify(path.resolve(values.repo),data);

  await Promise.all(["domains","assets"].map(folder=>mkdir(path.join(output,folder),{recursive:true})));
  await Promise.all(["er.css","er.js"].map(file=>copyFile(path.join(source,"ui",file),path.join(output,"assets",file))));
  const pages = [
    ["index.html",home],["map.html",complete],["dictionary.html",dictionary],["screens.html",screensPage],
    ...domains.map(domain=>["domains/"+domain.id+".html",()=>detail(domain,data)]),
  ];
  for(const [file,render] of pages) {
    await writeFile(path.join(output,file),render(data));
    console.log("生成 "+file);
  }
  console.log(domains.length+" 領域・"+entities.length+" データ単位・"+data.relations.length+" 関係・"+
    entities.reduce((sum,e)=>sum+e.fields.length,0)+" 項目を生成しました。");
}

main().catch(error=>{console.error(error.message); process.exitCode=1;});
