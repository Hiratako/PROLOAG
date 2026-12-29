import { existsSync } from "node:fs";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { crosslinks, graphLanes, searchAliases, workflows } from "./catalog.mjs";

const source = path.dirname(fileURLToPath(import.meta.url));
const portal = path.dirname(source);
const library = path.dirname(portal);
const transitionAtlasHref = "../../transition-atlas/index.html";
const transitionAtlasPath = path.resolve(portal, transitionAtlasHref);
const read = (file) => readFile(file, "utf8").then((value) => value.replace(/^\uFEFF/, ""));
const json = (book, file) => read(path.join(library, book, "source", "data", file + ".json")).then(JSON.parse);
const erBook = "PROLOAG-ER";
const dfdBook = "PROLOAG-DFD";
const stateBook = "PROLOAG-State";
const atlasBook = "PROLOAG-design-atlas";
const h = (value) => String(value ?? "").replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const normalize = (value) => value.normalize("NFKC").toLocaleLowerCase("ja");
const bookHref = (book, address = "index.html") => "../" + book + "/" + address;
const screenHref = (book, screen) => bookHref(book, "screens.html#screen-" + screen);
const itemLink = (href, name, extra = "") => `<a href="${h(href)}"${extra}>${h(name)}</a>`;

const relations = {
  er: { title: "ER図", href: (id) => bookHref(erBook, "dictionary.html#e-" + id) },
  dfd: { title: "DFD", href: (id) => bookHref(dfdBook, "flows/" + id + ".html") },
  state: { title: "状態遷移図", href: (id) => bookHref(stateBook, "machines/" + id + ".html") },
};

function requireThat(ok, message) {
  if (!ok) throw Error(message);
}

async function model() {
  const [screens, erRaw, dfdRaw, machinesRaw] = await Promise.all([
    json(erBook, "screens"),
    Promise.all(["learning", "knowledge-life", "peripheral", "operations"].map((file) => json(erBook, file))),
    Promise.all(["study", "life-knowledge", "peripheral", "administration"].map((file) => json(dfdBook, file))),
    Promise.all(["study", "knowledge-life", "peripheral", "administration"].map((file) =>
      import("../../PROLOAG-State/source/data/" + file + ".mjs").then((module) => module.default))),
  ]);
  const er = erRaw.flatMap((part) => part.entities);
  const dfd = dfdRaw.flatMap((part) => part.flatMap((area) => area.flows));
  const machines = machinesRaw.flat();
  const screenIndex = new Map(screens.map((screen) => [screen.id, screen]));
  requireThat(screenIndex.size === 33 && screens.filter((s) => /^\d\d$/.test(s.id)).length === 31 && screenIndex.has("home") && screenIndex.has("sidebar"), "31画面、ホーム、共通操作を照合してください。");
  const groups = new Map();
  for (const screen of screens) {
    if (!groups.has(screen.group)) groups.set(screen.group, []);
    const flows = dfd.filter((flow) => flow.screens.includes(screen.id));
    const states = machines.filter((machine) => machine.screens.includes(screen.id));
    requireThat(flows.length && states.length, "画面を詳細図へ結べません " + screen.id);
    groups.get(screen.group).push({ ...screen, flows, states });
  }
  const ids = {
    er: new Set(er.map((entry) => entry.id)),
    dfd: new Set(dfd.map((entry) => entry.id)),
    state: new Set(machines.map((entry) => entry.id)),
  };
  requireThat(new Set(workflows.map((item) => item.id)).size === workflows.length, "機能のIDが重複しています。");
  for (const workflow of workflows) {
    requireThat(workflow.screens.length > 0 && workflow.screens.every((id) => screenIndex.has(id)), "未登録の画面 " + workflow.id);
    for (const type of Object.keys(relations)) {
      requireThat(workflow[type]?.length > 0 && workflow[type].every(([id]) => ids[type].has(id)),
        "未登録の図の参照 " + workflow.id + " / " + type);
    }
  }
  return { screens, screenIndex, groups, er, dfd, machines };
}

async function verifyNavigation(root, screens) {
  const nav = await read(path.join(root, "app_core", "navigation.py"));
  const settings = nav.match(/SETTINGS_PAGE_PATH\s*=\s*"([^"]+)"/)?.[1];
  const rows = [...nav.matchAll(/\{"title":\s*"([^"]+)",\s*"path":\s*(?:"([^"]+)"|(SETTINGS_PAGE_PATH))\s*\}/g)];
  const registered = screens.filter((s) => /^\d\d$/.test(s.id));
  requireThat(rows.length === registered.length && rows.every(([, title, file], index) =>
    registered[index].title === title && registered[index].path === (file || settings)),
  "ポータルの画面と現行ソースの登録・順番を照合してください。");
  await read(path.join(root, "main.py"));
}

