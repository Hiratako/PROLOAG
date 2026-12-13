import { copyFile, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { escapeHtml as h, renderSvg } from "./src/render.mjs";

const source = fileURLToPath(new URL(".", import.meta.url));
const textFrom = async file => (await readFile(file, "utf8")).replace(/^\uFEFF/, "");
const read = file => textFrom(path.join(source, file));
const load = async file => JSON.parse(await read(file));
const jsonHtml = value => JSON.stringify(value).replace(/</g, "\\u003c");
const hrefFor = (prefix, id, scene, feature) => prefix + "diagrams/" + id + ".html" + (feature ? "?feature=" + feature : "") + (scene ? "#" + scene : "");
const phrases = {
  all: "箱・線を選んで説明を表示。ドラッグで移動、Ctrl＋ホイールまたは＋／－で拡大・縮小。",
  context: "境界を越える線は、利用者や外部システムとのやり取りを表します。",
  containers: "Windows内の箱は、アプリやワーカーなどの実行単位とファイルストアです。",
  components: "破線矢印は利用依存、実線はデータや結果の受け渡しです。",
  packages: "タブのある箱がパッケージです。破線はimportなどの依存を表します。",
  classes: "クラス名、属性、操作を区画で表示します。破線は利用依存です。",
  objects: "下線付きの名前はインスタンスを表します。値は架空の例です。",
  "use-cases": "人型が利用者・外部の役割、だ円がユースケース、囲みがPROLOAGです。",
  navigation: "一覧経由の入口と、機能内の直接リンクを別の図で確認できます。",
  er: "端の縦線は1、丸は任意、三つ又は多を表します。破線は日付や保存時の値などによる論理的な関連です。",
  dfd: "角丸は処理、片側が開いた箱は保存領域、矢印の札は移動するデータです。",
  lineage: "左から元の記録、計算・照合、表示される指標の順です。",
  activity: "黒丸は開始、二重丸は終了、ひし形は判断です。矢印の［ ］は通る条件です。",
  sequence: "上から下へ進みます。実線は処理の依頼や記録、破線は応答や利用者の操作です。",
  state: "箱は状態、矢印はイベントと条件です。手動で進む経路を茶色の破線で示します。",
  timing: "横軸は時間、各行の線の高さはその時点での状態を表します。",
  deployment: "Windows内の囲みと、ローカル通信・ネットワーク接続を読み分けられます。"
};
const clean = /^(?:[a-z]\w*|[a-z][\w-]+)$/;

function assert(value, message) {
  if (!value) throw new Error(message);
}
function index(items, field) {
  const byId = new Map();
  for (const item of items) {
    assert(clean.test(item.id) && !byId.has(item.id), field + " のIDが不正または重複です。 " + item.id);
    byId.set(item.id, item);
  }
  return byId;
}
function dateLabel(iso) {
  return iso.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$1年$2月$3日");
}
function requireFeatures(ids, features, where) {
  for (const id of ids) assert(features.has(id), where + " に未定義の機能IDがあります。 " + id);
}

function expandNavigation(scene, map, catalog) {
  const byCode = new Map(map.nodes.filter(n => n.code).map(n => [n.code, n]));
  const groups = catalog.screenOrder.map(([title, codes]) => [title, codes.map(code => {
    const n = byCode.get(code);
    assert(n, "画面順に未定義の画面があります。 " + code);
    return {
      id: n.id, title: n.title, kind: "screen", screen: n.id, lines: [n.code],
      features: catalog.features.filter(f => f.screens.includes(code)).map(f => f.id),
      detail: n.detail, refs: n.refs
    };
  })]);
  const ids = groups.flatMap(([, members]) => members.map(n => n.id));
  assert(ids.length === byCode.size && new Set(ids).size === ids.length, "画面遷移図の画面一覧を確認してください。");
  const nodes = [
    { id:"home", title:"ホーム（ポータル一覧）", kind:"screen", screen:"home",
      x: 380, y: 48, w: 274, h: 62, features:["start"], lines:[],
      detail:"ホームの画面一覧には各ページへのリンクが掲載されます。", refs:["main.py:67"] },
    { id:"sidebar", title:"共通サイドバー", kind:"screen", x: 810, y: 48, w: 247, h: 62,
      features:["start","settings"], lines:[], detail:"各画面のサイドバーに共通リンクを並べます。表示設定の対象外にできないユーザー設定への入口があります。",
      refs:["app_core/navigation.py:90","prolog_ui/components.py:368"] }
  ];
  return { ...scene, W: 1442, H: 925, groups, nodes };
}

function expandArticleState(scene, previous) {
  return {
    ...scene, kind:"graph", routing:"exact", W:previous.W, H:previous.H,
    nodes: previous.nodes.map(n => ({
      ...n, kind:"state", kicker: ({ check:"検証", ready:"再生可能", remote:"NotebookLM", action:"利用者の操作", manual:"手動確認" })[n.kind],
      features:["article"], ...(n.id === "check" ? { screen:"p25" } : {})
    })),
    edges: previous.edges.map(e => ({
      ...e, features:["article"], kind: e.kind === "action" ? "transition" : e.kind === "read" ? "join" : "manual"
    }))
  };
}

function entriesFor(scene) {
  if (scene.kind === "sequence") return [...scene.lanes, ...scene.steps];
  if (scene.kind === "timing") return scene.tracks;
  if (scene.kind === "navigation") return [...scene.nodes, ...scene.groups.flatMap(([, list]) => list)];
  const nodes = index(scene.nodes, scene.id + ".nodes");
  return [...scene.nodes, ...scene.edges.map(edge => {
    const a = nodes.get(edge.from);
    const b = nodes.get(edge.to);
    assert(a && b, scene.id + " の矢印の接続先が見つかりません。 " + edge.id);
    return {
      ...edge, title: edge.label || a.title + " → " + b.title,
      detail: edge.detail || a.title + ((edge.kind === "association" || edge.kind === "rel") ? " ― " : " → ") + b.title,
      features: edge.features || [...new Set([...a.features, ...b.features])]
    };
  })];
}
function hydrate(raw, map, catalog, data) {
  return {
    ...raw,
    scenes: raw.scenes.map(input => {
      let scene = input;
      if (scene.kind === "navigation") scene = expandNavigation(scene, map, catalog);
      if (scene.kind === "article-state") scene = expandArticleState(scene, data.article);
      if (scene.kind === "sequence") scene = { ...scene, W:1260, H:198 + 58 * (scene.steps.length - 1) };
      if (scene.kind === "timing") scene = { ...scene, W:1200, H:118 + 113 * scene.tracks.length };
      const entries = entriesFor(scene);
      if (scene.kind === "graph") scene = { ...scene, edges: entries.slice(scene.nodes.length) };
      return { ...scene, entries, features: [...new Set(entries.flatMap(entry => entry.features || []))] };
    })
  };
}

async function verifySources(root, diagrams) {
  const refSet = new Set(diagrams.flatMap(diagram => diagram.scenes.flatMap(scene =>
    [...scene.refs, ...scene.entries.flatMap(entry => entry.refs || [])])));
  const canonicalRoot = await realpath(root);
  const files = new Map();
  for (const ref of refSet) {
    const match = ref.match(/^([^:\r\n]+?)(?::([1-9]\d*))?$/);
    assert(match, "参照先の書式が不正です。 " + ref);
    const [, file, line] = match;
    if (!files.has(file)) {
      const resolved = await realpath(path.resolve(canonicalRoot, file));
      const relative = path.relative(canonicalRoot, resolved);
      assert(relative && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative), "実装フォルダー外の参照です。 " + ref);
      files.set(file, (await textFrom(resolved)).split(/\r?\n/).length);
    }
    assert(!line || Number(line) <= files.get(file), "参照行が見つかりません。 " + ref);
  }
  console.log("追加図のソース参照を照合 " + refSet.size + "件");
}

