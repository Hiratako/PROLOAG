import { readFile, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { routesFor } from "./src/overview-routes.mjs";

const here = new URL("./", import.meta.url);
const viewFiles = ["timer", "learning", "article"];
const stripBom = value => value.replace(/^\uFEFF/, "");
const readText = async file => stripBom(await readFile(file, "utf8"));
const text = name => readText(new URL(name, here));
const json = async name => JSON.parse(await text(name));

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function index(items, field) {
  requireValue(Array.isArray(items) && items.length > 0, field + " は空にできません。");
  const result = new Map();
  for (const item of items) {
    requireValue(typeof item.id === "string" && /^[a-z][a-zA-Z0-9_-]*$/.test(item.id),
      field + " のIDを確認してください。");
    requireValue(!result.has(item.id), field + " でIDが重複しています。 " + item.id);
    result.set(item.id, item);
  }
  return result;
}

function box(rect, view) {
  const { x, y, w, h, id } = rect;
  requireValue([x, y, w, h].every(Number.isFinite) &&
    x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= view.W && y + h <= view.H,
    id + " の配置を図の領域内に指定してください。");
}

function extent(view) {
  requireValue(Number.isFinite(view.W) && Number.isFinite(view.H) && view.W > 110 && view.H > 110,
    (view.id || "overview") + " のWとHを確認してください。");
}

function inMap(ids, map, field) {
  for (const id of ids) requireValue(map.has(id), field + " のIDが見つかりません。 " + id);
}

function points(list, view, id) {
  for (const point of list) {
    requireValue(Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) &&
      point[0] >= 0 && point[0] <= view.W && point[1] >= 0 && point[1] <= view.H,
      id + " の経由点またはラベル位置が図の領域外です。");
  }
}

function relations(edges, nodes, view) {
  for (const edge of edges) {
    inMap([edge.from, edge.to], nodes, edge.id);
    requireValue(edge.from !== edge.to && /^[LRTB]{2}$/.test(edge.ports),
      edge.id + " の向きとportsを確認してください。");
    points(edge.via || [], view, edge.id);
    if (edge.labelAt) points([edge.labelAt], view, edge.id);
  }
}

function validate(overview, documents) {
  extent(overview);
  const nodes = index(overview.nodes, "overview.nodes");
  const sections = index(overview.sections, "overview.sections");
  index(overview.edges, "overview.edges");
  index(overview.routes, "overview.routes");
  requireValue(nodes.has("home"), "全体図にホームが必要です。");
  requireValue(/^\d{4}-\d{2}-\d{2}$/.test(overview.asOf), "asOf を YYYY-MM-DD で指定してください。");
  for (const rect of [...overview.nodes, ...overview.sections]) box(rect, overview);
  for (const node of overview.nodes) inMap([node.region], sections, node.id);
  for (const route of overview.routes) inMap([...route.ids, ...route.chain], nodes, route.id);
  relations(overview.edges, nodes, overview);

  index(documents, "details");
  for (const view of documents) {
    extent(view);
    inMap([view.mapNode, ...view.related], nodes, view.id);
    let entries;
    if (view.type === "sequence") {
      const lanes = index(view.lanes, view.id + ".lanes");
      requireValue(view.lanes.every(lane => Number.isFinite(lane.x) && lane.x >= 135 && lane.x <= view.W - 135),
        view.id + " のレーンが領域外です。");
      const steps = index(view.steps, view.id + ".steps");
      for (const branch of view.branches) inMap(branch.stepIds, steps, branch.id);
      for (const step of view.steps) {
        inMap([step.from, step.to], lanes, step.id);
        requireValue(step.from !== step.to, step.id + " の相手レーンを指定してください。");
      }
      entries = [...view.steps, ...view.branches];
      const branchY = Math.max(670, 125 + 51 * view.steps.length + 32);
      requireValue(view.branches.length > 0 && view.H >= branchY + 190, view.id + " の下段を収めるHを指定してください。");
    } else {
      requireValue(view.type === "graph" && ["data", "state"].includes(view.theme), view.id + " のtypeとthemeを確認してください。");
      const boxes = index(view.nodes, view.id + ".nodes");
      for (const rect of view.nodes) box(rect, view);
      relations(view.edges, boxes, view);
      for (const edge of view.edges) {
        requireValue(edge.slots?.length === 2 && edge.slots.every(n => Number.isFinite(n) && n >= 0 && n <= 1),
          edge.id + " のslotsは0以上1以下の数字2つで指定してください。");
      }
      entries = [...view.nodes, ...view.edges];
    }
    index(entries, view.id + ".items");
    for (const entry of entries) {
      if (entry.mapNode) inMap([entry.mapNode], nodes, entry.id);
      requireValue(typeof entry.detail === "string" && entry.refs?.length, entry.id + " の説明と参照先を指定してください。");
    }
  }
}

