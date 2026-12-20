"""Open existing PROLOAG pages in two independent Streamlit sessions."""

import streamlit as st

from app_core.navigation import NAV_GROUPS
from app_core.timer_workspace import attach_timer_workspace
from config import PROJECT_ROOT
from prolog_ui import components as ui


_HTML = """
<div class="workspace">
  <div class="workspace-grid">
    <section class="workspace-pane" data-side="left" aria-label="左ペイン">
      <div class="workspace-toolbar">
        <label><span>左</span><select aria-label="左のページ"></select></label>
        <a target="_blank" rel="noopener">別タブで開く</a>
      </div>
      <iframe title="左ペイン"></iframe>
    </section>
    <div class="workspace-divider" role="separator" aria-label="左右の表示幅"
         aria-orientation="vertical" tabindex="0" aria-valuemin="30" aria-valuemax="70"
         aria-controls="workspace-left"
         title="ドラッグまたは左右キーで幅を調整。ダブルクリックで均等にします。"></div>
    <section class="workspace-pane" data-side="right" aria-label="右ペイン">
      <div class="workspace-toolbar">
        <label><span>右</span><select aria-label="右のページ"></select></label>
        <a target="_blank" rel="noopener">別タブで開く</a>
      </div>
      <iframe title="右ペイン"></iframe>
    </section>
  </div>
  <div class="workspace-nested" hidden>
    <a target="_blank" rel="noopener">左右表示を別タブで開く</a>
  </div>
</div>
"""

_CSS = """
.workspace {
  container-type: inline-size;
  color: var(--ab-ink, #152238);
  font-family: var(--st-font, system-ui, sans-serif);
}
.workspace [hidden] { display: none; }
.workspace-grid {
  display: grid;
  grid-template-columns: minmax(0, var(--left-width, 50%)) 14px minmax(0, 1fr);
}
.workspace-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  height: max(20rem, var(--workspace-height, calc(100dvh - 9rem)));
  border: 1px solid var(--ab-line, #d9e2ec);
  border-radius: .8rem;
  overflow: hidden;
  background: var(--ab-card, #fff);
}
.workspace-toolbar {
  display: flex;
  align-items: center;
  gap: .65rem;
  padding: .55rem .65rem;
  border-bottom: 1px solid var(--ab-line, #d9e2ec);
  background: var(--ab-panel-2, #e8eef5);
}
.workspace-toolbar label {
  display: flex;
  flex: 1;
  align-items: center;
  gap: .5rem;
  min-width: 0;
  font-weight: 700;
}
.workspace-toolbar select {
  width: 100%;
  min-width: 0;
  min-height: 2.35rem;
  padding: .35rem .45rem;
  border: 1px solid var(--ab-line, #d9e2ec);
  border-radius: .45rem;
  background: var(--ab-input, #fff);
  color: inherit;
  font: inherit;
  font-weight: 600;
}
.workspace a {
  color: var(--ab-ink, #152238);
  font-size: .78rem;
  text-decoration: underline;
  text-underline-offset: .2em;
  white-space: nowrap;
}
.workspace a:focus-visible, .workspace select:focus-visible, .workspace-divider:focus-visible {
  outline: 2px solid var(--ab-primary, #003b71);
  outline-offset: 2px;
}
.workspace iframe { width: 100%; flex: 1; min-height: 0; border: 0; }
.workspace-divider {
  display: grid;
  place-items: center;
  cursor: col-resize;
  touch-action: none;
  border-radius: 8px;
}
.workspace-divider::before {
  content: "";
  width: 4px;
  height: 2.75rem;
  border-radius: 10px;
  background: var(--ab-muted, #667085);
}
.workspace-divider:hover::before, .workspace-grid.is-resizing .workspace-divider::before {
  background: var(--ab-primary, #003b71);
}
.workspace-grid.is-resizing iframe { pointer-events: none; }
@container (max-width: 720px) {
  .workspace-grid { grid-template-columns: minmax(0, 1fr); gap: 1rem; }
  .workspace-divider { display: none; }
}
"""