function checkStructure(catalog, features, map, diagrams) {
  assert(diagrams.length === catalog.diagrams.length, "図法の目次とファイル一覧が一致しません。");
  for (const diagram of diagrams) {
    index(diagram.scenes, diagram.id + ".scenes");
    for (const scene of diagram.scenes) {
      index(scene.entries, diagram.id + "/" + scene.id);
      assert(scene.refs.length > 0, scene.id + " に実装の参照先が必要です。");
      for (const item of scene.entries) requireFeatures(item.features || [], features, scene.id + "/" + item.id);
      for (const node of scene.kind === "graph" ? scene.nodes : []) {
        assert(node.x >= 0 && node.y >= 0 && node.x + node.w <= scene.W && node.y + node.h <= scene.H, scene.id + "/" + node.id + " が図の領域外です。");
      }
      if (scene.kind === "sequence") {
        const lanes = new Set(scene.lanes.map(l => l.id));
        for (const step of scene.steps) assert(lanes.has(step.from) && lanes.has(step.to) && step.from !== step.to, step.id + " のレーンを確認してください。");
      }
    }
  }
  const screens = map.nodes.filter(n => n.code || n.id === "home");
  for (const screen of screens) {
    const code = screen.code || "home";
    assert(catalog.screenOps[code]?.length === 2 && catalog.features.some(f => f.screens.includes(code)), screen.title + " の索引情報がありません。");
  }
  for (const f of catalog.features) {
    assert(diagrams.filter(d => d.scenes.some(s => s.features.includes(f.id))).length >= 2, f.id + " に複数の図が必要です。");
  }
}

