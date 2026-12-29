"use strict";

const id = name => document.getElementById(name);
const data = JSON.parse(id("atlas-data").textContent);
const map = id("map");
const minimap = id("minimap");
const inspectorContent = id("inspector-content");
const query = id("query");
const domain = id("domain");
const workflow = id("workflow");
const screens = new Map(data.screens.map(screen => [screen.id, screen]));
const machines = new Map(data.machines.map(machine => [machine.id, machine]));
const graphInk = "#ebf6f3";
const graphMuted = "#a8bfc3";
const canvasFont = '"Yu Gothic UI", Meiryo, system-ui, sans-serif';
const colors = {
  study: "#59d8bf", "knowledge-life": "#91acff", peripheral: "#f3c778", administration: "#f5a2b3",
  g0: "#59d8bf", g1: "#91acff", g2: "#f5a2b3", g3: "#f3c778", g4: "#c5aaff", core: "#bad0d1",
};
const kindColors = {
  stored: "#7bdac2", session: "#91acff", process: "#f3c778",
  derived: "#c5aaff", legacy: "#b3c3ca", external: "#f5a2b3",
};
const normalize = value => String(value ?? "").normalize("NFKC").toLocaleLowerCase("ja");
const site = "https://hiratako.github.io/PROLOAG/v1.0/";
const github = `https://github.com/Hiratako/PROLOAG/blob/${data.publicCommit}/`;
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g,
  token => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[token]);
const h = escapeHtml;
const n = value => value.toLocaleString("ja-JP");
const byScreen = new Map(data.screens.map(screen => [screen.id, []]));
const bounds = (x, y, w, height) => ({x, y, w, h: height});
const contains = (box, point) => point.x >= box.x && point.y >= box.y
  && point.x <= box.x + box.w && point.y <= box.y + box.h;
const size = {width: 0, height: 0};
const camera = {x: 0, y: 0, zoom: 1};
let mode = "state";
let selected = "";
let currentPanel = "details";
let matches = new Set();
let selectionOutline = "";
let scene;
let matchingText = [];
let minimapView;
let animation = 0;
let hover = "";
let drag;

for (const machine of machines.values()) {
  for (const screen of machine.screens) byScreen.get(screen).push(machine.id);
}
const searchText = {
  state: new Map([...machines].map(([key, machine]) => [key, normalize([
    key, machine.title, machine.summary, machine.owner, ...machine.states.flat(), ...machine.transitions.flat(),
    ...machine.screens.map(screen => `${screens.get(screen).title} ${screens.get(screen).aliases}`),
    ...machine.ops.map(operation => data.flows[operation]),
  ].join(" "))])),
  screen: new Map([...screens].map(([key, screen]) => [key, normalize([
    screen.title, screen.section, screen.note, screen.path, screen.aliases,
    ...byScreen.get(key).map(machine => machines.get(machine).title),
  ].join(" "))])),
};

function stateScene() {
  const cardW = 163;
  const cardH = 79;
  const gap = 10;
  const inset = 16;
  const columns = 5;
  const zoneW = columns * (cardW + gap) - gap + inset * 2;
  const zones = [];
  const tiles = [];
  const bottom = [
    ["study", "administration"],
    ["knowledge-life", "peripheral"],
  ].map((bank, bankIndex) => {
    const x = 20 + bankIndex * (zoneW + 20);
    let y = 20;
    for (const key of bank) {
      const items = data.machines.filter(machine => machine.domain === key);
      const rows = Math.ceil(items.length / columns);
      const zoneH = 47 + rows * (cardH + gap) - gap + inset;
      zones.push({...bounds(x, y, zoneW, zoneH), key, title: data.domains[key][0], count: items.length});
      for (const [index, machine] of items.entries()) {
        tiles.push({
          ...bounds(x + inset + (index % columns) * (cardW + gap), y + 47 + Math.floor(index / columns) * (cardH + gap), cardW, cardH),
          id: machine.id, group: key, title: machine.title, count: machine.transitions.length, item: machine,
        });
      }
      y += zoneH + 20;
    }
    return y;
  });
  return {tiles, zones, width: 2 * zoneW + 60, height: Math.max(...bottom)};
}

function screenScene() {
  const tiles = [];
  const zones = [];
  const cardW = 182;
  const cardH = 46;
  const gap = 8;
  const inset = 12;
  const width = 20 + data.groups.reduce((sum, _, index) => sum + (index === 0 ? 2 : 1) * (cardW + gap) + 16 * 2, 0);
  for (const [index, key] of ["home", "sidebar", "00"].entries()) {
    const y = 26;
    const x = width / 2 + (index - 1.5) * (cardW + 28) + 14;
    const screen = screens.get(key);
    tiles.push({...bounds(x, y, cardW, 65), id: key, title: screen.title, group: "core", item: screen});
  }
  let x = 20;
  const y = 151;
  for (const [index, group] of data.groups.entries()) {
    const key = `g${index}`;
    const cols = index === 0 ? 2 : 1;
    const rows = Math.ceil(group.screens.length / cols);
    const zoneW = cols * (cardW + gap) - gap + 2 * inset;
    const zoneH = 48 + rows * (cardH + gap) - gap + inset;
    zones.push({...bounds(x, y, zoneW, zoneH), key, title: group.title, count: group.screens.length});
    for (const [i, keyScreen] of group.screens.entries()) {
      const column = Math.floor(i / rows);
      const row = i % rows;
      const screen = screens.get(keyScreen);
      tiles.push({
        ...bounds(x + inset + column * (cardW + gap), y + 46 + row * (cardH + gap), cardW, cardH),
        id: keyScreen, group: key, title: screen.title, item: screen,
      });
    }
    x += zoneW + 16;
  }
  return {tiles, zones, width, height: Math.max(...zones.map(zone => zone.y + zone.h)) + 22};
}