_JS = r"""
const mounted = new WeakMap();

function initialize(root, data) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const grid = root.querySelector(".workspace-grid");
  if (win !== win.top) {
    grid.hidden = true;
    const nested = root.querySelector(".workspace-nested");
    const url = new URL(win.location.href);
    url.search = "";
    nested.querySelector("a").href = url.href;
    nested.hidden = false;
    return () => {};
  }

  const appBase = data.basePath.split("/").filter(Boolean).map(encodeURIComponent).join("/");
  function pageUrl(route, embedded) {
    const path = [appBase, encodeURIComponent(route)].filter(Boolean).join("/");
    const url = new URL("/" + path, win.location.origin);
    if (embedded) {
      url.searchParams.set("embed", "true");
      url.searchParams.set("workspace_pane", "1");
      if (data.timerScope) url.searchParams.set("workspace_timer", data.timerScope);
    }
    return url;
  }
  const pages = new Map(data.groups.flatMap(group => group.items.map(page => [page.id, page])));
  const pathIds = new Map([...pages.values()].map(page => [pageUrl(page.route, false).pathname, page.id]));
  const storageKey = "proloag.split-workspace.v1:" + appBase;
  let preferences = {};
  try {
    const value = JSON.parse(win.localStorage.getItem(storageKey));
    if (value && typeof value === "object") preferences = value;
  } catch {
    // Private browsing can block storage while still permitting the workspace.
  }
  function remember() {
    try {
      win.localStorage.setItem(storageKey, JSON.stringify(preferences));
    } catch {
      // The current layout is still usable without persistence.
    }
  }
  const cleanup = new AbortController();
  const options = { signal: cleanup.signal };
  const observers = new Map();
  const main = doc.querySelector('[data-testid="stMain"]');

  function fitHeight() {
    const top = grid.getBoundingClientRect().top + (main?.scrollTop ?? 0) + win.scrollY;
    const available = Math.floor(win.innerHeight - Math.max(top, 0) - 9);
    grid.style.setProperty("--workspace-height", `${Math.max(available, 0)}px`);
  }
  fitHeight();
  win.addEventListener("resize", fitHeight, options);

  const selected = Object.fromEntries(["left", "right"].map(side => [
    side, pages.has(preferences[side]) ? preferences[side] : data.defaults[side],
  ]));
  if (data.activeTimer && selected.left !== data.timerPage && selected.right !== data.timerPage) {
    selected.right = data.timerPage;
  }

  for (const side of ["left", "right"]) {
    const pane = root.querySelector(`[data-side="${side}"]`);
    const select = pane.querySelector("select");
    const frame = pane.querySelector("iframe");
    const open = pane.querySelector("a");
    pane.id = "workspace-" + side;
    const sideLabel = side === "left" ? "左" : "右";
    select.title = "切り替えた側の未保存入力や計測は引き継がれません";
    for (const group of data.groups) {
      const groupNode = doc.createElement("optgroup");
      groupNode.label = group.title;
      for (const page of group.items) {
        const option = doc.createElement("option");
        option.textContent = page.title;
        option.value = page.id;
        groupNode.appendChild(option);
      }
      select.appendChild(groupNode);
    }
    function showPage(id) {
      const page = pages.get(id);
      select.value = id;
      frame.title = `${sideLabel}：${page.title}`;
      open.href = pageUrl(page.route, false).href;
      open.setAttribute("aria-label", `${page.title}を別タブで開く（${sideLabel}）`);
    }
    function syncNavigation() {
      try {
        const id = pathIds.get(frame.contentWindow.location.pathname.replace(/\/$/, "") || "/");
        if (id && id !== preferences[side]) {
          preferences[side] = id;
          showPage(id);
          remember();
        }
      } catch {
        // Keep the last known PROLOAG page when the frame is inaccessible.
      }
    }
    function navigate(id) {
      preferences[side] = id;
      showPage(id);
      frame.src = pageUrl(pages.get(id).route, true).href;
      remember();
    }
    select.addEventListener("focus", syncNavigation, options);
    open.addEventListener("click", syncNavigation, options);
    select.addEventListener("change", () => {
      if (pages.has(select.value) && select.value !== preferences[side]) navigate(select.value);
    }, options);
    frame.addEventListener("load", () => {
      observers.get(side)?.abort();
      const observer = new AbortController();
      observers.set(side, observer);
      try {
        frame.contentWindow.navigation?.addEventListener(
          "currententrychange", syncNavigation, { signal: observer.signal },
        );
      } catch {
        // Browsers without the Navigation API still support the page selectors.
      }
      syncNavigation();
    }, options);
    navigate(selected[side]);
  }

  const divider = root.querySelector(".workspace-divider");
  let width = 50;
  function setWidth(value) {
    width = Math.max(30, Math.min(70, Math.round(value)));
    grid.style.setProperty("--left-width", `calc(${width}% - 7px)`);
    divider.setAttribute("aria-valuenow", String(width));
    divider.setAttribute("aria-valuetext", `左 ${width}%、右 ${100 - width}%`);
  }
  function saveWidth() {
    preferences.width = width;
    remember();
  }
  setWidth(Number.isFinite(preferences.width) ? preferences.width : 50);
  function drag(event) {
    const bounds = grid.getBoundingClientRect();
    if (bounds.width) setWidth((event.clientX - bounds.left) / bounds.width * 100);
  }
  divider.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    divider.setPointerCapture(event.pointerId);
    grid.classList.add("is-resizing");
    drag(event);
  }, options);
  divider.addEventListener("pointermove", event => {
    if (divider.hasPointerCapture(event.pointerId)) drag(event);
  }, options);
  divider.addEventListener("lostpointercapture", () => {
    grid.classList.remove("is-resizing");
    saveWidth();
  }, options);
  divider.addEventListener("dblclick", () => {
    setWidth(50);
    saveWidth();
  }, options);
  divider.addEventListener("keydown", event => {
    const keys = { ArrowLeft: width - 5, ArrowRight: width + 5, Home: 30, End: 70 };
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    setWidth(keys[event.key]);
    saveWidth();
  }, options);
  return () => {
    cleanup.abort();
    for (const observer of observers.values()) observer.abort();
  };
}

export default function({parentElement, data}) {
  if (!parentElement.isConnected) return;
  const root = parentElement.querySelector(".workspace");
  if (!root) return;
  const dispose = mounted.get(root) ?? initialize(root, data);
  mounted.set(root, dispose);
  return () => {
    dispose();
    mounted.delete(root);
  };
}
"""


