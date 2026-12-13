(() => {
  "use strict";
  const normalize = (value) => value.normalize("NFKC").toLocaleLowerCase("ja").trim();
  const includes = (value, target) => (value || "").split(" ").includes(target);

  for (const form of document.querySelectorAll("[data-filter]")) {
    const container = document.getElementById(form.dataset.filter);
    const status = form.querySelector("[data-count]");
    const items = [...container.querySelectorAll("[data-item]")];
    const search = new URLSearchParams(location.search);
    const screen = search.get("screen");
    let screenFilter = screen;
    const update = () => {
      const controls = new FormData(form);
      const query = normalize(String(controls.get("query") || "")).split(/\s+/).filter(Boolean);
      let matches = 0;
      for (const item of items) {
        const values = ["domain", "type", "mode"].map(name => [name, controls.get(name)]);
        const found = (!screenFilter || includes(item.dataset.screen, screenFilter)) &&
          values.every(([name, value]) => !value || includes(item.dataset[name], value)) &&
          query.every(term => item.dataset.search.includes(term));
        item.hidden = !found;
        matches += Number(found);
      }
      status.textContent = (screenFilter ? "画面 " + screenFilter + " ／ " : "") +
        matches + " / " + items.length + " 件";
    };
    form.addEventListener("submit", event => event.preventDefault());
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    form.addEventListener("reset", () => {
      screenFilter = null;
      requestAnimationFrame(update);
    });
    update();
  }

  const section = document.querySelector("[data-machine]");
  if (!section) return;
  const viewport = section.querySelector("[data-graph-viewport]");
  const svg = viewport.querySelector("svg");
  const [,,naturalWidth] = svg.getAttribute("viewBox").split(" ").map(Number);
  const scaleOutput = section.querySelector("[data-zoom]");
  const state = section.querySelector("[data-state-filter]");
  const trigger = section.querySelector("[data-trigger-filter]");
  const count = section.querySelector("[data-transition-count]");
  const rows = [...section.querySelectorAll("[data-transition]")];
  const edges = [...section.querySelectorAll("[data-graph-edge]")];
  const nodes = [...section.querySelectorAll("[data-graph-node]")];
  let scale, pointer, moved = false;
  let keepFit = true;

  function displayScale(requested) {
    scale = Math.min(2.5, Math.max(.25, requested));
    svg.style.width = Math.round(naturalWidth * scale) + "px";
    scaleOutput.value = Math.round(scale * 100) + "%";
  }

  function fit() {
    keepFit = true;
    displayScale(Math.min(1, (viewport.clientWidth - 12) / naturalWidth));
    viewport.scrollLeft = 0;
    viewport.scrollTop = 0;
  }

  function filtered({from, to}) {
    return !!state.value && state.value !== from && state.value !== to;
  }

  function updateTransitions() {
    let visible = 0;
    for (const row of rows) {
      row.hidden = filtered(row.dataset) || (!!trigger.value && row.dataset.trigger !== trigger.value);
      visible += Number(!row.hidden);
    }
    for (const item of edges) {
      const eligible = rows.filter(row => !row.hidden && row.dataset.from === item.dataset.from &&
        row.dataset.to === item.dataset.to);
      const first = eligible[0];
      const numbers = eligible.map(row => row.id.slice(2));
      const label = item.querySelector(".edge-num");
      item.classList.toggle("faded", !first);
      item.setAttribute("tabindex", first ? "0" : "-1");
      if (first) {
        item.setAttribute("href", "#" + first.id);
        label.textContent = numbers.length > 3 ? numbers[0] + " +" + (numbers.length - 1) : numbers.join("·");
      }
    }
    for (const node of nodes) {
      node.classList.toggle("selected", node.dataset.state === state.value);
      node.classList.toggle("faded", !!state.value && node.dataset.state !== state.value &&
        !rows.some(row => !row.hidden && (row.dataset.from === node.dataset.state || row.dataset.to === node.dataset.state)));
    }
    count.value = visible + " / " + rows.length + " 件";
  }

  state.addEventListener("change", updateTransitions);
  trigger.addEventListener("change", updateTransitions);
  for (const button of section.querySelectorAll("[data-scale]")) {
    button.addEventListener("click", () => {
      const mode = button.dataset.scale;
      if (mode === "fit") {
        fit();
        return;
      }
      const oldScale = scale;
      const middle = (viewport.scrollLeft + viewport.clientWidth / 2) / oldScale;
      keepFit = false;
      displayScale(scale * (mode === "in" ? 1.25 : .8));
      viewport.scrollLeft = middle * scale - viewport.clientWidth / 2;
    });
  }

  viewport.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || event.pointerType === "touch" || event.target.closest("a")) return;
    pointer = {id:event.pointerId, x:event.clientX, y:event.clientY, left:viewport.scrollLeft, top:viewport.scrollTop};
    moved = false;
  });
  viewport.addEventListener("pointermove", event => {
    if (pointer?.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (!moved && Math.hypot(dx,dy) < 4) return;
    if (!moved) viewport.setPointerCapture(event.pointerId);
    moved = true;
    viewport.classList.add("panning");
    viewport.scrollLeft = pointer.left - dx;
    viewport.scrollTop = pointer.top - dy;
  });
  const stop = () => {
    pointer = null;
    viewport.classList.remove("panning");
  };
  viewport.addEventListener("pointerup", stop);
  viewport.addEventListener("pointercancel", stop);
  viewport.addEventListener("lostpointercapture", stop);
  window.addEventListener("resize", () => { if (keepFit) fit(); });
  fit();
  updateTransitions();
})();