const scenes = {state: stateScene(), screen: screenScene()};
const sceneMaps = Object.fromEntries(Object.entries(scenes).map(([key, value]) =>
  [key, new Map(value.tiles.map(tile => [tile.id, tile]))]));

function rgb(color, alpha) {
  const [r,g,b] = [1,3,5].map(offset => parseInt(color.slice(offset, offset + 2), 16));
  return `rgba(${r},${g},${b},${alpha})`;
}

function rect(ctx, box, radius, fill, stroke, lineWidth = 1) {
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.w, box.h, radius);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.lineWidth = lineWidth; ctx.strokeStyle = stroke; ctx.stroke(); }
}

function label(ctx, text, x, y, fontSize, color, maxWidth, weight = 550) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${fontSize}px ${canvasFont}`;
  ctx.textBaseline = "middle";
  if (maxWidth && ctx.measureText(text).width > maxWidth) {
    const letters = Array.from(text);
    while (letters.length && ctx.measureText(letters.join("") + "…").width > maxWidth) letters.pop();
    text = letters.join("") + "…";
  }
  ctx.fillText(text, x, y);
}

function line(ctx, color, points, width = 1, dashed = false) {
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dashed ? [5, 4] : []);
  ctx.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
  ctx.stroke();
  ctx.setLineDash([]);
}

function arrowhead(ctx, tip, angle, color, size = 5) {
  ctx.beginPath();
  ctx.fillStyle = color;
  ctx.moveTo(tip[0], tip[1]);
  ctx.lineTo(tip[0] - size * Math.cos(angle - .46), tip[1] - size * Math.sin(angle - .46));
  ctx.lineTo(tip[0] - size * Math.cos(angle + .46), tip[1] - size * Math.sin(angle + .46));
  ctx.fill();
}

function drawGraph(ctx, machine, box, detail = false) {
  const total = machine.states.length;
  const center = [box.x + box.w / 2, box.y + box.h / 2 + (detail ? 0 : 2)];
  const rx = box.w * (detail ? .31 : .35);
  const ry = box.h * (detail ? .33 : .31);
  const r = detail ? 5 : 2.8;
  const nodes = new Map(machine.states.map(([key], index) => {
    const angle = -Math.PI/2 + index * Math.PI * 2 / total;
    return [key, [center[0] + Math.cos(angle) * rx, center[1] + Math.sin(angle) * ry]];
  }));
  const directed = new Map();
  for (const [from, to] of machine.transitions) {
    const key = `${from}/${to}`;
    directed.set(key, (directed.get(key) ?? 0) + 1);
  }
  const previous = new Map();
  for (const [index, [from, to, , , , type]] of machine.transitions.entries()) {
    const [sx, sy] = nodes.get(from);
    const [tx, ty] = nodes.get(to);
    const key = `${from}/${to}`;
    const ordinal = previous.get(key) ?? 0;
    previous.set(key, ordinal + 1);
    const highlight = detail && selectionOutline === `edge-${index}`;
    const dim = detail && selectionOutline?.startsWith("edge-") && !highlight;
    const rejected = type === "blocked" || type === "recovery";
    const color = highlight ? "#ffffff" : rgb(rejected ? "#f3c778" : colors[machine.domain], dim ? .2 : rejected ? .67 : .65);
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = highlight ? 2.8 : detail ? 1.2 : .85;
    ctx.setLineDash(rejected ? (detail ? [3,3] : [1.6,1.6]) : []);
    if (from === to) {
      const angle = Math.atan2(sy - center[1], sx - center[0]);
      const length = r * 2.6 + ordinal * (detail ? 3.4 : 1.4);
      const outer = [sx + length * Math.cos(angle), sy + length * Math.sin(angle)];
      const perpendicular = [Math.sin(angle) * length, -Math.cos(angle) * length];
      const end = [sx + r * Math.cos(angle + 1), sy + r * Math.sin(angle + 1)];
      ctx.moveTo(sx + r * Math.cos(angle - 1), sy + r * Math.sin(angle - 1));
      ctx.bezierCurveTo(outer[0] + perpendicular[0], outer[1] + perpendicular[1],
        outer[0] - perpendicular[0], outer[1] - perpendicular[1], end[0], end[1]);
      ctx.stroke();
      if (detail) arrowhead(ctx, end, Math.atan2(end[1] - outer[1] + perpendicular[1], end[0] - outer[0] + perpendicular[0]), color, 4.6);
    } else {
      const distance = Math.hypot(tx - sx, ty - sy) || 1;
      const dx = (tx - sx) / distance;
      const dy = (ty - sy) / distance;
      const bothDirections = directed.has(`${to}/${from}`);
      const offset = (bothDirections ? r * 1.65 : 0) + ordinal * r * 1.35 - (directed.get(key) - 1) * r * .45;
      const mid = [(sx + tx) / 2 - dy * offset, (sy + ty) / 2 + dx * offset];
      const end = [tx - dx * (r + 1), ty - dy * (r + 1)];
      ctx.moveTo(sx + dx * r, sy + dy * r);
      ctx.quadraticCurveTo(mid[0], mid[1], end[0], end[1]);
      ctx.stroke();
      if (detail) arrowhead(ctx, end, Math.atan2(end[1] - mid[1], end[0] - mid[0]), color, 5.2);
    }
    ctx.setLineDash([]);
  }
  for (const [key, text, kind] of machine.states) {
    const [x, y] = nodes.get(key);
    const highlight = detail && selectionOutline === `state-${key}`;
    ctx.beginPath();
    ctx.arc(x, y, highlight ? r + 2 : r, 0, Math.PI * 2);
    ctx.fillStyle = highlight ? "#fff" : kindColors[kind] ?? graphInk;
    ctx.fill();
    if (detail) {
      const right = x >= center[0];
      const top = Math.abs(x - center[0]) < 18;
      ctx.textAlign = top ? "center" : right ? "left" : "right";
      const offsetX = top ? 0 : right ? r + 4 : -r - 4;
      const offsetY = top ? (y < center[1] ? -14 : 14) : 0;
      const available = top ? box.w - 8 : right ? box.x + box.w - x - offsetX : x - box.x + offsetX;
      label(ctx, text, x + offsetX, y + offsetY, 9.7, graphInk, Math.max(30, available), 650);
      ctx.textAlign = "left";
    }
  }
}

function fit(box = bounds(0, 0, scene.width, scene.height), pad = 19) {
  if (!size.width || !size.height) return;
  camera.zoom = Math.min((size.width - pad * 2) / box.w, (size.height - pad * 2) / box.h, 2.65);
  camera.x = (size.width - box.w * camera.zoom) / 2 - box.x * camera.zoom;
  camera.y = (size.height - box.h * camera.zoom) / 2 - box.y * camera.zoom;
  repaint();
}

function world(point) {
  return {x: (point.x - camera.x) / camera.zoom, y: (point.y - camera.y) / camera.zoom};
}

function zoomAround(factor, point = {x: size.width / 2, y: size.height / 2}) {
  const was = world(point);
  const minimum = Math.min(.17, (size.width - 38) / scene.width, (size.height - 38) / scene.height);
  camera.zoom = Math.min(4.4, Math.max(minimum, camera.zoom * factor));
  camera.x = point.x - was.x * camera.zoom;
  camera.y = point.y - was.y * camera.zoom;
  repaint();
}

function mainContext(canvas, width, height) {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
}

function drawGrid(ctx) {
  ctx.fillStyle = "#101c23";
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.fillStyle = "#32464d";
  const step = 21;
  for (let x = camera.x % step; x < size.width; x += step) {
    for (let y = camera.y % step; y < size.height; y += step) ctx.fillRect(x, y, 1, 1);
  }
}

function drawZones(ctx) {
  for (const zone of scene.zones) {
    const color = colors[zone.key];
    const visible = scene.tiles.some(tile => tile.group === zone.key && matches.has(tile.id));
    ctx.save();
    if (!visible) ctx.globalAlpha = .44;
    rect(ctx, zone, 13, rgb(color, .064), rgb(color, .34));
    ctx.fillStyle = color;
    ctx.fillRect(zone.x + 15, zone.y + 13, 3, 19);
    label(ctx, zone.title, zone.x + 25, zone.y + 22, zone.w > 220 ? 22 : 19, color, zone.w - 78, 720);
    ctx.textAlign = "right";
    label(ctx, `${zone.count} ${mode === "state" ? "図" : "画面"}`, zone.x + zone.w - 16, zone.y + 23, 13, graphMuted, 85);
    ctx.textAlign = "left";
    ctx.restore();
  }
}

function drawScreenConnections(ctx) {
  const screenMap = sceneMaps.screen;
  const center = box => [box.x + box.w / 2, box.y + box.h];
  const sidebar = screenMap.get("sidebar");
  const [startX,startY] = center(sidebar);
  for (const zone of scene.zones) {
    const endX = zone.x + zone.w / 2;
    const highlighted = selected === "sidebar" || screenMap.get(selected)?.group === zone.key;
    const color = rgb(colors[zone.key], highlighted ? .92 : .5);
    line(ctx, color, [[startX, startY], [startX, 120], [endX, 120], [endX, zone.y - 2]], highlighted ? 2 : 1.3);
    arrowhead(ctx, [endX, zone.y - 2], Math.PI / 2, color, 7);
  }
  for (const key of ["home", "00"]) {
    const end = screenMap.get(key);
    const forward = end.x > sidebar.x;
    const y = end.y + end.h / 2;
    const tip = forward ? end.x : end.x + end.w;
    const color = rgb(colors.core, selected === key ? .9 : .6);
    line(ctx,color,[[forward ? sidebar.x + sidebar.w : sidebar.x,y],[tip,y]],1.4);
    arrowhead(ctx,[tip,y],forward ? 0 : Math.PI,color,6);
  }
}

function drawShortcuts(ctx) {
  if (!selected || ["home", "sidebar", "00"].includes(selected)) return;
  const seen = new Set();
  for (const [from, to] of data.links) {
    if (from !== selected && to !== selected) continue;
    const key = `${from}/${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const first = sceneMaps.screen.get(from);
    const last = sceneMaps.screen.get(to);
    const firstCenter = first.x + first.w / 2;
    const lastCenter = last.x + last.w / 2;
    const height = (first.y + last.y) / 2 - 45;
    const sx = firstCenter <= lastCenter ? first.x + first.w : first.x;
    const tx = firstCenter <= lastCenter ? last.x : last.x + last.w;
    const sy = first.y + first.h / 2;
    const ty = last.y + last.h / 2;
    const color = from === selected ? "#f8d28a" : "#83dfd2";
    line(ctx, color, [[sx, sy], [sx + (tx > sx ? 14 : -14), height], [tx + (tx > sx ? -14 : 14), height], [tx, ty]], 1.8, true);
    arrowhead(ctx, [tx, ty], Math.atan2(ty - height, tx > sx ? 14 : -14), color, 7);
  }
}

