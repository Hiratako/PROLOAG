export const h = value => String(value ?? "").replace(/[&<>"']/g,
  char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char]);
export const code = value => "<code>" + h(value) + "</code>";
export const typeFor = {
  contains:"内包", ref:"ID参照", match:"条件照合", copy:"値のコピー",
  derived:"派生", history:"履歴参照", external:"外部参照"
};
export const roleFor = {
  id:"識別子", ref:"参照", key:"照合キー", version:"版",
  attribute:"属性", legacy:"互換", derived:"派生"
};
const kinds = {
  record:"業務データ", history:"履歴", setting:"設定", external:"外部",
  derived:"派生データ", runtime:"実行時", file:"ファイル"
};
export const kindFor = kind => kinds[kind] || kind;
export const dateLabel = "2026年12月13日";
export const dateISO = "2026-12-13";
export const entityHref = (base, entity, field) => base + "dictionary.html#" +
  (field == null ? "e-" + entity.id : "f-" + entity.id + "-" + field);
export const districtHref = (base, entity) => base + "domains/" + entity.domain + ".html#n-" + entity.id;
export const words = values => values.flat(Infinity).filter(Boolean).join(" ").normalize("NFKC");
export function truncate(value, limit) {
  const letters = Array.from(String(value ?? ""));
  let width = 0;
  for (let i = 0; i < letters.length; i++) {
    width += /^[ -~]$/.test(letters[i]) ? 0.56 : 1;
    if (width > limit) return letters.slice(0,Math.max(0,i-1)).join("")+"…";
  }
  return letters.join("");
}
export function evidence(refs, title = "実装の参照箇所") {
  return refs?.length ? '<details class="evidence"><summary>'+h(title)+'</summary><ul>'+
    [...new Set(refs)].map(ref=>'<li>'+code(ref)+'</li>').join("")+'</ul></details>' : "";
}

export function heading(title,intro,crumbs,base,extra="") {
  const route = crumbs.map(([label,path]) => path ?
    '<a href="'+base+path+'">'+h(label)+'</a>' : '<span>'+h(label)+'</span>').join('<span aria-hidden="true">/</span>');
  return '<header class="page-intro"><nav aria-label="現在の位置" class="crumb">'+route+
    '</nav><h1>'+h(title)+'</h1><p>'+h(intro)+'</p>'+extra+'</header>';
}

export function shell(title,body,{base="",active="overview",model,desc="",hasDfd=false}={}) {
  const nav = [
    ["overview","index.html","全体図"],["domains","index.html#domains","領域別の詳細図"],
    ["dictionary","dictionary.html","キー索引・データ辞書"],["screens","screens.html","画面対応表"]
  ];
  if(hasDfd) nav.push(["dfd","../PROLOAG-DFD/index.html","データフロー図集 ↗"]);
  const items = nav.map(([id,href,label])=>'<a href="'+base+href+'"'+(id===active?' aria-current="page"':'')+
    '>'+h(label)+'</a>').join("");
  const dat = model ? '<script type="application/json" id="page-model">'+
    JSON.stringify(model).replace(/</g,"\\u003c")+'</script>' : "";
  return '<!doctype html>\n<html lang="ja"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta name="color-scheme" content="light"><meta name="description" content="'+h(desc || "PROLOAG現行ローカル版のデータ構造と参照先")+'">'+
    '<title>'+h(title)+' | PROLOAG ER図集</title><link rel="stylesheet" href="'+base+'assets/er.css">'+
    '<script src="'+base+'assets/er.js" defer></script></head><body><a class="skip" href="#main">本文へ</a>'+
    '<header class="top"><div class="wrap top-inner"><a class="brand" href="'+base+'index.html"><span class="brand-mark" aria-hidden="true">'+
    '<i></i><i></i><i></i></span><strong>PROLOAG</strong><span>ER図集</span></a><nav aria-label="ER図集">'+items+
    '</nav></div></header>'+body+'<footer><div class="wrap"><strong>PROLOAG ER図集</strong><span>現行ローカル版 · コード照合 '+
    h(dateLabel)+'</span><a href="'+base+'source/README.md">編集・再生成</a></div></footer>'+dat+'</body></html>\n';
}
