"use strict";

(() => {
  const documents = JSON.parse(get("detail-data").textContent);
  const views = new Map(documents.map(view => [view.id, view]));
  const root = get("document-workspace");
  const diagram = get("detail-svg");
  const panel = get("document-inspector");
  const panelBody = get("document-inspector-body");
  const nav = get("document-bar");
  const tabs = new Map();
  const entries = new Map();
  const pointers = new Map();
  const captions = [];
  const colors = {
    action: "#225a95", stage: "#377564", write: "#235b9f", return: "#586a80",
    manual: "#9a4c24", reference: "#526589", read: "#176b60"
  };
  const category = {
    action: "操作", stage: "変更の準備", write: "書き込み", return: "結果",
    manual: "確認・手動操作", reference: "IDによる参照", read: "読み取り・集計",
    store: "保存データ", derived: "集計結果", remote: "NotebookLM",
    check: "確認・検証", ready: "再生可能"
  };
  const dashed = new Set(["stage", "manual", "return"]);
  const legend = {
    sequence: [["write", "操作・書き込み"], ["stage", "変更の準備"], ["return", "処理結果"]],
    data: [["reference", "IDによる参照"], ["read", "集計で読み取り"]],
    state: [["action", "通常の処理"], ["read", "有効音声を検出"], ["manual", "確認・手動操作"]]
  };
  let active;
  let worldLayer;
  let selectedItem;
  let camera = { x: 0, y: 0, scale: 1 };
  let viewportSize = { w: 1, h: 1 };
  let fitted = true;
  let tapTarget;
  let didMove = false;

  function button(label, fn, className = "document-button") {
    const result = html("button", className, label);
    result.type = "button";
    result.addEventListener("click", fn);
    return result;
  }

  function overviewAt(id) {
    selectNode(id, { keyboard: true });
  }

  function currentFragment() {
    const id = location.hash.slice(1);
    return views.has(id) ? id : "overview";
  }

  function go(id, focus = false) {
    if (id !== currentFragment()) history.pushState(null, "", "#" + id);
    show(id);
    if (focus) tabs.get(id).focus({ preventScroll: true });
  }

  for (const [id, title] of [["overview", "全体図"], ...documents.map(view => [view.id, view.tab])]) {
    const link = html("a", "", title);
    link.href = "#" + id;
    link.addEventListener("click", event => {
      if (event.button !== 0 || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      go(id);
    });
    nav.append(link);
    tabs.set(id, link);
  }

  function buildLegend() {
    const items = html("div", "legend-lines");
    for (const [style, text] of legend[active.theme || active.type]) {
      const tag = html("span");
      const swatch = html("i", "diagram-swatch");
      swatch.style.borderColor = colors[style];
      swatch.classList.toggle("is-dashed", dashed.has(style));
      tag.append(swatch, document.createTextNode(text));
      items.append(tag);
    }
    get("detail-legend").replaceChildren(items, html("div", "legend-hint",
      "箱・線を選ぶと詳細　／　ホイール・ピンチで拡大　／　ドラッグで移動"));
  }

  function show(id) {
    const next = views.get(id);
    for (const [tabId, link] of tabs) {
      if (tabId === id) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    get("overview-workspace").hidden = Boolean(next);
    get("overview-routes").hidden = Boolean(next);
    root.hidden = !next;
    if (active === next) return;
    active = next;
    if (!active) return;

    selectedItem = undefined;
    panel.hidden = true;
    entries.clear();
    captions.length = 0;
    pointers.clear();
    tapTarget = undefined;
    diagram.classList.remove("is-moving");
    get("document-title").textContent = active.title;
    get("document-description").textContent = active.description;
    get("document-actions").replaceChildren(
      button("図の参照先", () => inspectOverview()),
      button("全体図で見る", () => overviewAt(active.mapNode))
    );
    draw();
    buildLegend();
    fitted = true;
    measure();
    fit();
  }

  document.addEventListener("diagram:show-overview", () => go("overview"));
  document.addEventListener("diagram:map-selected", event => {
    const related = get("related-diagrams");
    const viewsForNode = documents.filter(view => view.related.includes(event.detail));
    related.hidden = !viewsForNode.length;
    related.replaceChildren();
    if (!viewsForNode.length) return;
    const buttons = html("div");
    for (const view of viewsForNode) buttons.append(button(view.title, () => go(view.id, true)));
    related.append(html("h3", "", "関連する詳細図"), buttons);
  });
  window.addEventListener("popstate", () => show(currentFragment()));
  window.addEventListener("hashchange", () => show(currentFragment()));

  function draw() {
    const definitions = svg("defs");
    for (const [kind, color] of Object.entries(colors)) {
      const arrow = svg("marker", {
        id: "diagram-arrow-" + kind, markerWidth: 12, markerHeight: 12, refX: 11, refY: 6,
        viewBox: "0 0 12 12", markerUnits: "userSpaceOnUse", orient: "auto"
      });
      arrow.append(svg("path", { d: "M 0 0 L 12 6 L 0 12 L 3 6 Z", fill: color }));
      definitions.append(arrow);
    }
    worldLayer = svg("g");
    worldLayer.append(svg("rect", {
      x: 2, y: 2, width: active.W - 4, height: active.H - 4, rx: 20, class: "diagram-paper"
    }));
    diagram.replaceChildren(
      svg("title", {}, active.title),
      svg("desc", {}, active.description),
      definitions,
      worldLayer
    );
    diagram.setAttribute("aria-label", active.title);
    if (active.type === "sequence") drawSequence();
    else drawGraph();
  }

  function register(layer, item, group, title, tabIndex, role) {
    group.setAttribute("class", "diagram-item");
    group.setAttribute("data-kind", item.kind);
    group.setAttribute("data-diagram-item", item.id);
    group.setAttribute("role", "button");
    group.setAttribute("tabindex", tabIndex);
    group.setAttribute("aria-label", title);
    group.setAttribute("aria-pressed", "false");
    group.addEventListener("keydown", event => {
      if (event.key !== " " && event.key !== "Enter") return;
      event.preventDefault();
      pick(item.id, true);
    });
    layer.append(group);
    entries.set(item.id, { item, group, role });
  }

  function card(layer, item, box, kicker, role) {
    const group = svg("g", { transform: "translate(" + box.x + " " + box.y + ")" });
    group.append(svg("rect", { width: box.w, height: box.h, rx: 11, class: "diagram-card" }));
    const type = svg("text", { x: 17, y: 26, class: "diagram-card-code" }, kicker);
    const heading = svg("text", { x: 16, y: 59, class: "diagram-card-title" }, item.title);
    group.append(type, heading);
    const lines = item.lines.map((line, index) =>
      svg("text", { x: 17, y: 86 + 22 * index, class: "diagram-card-line" }, line)
    );
    group.append(...lines);
    register(layer, item, group, item.title, 0, role);
    fitText(heading, box.w - 32, 24, 18);
    lines.forEach(line => fitText(line, box.w - 34, 17, 13));
    if (item.path && box.h >= 132) {
      const path = svg("text", { x: 17, y: box.h - 11, class: "diagram-card-path" }, item.path);
      group.append(path);
      fitText(path, box.w - 34, 13.5, 10);
    }
  }

  function drawPath(layer, item, points, role, title) {
    const shape = points.map((point, index) => (index ? "L " : "M ") + point.join(" ")).join(" ");
    const group = svg("g");
    const line = svg("path", {
      d: shape, class: "diagram-wire",
      "marker-end": "url(#diagram-arrow-" + item.kind + ")"
    });
    group.append(line, svg("path", { d: shape, class: "diagram-hit" }));
    register(layer, item, group, title, role === "step" ? 0 : -1, role);
  }

  function caption(layer, item, label, point, sequence = false) {
    const group = svg("g", {
      class: "diagram-caption" + (sequence ? " sequence-label" : ""),
      "data-diagram-item": item.id, "data-kind": item.kind, "aria-hidden": "true"
    });
    const [x, y] = point;
    const text = svg("text", { x, y }, label);
    group.append(text);
    layer.append(group);
    const width = text.getComputedTextLength() + 17;
    const height = sequence ? 29 : 25;
    group.prepend(svg("rect", { x: x - width / 2, y: y - height / 2, width, height, rx: 5 }));
    captions.push(group);
  }

  function drawSequence() {
    const lifelines = svg("g", { "aria-hidden": "true" });
    const signals = svg("g");
    const labels = svg("g");
    const endings = svg("g");
    worldLayer.append(lifelines, signals, labels, endings);
    const laneById = new Map(active.lanes.map(lane => [lane.id, lane]));
    const branchY = Math.max(670, 125 + 51 * active.steps.length + 32);
    for (const lane of active.lanes) {
      lifelines.append(
        svg("rect", { x: lane.x - 135, y: 28, width: 270, height: 54, rx: 8, class: "diagram-lane" }),
        svg("text", { x: lane.x, y: 62, class: "diagram-lane-title" }, lane.title),
        svg("path", { d: "M " + lane.x + " 82 V " + (branchY - 25), class: "diagram-lifeline" })
      );
    }
    active.steps.forEach((item, index) => {
      const from = laneById.get(item.from);
      const to = laneById.get(item.to);
      const y = 125 + 51 * index;
      const direction = Math.sign(to.x - from.x);
      const number = String(index + 1).padStart(2, "0");
      drawPath(signals, item, [[from.x + direction * 4, y], [to.x - direction * 5, y]],
        "step", number + " " + item.title + "。 " + from.title + " → " + to.title);
      caption(labels, item, number + "  " + item.title, [(from.x + to.x) / 2, y - 13], true);
    });
    lifelines.append(
      svg("path", { d: "M 41 " + branchY + " H " + (active.W - 41), class: "diagram-rule" }),
      svg("text", { x: 44, y: branchY + 31, class: "diagram-section-text" }, "再試行と復旧の経路")
    );
    const gap = 16;
    const w = (active.W - 88 - gap * (active.branches.length - 1)) / active.branches.length;
    active.branches.forEach((item, index) => {
      const box = { x: 44 + (w + gap) * index, y: branchY + 49, w, h: 134 };
      card(endings, item, box, category[item.kind], "branch");
    });
  }

  function port(node, side, slot) {
    const x = node.x + node.w * slot;
    const y = node.y + node.h * slot;
    return { L: [node.x, y], R: [node.x + node.w, y], T: [x, node.y], B: [x, node.y + node.h] }[side];
  }

  function drawGraph() {
    const wires = svg("g");
    const labels = svg("g");
    const boxes = svg("g");
    worldLayer.append(wires, labels, boxes);
    const byId = new Map(active.nodes.map(node => [node.id, node]));
    for (const edge of active.edges) {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      const start = port(from, edge.ports[0], edge.slots[0]);
      const end = port(to, edge.ports[1], edge.slots[1]);
      const middle = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
      drawPath(wires, edge, [start, ...(edge.via || []), end], "edge",
        from.title + " → " + to.title + "。 " + edge.label);
      caption(labels, edge, edge.label, edge.labelAt || [middle[0], middle[1] - 14]);
    }
    for (const item of active.nodes) card(boxes, item, item, category[item.kind], "node");
  }

  function showReferenceList(refs) {
    const section = html("section", "detail-section");
    section.append(html("h4", "", "ローカルソース内の参照先"));
    for (const ref of refs) section.append(html("code", "document-reference", ref));
    panelBody.append(section);
  }

  function showConnections(connections) {
    if (!connections.length) return;
    const section = html("section", "detail-section");
    const list = html("div", "document-connections");
    for (const [id, label] of connections) list.append(button(label, () => follow(id), ""));
    section.append(html("h4", "", "つながりをたどる"), list);
    panelBody.append(section);
  }

  function showPanel(kicker, title, detail, refs, path, mapNode, connections = []) {
    get("document-detail-kind").textContent = kicker;
    panelBody.replaceChildren(html("h3", "", title), html("p", "", detail));
    if (path) {
      const location = html("div", "path-box");
      location.append(html("code", "", path));
      panelBody.append(location);
    }
    showReferenceList(refs);
    showConnections(connections);
    if (mapNode) {
      const actions = html("section", "detail-section");
      actions.append(button("この項目を全体図で見る", () => overviewAt(mapNode)));
      panelBody.append(actions);
    }
    panel.hidden = false;
    panelBody.scrollTop = 0;
    announce(title + "の詳細を表示しました。");
  }

  function inspectOverview() {
    selectedItem = undefined;
    emphasize();
    showPanel("図の参照先", active.title, active.description, active.refs, "", active.mapNode);
    get("close-document-detail").focus({ preventScroll: true });
  }

  function labelForEdge(edge, id) {
    const opposite = entries.get(edge.from === id ? edge.to : edge.from).item.title;
    return edge.from === id ? "→ " + opposite + " ／ " + edge.label : "← " + opposite + " ／ " + edge.label;
  }

  function sequenceLinks(id, role) {
    const matches = role === "branch"
      ? active.steps.filter(step => entries.get(id).item.stepIds.includes(step.id))
      : active.branches.filter(branch => branch.stepIds.includes(id));
    return matches.map(item => item.id);
  }

  function follow(id) {
    pick(id, true);
    const bounds = entries.get(id).group.getBoundingClientRect();
    const view = diagram.getBoundingClientRect();
    const x = bounds.x - view.x + bounds.width / 2;
    const y = bounds.y - view.y + bounds.height / 2;
    if (x >= 20 && x <= view.width - 20 && y >= 36 && y <= view.height - 36) return;
    fitted = false;
    setCamera({ ...camera, x: camera.x + view.width / 2 - x, y: camera.y + view.height / 2 - y });
  }

  function pick(id, keyboard = false) {
    const entry = entries.get(id);
    if (!entry) return;
    selectedItem = id;
    const { item, role } = entry;
    const connections = [];
    let title = item.title;
    if (role === "node") {
      for (const edge of active.edges.filter(edge => edge.from === id || edge.to === id)) {
        connections.push([edge.id, labelForEdge(edge, id)]);
      }
    } else if (role === "edge") {
      title = item.label;
      for (const nodeId of [item.from, item.to]) connections.push([nodeId, entries.get(nodeId).item.title]);
    } else {
      for (const sequenceId of sequenceLinks(id, role)) {
        connections.push([sequenceId, entries.get(sequenceId).item.title]);
      }
    }
    emphasize();
    showPanel(category[item.kind], title, item.detail, item.refs, item.path, item.mapNode, connections);
    if (keyboard) get("close-document-detail").focus({ preventScroll: true });
  }

  function emphasize() {
    const selected = entries.get(selectedItem);
    const connected = new Set();
    if (selected?.role === "node") {
      for (const edge of active.edges) {
        if (edge.from !== selectedItem && edge.to !== selectedItem) continue;
        for (const id of [edge.id, edge.from, edge.to]) connected.add(id);
      }
    } else if (selected?.role === "edge") {
      connected.add(selected.item.from);
      connected.add(selected.item.to);
    } else if (selected) {
      for (const id of sequenceLinks(selectedItem, selected.role)) connected.add(id);
    }
    const fade = active?.type === "graph" && Boolean(selectedItem);
    function mark(group, id) {
      group.classList.toggle("is-picked", id === selectedItem);
      group.classList.toggle("is-linked", id !== selectedItem && connected.has(id));
      group.classList.toggle("is-muted", fade && id !== selectedItem && !connected.has(id));
    }
    for (const [id, entry] of entries) {
      mark(entry.group, id);
      entry.group.setAttribute("aria-pressed", String(id === selectedItem));
    }
    for (const tag of captions) mark(tag, tag.getAttribute("data-diagram-item"));
  }

  function dismiss() {
    const previous = entries.get(selectedItem);
    selectedItem = undefined;
    panel.hidden = true;
    emphasize();
    (previous?.group || diagram).focus({ preventScroll: true });
  }

  function fitScale() {
    const side = viewportSize.w < 640 ? 12 : 23;
    const availableHeight = Math.max(48, viewportSize.h - 111);
    return Math.min(1, (viewportSize.w - side * 2) / active.W, availableHeight / active.H);
  }

  function setCamera(next) {
    const edge = Math.min(100, viewportSize.w / 4, viewportSize.h / 4);
    const x = clamp(next.x, edge - active.W * next.scale, viewportSize.w - edge);
    const y = clamp(next.y, edge - active.H * next.scale, viewportSize.h - edge);
    camera = { x, y, scale: next.scale };
    worldLayer.setAttribute("transform", "translate(" + x + " " + y + ") scale(" + next.scale + ")");
    const ratio = next.scale / fitScale();
    get("detail-zoom-label").value = Math.round(ratio * 100) + "%";
    get("detail-zoom-out").disabled = ratio <= .651;
    get("detail-zoom-in").disabled = next.scale >= 3.999;
  }

  function fit() {
    if (!active) return;
    const scale = fitScale();
    fitted = true;
    setCamera({
      x: (viewportSize.w - active.W * scale) / 2,
      y: (viewportSize.h - active.H * scale) / 2 - 2,
      scale
    });
  }

  function measure() {
    if (!active) return;
    const bounds = diagram.getBoundingClientRect();
    if (bounds.width < 30 || bounds.height < 30) return;
    const shiftX = (bounds.width - viewportSize.w) / 2;
    const shiftY = (bounds.height - viewportSize.h) / 2;
    viewportSize = { w: bounds.width, h: bounds.height };
    diagram.setAttribute("viewBox", "0 0 " + bounds.width + " " + bounds.height);
    if (fitted) fit();
    else setCamera({ ...camera, x: camera.x + shiftX, y: camera.y + shiftY });
  }

  function zoom(factor, x = viewportSize.w / 2, y = viewportSize.h / 2, nextX = x, nextY = y) {
    const scale = clamp(camera.scale * factor, fitScale() * .65, 4);
    const ratio = scale / camera.scale;
    fitted = false;
    setCamera({
      x: nextX - (x - camera.x) * ratio,
      y: nextY - (y - camera.y) * ratio,
      scale
    });
  }

  new ResizeObserver(measure).observe(get("detail-stage"));
  get("detail-fit").addEventListener("click", fit);
  get("detail-zoom-in").addEventListener("click", () => zoom(1.32));
  get("detail-zoom-out").addEventListener("click", () => zoom(1 / 1.32));
  get("close-document-detail").addEventListener("click", dismiss);

  function position(event) {
    const rect = diagram.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function diagramItem(target) {
    return target.closest("[data-diagram-item]")?.getAttribute("data-diagram-item");
  }

  diagram.addEventListener("wheel", event => {
    event.preventDefault();
    const point = position(event);
    const multiplier = event.deltaMode === 1 ? 15 : event.deltaMode === 2 ? viewportSize.h : 1;
    zoom(Math.exp(clamp(-event.deltaY * multiplier * .002, -.5, .5)), point.x, point.y);
  }, { passive: false });

  diagram.addEventListener("pointerdown", event => {
    if (event.button !== 0 || pointers.size === 2) return;
    if (!pointers.size) {
      didMove = false;
      tapTarget = diagramItem(event.target);
    }
    pointers.set(event.pointerId, position(event));
    diagram.setPointerCapture(event.pointerId);
    if (pointers.size > 1) didMove = true;
  });
  diagram.addEventListener("pointermove", event => {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    const after = position(event);
    const dx = after.x - before.x;
    const dy = after.y - before.y;
    if (pointers.size === 1 && !didMove && Math.hypot(dx, dy) < 5) return;
    didMove = true;
    diagram.classList.add("is-moving");
    pointers.set(event.pointerId, after);
    if (pointers.size === 2) {
      const [other] = [...pointers].filter(([id]) => id !== event.pointerId).map(([, point]) => point);
      const previousDistance = Math.max(1, Math.hypot(before.x - other.x, before.y - other.y));
      const nextDistance = Math.hypot(after.x - other.x, after.y - other.y);
      zoom(nextDistance / previousDistance,
        (before.x + other.x) / 2, (before.y + other.y) / 2,
        (after.x + other.x) / 2, (after.y + other.y) / 2);
    } else {
      fitted = false;
      setCamera({ ...camera, x: camera.x + dx, y: camera.y + dy });
    }
  });
  function finishPointer(event) {
    if (!pointers.delete(event.pointerId) || pointers.size) return;
    diagram.classList.remove("is-moving");
    if (event.type === "pointerup" && !didMove && tapTarget) pick(tapTarget);
    tapTarget = undefined;
  }
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
    diagram.addEventListener(event, finishPointer);
  }
  diagram.addEventListener("click", event => {
    if (event.detail === 0) pick(diagramItem(event.target));
  });

  document.addEventListener("keydown", event => {
    if (!active || get("index-dialog").open || event.defaultPrevented || event.isComposing) return;
    if (event.key === "Escape" && !panel.hidden) return dismiss();
    if (event.target instanceof HTMLInputElement || event.target.isContentEditable ||
        event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "/") {
      event.preventDefault();
      get("search").focus();
      get("search").select();
      return;
    }
    if (event.key === "0") return fit();
    if (event.key === "+" || event.key === "=") return zoom(1.32);
    if (event.key === "-") return zoom(1 / 1.32);
    const arrows = { ArrowLeft: [70, 0], ArrowRight: [-70, 0], ArrowUp: [0, 70], ArrowDown: [0, -70] };
    const move = arrows[event.key];
    if (diagram.contains(document.activeElement) && move) {
      event.preventDefault();
      fitted = false;
      setCamera({ ...camera, x: camera.x + move[0], y: camera.y + move[1] });
    }
  });

  show(currentFragment());
})();