function drawTile(ctx, tile) {
  const color = colors[tile.group];
  const chosen = tile.id === selected;
  const valid = matches.has(tile.id) || chosen;
  ctx.save();
  if (!valid) ctx.globalAlpha = .22;
  rect(ctx, tile, 8, chosen ? rgb(color, .21) : "#182930",
    rgb(color, chosen ? 1 : hover === tile.id ? .78 : .28), chosen ? 2.8 : 1);
  const left = tile.x + 8;
  if (mode === "state") {
    label(ctx, tile.title, left, tile.y + 13, 12, graphInk, tile.w - 16, 650);
    drawGraph(ctx, tile.item, bounds(tile.x + 7, tile.y + 23, tile.w - 14, tile.h - 35));
    label(ctx, `${tile.item.states.length} 状態 · ${tile.count} 遷移`, left, tile.y + tile.h - 9, 8.7, graphMuted);
    if (tile.item.current) {
      ctx.fillStyle = color;
      ctx.fillRect(tile.x + tile.w - 13, tile.y + tile.h - 13, 5, 5);
    }
  } else {
    const tag = ["home","sidebar","00"].includes(tile.id) ? "共通" : (tile.item.section || "画面");
    label(ctx, tag, left + 2, tile.y + tile.h / 2 - 10, 9.5, color, tile.w - 20);
    label(ctx, tile.title, left + 2, tile.y + tile.h / 2 + 8, 14.5, graphInk, tile.w - 20, 680);
  }
  ctx.restore();
}

