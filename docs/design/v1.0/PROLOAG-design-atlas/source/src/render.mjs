import { routesFor } from "../overview/src/overview-routes.mjs";

export const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const esc = escapeHtml;
const pathString = points => points.map(([x, y], index) =>
  (index ? "L " : "M ") + Number(x.toFixed(2)) + " " + Number(y.toFixed(2))).join(" ");
const cls = (value = "") => value.replace(/[^a-z0-9-]/g, "");
const length = value => Array.from(value || "").reduce((n, char) => n + (char.charCodeAt(0) < 127 ? .54 : 1), 0);

function txt(text, x, y, type, width = 0, anchor = "start", font = 16) {
  const fit = width && length(text) * font > width ? ' textLength="' + width + '" lengthAdjust="spacingAndGlyphs"' : "";
  return '<text x="' + x + '" y="' + y + '" class="' + type + '" text-anchor="' + anchor + '"' + fit + '>' + esc(text) + "</text>";
}

function shapeLabels(node, center = false) {
  const { x, y, w, h, lines = [], kind } = node;
  const code = node.screen && lines[0] && /^\d+$/.test(lines[0]) ? lines[0] : "";
  const top = code ? (h >= 80 ? y + 39 : y + h / 2 + 7) : y + (node.kicker ? 47 : h < 70 ? h / 2 + 7 : 33);
  const labelX = center ? x + w / 2 : x + (code ? 51 : 15);
  const width = w - (code ? 64 : kind === "component" ? 48 : 28);
  const heading = txt(node.title, labelX, top, "figure-title", width, center ? "middle" : "start", 19);
  const badge = code ? '<rect x="' + (x + 13) + '" y="' + (top - 17) + '" width="28" height="22" rx="5" class="figure-badge"/>' +
    txt(code, x + 27, top - 1, "figure-badge-label", 0, "middle", 12) : "";
  const kicker = node.kicker ? txt(node.kicker, x + 15, y + 24, "figure-kicker", w - 28, "start", 12) : "";
  return kicker + badge + heading + (code ? lines.slice(1) : lines).map((line, index) =>
    txt(line, center ? labelX : x + 15, top + 26 + index * 20, "figure-line", w - (center ? 47 : 29), center ? "middle" : "start", 15)).join("") +
    (node.path ? txt(node.path, x + 15, y + h - 13, "figure-path", w - 28, "start", 12) : "");
}