function sectionIntro(id, title, text) {
  return `<header class="section-head"><h2 id="${id}">${h(title)}</h2><p>${h(text)}</p></header>`;
}

function renderGraph() {
  const lanes = graphLanes.map(({id, label, nodes}) => `
    <section class="lane ${id}"><h3>${h(label)}</h3><ol class="lane-nodes" style="--steps:${nodes.length}">
      ${nodes.map(([title, detail, href]) => `<li><a href="${h(href)}"><strong>${h(title)}</strong><span>${h(detail)}</span></a></li>`).join("\n")}
    </ol></section>`).join("");
  const related = crosslinks.map(([title, detail, href]) => `
    <a href="${h(href)}"><strong>${h(title)}</strong><span>${h(detail)}</span></a>`).join("");
  return `<section class="section" id="overview" aria-labelledby="overview-heading">
    ${sectionIntro("overview-heading", "機能の全体図", "学習と生活の記録が、復習・分析・音声・共有につながる経路です。各項目から関連する図へ移動できます。")}
    <div class="map">${lanes}</div>
    <div class="crosslinks">${related}</div>
  </section>`;
}

function workflowCard(workflow, data) {
  const main = Object.entries(relations).map(([key, type]) => {
    const [[id, label]] = workflow[key];
    return `<a href="${h(type.href(id))}"><strong>${type.title}</strong><span>${h(label)}</span></a>`;
  }).join("");
  const extra = Object.entries(relations).map(([key, type]) => {
    const items = workflow[key].slice(1);
    return items.length ? `<div class="extra-links"><strong>${type.title}</strong>${items.map(([id, label]) =>
      itemLink(type.href(id), label)).join("")}</div>` : "";
  }).join("");
  return `<article class="workflow" id="work-${workflow.id}">
    <div class="area">${h(workflow.area)}</div><h3>${h(workflow.title)}</h3>
    <p>${h(workflow.summary)}</p>
    <ol class="route" aria-label="処理の順序">${workflow.steps.map((step) => `<li>${h(step)}</li>`).join("")}</ol>
    <p class="guard">${h(workflow.guard)}</p>
    <div class="diagram-paths" aria-label="関連する設計図">${main}</div>
    <div class="screen-chips"><span>画面</span>${workflow.screens.map((id) =>
      itemLink("#screen-" + id, data.screenIndex.get(id).title)).join("")}</div>
    ${extra ? `<details><summary>関連する詳細図</summary>${extra}</details>` : ""}
  </article>`;
}

function renderWorkflows(data) {
  return `<section class="section" id="workflows" aria-labelledby="workflows-heading">
    ${sectionIntro("workflows-heading", "機能から探す", "同じ操作を、保存先とID、データの流れ、操作できる条件の三方向から調べられます。")}
    <div class="workflow-grid">${workflows.map((workflow) => workflowCard(workflow, data)).join("\n")}</div>
  </section>`;
}

function screenCard(screen) {
  const { id, title, note, group, path: file, flows, states } = screen;
  const terms = normalize([
    id, title, note, group, file, searchAliases[id],
    ...flows.flatMap(({id, title, summary}) => [id, title, summary]),
    ...states.flatMap(({id, title}) => [id, title]),
  ].filter(Boolean).join(" "));
  const code = id === "home" ? "入口" : id === "sidebar" ? "共通" : id;
  const links = [
    [erBook, "ER図"], [dfdBook, "DFD"], [stateBook, "状態遷移図"],
  ].map(([book, label]) => itemLink(screenHref(book, id), label, ' aria-label="' + h(title + "の " + label) + '"')).join("");
  return `<li id="screen-${id}" class="screen-row" data-screen data-search="${h(terms)}">
    <div class="screen-name"><span class="screen-code">${code}</span><h4>${h(title)}</h4></div>
    <p>${h(note)}</p>
    <div class="screen-links">${links}</div>
  </li>`;
}

function renderScreens(data) {
  const groups = [...data.groups.entries()];
  return `<section class="section" id="screens" aria-labelledby="screens-heading">
    ${sectionIntro("screens-heading", "画面から探す", "全31画面＋ホームをアプリの順番で並べました。共通サイドバーの復旧も引けます。")}
    <form class="search" data-screen-search role="search" aria-label="設計図を画面・機能から検索" autocomplete="off" hidden>
      <label>画面・機能名 <input name="query" type="search" placeholder="例  教材、録音、OCR、NotebookLM"></label>
      <label>領域 <select name="category"><option value="">すべて</option>
      ${groups.map(([name]) => `<option value="${h(name)}">${h(name)}</option>`).join("")}</select></label>
      <button type="reset">クリア</button><output data-result aria-live="polite"></output>
    </form>
    <p class="empty" data-empty hidden>該当する画面がありません。画面名や絞り込みを変えてください。</p>
    ${groups.map(([group, screens]) => `<section class="screen-section" data-screen-group="${h(group)}">
      <h3>${h(group)}</h3><ul class="screen-list">${screens.map(screenCard).join("\n")}</ul></section>`).join("\n")}
  </section>`;
}