function drawMinimap() {
  const width = minimap.clientWidth;
  const height = minimap.clientHeight;
  if (!width || !height) return;
  const ctx = mainContext(minimap, width, height);
  const scale = Math.min((width - 8) / scene.width, (height - 8) / scene.height);
  const left = (width - scene.width * scale) / 2;
  const top = (height - scene.height * scale) / 2;
  minimapView = {left, top, scale};
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.translate(left, top);
  ctx.scale(scale, scale);
  for (const zone of scene.zones) {
    ctx.fillStyle = rgb(colors[zone.key], .26);
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
  }
  for (const tile of scene.tiles) {
    ctx.fillStyle = rgb(colors[tile.group], tile.id === selected ? 1 : matches.has(tile.id) ? .7 : .22);
    ctx.fillRect(tile.x, tile.y, tile.w, tile.h);
  }
  const view = world({x: 0, y: 0});
  const visibleLeft = Math.max(0, view.x);
  const visibleTop = Math.max(0, view.y);
  const right = Math.min(scene.width, view.x + size.width / camera.zoom);
  const bottom = Math.min(scene.height, view.y + size.height / camera.zoom);
  ctx.strokeStyle = graphInk;
  ctx.lineWidth = 1 / scale;
  if (right > visibleLeft && bottom > visibleTop) {
    ctx.strokeRect(visibleLeft, visibleTop, right - visibleLeft, bottom - visibleTop);
  }
  ctx.restore();
}

function repaint() {
  if (animation) return;
  animation = requestAnimationFrame(() => {
    animation = 0;
    if (!size.width || !size.height) return;
    const ctx = mainContext(map, size.width, size.height);
    drawGrid(ctx);
    ctx.save();
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom, camera.zoom);
    drawZones(ctx);
    if (mode === "screen") drawScreenConnections(ctx);
    const topLeft = world({x: 0, y: 0});
    const bottomRight = world({x: size.width, y: size.height});
    for (const tile of scene.tiles) {
      if (tile.x + tile.w < topLeft.x || tile.y + tile.h < topLeft.y || tile.x > bottomRight.x || tile.y > bottomRight.y) continue;
      drawTile(ctx, tile);
    }
    if (mode === "screen") drawShortcuts(ctx);
    ctx.restore();
    id("zoom-level").textContent = `${Math.round(camera.zoom * 100)}%`;
    drawMinimap();
  });
}

