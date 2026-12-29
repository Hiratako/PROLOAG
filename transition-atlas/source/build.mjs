// Rebuild with node transition-atlas/source/build.mjs --repo <PROLOAG source checkout>
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import additions from "./additions.mjs";

const base = new URL("../../v1.0/", import.meta.url);
const { values } = parseArgs({ options: { repo: { type: "string" } } });
const repo = values.repo ? path.resolve(values.repo) : fileURLToPath(new URL("../../../../", import.meta.url));
const source = fileURLToPath(new URL("./screens.py", import.meta.url));
const read = url => readFile(url, "utf8").then(text => text.replace(/^\uFEFF/, ""));
const publicCommit = execFileSync("git", ["-C", repo, "rev-parse", "HEAD"], {encoding: "utf8"}).trim();
assert.match(publicCommit, /^[0-9a-f]{40}$/);

const states = new URL("PROLOAG-State/source/", base);
const [{domains, kinds, triggers}, {workflows, searchAliases}, ...parts] = await Promise.all([
  import(new URL("catalog.mjs", states)),
  import(new URL("PROLOAG-Portal/source/catalog.mjs", base)),
  ...["study", "knowledge-life", "peripheral", "administration"].map(id =>
    import(new URL(`data/${id}.mjs`, states)).then(module => module.default)),
]);
const historical = parts.flat();
const machines = [...historical, ...additions];
const topology = JSON.parse(execFileSync("python", ["-B", source, repo], {
  encoding: "utf8", env: {...process.env, PYTHONUTF8: "1"},
}));
const loadData = (fragment, ids) => Promise.all(ids.map(id =>
  read(new URL(`${fragment}/source/data/${id}.json`, base)).then(JSON.parse)));
const [oldScreens, flowParts, entityParts, template, styles, code] = await Promise.all([
  read(new URL("PROLOAG-ER/source/data/screens.json", base)).then(JSON.parse),
  loadData("PROLOAG-DFD", ["study", "life-knowledge", "peripheral", "administration"]),
  loadData("PROLOAG-ER", ["learning", "knowledge-life", "peripheral", "operations"]),
  read(new URL("layout.html", import.meta.url)),
  read(new URL("atlas.css", import.meta.url)),
  read(new URL("atlas.js", import.meta.url)),
]);
const flows = Object.fromEntries(flowParts.flat().flatMap(area => area.flows).map(flow => [flow.id, flow.title]));
const entities = Object.fromEntries(
  entityParts.flat().flatMap(area => area.entities).map(entity => [entity.id, entity.title ?? entity.name ?? entity.id]),
);
const screenSet = new Set(topology.screens.map(screen => screen.id));
const oldSet = new Set(oldScreens.map(screen => screen.id));
assert.equal(screenSet.size, topology.screens.length);
assert.equal(new Set(machines.map(machine => machine.id)).size, machines.length);
assert(historical.length > 0 && additions.length > 0);
const coveredFlows = new Set(historical.flatMap(machine => machine.ops));
for (const key of Object.keys(flows)) assert(coveredFlows.has(key), `既存DFDに未対応: ${key}`);
for (const machine of machines) {
  assert(domains[machine.domain], machine.id);
  const stateIds = new Set(machine.states.map(([id]) => id));
  assert.equal(stateIds.size, machine.states.length, machine.id);
  for (const [, , kind] of machine.states) assert(kinds[kind], machine.id);
  for (const [from, to, , , , type, ref, flow] of machine.transitions) {
    assert(stateIds.has(from) && stateIds.has(to) && triggers[type] && ref, machine.id);
    if (flow) assert(flows[flow], `${machine.id}: ${flow}`);
  }
  for (const screen of machine.screens) assert(screenSet.has(screen), `${machine.id}: ${screen}`);
  for (const entity of machine.er) assert(entities[entity], `${machine.id}: ${entity}`);
  if (machine.current) {
    for (const ref of machine.refs) {
      const [, source, line] = ref.match(/^([\w/]+[\w./-]*\.py):(\d+)$/) ?? [];
      assert(source && Number(line) <= (await read(path.join(repo, source))).split("\n").length, ref);
    }
  } else {
    await access(new URL(`PROLOAG-State/machines/${machine.id}.html`, base));
  }
}
for (const screen of topology.screens) {
  Object.assign(screen, {publishedDiagram: oldSet.has(screen.id), aliases: searchAliases[screen.id] ?? ""});
  assert(machines.some(machine => machine.screens.includes(screen.id)), `未対応画面: ${screen.title}`);
}

const historic = {
  diagramCount: historical.length,
  stateCount: historical.reduce((sum, machine) => sum + machine.states.length, 0),
  transitionCount: historical.reduce((sum, machine) => sum + machine.transitions.length, 0),
};
const data = {
  publicCommit, historic, domains, kinds, triggers, machines, flows, entities, ...topology,
  workflows: workflows.map(({id, title, steps, guard, state, screens}) => ({
    id, title, steps, guard, machines: state.map(([machine]) => machine), screens,
  })),
};
const json = JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
let page = template;
for (const [marker, content] of [["<!--ATLAS_CSS-->", styles], ["<!--ATLAS_DATA-->", json], ["<!--ATLAS_JS-->", code]]) {
  assert.equal(page.split(marker).length, 2, marker);
  page = page.replace(marker, () => content);
}
await writeFile(new URL("../index.html", import.meta.url), page);
console.log(JSON.stringify({
  screens: topology.screens.length - 1,
  diagrams: machines.length,
  states: machines.reduce((sum, machine) => sum + machine.states.length, 0),
  transitions: machines.reduce((sum, machine) => sum + machine.transitions.length, 0),
  browserLinks: topology.links.length,
  bytes: Buffer.byteLength(page),
}));
