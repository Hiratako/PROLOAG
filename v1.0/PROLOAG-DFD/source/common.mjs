export const h = value => String(value ?? "").replace(/[&<>"']/g,
  char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char]);
export const code = value => "<code>"+h(value)+"</code>";
export const words = values => values.flat(Infinity).filter(Boolean).join(" ").normalize("NFKC");
export const actorNames = {
  user:["利用者", "選択・確認・入力・手動操作"],
  display:["画面表示", "ボタンの結果、可視化、照合結果、警告"],
  "local-input":["PC上の入力ファイル", "利用者が選んだ元ファイル・アップロード"],
  "local-output":["利用者の出力先", "ブラウザーのダウンロード・指定先・選んだフォルダー"],
  clipboard:["クリップボード／手動入力", "貼り付け、コピー、手動で受け渡す内容"],
  browser:["ブラウザー", "ページ遷移、ウィジェット、ブラウザー内の操作"],
  "windows-mic":["端末のマイク", "録音で受け取る音声データ"],
  "local-worker":["PC内の処理ワーカー", "変換・認識・録音などのローカルプロセス"],
  clock:["日時", "利用者の端末やアプリの基準時刻"],
  "google-sheets":["Google Sheets", "外部のスプレッドシート・シート・送信結果"],
  "google-docs":["Google Docs", "外部の相談レポート文書・版・書き込み結果"],
  notebooklm:["NotebookLM", "外部の資料・タスク・生成音声"],
  "external-ai":["外部の相談・AIツール", "利用者が手動で渡す相談資料や回答"],
};
export const edgeTypes = {
  entry:"入力",read:"読込",write:"保存・更新",memory:"一時・計算",
  process:"処理間",output:"表示・出力",remote:"ネットワーク",manual:"手動受け渡し"
};
export const kindLabels = {
  record:"ローカルデータ",file:"ファイル",setting:"設定",history:"履歴",derived:"計算・生成データ",
  runtime:"実行中・一時",external:"外部参照", actor:"入出力先", process:"処理"
};
export const er = (base,page="index.html")=>base+"../PROLOAG-ER/"+page;
export const recordLink = (base,id)=>er(base,"dictionary.html#e-"+encodeURIComponent(id));
export const screenLink = (base,id)=>er(base,"screens.html#screen-"+encodeURIComponent(id));
export const flowLink = (base,id)=>base+"flows/"+encodeURIComponent(id)+".html";
export const areaLink = (base,id)=>base+"domains/"+encodeURIComponent(id)+".html";
export function truncate(value,limit) {
  let width=0;
  const text=[...String(value??"")];
  for(let i=0;i<text.length;i++){
    width += /^[ -~]$/.test(text[i]) ? .54 : 1;
    if(width>limit)return text.slice(0,i).join("")+"…";
  }
  return text.join("");
}
export function evidence(refs,title="実装の参照箇所") {
  return refs?.length ? '<details class="evidence"><summary>'+h(title)+'</summary><ul>'+
    [...new Set(refs)].map(ref=>'<li>'+code(ref)+'</li>').join("")+'</ul></details>' : "";
}
export function heading(title,intro,crumbs,base="",extra="") {
  const trail = crumbs.map(([text,page])=>page?'<a href="'+base+page+'">'+h(text)+'</a>':'<span>'+h(text)+'</span>').join('<span aria-hidden="true">/</span>');
  return '<header class="page-intro"><nav class="crumb" aria-label="現在の位置">'+trail+'</nav>'+
    '<h1>'+h(title)+'</h1><p>'+h(intro)+'</p>'+extra+'</header>';
}
export function shell(title,body,{base="",active="overview",model}={}) {
  const menus=[["overview","index.html","全体図"],["domains","index.html#domains","領域別"],
    ["operations","operations.html","操作別"],["screens","screens.html","画面対応表"]];
  const nav=menus.map(([id,file,label])=>'<a href="'+base+file+'"'+(active===id?' aria-current="page"':'')+'>'+h(label)+'</a>').join("");
  const json=model?'<script type="application/json" id="page-model">'+JSON.stringify(model).replace(/</g,"\\u003c")+'</script>':"";
  return '<!doctype html>\n<html lang="ja"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<meta name="color-scheme" content="light"><meta name="description" content="PROLOAG現行ローカル版のデータフロー図集">'+
    '<title>'+h(title)+' | PROLOAG データフロー図集</title><link rel="stylesheet" href="'+base+'assets/er.css">'+
    '<link rel="stylesheet" href="'+base+'assets/dfd.css"><script defer src="'+base+'assets/er.js"></script><script defer src="'+base+'assets/dfd.js"></script></head>'+
    '<body><a href="#main" class="skip">本文へ</a><header class="top"><div class="wrap top-inner"><a href="'+base+'index.html" class="brand">'+
    '<span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span><strong>PROLOAG</strong><span>データフロー図集</span></a>'+
    '<nav aria-label="データフロー図集">'+nav+'<a class="companion" href="'+er(base)+'">ER図集 ↗</a></nav></div></header>'+
    body+'<footer><div class="wrap"><strong>PROLOAG データフロー図集</strong><span>現行ローカル版</span><a href="'+base+'source/README.md">編集・再生成</a></div></footer>'+
    json+'</body></html>\n';
}
export function classify(other,direction) {
  const {id,kind}=other;
  if(id==="external-ai"||id==="clipboard")return "manual";
  if(["notebooklm","google-docs","google-sheets"].includes(id)||kind==="external")return "remote";
  if(kind==="actor"){
    if(id==="local-worker")return "process";
    return direction==="in" ? "entry" : "output";
  }
  if(kind==="runtime"||kind==="derived")return "memory";
  if(kind==="process")return "process";
  return direction==="in" ? "read" : "write";
}
export const indexFilter=(action,areas,placeholder)=>
  '<form class="search-toolbar dfd-search" data-dfd-search role="search" autocomplete="off"><div class="search-input"><label for="query">'+
  h(action)+'</label><input type="search" id="query" placeholder="'+h(placeholder)+'" spellcheck="false"></div>'+
  (areas.length?'<div><label for="area-filter">領域</label><select id="area-filter"><option value="">すべて</option>'+
    areas.map(area=>'<option value="'+h(area.id)+'">'+h(area.title)+'</option>').join("")+'</select></div>':"")+
  '<button class="button subtle reset-index" type="reset">条件をクリア</button></form><output id="index-status" data-dfd-status aria-live="polite"></output>'+
  '<div class="record-filter" data-filter-note hidden><span></span><a href="operations.html">すべての操作を表示</a></div>'+
  '<p class="notice" data-dfd-empty hidden>一致する項目が見つかりません。</p>';