function detailGraph() {
  const canvas = id("detail-graph");
  if (!canvas || !machines.has(selected)) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const ctx = mainContext(canvas, width, height);
  ctx.clearRect(0, 0, width, height);
  drawGraph(ctx, machines.get(selected), bounds(0, 0, width, height), true);
}

function elButton(key, labelText, targetMode = mode, secondLine = "") {
  const current = targetMode === mode && key === selected ? ' aria-current="true"' : "";
  return `<button type="button" class="text-action index-result" data-item="${h(key)}" data-item-mode="${h(targetMode)}"${current}>
    ${h(labelText)}${secondLine ? `<span class="subline">${h(secondLine)}</span>` : ""}</button>`;
}

function tagButton(key, labelText, targetMode) {
  return `<button type="button" data-item="${h(key)}" data-item-mode="${h(targetMode)}">${h(labelText)}</button>`;
}

function tagLink(url, text) {
  return `<a href="${h(url)}">${h(text)} <span aria-hidden="true">↗</span></a>`;
}

function sourceLink(reference, current) {
  const [path, lines] = reference.split(":");
  if (!current) return `<code>${h(reference)}</code>`;
  return tagLink(github + path.split("/").map(encodeURIComponent).join("/") + (lines ? `#L${lines}` : ""), reference);
}

function renderMachine(machine) {
  const titles = new Map(machine.states.map(([key, name]) => [key, name]));
  const stateRows = machine.states.map(([key, title, kind, description]) =>
    `<details class="state-row" data-outline="state-${h(key)}"><summary>${h(title)}
    <span class="state-kind">${h(data.kinds[kind][0])}</span></summary><p>${h(description)}</p></details>`).join("");
  const edges = machine.transitions.map(([from,to,event,guard,result,type,reference,operation], index) =>
    `<details class="edge-row" data-outline="edge-${index}"><summary><span class="edge-title">${h(event)}</span>
    <span class="edge-trigger ${h(type)}">${h(data.triggers[type])}</span></summary>
    <div><p class="edge-route">${h(titles.get(from))} → ${h(titles.get(to))}</p>
    <dl class="edge-data"><dt>条件</dt><dd>${h(guard)}</dd><dt>結果</dt><dd>${h(result)}</dd></dl>
    <p class="edge-source">${sourceLink(reference, machine.current)}</p>
    ${operation ? `<div class="inline-links">${tagLink(site + `PROLOAG-DFD/flows/${operation}.html`, data.flows[operation])}</div>` : ""}</div></details>`).join("");
  return `
    <p class="scope">${h(data.domains[machine.domain][0])} · ${machine.current ? "公開版の追加図" : "v1.0設計図"}</p>
    <h2>${h(machine.title)}</h2>
    <p class="summary">${h(machine.summary)}</p>
    <canvas class="detail-graph" id="detail-graph" role="img" aria-label="${h(machine.title)}の状態遷移図。全遷移の内容は直下の一覧にあります。"></canvas>
    <p class="minor">${h(machine.owner)}</p>
    <h3>画面</h3><div class="tags">${machine.screens.map(key => tagButton(key, screens.get(key).title, "screen")).join("")}</div>
    <h3>状態 ${n(machine.states.length)}</h3>${stateRows}
    <h3>遷移 ${n(machine.transitions.length)}</h3>${edges}
    ${machine.ops.length ? `<h3>データフロー</h3><div class="tags">${machine.ops.map(key => tagLink(site + `PROLOAG-DFD/flows/${key}.html`, data.flows[key])).join("")}</div>` : ""}
    ${machine.er.length ? `<h3>関連データ</h3><div class="tags">${machine.er.map(key => tagLink(site + `PROLOAG-ER/dictionary.html#e-${key}`, data.entities[key])).join("")}</div>` : ""}
    <div class="inline-links">${machine.current ? sourceLink(machine.refs[0], true) : tagLink(site + `PROLOAG-State/machines/${machine.id}.html`, "元の状態遷移図")}</div>`;
}

function linkRows(screen, direction) {
  const outbound = direction === "out";
  const rows = data.links.filter(([from,to]) => (outbound ? from : to) === screen.id);
  return rows.map(([from,to,kind,title]) => {
    const next = outbound ? to : from;
    return elButton(next, screens.get(next).title, "screen", [kind,title].filter(Boolean).join(" · "));
  }).join("");
}

function hubDestinations(key) {
  const sections = data.groups.map(group => ({
    title: group.title,
    ids: key === "home" ? group.screens.filter(id => data.cards.includes(id)) : group.screens,
  }));
  if (key !== "home") sections.unshift({title: "共通", ids: key === "00" ? ["home"] : ["home", "00"]});
  const title = key === "00" ? "ペインに表示できる画面" : key === "home" ? "機能ガイドから開く" : "サイドバーから開く";
  return `<h3>${title}</h3>${sections.filter(section => section.ids.length).map(section =>
    `<details class="index-group"><summary>${h(section.title)} · ${n(section.ids.length)}</summary>
    <div class="details-list">${section.ids.map(id => elButton(id, screens.get(id).title, "screen")).join("")}</div></details>`).join("")}`;
}