function featureUrls(catalog, diagrams, prefix) {
  return Object.fromEntries(catalog.features.map(feature => [
    feature.id, diagrams.flatMap(d => {
      const first = d.scenes.find(scene => scene.features.includes(feature.id));
      return first ? [{ id:d.id, title:d.title, scene:first.title, href:hrefFor(prefix,d.id,first.id,feature.id) }] : [];
    })
  ]));
}

function page(title, prefix, active, content, data) {
  const entries = [
    ["index", "図の目次", prefix + "index.html"], ["overview", "全体図", prefix + "overview.html"],
    ["features", "機能別索引", prefix + "index.html#features"], ["inventory", "画面・データ台帳", prefix + "inventory.html"]
  ];
  return '<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="color-scheme" content="light"><title>' + h(title) + ' | PROLOAG 設計図集</title>' +
    '<link rel="stylesheet" href="' + prefix + 'assets/atlas.css"><script src="' + prefix + 'assets/atlas.js" defer></script></head>' +
    '<body><a class="skip-link" href="#main">本文へ</a><header class="site-header"><div class="top-wrap">' +
    '<a class="wordmark" href="' + prefix + 'index.html">PROLOAG<span>設計図集</span></a><nav aria-label="設計図集">' +
    entries.map(([id,label,url]) => '<a href="' + url + '"' + (id === active ? ' aria-current="page"' : '') + '>' + label + "</a>").join("") +
    "</nav></div></header>" + content +
    '<footer class="site-footer"><div>PROLOAG ローカル版 <span>実装参照の起点はローカルソースのフォルダーです</span></div></footer>' +
    '<script id="page-data" type="application/json">' + jsonHtml(data) + "</script></body></html>\n";
}

const refList = refs => '<ul class="ref-list">' + [...new Set(refs)].map(ref => "<li><code>" + h(ref) + "</code></li>").join("") + "</ul>";

