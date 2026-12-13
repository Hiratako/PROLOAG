import { h, code, evidence, heading, shell, entityHref, districtHref, kindFor, words, roleFor } from "./common.mjs";

function select(label,id,options) {
  return '<label for="'+id+'">'+h(label)+'</label><select id="'+id+'">'+
    options.map(([key,name])=>'<option value="'+h(key)+'">'+h(name)+'</option>').join("")+'</select>';
}

function searchBar(domains,mode) {
  const dictionary=mode==="dictionary";
  return '<form class="search-toolbar" id="index-search" role="search" autocomplete="off"><div class="search-input"><label for="index-query">'+
    (dictionary?"キー・記録・保存先を検索":"画面・保存先・キーを検索")+'</label><input type="search" id="index-query" placeholder="'+
    (dictionary?"例　task_id、復習、study_logs":"例　秒給、日記、reminder_id")+'" spellcheck="false"></div>'+
    (dictionary ? '<div>'+select("領域","index-area",[["","すべて"],...domains.map(d=>[d.id,d.title])])+'</div><div>'+
    select("表示項目","index-role",[["","すべての項目"],["keys","キーと参照"],...Object.entries(roleFor)])+'</div>' :
      '<div>'+select("アクセス","index-access",[["","すべて"],["read","参照"],["write","保存・更新"],["derived","表示・生成"]])+'</div>')+
    '<button class="button subtle reset-index" type="reset">条件をクリア</button></form><output id="index-status" aria-live="polite"></output>'+
    '<p id="index-empty" class="notice" hidden>一致する項目が見つかりません。</p>';
}

function screensByEntity(screens) {
  const usage = new Map();
  for (const page of screens) {
    for (const [role,label] of [["read","参照"],["write","保存"],["derived","表示・生成"]]) {
      for (const id of page[role]) {
        if (!usage.has(id)) usage.set(id,new Map());
        const entries=usage.get(id);
        if(!entries.has(page.id)) entries.set(page.id,{id:page.id,title:page.title,roles:[]});
        entries.get(page.id).roles.push(label);
      }
    }
  }
  return usage;
}

function fieldRows(entity) {
  return entity.fields.map(([name,type,role,explanation],index)=>
    '<tr id="f-'+entity.id+'-'+index+'" data-field data-role="'+role+'" data-terms="'+h(words([name,type,roleFor[role],explanation]))+
    '"><th scope="row">'+code(name)+'</th><td><span class="field-role role-'+role+'">'+h(roleFor[role])+'</span></td><td>'+
    h(type)+'</td><td>'+h(explanation)+'</td></tr>').join("");
}

function dfdLinks(entity,flows) {
  if(!flows?.length) return "";
  const base="../PROLOAG-DFD/";
  const items=flows.slice(0,5).map(flow=>{
    const mode = [flow.read?.length?"読込":"",flow.write?.length?"保存・生成":""].filter(Boolean).join("・");
    return '<a href="'+base+"flows/"+encodeURIComponent(flow.id)+'.html">'+h(flow.title)+'<small> '+h(mode)+'</small></a>';
  }).join("");
  return '<div class="er-dfd-links" data-er-dfd><h3>データフロー</h3><div class="screen-chips">'+items+
    '<a href="'+base+"operations.html?entity="+encodeURIComponent(entity.id)+'">対応する '+flows.length+' 操作を確認 ↗</a></div></div>';
}