function renderScreen(screen) {
  const tile = sceneMaps.screen.get(screen.id);
  const name = tile.group === "core" ? "共通" : scene.zones.find(zone => zone.key === tile.group).title;
  const outgoing = linkRows(screen, "out");
  const incoming = linkRows(screen, "in");
  let access = "共通サイドバー";
  if (screen.id === "sidebar") access = "各画面の左側";
  else if (screen.id === "home") access = "アプリ起動時・共通サイドバー";
  else if (screen.id === "00") access = "ポータル・共通サイドバー";
  else if (data.cards.includes(screen.id)) access += "・ポータルの機能ガイド";
  return `
    <p class="scope">${h(name)}${screen.section ? " · " + h(screen.section) : ""}</p>
    <h2>${h(screen.title)}</h2><p class="summary">${h(screen.note)}</p>
    <h3>開き方</h3><p class="summary">${h(access)}</p>
    ${tile.group === "core" ? hubDestinations(screen.id) : ""}
    ${outgoing ? '<h3>この画面から開く</h3><div class="details-list">' + outgoing + '</div>' : ""}
    ${incoming ? '<h3>この画面へのリンク</h3><div class="details-list">' + incoming + '</div>' : ""}
    <h3>関連する状態図 ${n(byScreen.get(screen.id).length)}</h3>
    <div class="details-list">${byScreen.get(screen.id).map(key => elButton(key, machines.get(key).title, "state",
      `${machines.get(key).states.length} 状態 · ${machines.get(key).transitions.length} 遷移`)).join("")}</div>
    <div class="inline-links">
      ${screen.publishedDiagram ? tagLink(site + `PROLOAG-State/screens.html#screen-${screen.id}`, "既存の画面対応") : ""}
      ${tagLink(github + screen.path.split("/").map(encodeURIComponent).join("/"), "公開ソース")}
    </div>`;
}

function renderIndex() {
  const grouped = new Map();
  for (const tile of scene.tiles) {
    if (!matches.has(tile.id)) continue;
    if (!grouped.has(tile.group)) grouped.set(tile.group, []);
    grouped.get(tile.group).push(tile);
  }
  return `<p class="scope">${n(matches.size)}件</p><h2>${mode === "state" ? "状態図の索引" : "画面の索引"}</h2>` +
    (grouped.size ? [...grouped].map(([group, tiles]) => `<details class="index-group" open>
      <summary>${h(scene.zones.find(zone => zone.key === group)?.title ?? "入口・共通")} · ${n(tiles.length)}</summary>
      <div class="details-list">${tiles.map(tile => elButton(tile.id, tile.title, mode, mode === "state"
        ? `${tile.item.states.length} 状態 · ${tile.count} 遷移`
        : tile.item.section)).join("")}</div></details>`).join("")
      : "<p>該当する項目はありません。検索語や絞り込みを変えてください。</p>");
}

function renderIntro() {
  const flow = data.workflows.find(item => item.id === workflow.value);
  if (flow) {
    return `<h2>${h(flow.title)}</h2><ol class="flow-steps">${flow.steps.map(step => `<li>${h(step)}</li>`).join("")}</ol>
      <p class="summary">${h(flow.guard)}</p><h3>表示中の項目</h3><div class="details-list">${scene.tiles
        .filter(tile => matches.has(tile.id)).map(tile => elButton(tile.id, tile.title, mode)).join("")}</div>`;
  }
  if (mode === "screen") {
    return `<h2>画面の移動</h2><p class="summary">共通サイドバーから各グループの画面を開けます。画面を選ぶと、そこへの入口と本文の移動先を確認できます。</p>
      <h3>入口</h3><div class="details-list">${["home", "sidebar", "00"].map(key =>
        elButton(key, screens.get(key).title, "screen")).join("")}</div>
      <button class="small-action" type="button" data-open-index>全画面の索引を開く</button>`;
  }
  return `<h2>操作の流れ</h2><p class="summary">図を選ぶと、各状態と遷移の条件・結果を確認できます。</p>
    <h3>よく使う流れから見る</h3><div class="details-list">${data.workflows.map(flow =>
      `<button class="text-action" type="button" data-workflow="${h(flow.id)}">${h(flow.title)}</button>`).join("")}</div>
    <button class="small-action" type="button" data-open-index>すべての状態図を探す</button>`;
}

function renderInspector() {
  id("details-tab").setAttribute("aria-pressed", String(currentPanel === "details"));
  id("index-tab").setAttribute("aria-pressed", String(currentPanel === "index"));
  id("close-detail").hidden = !selected;
  inspectorContent.innerHTML = currentPanel === "index" ? renderIndex()
    : selected ? (mode === "state" ? renderMachine(machines.get(selected)) : renderScreen(screens.get(selected)))
      : renderIntro();
  inspectorContent.scrollTop = 0;
  detailGraph();
}

function updateMatches() {
  const flow = data.workflows.find(item => item.id === workflow.value);
  matchingText = normalize(query.value).trim().split(/\s+/).filter(Boolean);
  matches = new Set(scene.tiles.filter(tile => {
    if (domain.value && tile.group !== domain.value) return false;
    if (flow && !flow[mode === "state" ? "machines" : "screens"].includes(tile.id)) return false;
    return matchingText.every(word => searchText[mode].get(tile.id).includes(word));
  }).map(tile => tile.id));
  id("map-status").textContent = `${n(matches.size)} / ${n(scene.tiles.length)} ${mode === "state" ? "図" : "項目"}`;
  repaint();
}

function modeOptions() {
  domain.innerHTML = '<option value="">すべて</option>' + scene.zones.map(zone =>
    `<option value="${h(zone.key)}">${h(zone.title)}</option>`).join("");
  id("map-key").innerHTML = mode === "state" ? scene.zones.map(zone =>
    `<span class="key-item"><i class="key-mark" style="--key-color:${colors[zone.key]}"></i>${h(zone.title)}</span>`).join("")
    : [
      ["line", "#369085", "サイドバーから開く"], ["dash", "#ab7825", "選択した画面のリンク"],
    ].map(([shape, color, title]) => `<span class="key-item"><i class="key-mark ${shape}" style="--key-color:${color}"></i>${title}</span>`).join("");
}

function persistSelection() {
  const hash = selected ? `#${mode}/${encodeURIComponent(selected)}` : (mode === "screen" ? "#screen" : "");
  if (location.hash !== hash) history.replaceState(null, "", hash || "#");
}