function graphicalNode(node) {
  const { x, y, w, h, kind } = node;
  const r = (extra = "") => "<rect x=\"" + x + "\" y=\"" + y + "\" width=\"" + w + "\" height=\"" + h + "\" " + extra + "/>";
  const mid = x + w / 2;
  switch (kind) {
    case "actor": {
      const p = y + 13;
      return '<circle cx="' + mid + '" cy="' + p + '" r="9" class="figure-outline"/><path class="figure-outline" d="M ' + mid +
        ' ' + (p + 9) + " v22 m -17 -13 h34 m -17 13 l -14 17 m14 -17 l14 17" + '"/>' +
        txt(node.title, mid, y + 84, "figure-title", w - 4, "middle", 18) +
        (node.lines.length && h >= 100 ? txt(node.lines[0], mid, y + 106, "figure-line", w - 2, "middle", 14) : "");
    }
    case "initial":
    case "final": {
      const center = ' cx="' + mid + '" cy="' + (y + h / 2) + '" ';
      return (kind === "final" ? "<circle" + center + 'r="13" class="figure-outline"/>' : "") +
        "<circle" + center + 'r="' + (kind === "final" ? 8 : 12) + '" class="figure-dot"/>';
    }
    case "decision":
      return '<path d="' + pathString([[mid, y], [x + w, y + h / 2], [mid, y + h], [x, y + h / 2]]) +
        ' Z" class="figure-shape"/>' + txt(node.title, mid, y + h / 2 + 6, "figure-title", w * .66, "middle", 18);
    case "usecase":
      return '<ellipse cx="' + mid + '" cy="' + (y + h / 2) + '" rx="' + w / 2 + '" ry="' + h / 2 + '" class="figure-shape"/>' +
        shapeLabels(node, true);
    case "package":
      return '<path d="M ' + x + ' ' + (y + 16) + ' v-16 h' + Math.round(w * .41) + ' v16 h' + Math.round(w * .59) +
        ' v' + (h - 16) + ' h-' + w + ' Z" class="figure-shape"/>' +
        shapeLabels({ ...node, y: y + 12, h: h - 12 });
    case "dfd-store":
      return r('class="figure-area"') + '<path d="M ' + (x + w) + ' ' + y + ' H ' + x + ' V ' + (y + h) + ' H ' +
        (x + w) + '" class="figure-outline"/>' + shapeLabels(node);
    case "component":
      return r('rx="9" class="figure-shape"') + '<path d="M ' + (x + w - 30) + ' ' + (y + 14) +
        ' h16 v21 h-16 z m-4 4 h7 v4 h-7 z m0 8 h7 v4 h-7 z" class="figure-component-icon"/>' + shapeLabels(node);
    case "class":
    case "object": {
      const top = y + (node.kicker ? 58 : 48);
      const operations = top + 18 + node.lines.length * 21;
      const rule = yPos => '<path d="M ' + x + ' ' + yPos + ' h' + w + '" class="figure-rule"/>';
      return r('class="figure-shape"') +
        (node.kicker ? txt(node.kicker, mid, y + 20, "figure-kicker", w - 30, "middle", 12) : "") +
        txt(node.title, mid, top - 12, kind === "object" ? "figure-title figure-underlined" : "figure-title", w - 30, "middle", 19) +
        rule(top) + node.lines.map((line, i) => txt(line, x + 15, top + 24 + i * 21, "figure-path", w - 30, "start", 15)).join("") +
        (node.methods ? rule(operations) + node.methods.map((line, i) =>
          txt(line, x + 15, operations + 23 + i * 22, "figure-path", w - 30, "start", 15)).join("") : "");
    }
    case "artifact":
      return '<path d="M ' + x + ' ' + y + ' h' + (w - 18) + ' l18 18 v' + (h - 18) + ' h-' + w +
        ' Z M ' + (x + w - 18) + ' ' + y + ' v18 h18" class="figure-shape"/>' + shapeLabels(node);
    case "entity": {
      const yRule = y + 48;
      return r('rx="6" class="figure-shape"') + '<rect x="' + (x + 1) + '" y="' + (y + 1) + '" width="' + (w - 2) +
        '" height="47" rx="5" class="figure-area"/>' + '<path d="M ' + x + ' ' + yRule + ' h' + w + '" class="figure-rule"/>' +
        txt(node.title, x + 14, y + 30, "figure-title", w - 26, "start", 19) +
        node.lines.map((line, i) => txt(line, x + 14, y + 74 + i * 21, "figure-line", w - 28, "start", 15)).join("") +
        txt(node.path, x + 14, y + h - 13, "figure-path", w - 25, "start", 13);
    }
    default:
      return r('rx="' + (kind === "state" || kind === "action" ? 15 : kind === "device" ? 3 : 8) + '" class="figure-shape"') +
        shapeLabels(node);
  }
}

function group(item, type, children, keyboard = true) {
  return '<g class="figure-item ' + cls(type) + ' kind-' + cls(item.kind) + '" data-entry="' + esc(item.id) + '" data-features="' +
    esc((item.features || []).join(" ")) + '" role="button" tabindex="' + (keyboard ? "0" : "-1") + '" aria-label="' +
    esc(item.title || item.label || "接続") + '" aria-pressed="false">' + children + "</g>";
}

function region(r) {
  return '<g class="figure-region ' + cls(r.kind) + '" aria-hidden="true"><rect x="' + r.x + '" y="' + r.y + '" width="' + r.w +
    '" height="' + r.h + '" rx="16"/>' + txt(r.title, r.x + 17, r.y + 27, "figure-region-label", r.w - 30, "start", 16) + "</g>";
}

function markers(prefix) {
  const arrow = (name, shape) => '<marker id="' + prefix + '-' + name + '" markerWidth="14" markerHeight="12" refX="12" refY="6" viewBox="0 0 14 12" markerUnits="userSpaceOnUse" orient="auto">' + shape + "</marker>";
  const foot = (name, shape) => '<marker id="' + prefix + '-' + name + '" markerWidth="31" markerHeight="20" refX="28" refY="10" viewBox="0 0 31 20" markerUnits="userSpaceOnUse" orient="auto-start-reverse">' +
    '<g fill="#fff" stroke="#316951" stroke-width="1.9">' + shape + "</g></marker>";
  const one = '<path d="M 23 3 v14"/>';
  const required = '<path d="M 12 3 v14"/>';
  const optional = '<circle cx="10" cy="10" r="3.4"/>';
  const many = '<path fill="none" d="M 28 2 L 18 10 L 28 18"/>';
  return '<defs>' +
    arrow("arrow", '<path d="M0 0 L13 6 L0 12 L3 6 Z" fill="#33648e"/>') +
    arrow("open", '<path d="M2 1 L12 6 L2 11" fill="none" stroke="#62778c" stroke-width="1.6"/>') +
    arrow("manual", '<path d="M0 0 L13 6 L0 12 L3 6 Z" fill="#a45533"/>') +
    foot("one", one + required) + foot("optional", one + optional) +
    foot("many", many + required) + foot("any", many + optional) + '</defs>';
}
const cardinality = { "1": "one", "0..1": "optional", "1+": "many", "0+": "any" };
function edgeMarkers(edge, prefix) {
  const a = (type, position = "end") => ' marker-' + position + '="url(#' + prefix + '-' + type + ')"';
  if (edge.kind === "rel") return a(cardinality[edge.fromCard], "start") + a(cardinality[edge.toCard]);
  if (edge.kind === "association") return "";
  if (edge.kind === "manual") return a("manual");
  if (edge.kind === "dependency" || edge.kind === "return" || edge.kind === "join") return a("open");
  return a("arrow");
}