function renderBooks(data) {
  const cards = [
    {
      discipline: "保存先・ID・参照関係", title: "ER図", count: data.er.length + "のデータ単位",
      summary: "どこに保存し、どのキーで別のデータを参照するかを確認します。",
      links: [
        [bookHref(erBook, "map.html"), "全体図を開く"],
        [bookHref(erBook, "dictionary.html"), "キー索引・データ辞書"],
        [bookHref(erBook, "index.html"), "領域別の詳細図"],
      ]
    },
    {
      discipline: "入力・処理・出力", title: "データフロー図", count: data.dfd.length + "の操作別図",
      summary: "入力がどこで保存・集計され、外部連携や成果物にどう渡るかを追います。",
      links: [
        [bookHref(dfdBook, "map.html"), "全体図を開く"],
        [bookHref(dfdBook, "operations.html"), "操作別の詳細図"],
        [bookHref(dfdBook, "screens.html"), "画面と操作の対応"],
      ]
    },
    {
      discipline: "状態・操作条件・復旧", title: "状態遷移図", count: data.machines.length + "の詳細図",
      summary: "何をきっかけに状態が変わるか、競合・中断・失敗からどこへ進めるかを確認します。",
      links: [
        [bookHref(stateBook), "全体図と領域別の入口"],
        [bookHref(stateBook, "state-index.html"), "状態・イベント索引"],
        [bookHref(stateBook, "operations.html"), "DFD操作と遷移の対応"],
      ]
    },
  ];
  return `<section class="section" id="diagram-types" aria-labelledby="diagram-heading">
    ${sectionIntro("diagram-heading", "図の種類から探す", "知りたいことに合う図集を開き、領域や操作を横断して確認できます。")}
    <div class="diagram-stack">
    ${cards.map(({discipline, title, count, summary, links}) => `<article class="diagram-card">
      <div class="discipline">${h(discipline)} · ${h(count)}</div><h3>${h(title)}</h3><p>${h(summary)}</p>
      <ul>${links.map(([href, name]) => `<li>${itemLink(href, name)}</li>`).join("")}</ul>
    </article>`).join("")}
    </div>
    <aside class="secondary-diagrams" aria-labelledby="related-atlas">
      <h3 id="related-atlas">ほかの図法で見る</h3>
      <p>既存の16種類の図集から、画面遷移、シーケンス、配置、コンポーネントなども参照できます。</p>
      <ul class="reference-list">
        <li>${itemLink(bookHref(atlasBook), "16種類の図集の目次")}</li>
        <li>${itemLink(bookHref(atlasBook, "diagrams/sequence.html"), "シーケンス図")}</li>
        <li>${itemLink(bookHref(atlasBook, "diagrams/deployment.html"), "配置図")}</li>
      </ul>
    </aside>
  </section>`;
}

function renderPage(data, css, js) {
  const transitionAtlasLink = existsSync(transitionAtlasPath) ? itemLink(transitionAtlasHref, "全体遷移図を開く") : "";
  return `<!doctype html>
<html lang="ja">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="PROLOAG現行ローカル版の機能・画面をER図、データフロー図、状態遷移図でたどる設計図ポータル。">
<title>PROLOAG 設計図ポータル</title>
<style>
${css}
</style></head>
<body>
<a class="skip" href="#main">本文へ</a>
<header class="masthead"><div class="frame mast-inner">
  <a class="brand" href="index.html"><span class="brand-mark" aria-hidden="true"></span><strong>PROLOAG</strong><span>設計図ポータル</span></a>
  <nav aria-label="設計図ポータル">
    <a href="#overview">全体図</a><a href="#workflows">機能</a><a href="#screens">画面</a><a href="#diagram-types">図の種類</a>
  </nav>
</div></header>
<main class="frame" id="main">
  <header class="hero">
    <div><span class="version">v1.0 · Windowsローカル版</span>
      <h1>PROLOAG<br>設計図ポータル</h1>
      <p class="lede">学習・生活の記録から、復習、分析、音声、外部共有まで。画面や操作を起点に、保存先と処理のつながりをたどれます。</p>
      <div class="hero-links">${transitionAtlasLink}<a href="#workflows">代表操作を追う</a><a href="#screens">画面を探す</a></div>
    </div>
    <dl class="hero-data">
      <div><dt>画面の対応</dt><dd>31<span>＋ホーム</span></dd></div>
      <div><dt>ERのデータ単位</dt><dd>${data.er.length}</dd></div>
      <div><dt>DFDの操作別図</dt><dd>${data.dfd.length}</dd></div>
      <div><dt>状態の詳細図</dt><dd>${data.machines.length}</dd></div>
    </dl>
  </header>
  ${renderGraph()}
  ${renderWorkflows(data)}
  ${renderScreens(data)}
  ${renderBooks(data)}
</main>
<footer class="frame site-foot">
  <span>PROLOAG 設計図ポータル · 現行ローカル版</span>
  <span>画面登録・図集へのリンクを照合</span>
</footer>
<script>
${js}
</script></body></html>
`;
}