function landing(catalog, map, diagrams) {
  const features = featureUrls(catalog, diagrams, "");
  const count = map.nodes.filter(n => n.code).length;
  const familyCards = catalog.families.map(family => {
    const local = diagrams.filter(d => d.family === family.id);
    return '<section class="catalog-group"><h3>' + h(family.title) + '</h3><div class="card-grid">' +
      local.map(d => '<a class="catalog-card" href="' + hrefFor("", d.id) + '" data-search-item="' + h(d.title + " " + d.tag + " " + d.summary) +
        '"><span class="card-tag">' + h(d.tag) + "</span><strong>" + h(d.title) + "</strong><p>" + h(d.summary) + '</p><span class="open-link">図を見る <span aria-hidden="true">↗</span></span></a>').join("") + "</div></section>";
  }).join("");
  const featureCards = catalog.features.map(feature => {
    const sites = features[feature.id];
    const search = [feature.title, feature.desc, ...feature.aliases,
      ...map.nodes.filter(n => feature.screens.includes(n.code || n.id)).map(n => n.title)].join(" ");
    return '<details class="feature-card" id="feature-' + feature.id + '" data-search-item="' + h(search) +
      '"><summary><span><strong>' + h(feature.title) + '</strong><small>' + h(feature.desc) +
      '</small></span><b>' + sites.length + '図法</b></summary><ul>' +
      sites.map(site => '<li><a href="' + h(site.href) + '">' + h(site.title) + '<small>' + h(site.scene) + "</small></a></li>").join("") + "</ul></details>";
  }).join("");
  return page("目次", "", "index",
    '<main id="main"><section class="hero"><div class="wrap hero-grid"><div><p class="eyeline">Windows / Streamlit <span>コード照合 ' +
    h(dateLabel(catalog.asOf)) + '</span></p><h1>PROLOAG<br><span>ローカル版の設計図集</span></h1>' +
    '<p class="hero-copy">全体図から、画面、データの関係、処理の順番、外部サービスとの接点をたどれます。同じ機能を別の図に切り替えて確認できます。</p>' +
    '<div class="hero-actions"><a class="primary-link" href="overview.html">全体図を開く <span aria-hidden="true">↗</span></a>' +
    '<a class="secondary-link" href="#features">機能から探す</a></div></div>' +
    '<dl class="hero-stats"><div><dt>図法</dt><dd>' + diagrams.length + '</dd></div><div><dt>画面</dt><dd>' + count +
    '<small>＋ホーム</small></dd></div><div><dt>索引の機能</dt><dd>' + catalog.features.length + '</dd></div></dl></div></section>' +
    '<div class="wrap catalog"><form class="search-box" role="search" autocomplete="off"><label for="search">設計図集を検索</label><div><input id="search" type="search" placeholder="例　ER図、秒給カウンター、NotebookLM" spellcheck="false">' +
    '<a href="#features">機能別索引</a></div><output id="search-status" aria-live="polite"></output></form>' +
    '<section id="catalog"><h2>図法で探す</h2>' + familyCards + '</section><section id="features" class="feature-section"><h2>機能で探す</h2>' +
    '<p>機能を開くと、その機能が描かれている図の一覧が表示されます。</p><div class="feature-grid">' + featureCards + '</div></section>' +
    '<aside class="source-card"><div><h2>画面と正本を確認する</h2><p>全画面の主な読み書きと保存先の一覧があります。編集用データと再生成手順も同じフォルダーに保存しています。</p></div>' +
    '<div><a class="secondary-link" href="inventory.html">画面・データ台帳</a> <a class="secondary-link" href="source/README.md">編集・再生成</a></div></aside></div></main>',
    { kind:"index" });
}

function inventory(catalog, map, diagrams) {
  const byCode = new Map(map.nodes.map(n => [n.code || n.id, n]));
  const pages = [[null, ["home"]], ...catalog.screenOrder];
  function rows(group, codes) {
    return (group ? '<tr class="matrix-group"><th colspan="4" scope="colgroup">' + h(group) + "</th></tr>" : "") +
      codes.map(code => {
        const n = byCode.get(code);
        const [read, write] = catalog.screenOps[code];
        const features = catalog.features.filter(f => f.screens.includes(code));
        return '<tr id="screen-' + n.id + '"><th scope="row"><a href="overview.html?screen=' + n.id + '">' +
          h((n.code ? n.code + " " : "") + n.title) + '</a><small>' + h(n.refs[0]) + '</small></th><td>' + h(read) +
          '</td><td>' + h(write) + '</td><td>' + features.map(f => '<a class="text-pill" href="index.html#feature-' + f.id + '">' + h(f.title) + '</a>').join("") + '</td></tr>';
      }).join("");
  }
  const dictionaries = map.nodes.filter(n => n.path && n.kind !== "screen").map(n =>
    '<tr><th scope="row"><a href="overview.html?screen=' + n.id + '">' + h(n.title) + '</a></th><td>' +
    n.path.split("\n").map(p => '<code>' + h(p) + '</code>').join("<br>") + '</td><td>' + h(n.detail) + '</td></tr>').join("");
  return page("画面・データ台帳", "", "inventory",
    '<main id="main" class="wrap book-page"><div class="breadcrumbs"><a href="index.html">目次</a><span>画面・データ台帳</span></div>' +
    '<h1>画面・データ台帳</h1><p class="page-intro">画面の主な参照・更新先と、記録の置き場所を一覧で確認できます。</p>' +
    '<div class="quick-links"><a href="#screen-matrix">画面×データ</a><a href="#data-dictionary">データ辞書</a><a href="' +
    hrefFor("", "navigation", "all-screens") + '">画面遷移図</a><a href="' + hrefFor("", "er", "learning") + '">論理ER図</a></div>' +
    '<section id="screen-matrix"><h2>画面×データ</h2><p>共通の表示設定は各画面が利用します。表には主な業務データを掲載しています。</p>' +
    '<div class="matrix-wrap"><table class="matrix"><thead><tr><th scope="col">画面</th><th scope="col">主な参照</th><th scope="col">主な作成・更新・削除・出力</th><th scope="col">機能別索引</th></tr></thead>' +
    pages.map(([group,codes]) => '<tbody>' + rows(group, codes) + '</tbody>').join("") + '</table></div></section>' +
    '<section id="data-dictionary"><h2>データ辞書</h2><p>保存場所はプロジェクト内の相対パスまたはWindowsのフォルダーを示します。</p>' +
    '<div class="matrix-wrap"><table class="matrix dictionary"><thead><tr><th scope="col">記録・成果物</th><th scope="col">保存位置</th>' +
    '<th scope="col">用途</th></tr></thead><tbody>' + dictionaries + '</tbody></table></div></section></main>', { kind:"inventory" });
}