function setMode(nextMode, focus = true) {
  mode = nextMode;
  scene = scenes[mode];
  selected = "";
  selectionOutline = "";
  currentPanel = query.value ? "index" : "details";
  for (const button of document.querySelectorAll("[data-mode]")) {
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  }
  modeOptions();
  updateMatches();
  renderInspector();
  if (focus) fit();
}

function fitSelection() {
  const tile = sceneMaps[mode].get(selected);
  if (!tile || tile.group === "core") {
    fit();
    return;
  }
  const area = mode === "state"
    ? bounds(tile.x - tile.w * .54, tile.y - tile.h * .57, tile.w * 2.08, tile.h * 2.14)
    : scene.zones.find(zone => zone.key === tile.group);
  fit(area, 18);
}

function selectItem(key, nextMode, showPlate = true) {
  if (!sceneMaps[nextMode]?.has(key)) return;
  if (mode !== nextMode) setMode(nextMode, false);
  if (!matches.has(key)) {
    query.value = "";
    domain.value = "";
    workflow.value = "";
    updateMatches();
  }
  selected = key;
  currentPanel = "details";
  selectionOutline = "";
  renderInspector();
  persistSelection();
  if (showPlate) fitSelection();
  repaint();
}

function readHash(initial = false) {
  const [requested, key] = location.hash.slice(1).split("/");
  if (requested && requested !== "screen" && requested !== "state" && !initial) return;
  const nextMode = requested === "screen" ? "screen" : "state";
  setMode(nextMode);
  if (!key) return;
  let decoded;
  try {
    decoded = decodeURIComponent(key);
  } catch {
    return;
  }
  selectItem(decoded, nextMode);
}

function applySearch() {
  updateMatches();
  currentPanel = query.value.trim() || domain.value ? "index" : "details";
  selected = "";
  selectionOutline = "";
  persistSelection();
  renderInspector();
}

function eventPoint(event) {
  const box = map.getBoundingClientRect();
  return {x: event.clientX - box.left, y: event.clientY - box.top};
}

function tileAt(point) {
  const here = world(point);
  return scene.tiles.find(tile => matches.has(tile.id) && contains(tile, here));
}

const pointers = new Map();
function distanceBetween(previous) {
  const [a, b] = [...pointers.values()];
  return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : previous;
}

map.addEventListener("wheel", event => {
  event.preventDefault();
  zoomAround(Math.exp(-Math.max(-100, Math.min(100, event.deltaY)) * .004), eventPoint(event));
}, {passive: false});

map.addEventListener("pointerdown", event => {
  if (event.button !== 0) return;
  const point = eventPoint(event);
  map.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, point);
  if (!drag) drag = {...point, moved: false, id: event.pointerId, cameraX: camera.x, cameraY: camera.y};
  if (pointers.size === 2) {
    drag.moved = true;
    drag.pinch = distanceBetween(0);
  }
});

map.addEventListener("pointermove", event => {
  const point = eventPoint(event);
  if (pointers.has(event.pointerId) && drag) {
    pointers.set(event.pointerId, point);
    if (pointers.size === 2) {
      const next = distanceBetween(drag.pinch);
      if (drag.pinch > 0) {
        const [a, b] = [...pointers.values()];
        zoomAround(next / drag.pinch, {x: (a.x + b.x)/2, y: (a.y + b.y)/2});
      }
      drag.pinch = next;
      return;
    }
    if (drag.id !== event.pointerId) return;
    const dx = point.x - drag.x;
    const dy = point.y - drag.y;
    if (drag.moved || Math.hypot(dx, dy) > 4) {
      drag.moved = true;
      camera.x = drag.cameraX + dx;
      camera.y = drag.cameraY + dy;
      map.dataset.dragging = "true";
      repaint();
    }
    return;
  }
  const next = tileAt(point)?.id ?? "";
  if (hover !== next) {
    hover = next;
    map.dataset.hover = String(Boolean(next));
    repaint();
  }
});