const portalHead = "<!-- proloag-portal:begin -->";
const portalEnd = "<!-- proloag-portal:end -->";
const portalMarker = /<!-- proloag-portal:begin -->[\s\S]*?<!-- proloag-portal:end -->/g;

async function verifyPortalLinks(html, output) {
  const files = new Map([[output, html]]);
  const hrefs = new Set([...html.matchAll(/\shref="([^"]+)"/g)].map(([, href]) => href));
  const anchors = new Map();
  for (const href of hrefs) {
    const [file, hash] = href.split("#", 2);
    const destination = file ? path.resolve(path.dirname(output), file) : output;
    requireThat(destination.startsWith(library + path.sep) || destination === transitionAtlasPath, "図集フォルダー外への参照 " + href);
    if (!files.has(destination)) {
      try {
        files.set(destination, await read(destination));
      } catch {
        throw Error("リンク先のファイルがありません " + href);
      }
    }
    if (hash) {
      if (!anchors.has(destination)) {
        anchors.set(destination, new Set([...files.get(destination).matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id)));
      }
      requireThat(anchors.get(destination).has(hash), "リンク先の項目がありません " + href);
    }
  }
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
  requireThat(ids.length === new Set(ids).size, "HTMLの識別子が重複しています。");
  return hrefs.size;
}

async function localHtml(folder) {
  return (await readdir(folder, { withFileTypes: true })).filter((item) =>
    item.isFile() && item.name.endsWith(".html")).map((item) => path.join(folder, item.name));
}

async function connectNeighbors(output) {
  const schemes = [
    [erBook, "ER図集", ["domains"]],
    [dfdBook, "データフロー図集", ["domains", "flows"]],
    [stateBook, "状態遷移図集", ["domains", "machines"]],
    [atlasBook, "設計図集", ["diagrams"]],
  ];
  const edits = [];
  const perBook = {};
  for (const [book, menuLabel, subdirs] of schemes) {
    const root = path.join(library, book);
    const paths = (await Promise.all([root, ...subdirs.map((dir) => path.join(root, dir))].map(localHtml))).flat();
    perBook[book] = paths.length;
    const nav = new RegExp('<nav\\b[^>]*\\baria-label="' + menuLabel + '"[^>]*>');
    for (const file of paths) {
      const original = await readFile(file, "utf8");
      const current = original.replace(portalMarker, "");
      requireThat(nav.test(current), "戻りリンクを入れるナビゲーションが見つかりません " + file);
      const href = path.relative(path.dirname(file), output).split(path.sep).join("/");
      requireThat(path.resolve(path.dirname(file), href) === output, "戻りリンクが一致しません " + file);
      const markup = portalHead + itemLink(href, "設計図ポータル", ' class="companion"') + portalEnd;
      const updated = current.replace(nav, (tag) => tag + markup);
      if (updated !== original) edits.push([file, updated]);
    }
  }
  for (const [file, updated] of edits) await writeFile(file, updated);
  return { total: Object.values(perBook).reduce((total, count) => total + count, 0),
    changed: edits.length, perBook };
}

async function main() {
  const { values } = parseArgs({ options: { repo: { type: "string" }, link: { type: "boolean" }, help: { type: "boolean" } } });
  if (values.help || !values.repo) {
    console.log('node source/build.mjs --repo "<PROLOAGの実装フォルダー>" [--link]');
    if (!values.help) process.exitCode = 1;
    return;
  }
  const [data, css, js] = await Promise.all([
    model(), read(path.join(source, "portal.css")), read(path.join(source, "portal.js")),
  ]);
  await verifyNavigation(path.resolve(values.repo), data.screens);
  const output = path.join(portal, "index.html");
  const html = renderPage(data, css, js);
  const linkCount = await verifyPortalLinks(html, output);
  await writeFile(output, html);
  const back = values.link ? await connectNeighbors(output) : null;
  console.log(JSON.stringify({
    linkCount, workflows: workflows.length, screenRows: data.screens.length,
    er: data.er.length, dfd: data.dfd.length, state: data.machines.length, back,
  }, null, 2));
}
main().catch((error) => { console.error(error.stack); process.exitCode = 1; });