function dictionaryEntry(entity,domain,usage,linked,index,dfd) {
  const readable = [...(usage.get(entity.id)?.values() || [])];
  const screenLinks=readable.length ? readable.map(item=>
    '<a href="screens.html#screen-'+item.id+'">'+h(item.title)+'<small> '+h(item.roles.join("・"))+'</small></a>').join("") :
    '<span class="muted">共通処理や関連レコードからたどる</span>';
  const relationLinks=linked.map(edge=>{
    const other=index.get(edge.from===entity.id ? edge.to : edge.from);
    return '<li><a href="domains/'+domain.id+'.html#'+edge.id+'">'+h(other.title)+'</a> '+code(edge.keys)+'</li>';
  }).join("");
  return '<article class="dictionary-entry" id="e-'+entity.id+'" data-entity data-domain="'+domain.id+'" data-meta="'+
    h(words([entity.title,domain.title,entity.storage,entity.json,entity.summary,entity.refs,entity.id]))+'"><header><div><span class="kind">'+
    h(kindFor(entity.kind))+'</span><small>'+h(domain.title)+'</small><h2>'+h(entity.title)+'</h2></div><a class="button subtle" href="'+
    districtHref("",entity)+'">図で開く ↗</a></header><p>'+h(entity.summary)+'</p>'+
    '<dl class="location"><div><dt>保存先・場所</dt><dd>'+code(entity.storage)+'</dd></div><div><dt>位置</dt><dd>'+code(entity.json)+'</dd></div></dl>'+
    '<div class="table-scroll" role="region" aria-label="'+h(entity.title)+'の項目"><table class="data-table fields"><thead><tr>'+
    '<th scope="col">項目</th><th scope="col">役割</th><th scope="col">型・任意性</th><th scope="col">内容・照合規則</th>'+
    '</tr></thead><tbody>'+fieldRows(entity)+'</tbody></table></div>'+
    '<div class="dict-bottom"><div><h3>画面への参照</h3><div class="screen-chips">'+screenLinks+'</div></div>'+
    '<div>'+evidence(entity.refs)+ (relationLinks?'<details class="evidence"><summary>結合キーの一覧</summary><ul>'+relationLinks+'</ul></details>':'')+
    '</div></div>'+dfdLinks(entity,dfd?.byEntity[entity.id])+'</article>';
}

function locationIndex(entities) {
  const grouped=new Map();
  for(const entity of entities){
    if(!grouped.has(entity.storage)) grouped.set(entity.storage,[]);
    grouped.get(entity.storage).push(entity);
  }
  return '<details class="dictionary-jump"><summary>保存先から探す <span>'+grouped.size+' 通り</span></summary><ul class="path-list">'+
    [...grouped].sort(([a],[b])=>a.localeCompare(b,"ja")).map(([path,items])=>'<li>'+code(path)+'<div>'+
      items.map(item=>'<a href="'+entityHref("",item)+'">'+h(item.title)+'</a>').join("")+'</div></li>').join("")+'</ul></details>';
}

function lexical(candidates,entities) {
  const fieldIndex=new Map();
  for(const record of entities){
    for(const [field, index] of record.fields.map((f,i)=>[f,i])){
      for(const name of new Set(field[0].match(/[A-Za-z_][a-zA-Z0-9_]*/g) || [])){
        if(!fieldIndex.has(name)) fieldIndex.set(name,[]);
        fieldIndex.get(name).push([record,index]);
      }
    }
  }
  if(!candidates?.items.length) return "";
  const rows=candidates.items.map(({name,refs,count})=>{
    const entries=fieldIndex.get(name)||[];
    return '<tr data-key-row data-terms="'+h(words([name,refs,entries.map(([e])=>[e.title,e.storage])]))+'"><th scope="row">'+code(name)+
      '</th><td>'+ (entries.length ? entries.map(([e,i])=>'<a href="'+entityHref("",e,i)+'">'+h(e.title)+'</a>').join(" ／ ") :
        '<span class="muted">コード内の用例を確認</span>')+'</td><td>'+refs.map(code).join(" ")+'</td></tr>';
  }).join("");
  return '<details class="dictionary-jump key-candidates" id="source-key-list"><summary>コード中のキー名索引 <span>'+candidates.items.length+
    ' 名前</span></summary><p>アプリのPythonコード'+candidates.files+'ファイルから、文字列として出てくるID・ハッシュ・版などのキー名を抽出しました。'+
    '保存項目やエンティティへの対応は各項目のデータ辞書で確認できます。コード中の位置は代表箇所です。</p>'+
    '<div class="table-scroll" tabindex="0" role="region" aria-label="コード中のキー名索引"><table class="data-table lexical-table"><thead><tr>'+
    '<th scope="col">キー名</th><th scope="col">対応データ</th><th scope="col">コード内の用例</th></tr></thead><tbody>'+rows+'</tbody></table></div></details>';
}

