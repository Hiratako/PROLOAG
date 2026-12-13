(() => {
  "use strict";
  const dataNode = document.getElementById("page-data");
  if (!dataNode) return;
  const doc = JSON.parse(dataNode.textContent);
  const element = (tag, text, className) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  function searchIndex() {
    const input = document.getElementById("search");
    input.form.addEventListener("submit", event => event.preventDefault());
    const targets = [...document.querySelectorAll("[data-search-item]")];
    const groups = [...document.querySelectorAll(".catalog-group")];
    const status = document.getElementById("search-status");
    const norm = value => value.normalize("NFKC").toLowerCase().trim();
    const searchable = targets.map(node => [node, norm(node.dataset.searchItem)]);
    input.addEventListener("input", () => {
      const words = norm(input.value).split(/\s+/).filter(Boolean);
      let hits = 0;
      for (const [item, value] of searchable) {
        item.hidden = !words.every(word => value.includes(word));
        if (!item.hidden) hits++;
      }
      for (const group of groups) group.hidden = !group.querySelector(".catalog-card:not([hidden])");
      status.textContent = words.length ? hits + "件の図法・機能が見つかりました" : "";
    });
    function openFeature() {
      if (!location.hash.startsWith("#feature-")) return;
      const target = document.getElementById(location.hash.slice(1));
      if (target?.tagName === "DETAILS") {
        target.open = true;
        target.scrollIntoView({ block:"nearest" });
      }
    }
    window.addEventListener("hashchange", openFeature);
    openFeature();
  }

  if (doc.kind === "index") return searchIndex();
  if (doc.kind !== "diagram") return;

  const filter = document.getElementById("feature-filter");
  const sections = new Map(doc.scenes.map(scene => [scene.id, document.getElementById(scene.id)]));
  const sceneMap = new Map(doc.scenes.map(scene => [scene.id, scene]));
  const controllers = new Map();
  const tabs = [...document.querySelectorAll(".scene-tab")];
  const params = new URLSearchParams(location.search);
  let feature = Object.hasOwn(doc.features, params.get("feature")) ? params.get("feature") : "";
  let active;
  let section;
  let picked;
  let pickedVisual;
  filter.value = feature;

  function link(title, href, subtext) {
    const anchor = element("a", title);
    anchor.href = href;
    if (subtext) anchor.append(element("small", subtext));
    return anchor;
  }

  function setLocation(sceneId) {
    const target = "#" + sceneId;
    if (location.hash !== target) history.replaceState(null, "", target);
  }

  function renderLinks() {
    const keys = feature ? [feature] : (picked?.features || []);
    const list = section.querySelector(".related-links");
    const empty = section.querySelector(".related-empty");
    list.replaceChildren();
    empty.hidden = keys.length > 0;
    for (const key of keys) {
      const choices = (doc.related[key] || []).filter(view => view.id !== doc.id);
      if (!choices.length) continue;
      list.append(element("h4", doc.features[key]));
      for (const choice of choices) list.append(link(choice.title, choice.href, choice.scene));
      list.append(link("この機能の索引", doc.prefix + "index.html#feature-" + key));
    }
  }

  function emphasize() {
    const directVisuals = new Set();
    if (picked) {
      if (picked.from) {
        directVisuals.add(picked.from);
        directVisuals.add(picked.to);
      } else {
        for (const candidate of active.items.filter(e => e.from === picked.id || e.to === picked.id)) {
          directVisuals.add(candidate.id);
          directVisuals.add(candidate.from);
          directVisuals.add(candidate.to);
        }
      }
    }
    for (const item of section.querySelectorAll(".figure-item,.figure-label")) {
      const key = item.dataset.entry || item.dataset.hit;
      const matches = (item.dataset.features || "").split(" ").includes(feature);
      const selected = key === picked?.id;
      item.classList.toggle("is-dim", Boolean(feature) && !matches && !selected);
      item.classList.toggle("is-related", directVisuals.has(key));
      item.classList.toggle("is-selected", selected);
      if (item.hasAttribute("aria-pressed")) item.setAttribute("aria-pressed", String(selected));
    }
  }

  function inspector() {
    const heading = section.querySelector(".inspect-heading h3");
    const copy = section.querySelector(".inspect-copy");
    const clear = section.querySelector(".clear-inspect");
    clear.hidden = !picked;
    heading.textContent = picked?.title || "図の読み方";
    copy.replaceChildren();
    if (!picked) {
      copy.append(element("p", doc.caption));
      return;
    }
    if (picked.detail) copy.append(element("p", picked.detail));
    if (picked.lines?.length) {
      const list = element("ul", "", "item-lines");
      picked.lines.forEach(text => list.append(element("li", text)));
      copy.append(list);
    }
    if (picked.path) copy.append(element("code", picked.path));
    if (picked.refs?.length) {
      const list = element("ul", "", "ref-list");
      picked.refs.forEach(ref => {
        const row = element("li");
        row.append(element("code", ref));
        list.append(row);
      });
      copy.append(list);
    }
    if (picked.screen) {
      const routes = element("p");
      routes.append(link("全体図のこの画面", doc.prefix + "overview.html?screen=" + picked.screen));
      routes.append(document.createTextNode(" ／ "));
      routes.append(link("台帳のこの画面", doc.prefix + "inventory.html#screen-" + picked.screen));
      copy.append(routes);
    }
  }

  function selectEntry(id, keyboard = false) {
    const entry = active.items.find(item => item.id === id);
    if (!entry) return;
    picked = entry;
    pickedVisual = [...section.querySelectorAll(".figure-item")].find(item => item.dataset.entry === id);
    emphasize();
    inspector();
    renderLinks();
    if (keyboard) section.querySelector(".clear-inspect").focus({ preventScroll:true });
    if (window.innerWidth <= 690) section.querySelector(".figure-aside").scrollIntoView({ block:"nearest" });
  }

  function clearPick(focus = false) {
    const former = pickedVisual;
    picked = undefined;
    pickedVisual = undefined;
    emphasize();
    inspector();
    renderLinks();
    if (focus) former?.focus({ preventScroll:true });
  }

  function openScene(id, changeHash = false) {
    active = sceneMap.get(id) || doc.scenes[0];
    section = sections.get(active.id);
    for (const [key, view] of sections) view.hidden = key !== active.id;
    for (const tab of tabs) {
      if (tab.hash === "#" + active.id) tab.setAttribute("aria-current","true");
      else tab.removeAttribute("aria-current");
    }
    if (changeHash) setLocation(active.id);
    clearPick();
    controllers.get(active.id).measure();
  }

  function activateFromLocation() {
    const key = location.hash.slice(1);
    const explicit = sceneMap.get(key);
    const matching = feature ? doc.scenes.find(scene => scene.features.includes(feature)) : undefined;
    openScene(explicit?.id || matching?.id || doc.scenes[0].id);
  }

  for (const tab of tabs) tab.addEventListener("click", event => {
    if (event.button !== 0 || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    openScene(tab.hash.slice(1), true);
  });
  window.addEventListener("hashchange", activateFromLocation);
  filter.addEventListener("change", () => {
    feature = filter.value;
    const target = feature && !active.features.includes(feature) ? doc.scenes.find(s => s.features.includes(feature)) : active;
    openScene(target.id, true);
  });
  for (const [id, view] of sections) {
    controllers.set(id, viewport(view, selectEntry));
    view.querySelector(".clear-inspect").addEventListener("click", () => clearPick(true));
  }
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && picked) clearPick(true);
  });
  activateFromLocation();

  function viewport(view, onPick) {
    const stage = view.querySelector(".graphic-stage");
    const svg = view.querySelector(".diagram-svg");
    const world = svg.querySelector(".diagram-world");
    const width = Number(svg.dataset.baseW);
    const height = Number(svg.dataset.baseH);
    const total = view.querySelector(".zoom-controls output");
    const pointers = new Map();
    const limits = { w:1,h:1 };
    let camera = { x:0,y:0,s:1 };
    let fitted = true;
    let moved = false;
    let startId;

    function clamp(value, low, high) {
      return Math.max(low, Math.min(high, value));
    }
    function baseScale() {
      return Math.max(.025, Math.min(1, (limits.w - 22) / width, (limits.h - 22) / height));
    }
    function paint(next) {
      const margin = Math.min(75, limits.w / 4, limits.h / 4);
      camera = {
        x: clamp(next.x, margin - width * next.s, limits.w - margin),
        y: clamp(next.y, margin - height * next.s, limits.h - margin),
        s: next.s
      };
      world.setAttribute("transform", "translate(" + camera.x + " " + camera.y + ") scale(" + camera.s + ")");
      total.value = Math.round(camera.s / baseScale() * 100) + "%";
    }
    function fit() {
      const scale = baseScale();
      fitted = true;
      paint({ x:(limits.w - width * scale) / 2, y:(limits.h - height * scale) / 2, s:scale });
    }
    function measure() {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      if (!w || !h) return;
      const dx = (w - limits.w) / 2;
      const dy = (h - limits.h) / 2;
      limits.w = w;
      limits.h = h;
      svg.setAttribute("viewBox","0 0 " + w + " " + h);
      if (fitted) fit();
      else paint({ ...camera,x:camera.x+dx,y:camera.y+dy });
    }
    function zoom(factor, x=limits.w/2, y=limits.h/2, centerX=x, centerY=y) {
      const scale = clamp(camera.s * factor, baseScale() * .65, 4);
      const ratio = scale / camera.s;
      fitted = false;
      paint({ x:centerX - (x - camera.x) * ratio,y:centerY - (y - camera.y) * ratio,s:scale });
    }
    function point(event) {
      const rect = svg.getBoundingClientRect();
      return { x:event.clientX - rect.left,y:event.clientY - rect.top };
    }
    const targetId = node => {
      const target = node.closest("[data-entry],[data-hit]");
      return target?.dataset.entry || target?.dataset.hit;
    };

    new ResizeObserver(measure).observe(stage);
    view.querySelector('[data-zoom="fit"]').addEventListener("click",fit);
    view.querySelector('[data-zoom="in"]').addEventListener("click",() => zoom(1.32));
    view.querySelector('[data-zoom="out"]').addEventListener("click",() => zoom(1/1.32));
    svg.addEventListener("wheel", event => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const p = point(event);
      const amount = event.deltaY * (event.deltaMode === 1 ? 15 : event.deltaMode === 2 ? limits.h : 1);
      zoom(Math.exp(clamp(-amount * .002,-.52,.52)),p.x,p.y);
    },{ passive:false });
    svg.addEventListener("pointerdown", event => {
      if (event.button !== 0 || pointers.size >= 2) return;
      if (!pointers.size) {
        startId = targetId(event.target);
        moved = false;
      }
      pointers.set(event.pointerId,point(event));
      svg.setPointerCapture(event.pointerId);
      if (pointers.size === 2) moved = true;
    });
    svg.addEventListener("pointermove", event => {
      const before = pointers.get(event.pointerId);
      if (!before) return;
      const current = point(event);
      const dx = current.x - before.x;
      const dy = current.y - before.y;
      if (!moved && Math.hypot(dx,dy)<5) return;
      moved = true;
      svg.classList.add("is-dragging");
      pointers.set(event.pointerId,current);
      if (pointers.size === 2) {
        const [other] = [...pointers].filter(([id]) => id !== event.pointerId).map(([,p]) => p);
        const oldDistance = Math.max(1,Math.hypot(before.x - other.x,before.y - other.y));
        const newDistance = Math.hypot(current.x - other.x,current.y - other.y);
        zoom(newDistance/oldDistance,(before.x+other.x)/2,(before.y+other.y)/2,(current.x+other.x)/2,(current.y+other.y)/2);
      } else {
        fitted = false;
        paint({ ...camera,x:camera.x+dx,y:camera.y+dy });
      }
    });
    function release(event) {
      if (!pointers.delete(event.pointerId) || pointers.size) return;
      svg.classList.remove("is-dragging");
      if (event.type === "pointerup" && !moved && startId) onPick(startId);
      startId = undefined;
    }
    for (const evt of ["pointerup","pointercancel","lostpointercapture"]) svg.addEventListener(evt,release);
    svg.addEventListener("click", event => {
      if (event.detail === 0 && targetId(event.target)) onPick(targetId(event.target));
    });
    svg.addEventListener("keydown", event => {
      const id = targetId(event.target);
      if (id && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        return onPick(id,true);
      }
      if (event.key === "+" || event.key === "=") zoom(1.32);
      if (event.key === "-") zoom(1/1.32);
      if (event.key === "0") fit();
      const moves = { ArrowLeft:[72,0],ArrowRight:[-72,0],ArrowUp:[0,72],ArrowDown:[0,-72] };
      if (moves[event.key]) {
        event.preventDefault();
        const [x,y] = moves[event.key];
        fitted = false;
        paint({ ...camera,x:camera.x+x,y:camera.y+y });
      }
    });
    return { measure };
  }
})();