function label(edge, { x, y, w, h, point }) {
  let leader = "";
  if (point) {
    const near = [Math.max(x,Math.min(x+w,point[0])),Math.max(y,Math.min(y+h,point[1]))];
    if (Math.hypot(point[0]-near[0],point[1]-near[1]) > 5) {
      leader = '<path class="figure-label-leader" d="' + pathString([point,near]) + '"/>';
    }
  }
  return '<g class="figure-label kind-' + cls(edge.kind) + '" data-hit="' + esc(edge.id) + '" data-features="' +
    esc((edge.features || []).join(" ")) + '" aria-hidden="true">' + leader + '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h +
    '" rx="5"/>' + txt(edge.label, x + w / 2, y + h / 2 + 5, "figure-edge-text", w - 9, "middle", 14) + "</g>";
}

function edgeGroup(edge, prefix, path) {
  return group(edge, "diagram-edge", '<path class="figure-link" d="' + path + '"' + edgeMarkers(edge, prefix) + '/>' +
    '<path class="figure-hit" d="' + path + '"/>', false);
}

function portsFor(from, to) {
  if (from.x + from.w + 37 <= to.x) return "RL";
  if (to.x + to.w + 37 <= from.x) return "LR";
  return from.y < to.y ? "BT" : "TB";
}

function port(node, side, position) {
  const x = node.x + node.w * position;
  const y = node.y + node.h * position;
  return { L: [node.x, y], R: [node.x + node.w, y], T: [x, node.y], B: [x, node.y + node.h] }[side];
}

function boxForLabel(text, x, y) {
  const w = Math.ceil(length(text) * 14 + 16);
  return { x: x - w / 2, y: y - 11, w, h: 22 };
}

function explicitPath(edge, byId) {
  const start = port(byId.get(edge.from), edge.ports[0], edge.slots?.[0] ?? .5);
  const end = port(byId.get(edge.to), edge.ports[1], edge.slots?.[1] ?? .5);
  const d = pathString([start, ...(edge.via || []), end]);
  const [x, y] = edge.labelAt || [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2 - 14];
  return { d, annotation: boxForLabel(edge.label, x, y) };
}

