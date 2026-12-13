import { createHash } from "node:crypto";

const UNIT = 10;
const CLEARANCE = 8;
const STUB = 19;
const direction = { L: [-1, 0], R: [1, 0], T: [0, -1], B: [0, 1] };
const offsets = Object.values(direction);

export function layoutSignature(map) {
  const fields = [
    map.W, map.H,
    map.sections.map(section => [section.id, section.x, section.y, section.w, section.h]),
    map.nodes.map(node => [node.id, node.x, node.y, node.w, node.h]),
    map.edges.map(edge => [
      edge.id, edge.from, edge.to, edge.ports, edge.via || [], Boolean(edge.main), edge.overviewLabel || ""
    ])
  ];
  return createHash("sha256").update(JSON.stringify(fields)).digest("hex");
}

class PriorityQueue {
  items = [];

  add(id, rank) {
    let index = this.items.length;
    this.items.push({ id, rank });
    while (index > 0) {
      const above = (index - 1) >> 1;
      if (this.items[above].rank <= rank) break;
      this.items[index] = this.items[above];
      index = above;
    }
    this.items[index] = { id, rank };
  }

  take() {
    const first = this.items[0];
    const last = this.items.pop();
    if (this.items.length === 0) return first.id;
    let index = 0;
    while (index * 2 + 1 < this.items.length) {
      let child = index * 2 + 1;
      if (this.items[child + 1]?.rank < this.items[child].rank) child++;
      if (last.rank <= this.items[child].rank) break;
      this.items[index] = this.items[child];
      index = child;
    }
    this.items[index] = last;
    return first.id;
  }
}

function routingGrid(map) {
  const width = Math.floor(map.W / UNIT) + 1;
  const height = Math.floor(map.H / UNIT) + 1;
  const blocked = new Uint8Array(width * height);
  const used = new Uint16Array(blocked.length);

  for (const node of map.nodes) {
    const left = Math.max(0, Math.ceil((node.x - CLEARANCE) / UNIT));
    const right = Math.min(width - 1, Math.floor((node.x + node.w + CLEARANCE) / UNIT));
    const top = Math.max(0, Math.ceil((node.y - CLEARANCE) / UNIT));
    const bottom = Math.min(height - 1, Math.floor((node.y + node.h + CLEARANCE) / UNIT));
    for (let y = top; y <= bottom; y++) {
      blocked.fill(1, y * width + left, y * width + right + 1);
    }
  }

  function snap([x, y]) {
    const ix = Math.min(width - 1, Math.max(0, Math.round(x / UNIT)));
    const iy = Math.min(height - 1, Math.max(0, Math.round(y / UNIT)));
    return iy * width + ix;
  }

  function point(index) {
    return [index % width * UNIT, Math.floor(index / width) * UNIT];
  }

  function find(start, end) {
    if (blocked[start] || blocked[end]) return null;
    const goalX = end % width;
    const goalY = Math.floor(end / width);
    const cost = new Float32Array(blocked.length).fill(Infinity);
    const prev = new Int32Array(blocked.length).fill(-1);
    const visited = new Uint8Array(blocked.length);
    const open = new PriorityQueue();
    open.add(start, 0);
    cost[start] = 0;
    while (open.items.length) {
      const index = open.take();
      if (index === end) {
        const result = [];
        for (let step = index; step !== -1; step = prev[step]) {
          used[step]++;
          result.push(point(step));
        }
        return result.reverse();
      }
      if (visited[index]) continue;
      visited[index] = 1;
      const x = index % width;
      const y = Math.floor(index / width);
      for (const [dx, dy] of offsets) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const next = ny * width + nx;
        if (blocked[next] || visited[next]) continue;
        const turn = prev[index] !== -1 && index - prev[index] !== next - index;
        const score = cost[index] + 1 + (turn ? .38 : 0) + Math.min(2, used[next] * .14);
        if (score >= cost[next]) continue;
        cost[next] = score;
        prev[next] = index;
        open.add(next, score + Math.abs(nx - goalX) + Math.abs(ny - goalY));
      }
    }
    return null;
  }

  return { snap, point, find };
}