def render_workspace() -> None:
    if not hasattr(st.components, "v2"):
        st.error("左右表示にはStreamlitコンポーネントv2が必要です。")
        return

    groups = [{"title": "ホーム", "items": [{"id": "main.py", "title": "ポータル", "route": ""}]}]
    for group in NAV_GROUPS:
        items = [
            {"id": item["path"], "title": item["title"], "route": st.Page(PROJECT_ROOT / item["path"]).url_path}
            for item in group["items"]
            if (PROJECT_ROOT / item["path"]).is_file()
        ]
        if items:
            groups.append({"title": group["title"], "items": items})
    ids = {item["id"] for group in groups for item in group["items"]}
    timer_page = "pages/01_時は金なり｜秒給カウンター.py"
    defaults = {"left": "pages/27_学士編入カレンダー.py", "right": timer_page}
    scope = attach_timer_workspace(create=True)
    st.components.v2.component("proloag_split_workspace", html=_HTML, css=_CSS, js=_JS)(
        key="proloag_split_workspace",
        data={
            "groups": groups,
            "basePath": st.get_option("server.baseUrlPath"),
            "timerScope": scope.token,
            "timerPage": timer_page,
            "activeTimer": timer_page in ids and bool(scope.clock.get("start_at") or scope.clock.get("pending_session")),
            "defaults": {side: page if page in ids else "main.py" for side, page in defaults.items()},
        },
    )