function sceneHtml(scene, diagramId, catalog) {
  let svg;
  try {
    svg = renderSvg(scene, diagramId + "-" + scene.id);
  } catch (error) {
    throw new Error(diagramId + "/" + scene.id + " " + error.message);
  }
  const notes = (scene.notes || []).map(n => '<div><h4>' + h(n.title) + '</h4><p>' + h(n.text) + '</p></div>').join("");
  return '<section class="scene" id="' + scene.id + '" data-scene="' + scene.id + '"><header class="scene-heading"><h2>' + h(scene.title) +
    "</h2><p>" + h(scene.summary) + '</p></header><div class="figure-layout"><div class="figure-shell"><div class="figure-tools">' +
    '<div class="zoom-controls" aria-label="図の表示範囲"><button type="button" data-zoom="out" aria-label="縮小">−</button><output aria-label="拡大率">100%</output>' +
    '<button type="button" data-zoom="in" aria-label="拡大">＋</button><button type="button" data-zoom="fit">全体</button></div></div><div class="graphic-stage">' +
    svg + '</div><p class="graphic-hint">' + h(phrases.all) + '</p></div><aside class="figure-aside" aria-label="図の説明"><div class="inspection">' +
    '<div class="inspect-heading"><h3>図の読み方</h3><button type="button" class="clear-inspect" aria-label="選択解除" hidden>×</button></div>' +
    '<div class="inspect-copy"><p>' + h(phrases[diagramId]) + '</p></div></div><div class="related-panel"><h3>同じ機能を別の図で見る</h3>' +
    '<p class="related-empty">図の項目か上の機能を選択してください。</p><div class="related-links"></div></div></aside></div>' +
    '<div class="scene-evidence">' + (notes ? '<section class="evidence-notes"><h3>押さえておく条件</h3>' + notes + '</section>' : '') +
    '<section><h3>ローカル実装の参照先</h3>' + refList(scene.refs) + '</section></div></section>';
}
function diagramPage(diagram, catalog, diagrams) {
  const selections = catalog.features.filter(f => diagram.scenes.some(scene => scene.features.includes(f.id)));
  const tabs = diagram.scenes.map(scene => '<a class="scene-tab" href="#' + scene.id + '">' + h(scene.title) + '</a>').join("");
  const itemData = diagram.scenes.map(scene => ({
    id: scene.id, features: scene.features, items: scene.entries.map(item => ({
      id:item.id, title:item.title || item.label, features:item.features, detail:item.detail, path:item.path, refs:item.refs,
      type:item.kind, lines:item.lines, screen:item.screen,
      ...(item.from ? { from:item.from, to:item.to } : {})
    }))
  }));
  const model = { kind:"diagram", id:diagram.id, prefix:"../", caption:phrases[diagram.id],
    features: Object.fromEntries(selections.map(select => [select.id, select.title])),
    related:featureUrls(catalog, diagrams, "../"), scenes:itemData };
  const family = catalog.families.find(f => f.id === diagram.family);
  return page(diagram.title, "../", "", '<main id="main" class="wrap book-page"><div class="breadcrumbs"><a href="../index.html">図の目次</a><span>' +
    h(family.title) + '</span></div><header class="diagram-header"><div><p class="eyeline">' + h(diagram.tag) +
    '</p><h1>' + h(diagram.title) + '</h1><p class="page-intro">' + h(diagram.summary) +
    '</p></div><form class="feature-picker"><label for="feature-filter">機能をたどる</label><select id="feature-filter"><option value="">すべての機能</option>' +
    selections.map(f => '<option value="' + f.id + '">' + h(f.title) + '</option>').join("") + '</select></form></header>' +
    (diagram.scenes.length > 1 ? '<nav class="scene-nav" aria-label="この図のテーマ">' + tabs + "</nav>" : "") +
    diagram.scenes.map(scene => sceneHtml(scene, diagram.id, catalog)).join("") + '</main>', model);
}