function allocatePorts(map, nodes) {
  const groups = new Map();
  const ports = new Map(map.edges.map(edge => [edge.id, []]));
  for (const edge of map.edges) {
    for (const [index, id, otherId] of [[0, edge.from, edge.to], [1, edge.to, edge.from]]) {
      const side = edge.ports[index];
      const key = id + ":" + side;
      if (!groups.has(key)) groups.set(key, []);
      const other = nodes.get(otherId);
      const horizontal = side === "L" || side === "R";
      groups.get(key).push({
        edge, index, id, side, horizontal,
        alignment: horizontal ? other.y + other.h / 2 : other.x + other.w / 2
      });
    }
  }
  for (const group of groups.values()) {
    group.sort((a, b) => a.alignment - b.alignment || a.edge.id.localeCompare(b.edge.id, "en"));
    for (const [i, entry] of group.entries()) {
      const { id, side, horizontal, edge, index } = entry;
      const node = nodes.get(id);
      const slot = group.length === 1 ? .5 : .16 + i / (group.length - 1) * .68;
      const x = horizontal ? node.x + (side === "R" ? node.w : 0) : Math.round(node.x + node.w * slot);
      const y = horizontal ? Math.round(node.y + node.h * slot) : node.y + (side === "B" ? node.h : 0);
      const [dx, dy] = direction[side];
      ports.get(edge.id)[index] = { bound: [x, y], step: [x + STUB * dx, y + STUB * dy], horizontal };
    }
  }
  return ports;
}

function stubPoints(port, gridPoint) {
  return [port.bound, port.step,
    port.horizontal ? [gridPoint[0], port.step[1]] : [port.step[0], gridPoint[1]]];
}

function simplify(points) {
  const joined = [];
  for (const point of points) {
    const last = joined.at(-1);
    const nextToLast = joined.at(-2);
    if (last && last[0] === point[0] && last[1] === point[1]) continue;
    if (nextToLast && [0, 1].some(axis =>
      nextToLast[axis] === last[axis] && last[axis] === point[axis]
    )) joined.pop();
    joined.push(point);
  }
  return joined;
}

function labelFor(edge, points, obstacles, map) {
  if (!edge.overviewLabel) return;
  const width = Array.from(edge.overviewLabel).reduce((sum, char) => sum + (/[ -~]/.test(char) ? 9 : 16), 20);
  const height = 28;
  const segments = points.slice(1).map((end, i) => {
    const start = points[i];
    return {
      length: Math.hypot(start[0] - end[0], start[1] - end[1]),
      x: (start[0] + end[0]) / 2,
      y: (start[1] + end[1]) / 2
    };
  }).sort((a, b) => b.length - a.length);
  for (const candidate of segments) {
    const x = Math.round(candidate.x - width / 2);
    const y = Math.round(candidate.y - height / 2);
    if (x < 2 || x + width > map.W - 2 || y < 2 || y + height > map.H - 2) continue;
    if (obstacles.some(rect => x < rect.x + rect.w + 6 && rect.x < x + width + 6 &&
        y < rect.y + rect.h + 5 && rect.y < y + height + 5)) continue;
    return { x, y, w: width, h: height, title: edge.overviewLabel };
  }
}

export function routesFor(map, cache) {
  if (cache?.signature === layoutSignature(map) && map.edges.every(edge => cache.paths[edge.id]?.d)) {
    return cache.paths;
  }

  const nodes = new Map(map.nodes.map(node => [node.id, node]));
  const ports = allocatePorts(map, nodes);
  const grid = routingGrid(map);
  const obstacles = [...map.nodes];
  const paths = {};
  for (const edge of [...map.edges].sort((a, b) => Number(b.main) - Number(a.main))) {
    const [from, to] = ports.get(edge.id);
    const stops = [from.step, ...(edge.via || []), to.step].map(grid.snap);
    const points = [];
    for (let i = 1; i < stops.length; i++) {
      const part = grid.find(stops[i - 1], stops[i]);
      if (!part) throw new Error(edge.id + " の配置に線を通せません。箱の間隔、ports、viaを確認してください。");
      points.push(...part);
    }
    const cleaned = simplify([
      ...stubPoints(from, points[0]),
      ...points,
      ...stubPoints(to, points.at(-1)).reverse()
    ]);
    const d = cleaned.map(([x, y], i) => (i ? "L " : "M ") + x + " " + y).join(" ");
    const annotation = labelFor(edge, cleaned, obstacles, map);
    if (annotation) obstacles.push(annotation);
    paths[edge.id] = { d, ...(annotation ? { annotation } : {}) };
  }
  return paths;
}