function routeSegments(d) {
  const numbers = d.match(/-?\d+(?:\.\d+)?/g).map(Number);
  const points = Array.from({ length:numbers.length / 2 }, (_, index) => numbers.slice(index * 2, index * 2 + 2));
  return points.slice(1).map((end, i) => ({ start:points[i], end }));
}
function overlaps(a, b, margin) {
  return a.x < b.x + b.w + margin && b.x < a.x + a.w + margin &&
    a.y < b.y + b.h + margin && b.y < a.y + a.h + margin;
}
function crosses(rect, segment) {
  const { start, end } = segment;
  const x0 = Math.min(start[0],end[0]);
  const x1 = Math.max(start[0],end[0]);
  const y0 = Math.min(start[1],end[1]);
  const y1 = Math.max(start[1],end[1]);
  return x0 < rect.x + rect.w + 2 && x1 > rect.x - 2 && y0 < rect.y + rect.h + 2 && y1 > rect.y - 2;
}
function graphCaptions(scene, edges, paths) {
  const anchors = {};
  const obstacles = [
    ...scene.nodes,
    ...(scene.regions || []).map(r => ({ x:r.x + 13, y:r.y + 8, w:length(r.title) * 16 + 8, h:23 }))
  ];
  const segments = new Map(edges.map(e => [e.id, routeSegments(paths[e.id].d)]));
  const wideFirst = edges.filter(edge => edge.label).sort((a,b) => length(b.label) - length(a.label));
  function free(box) {
    return box.x >= 8 && box.x + box.w <= scene.W - 8 && box.y >= 8 && box.y + box.h <= scene.H - 8 &&
      !obstacles.some(obstacle => overlaps(obstacle,box,4));
  }
  for (const edge of wideFirst) {
    if (scene.routing === "exact") {
      anchors[edge.id] = paths[edge.id].annotation;
      continue;
    }
    const relevant = segments.get(edge.id);
    const others = [...segments].filter(([id]) => id !== edge.id).flatMap(([, parts]) => parts);
    const base = boxForLabel(edge.label,0,0);
    let best;
    for (const factor of [1,.86,.74]) {
      const w = base.w * factor;
      for (const { start, end } of relevant) {
        const dx = end[0] - start[0];
        const dy = end[1] - start[1];
        if (Math.hypot(dx,dy) < 12) continue;
        const horizontal = Math.abs(dx) >= Math.abs(dy);
        const offsets = horizontal
          ? [[0,-12],[0,12],[0,0],[w*.21,-14],[-w*.21,-14],[0,-30],[0,30],[0,-51],[0,51]]
          : [[w/2+7,-1],[-w/2-7,-1],[0,0],[w/2+16,10],[-w/2-16,10],[w/2+29,0],[-w/2-29,0]];
        for (const fraction of [.5,.33,.67,.19,.81]) {
          const point = [start[0] + dx * fraction,start[1] + dy * fraction];
          for (const [ox,oy] of offsets) {
            const box = { x:point[0]+ox-w/2,y:point[1]+oy-base.h/2,w,h:base.h,point };
            if (!free(box)) continue;
            const crossings = others.filter(wire => crosses(box,wire)).length;
            const gap = Math.max(0,Math.abs(ox)-w/2) + Math.max(0,Math.abs(oy)-base.h/2);
            const score = gap * .8 + Math.abs(fraction - .5) * 9 + (horizontal ? 0 : 3) +
              (ox === 0 && oy === 0 ? 5 : 0) + crossings * 24;
            if (!best || score < best.score) best = { ...box,score };
          }
        }
      }
      if (best) break;
    }
    if (!best) {
      for (const [x,y] of relevant.map(({start,end}) => [(start[0]+end[0])/2,(start[1]+end[1])/2])) {
        for (let step = 28; step <= 168; step += 28) {
          for (const [dx,dy] of [[0,-step],[step,0],[0,step],[-step,0]]) {
            const box = { ...boxForLabel(edge.label,x+dx,y+dy),point:[x,y] };
            if (free(box) && (!best || step < best.score)) best = { ...box,score:step };
          }
        }
      }
    }
    if (!best) throw new Error("注釈の近くに空きがありません。 " + edge.id);
    anchors[edge.id] = best;
    obstacles.push(best);
  }
  return anchors;
}

function graph(scene, prefix) {
  const byId = new Map(scene.nodes.map(n => [n.id, n]));
  const edges = scene.edges.map(edge => ({
    ...edge, ports: edge.ports || portsFor(byId.get(edge.from), byId.get(edge.to)),
    main: true
  }));
  const paths = scene.routing === "exact" ? Object.fromEntries(edges.map(e => [e.id, explicitPath(e, byId)]))
    : routesFor({ W: scene.W, H: scene.H, sections: [], nodes: scene.nodes, edges }, null);
  const captions = graphCaptions(scene,edges,paths);
  return markers(prefix) + (scene.regions || []).map(region).join("") +
    '<g class="wire-layer">' + edges.map(e => edgeGroup(e, prefix, paths[e.id].d)).join("") + "</g>" +
    '<g class="caption-layer">' + edges.filter(e => e.label)
      .map(e => label(e, captions[e.id])).join("") + "</g>" +
    '<g class="node-layer">' + scene.nodes.map(n => group(n, "diagram-node", graphicalNode(n))).join("") + "</g>";
}

function seqX(index, length, width) {
  return 148 + index * (width - 296) / Math.max(1, length - 1);
}