export function dictionary(data) {
  const {entities,index,domains,relations,screens,candidates,dfd}=data;
  const usage=screensByEntity(screens);
  const all=domains.map(domain=>'<section class="dict-area" data-dict-area><header><h2>'+h(domain.title)+'</h2><a href="domains/'+
    domain.id+'.html">領域の詳細ER図 ↗</a></header>'+
    entities.filter(e=>e.domain===domain.id).map(e=>dictionaryEntry(e,domain,usage,relations.filter(r=>r.from===e.id||r.to===e.id),index,dfd)).join("")+
    '</section>').join("");
  const body='<main id="main" class="wrap book">'+heading("キー索引・データ辞書",
    "同じ名前のIDも、保存先・参照先・一意性の範囲と一緒に探せます。",
    [["全体図","index.html"],["キー索引・データ辞書",null]],"")+
    searchBar(domains,"dictionary")+locationIndex(entities)+lexical(candidates,entities)+
    '<div id="records" class="dictionary-records">'+all+'</div></main>';
  return shell("キー索引・データ辞書",body,{active:"dictionary",hasDfd:Boolean(dfd),model:{index:"dictionary"}});
}

const accessLabels={read:"読む・参照する",write:"保存・更新する",derived:"表示・生成する"};
function tableCell(ids,index) {
  return ids.length ? '<ul class="access-items">'+ids.map(id=>{
    const e=index.get(id);
    return '<li><a href="'+entityHref("",e)+'">'+h(e.title)+'</a><small>'+h(e.storage)+'</small></li>';
  }).join("")+'</ul>': '<span class="dash">—</span>';
}

export function screensPage(data) {
  const {screens,index,dfd}=data;
  const groups=[...new Set(screens.map(s=>s.group))];
  const rows=groups.map(group=>'<tbody data-screen-group><tr class="table-group"><th scope="colgroup" colspan="4">'+h(group)+'</th></tr>'+
    screens.filter(page=>page.group===group).map(page=>{
      const records=[...new Set([...page.read,...page.write,...page.derived])];
      const tokens=words([page.id,page.title,page.path,group,page.note,records.map(id=>{
        const e=index.get(id);return [e.id,e.title,e.storage,e.fields.map(f=>f[0])];
      })]);
      return '<tr id="screen-'+page.id+'" data-screen data-records="'+h(records.join(" "))+'" data-terms="'+h(tokens)+
        '" data-read="'+h(page.read.join(" "))+'" data-write="'+h(page.write.join(" "))+'" data-derived="'+h(page.derived.join(" "))+
        '"><th scope="row"><div><span class="screen-code">'+h(page.id==="home"?"ホーム":page.id==="sidebar"?"共通":page.id)+'</span><strong>'+
        h(page.title)+'</strong></div><small>'+h(page.path)+'</small><p>'+h(page.note)+'</p>'+
        (dfd?.byScreen[page.id]?.length?'<a class="er-dfd-screen" href="../PROLOAG-DFD/screens.html#screen-'+page.id+'">この画面のデータフロー ↗</a>':'')+evidence(page.refs)+'</th>'+
        Object.keys(accessLabels).map(role=>'<td>'+tableCell(page[role],index)+'</td>').join("")+'</tr>';
    }).join("")+'</tbody>').join("");
  const body='<main id="main" class="wrap book">'+heading("画面とデータの対応表",
    "全31画面とホームをサイドバーの順で掲載しています。保存操作の復旧は共通操作の欄から確認できます。",
    [["全体図","index.html"],["画面とデータの対応表",null]],"")+
    searchBar([],"screens")+'<div class="record-filter" data-record-filter hidden><span data-filter-caption></span><a href="screens.html">全画面を表示</a></div>'+
    '<div class="table-scroll" tabindex="0" role="region" aria-label="全31画面とホームの参照・保存・出力"><table class="data-table screens-table">'+
    '<thead><tr><th scope="col">画面</th>'+Object.values(accessLabels).map(title=>'<th scope="col">'+h(title)+'</th>').join("")+
    '</tr></thead>'+rows+'</table></div></main>';
  return shell("画面とデータの対応表",body,{active:"screens",hasDfd:Boolean(dfd),
    model:{index:"screens",names:Object.fromEntries([...index.values()].map(e=>[e.id,e.title]))}});
}