const refPattern = /^([^:\r\n]+?)(?::([1-9]\d*))?$/;

async function verifyRepo(repo, overview, documents) {
  const root = await realpath(repo);
  const all = [
    overview.sourceDoc,
    ...overview.nodes.flatMap(node => node.refs),
    ...documents.flatMap(view => [
      ...view.refs,
      ...(view.type === "sequence" ? [...view.steps, ...view.branches] : [...view.nodes, ...view.edges])
        .flatMap(item => item.refs)
    ])
  ];
  const refs = new Set(all);
  const files = new Map();

  function withinRoot(file) {
    const relative = path.relative(root, file);
    return relative && !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep);
  }

  async function source(file) {
    if (!files.has(file)) {
      const candidate = path.resolve(root, file);
      requireValue(withinRoot(candidate), file + " はローカル版のソース内に指定してください。");
      const resolved = await realpath(candidate);
      requireValue(withinRoot(resolved), file + " の参照先がソース外です。");
      files.set(file, (await readText(resolved)).split(/\r?\n/));
    }
    return files.get(file);
  }

  for (const ref of refs) {
    const match = String(ref).match(refPattern);
    requireValue(match, "参照先の書式を確認してください。 " + ref);
    const [, file, line] = match;
    const lines = await source(file);
    requireValue(!line || Number(line) <= lines.length, "参照行が見つかりません。 " + ref);
  }

  const navigation = (await source("app_core/navigation.py")).join("\n");
  const groups = navigation.match(/^NAV_GROUPS\s*=\s*\[([\s\S]*?)^\]/m)?.[1];
  requireValue(groups, "NAV_GROUPS をコードから読み取れませんでした。");
  const settings = navigation.match(/^SETTINGS_PAGE_PATH\s*=\s*"([^"]+)"/m)?.[1];
  const titledPath = /\{\s*"title"\s*:\s*"([^"]+)"\s*,\s*"path"\s*:\s*(?:"([^"]+)"|(SETTINGS_PAGE_PATH))\s*\}/g;
  const currentPages = new Map(Array.from(groups.matchAll(titledPath),
    ([, title, file]) => [file || settings, title]));
  const overviewPages = overview.nodes.filter(node => node.code);
  requireValue(overviewPages.length === currentPages.size,
    "図とサイドバーで画面数が異なります。 " + overviewPages.length + " / " + currentPages.size);
  const mapped = new Set();
  for (const page of overviewPages) {
    const pageFile = page.refs.map(ref => ref.match(refPattern)?.[1]).find(ref => ref?.startsWith("pages/"));
    requireValue(currentPages.get(pageFile) === page.title && !mapped.has(pageFile),
      "サイドバーと画面の表示名・パスを照合できません。 " + page.title + " " + pageFile);
    mapped.add(pageFile);
  }
  console.log("ソース照合済み " + currentPages.size + "画面、" + refs.size + "件の参照先");
}

function jsonForHtml(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

async function main() {
  const { values } = parseArgs({
    options: { repo: { type: "string" }, out: { type: "string" }, help: { type: "boolean" } }
  });
  if (values.help) {
    console.log("node build.mjs [--repo PROLOAGのローカルソースフォルダー] [--out 出力HTML]");
    return;
  }
  const [overview, documents, cache, template, overviewCss, detailsCss, overviewJs, detailsJs] = await Promise.all([
    json("data/overview.json"),
    Promise.all(viewFiles.map(id => json("data/" + id + ".json"))),
    json("src/overview-geometry.json"),
    text("src/template.html"), text("src/overview.css"), text("src/details.css"),
    text("src/overview.js"), text("src/details.js")
  ]);
  validate(overview, documents);
  if (values.repo) await verifyRepo(values.repo, overview, documents);
  const drawn = routesFor(overview, cache);
  overview.edges = overview.edges.map(edge => ({ ...edge, ...drawn[edge.id] }));
  const insert = {
    OVERVIEW_CSS: overviewCss, DETAILS_CSS: detailsCss, OVERVIEW_DATA: jsonForHtml(overview),
    DETAIL_DATA: jsonForHtml(documents), OVERVIEW_JS: overviewJs, DETAILS_JS: detailsJs
  };
  const output = template.replace(/\/\* ([A-Z_]+) \*\//g, (slot, name) => insert[name] ?? slot);
  const target = values.out ? path.resolve(values.out) : fileURLToPath(new URL("../PROLOAG-design-handbook.html", here));
  await writeFile(target, output, "utf8");
  console.log("HTML生成済み " + target);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