function sequence(scene, prefix) {
  const laneCenters = new Map(scene.lanes.map((lane, index) => [lane.id, seqX(index, scene.lanes.length, scene.W)]));
  const row = index => 135 + 58 * index;
  const frames = (scene.frames || []).map(frame => {
    const startY = row(frame.first) - 35;
    const endY = row(frame.last) + 17;
    const header = frame.label;
    return '<g class="sequence-frame"><rect x="34" y="' + startY + '" width="' + (scene.W - 68) +
      '" height="' + (endY - startY) + '" rx="5"/>' + txt(header, 43, startY + 17, "figure-kicker", 270, "start", 13) +
      (frame.alternatives || []).map(alt => '<path d="M34 ' + (row(alt.step) - 27) + " h" + (scene.W - 68) +
        '"/>' + txt(alt.label, 43, row(alt.step) - 11, "figure-kicker", 210, "start", 12)).join("") + "</g>";
  }).join("");
  const lanes = scene.lanes.map(lane => {
    const x = laneCenters.get(lane.id);
    return '<path class="lifeline" d="M ' + x + " 80 V " + (scene.H - 22) + '"/>' +
      group({ ...lane, kind: "component" }, "diagram-node",
      '<rect class="figure-shape" x="' + (x - 115) + '" y="25" width="230" height="55" rx="8"/>' +
      txt(lane.title, x, 59, "figure-title", 214, "middle", 18));
  }).join("");
  const wires = [];
  const labels = [];
  for (const [i, step] of scene.steps.entries()) {
    const from = laneCenters.get(step.from);
    const to = laneCenters.get(step.to);
    const sign = Math.sign(to - from);
    const y = row(i);
    const text = (i + 1) + "　" + step.label;
    const d = pathString([[from + sign * 4, y], [to - sign * 5, y]]);
    wires.push(edgeGroup({ ...step, title: text }, prefix, d));
    labels.push(label({ ...step, label: text }, boxForLabel(text, (from + to) / 2, y - 14)));
  }
  return markers(prefix) + frames + lanes + wires.join("") + labels.join("");
}

function timing(scene) {
  const toY = (track, sample) => 121 + track * 113 + (sample ? 36 : 0);
  const guide = '<path d="M 271 84 H 1157" class="figure-rule"/>' +
    scene.events.map(event => '<path d="M ' + event.x + ' 83 V ' + (scene.H - 32) +
      '" class="timeline-guide"/>' + txt(event.label, event.x, 62, "figure-title", 210, "middle", 18)).join("");
  return guide + scene.tracks.map((track, i) => {
    const startY = 89 + i * 113;
    const laneKey = '<rect class="timeline-lane" x="20" y="' + startY + '" width="1152" height="98" rx="8"/>' +
      txt(track.title, 36, startY + 25, "figure-title", 225, "start", 19) +
      track.levels.map((level, j) => txt(level, 256, toY(i, j) + 15, "figure-line", 156, "end", 14)).join("");
    const path = pathString(track.points.map(([x, level]) => [x, toY(i, level) + 10]));
    const line = '<path class="timing-line" d="' + path + '"/>';
    return group({ ...track, kind: "metric" }, "diagram-node", laneKey + line);
  }).join("");
}

function navigation(scene, prefix) {
  const groups = scene.groups;
  const tops = [];
  const lists = [];
  let x = 24;
  for (const [title, nodes] of groups) {
    const w = 266;
    const y = 185;
    const maxY = y + 56 + nodes.length * 61;
    tops.push([x + w / 2, y]);
    lists.push(region({ title, x, y, w, h: maxY - y }));
    nodes.forEach((n, i) => {
      const node = { ...n, x: x + 12, y: y + 44 + i * 61, w: w - 24, h: 50 };
      lists.push(group(node, "diagram-node", graphicalNode(node)));
    });
    x += w + 17;
  }
  const start = scene.nodes;
  const channels = [start[1].x + start[1].w / 2, start[0].x + start[0].w / 2];
  const rail = tops.map(([x, y]) => '<path class="figure-link" d="M ' + x + ' 153 V ' + y + '"' +
    ' marker-end="url(#' + prefix + '-arrow)"/>').join("");
  return markers(prefix) + '<g class="navigation-rail"><path class="figure-link" d="M ' + tops[0][0] + ' 153 H ' +
    tops.at(-1)[0] + ' M ' + channels[0] + ' 153 V 110 M ' + channels[1] + ' 153 V 110"/>' + rail + "</g>" +
    start.map(node => group(node, "diagram-node", graphicalNode(node))).join("") + lists.join("");
}

const painters = { graph, sequence, timing, navigation };
export function renderSvg(scene, prefix) {
  const contents = painters[scene.kind](scene, prefix);
  return '<svg class="diagram-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + scene.W + ' ' + scene.H +
    '" role="group" tabindex="0" aria-label="' + esc(scene.title) + '" data-base-w="' + scene.W + '" data-base-h="' + scene.H +
    '"><title>' + esc(scene.title) + '</title><desc>' + esc(scene.summary) +
    '</desc><g class="diagram-world"><rect class="figure-paper" x="2" y="2" width="' + (scene.W - 4) + '" height="' +
    (scene.H - 4) + '" rx="16"/>' + contents + '</g></svg>';
}