function endPointer(event, cancelled) {
  if (!pointers.has(event.pointerId)) return;
  pointers.delete(event.pointerId);
  if (pointers.size && drag?.pinch) {
    const [[otherId, point]] = [...pointers];
    drag = {...point, moved: true, id: otherId, cameraX: camera.x, cameraY: camera.y};
    return;
  }
  if (!cancelled && drag && !drag.moved) {
    const tile = tileAt(eventPoint(event));
    if (tile) selectItem(tile.id, mode, false);
  }
  drag = null;
  map.dataset.dragging = "false";
}
map.addEventListener("pointerup", event => endPointer(event, false));
map.addEventListener("pointercancel", event => endPointer(event, true));
map.addEventListener("dblclick", event => {
  const tile = tileAt(eventPoint(event));
  if (tile) selectItem(tile.id, mode);
});
map.addEventListener("pointerleave", () => { hover = ""; map.dataset.hover = "false"; repaint(); });
map.addEventListener("keydown", event => {
  const shift = {ArrowUp:[0,55], ArrowDown:[0,-55], ArrowLeft:[55,0], ArrowRight:[-55,0]}[event.key];
  if (shift) {
    camera.x += shift[0]; camera.y += shift[1]; repaint();
  } else if (event.key === "+" || event.key === "=") zoomAround(1.22);
  else if (event.key === "-") zoomAround(1 / 1.22);
  else if (event.key === "0") fit();
  else return;
  event.preventDefault();
});
minimap.addEventListener("click", event => {
  if (!minimapView) return;
  const rect = minimap.getBoundingClientRect();
  const x = (event.clientX - rect.left - minimapView.left) / minimapView.scale;
  const y = (event.clientY - rect.top - minimapView.top) / minimapView.scale;
  camera.x = size.width / 2 - camera.zoom * x;
  camera.y = size.height / 2 - camera.zoom * y;
  repaint();
});

for (const button of document.querySelectorAll("[data-mode]")) {
  button.addEventListener("click", () => {
    if (mode !== button.dataset.mode) setMode(button.dataset.mode);
    persistSelection();
  });
}
query.addEventListener("input", applySearch);
id("search-form").addEventListener("submit", event => {
  event.preventDefault();
  const first = matches.values().next().value;
  if (first !== undefined) selectItem(first, mode);
});
domain.addEventListener("change", () => {
  applySearch();
  const area = scene.zones.find(zone => zone.key === domain.value);
  if (area) fit(area);
  else fit();
});
workflow.addEventListener("change", () => {
  domain.value = "";
  query.value = "";
  applySearch();
  fit();
});
id("zoom-in").addEventListener("click", () => zoomAround(1.25));
id("zoom-out").addEventListener("click", () => zoomAround(1/1.25));
id("fit").addEventListener("click", () => fit());
id("details-tab").addEventListener("click", () => { currentPanel = "details"; renderInspector(); });
id("index-tab").addEventListener("click", () => { currentPanel = "index"; renderInspector(); });
id("close-detail").addEventListener("click", applySearch);
id("inspect-on-mobile").addEventListener("click", () => id("inspector").focus());
inspectorContent.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.item) selectItem(button.dataset.item, button.dataset.itemMode);
  else if (button.dataset.workflow) {
    workflow.value = button.dataset.workflow;
    workflow.dispatchEvent(new Event("change"));
  } else if (button.hasAttribute("data-open-index")) {
    currentPanel = "index";
    renderInspector();
  }
});
inspectorContent.addEventListener("toggle", event => {
  if (!event.target.dataset.outline) return;
  selectionOutline = event.target.open ? event.target.dataset.outline
    : selectionOutline === event.target.dataset.outline ? "" : selectionOutline;
  detailGraph();
}, true);

id("count-screens").textContent = n(data.screens.length - 1);
id("count-machines").textContent = n(machines.size);
id("count-states").textContent = n(data.machines.reduce((sum, machine) => sum + machine.states.length, 0));
id("count-transitions").textContent = n(data.machines.reduce((sum, machine) => sum + machine.transitions.length, 0));
id("provenance").textContent = `v1.0設計図の全${n(data.historic.diagramCount)}図を収録。追加図と画面遷移は公開ソース ${data.publicCommit.slice(0, 7)} を参照。`;
id("public-source").href = `https://github.com/Hiratako/PROLOAG/tree/${data.publicCommit}`;
workflow.innerHTML = '<option value="">すべて</option>' + data.workflows.map(flow =>
  `<option value="${h(flow.id)}">${h(flow.title)}</option>`).join("");
window.addEventListener("hashchange", () => readHash());
readHash(true);
new ResizeObserver(() => {
  const width = map.clientWidth;
  const height = map.clientHeight;
  if (!width || !height) return;
  const first = !size.width;
  const center = world({x: size.width / 2, y: size.height / 2});
  size.width = width;
  size.height = height;
  if (first) fitSelection();
  else {
    camera.x = width / 2 - center.x * camera.zoom;
    camera.y = height / 2 - center.y * camera.zoom;
    repaint();
  }
  detailGraph();
}).observe(map);