async function buildOverview(output, catalog, diagrams, repo, map) {
  const target = path.join(output, "overview.html");
  const args = [path.join(source, "overview", "build.mjs"), "--out", target];
  if (repo) args.push("--repo", repo);
  execFileSync(process.execPath, args, { stdio:"inherit" });
  const docs = featureUrls(catalog, diagrams, "");
  const lookup = Object.fromEntries(map.nodes.map(node => [node.id, catalog.features
    .filter(feature => feature.overview.includes(node.id) || feature.screens.includes(node.id === "home" ? "home" : node.code))
    .map(feature => ({ id:feature.id, title:feature.title, urls:docs[feature.id] }))]));
  const old = await textFrom(target);
  const html = old.replace("</head>", '<link rel="stylesheet" href="assets/bridge.css"></head>')
    .replace("<body>", '<body><nav class="atlas-ribbon" aria-label="設計図集"><a href="index.html">設計図集の目次</a><a href="index.html#features">機能別索引</a><a href="inventory.html">画面・データ台帳</a></nav>')
    .replace('<div class="related-diagrams" id="related-diagrams" hidden></div>',
      '<div class="related-diagrams" id="related-diagrams" hidden></div><div id="atlas-related" hidden></div>')
    .replace("</body>", '<script type="application/json" id="atlas-map-links">' + jsonHtml(lookup) +
      '</script><script src="assets/bridge.js"></script></body>');
  await writeFile(target, html);
}

async function main() {
  const { values } = parseArgs({ options:{ repo:{type:"string"}, out:{type:"string"}, help:{type:"boolean"} } });
  if (values.help) {
    console.log("node build.mjs [--repo ローカル版のソース] [--out 出力フォルダー]");
    return;
  }
  const output = values.out ? path.resolve(values.out) : path.resolve(source, "..");
  const [catalog, map, article] = await Promise.all([load("data/catalog.json"),load("overview/data/overview.json"),load("overview/data/article.json")]);
  const features = index(catalog.features, "features");
  const diagrams = await Promise.all(catalog.diagrams.map(async ([id, family]) => {
    const raw = await load("data/" + id + ".json");
    assert(raw.id === id, "図法ファイルのIDを確認してください。 " + id);
    return hydrate({ ...raw, family }, map, catalog, { article });
  }));
  checkStructure(catalog, features, map, diagrams);
  if (values.repo) await verifySources(values.repo, diagrams);
  const rendered = diagrams.map(diagram => [diagram.id, diagramPage(diagram, catalog, diagrams)]);
  await Promise.all([mkdir(path.join(output,"diagrams"),{recursive:true}),mkdir(path.join(output,"assets"),{recursive:true})]);
  await Promise.all([
    writeFile(path.join(output,"index.html"), landing(catalog,map,diagrams)),
    writeFile(path.join(output,"inventory.html"), inventory(catalog,map,diagrams)),
    ...rendered.map(([id,html]) => writeFile(path.join(output,"diagrams",id + ".html"),html)),
    ...["atlas.css","atlas.js","bridge.css","bridge.js"].map(file => copyFile(path.join(source,"src",file),path.join(output,"assets",file)))
  ]);
  await buildOverview(output,catalog,diagrams,values.repo,map);
  console.log("設計図集を生成 " + diagrams.length + "図法・" + diagrams.reduce((n,d)=>n+d.scenes.length,0) + "図面 " + output);
}

main().catch(error => { console.error(error.message); process.exitCode=1; });
