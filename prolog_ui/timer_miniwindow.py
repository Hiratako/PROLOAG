"""Browser-owned mini window with controls for the existing session timer.

All frontend assets live here so source-only previews and portable releases
include them with their existing Python-file copy rules. No timer state or
records are written by this component, including when its window is closed.
"""
from __future__ import annotations

import math
import time

import streamlit as st

from app_core.timer_workspace import PANE_KEY, SCOPE_KEY


MINIWINDOW_KEY = "_proloag_timer_miniwindow"

_HTML = """
<div class="miniwindow-control">
  <button type="button" class="miniwindow-button">時間を小窓で表示</button>
  <p class="miniwindow-message" role="status" aria-live="polite"></p>
</div>
"""

_CSS = """
.miniwindow-control {
  font-family: var(--st-font, sans-serif);
  color: var(--ab-ink, var(--st-text-color, #152238));
}
.miniwindow-button {
  cursor: pointer;
  min-height: 2.5rem;
  padding: .4rem .85rem;
  border: 1px solid var(--ab-line, #d9e2ec);
  border-radius: .6rem;
  background: var(--ab-card, var(--st-background-color, #fff));
  color: inherit;
  font: inherit;
}
.miniwindow-button:hover:not(:disabled) {
  border-color: var(--ab-primary, #003b71);
}
.miniwindow-button:focus-visible {
  outline: 2px solid var(--ab-primary, #003b71);
  outline-offset: 2px;
}
.miniwindow-button:disabled { cursor: default; opacity: .6; }
.miniwindow-message {
  margin: .3rem 0 0;
  font-size: .82rem;
  color: var(--ab-muted, #667085);
}
.miniwindow-message:empty, .miniwindow-control[hidden] { display: none; }
.miniwindow-message[data-error="true"] { color: var(--ab-red, #b54747); }
"""

_JS = r"""
// Streamlit can assign a new component key (and rerun this module) on return
// to the counter. The Document PiP window belongs to the browser tab instead.
const WINDOW_STATE = Symbol.for("proloag.timerMiniwindow");
const STALE_AFTER_MS = 15000;
const CONTROL_RETRY_AFTER_MS = 10000;

export function formatElapsed(value) {
  const seconds = Number.isFinite(value) ? Math.max(Math.floor(value), 0) : 0;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return [hours, minutes, remainder].map(part => String(part).padStart(2, "0")).join(":");
}

export function elapsedAt(snapshot, receivedAt, now, detached = false) {
  const age = Math.max(now - receivedAt, 0);
  const stale = !detached && age > STALE_AFTER_MS;
  return {
    seconds: snapshot.elapsedSeconds + (snapshot.running ? (stale ? STALE_AFTER_MS : age) / 1000 : 0),
    stale,
  };
}

function setMessage(state, message, error = false) {
  state.message = message;
  state.messageError = error;
  const node = state.mount?.parentElement.querySelector(".miniwindow-message");
  if (node) {
    node.textContent = message;
    node.dataset.error = String(error);
  }
}

function reportOpen(state, isOpen) {
  const mount = state.mount;
  if (!mount?.reportVisibility || mount.reportedOpen === isOpen) return;
  try {
    mount.sendVisibility(isOpen);
    mount.reportedOpen = isOpen;
  } catch {
    // The PiP window can remain visible during a Streamlit page change.
  }
}

function updateButton(state) {
  const button = state.mount?.button;
  if (!button) return;
  button.disabled = !state.supported || state.opening;
  button.textContent = state.opening ? "小窓を開いています…" :
    state.pipWindow && !state.pipWindow.closed ? "開いている小窓を表示" : "時間を小窓で表示";
}

function updateTheme(state) {
  if (!state.pipWindow || state.pipWindow.closed) return;
  const button = state.mount?.button;
  if (!button) return;
  // Read only our component's inherited colors; never inspect app DOM internals.
  const colors = state.ownerWindow.getComputedStyle(button);
  const defaults = { card: "#ffffff", ink: "#152238", muted: "#667085", green: "#2c7a5a", amber: "#b7791f" };
  for (const [name, fallback] of Object.entries(defaults)) {
    state.pipWindow.document.documentElement.style.setProperty(
      `--mini-${name}`, colors.getPropertyValue(`--ab-${name}`).trim() || fallback
    );
  }
}

function newLap() {
  return { active: false, runningSince: null, elapsed: 0, previous: null };
}

function lapElapsed(lap, now) {
  return lap.elapsed + (lap.runningSince === null ? 0 : Math.max(now - lap.runningSince, 0) / 1000);
}

function drawLap(state, result, now) {
  const lap = state.lap;
  if (!lap) return;
  const doc = state.pipWindow.document;
  const toggle = doc.querySelector(".miniwindow-lap-switch");
  if (!toggle) return;
  const running = state.snapshot.running && !result.stale;
  if (lap.active && running) {
    lap.runningSince ??= now;
  } else if (lap.runningSince !== null) {
    // Use the same freshness cutoff as the session clock when its feed is lost.
    lap.elapsed = lapElapsed(lap, result.stale ? state.receivedAt + STALE_AFTER_MS : now);
    lap.runningSince = null;
  }
  const current = doc.querySelector(".miniwindow-lap-current");
  const previous = doc.querySelector(".miniwindow-lap-previous");
  const value = lap.active ? formatElapsed(lapElapsed(lap, now)) : "—";
  const previousValue = lap.previous === null ? "—" : formatElapsed(lap.previous);
  if (current.textContent !== value) current.textContent = value;
  if (previous.textContent !== previousValue) previous.textContent = previousValue;
  const canStartOrRecord = running && !state.pending;
  const record = doc.querySelector(".miniwindow-lap");
  record.hidden = !lap.active;
  record.disabled = !lap.active || !canStartOrRecord;
  toggle.disabled = !lap.active && !canStartOrRecord;
  const action = lap.active ? "ラップ停止" : "ラップ開始";
  if (toggle.textContent !== action) toggle.textContent = action;
}

function toggleLap(state) {
  if (!state.pipWindow || state.pipWindow.closed) return;
  const now = state.ownerWindow.performance.now();
  draw(state, now);
  const toggle = state.pipWindow.document.querySelector(".miniwindow-lap-switch");
  if (!toggle || toggle.disabled) return;
  const lap = state.lap;
  state.lap = newLap();
  if (lap.active) {
    state.lap.previous = lap.previous;
  } else {
    state.lap.active = true;
  }
  draw(state, now);
}

function recordLap(state) {
  if (!state.pipWindow || state.pipWindow.closed) return;
  const now = state.ownerWindow.performance.now();
  draw(state, now);
  const lap = state.lap;
  if (!lap.active || lap.runningSince === null || state.pending) return;
  lap.previous = lapElapsed(lap, now);
  lap.elapsed = 0;
  lap.runningSince = now;
  draw(state, now);
}

function draw(state, now = state.ownerWindow.performance.now()) {
  const pip = state.pipWindow;
  if (!pip || pip.closed) return;
  const detached = !state.mount;
  const result = elapsedAt(state.snapshot, state.receivedAt, now, detached);
  // A lost round trip may be retried, but only while fresh Python heartbeats
  // confirm the same revision. The page also rejects stale/duplicate requests.
  if (state.pending && !result.stale && now - state.pending.sentAt >= CONTROL_RETRY_AFTER_MS) {
    state.pending = null;
  }
  const display = pip.document.querySelector(".miniwindow-time");
  const status = pip.document.querySelector(".miniwindow-status");
  const control = pip.document.querySelector(".miniwindow-toggle");
  if (display) display.textContent = formatElapsed(result.seconds);
  if (status) {
    status.textContent = result.stale ? "同期が途切れました" : state.pending ? "操作を反映しています…" :
      state.snapshot.running ? "計測中" : state.snapshot.canResume ? "一時停止中" : "停止中";
    status.dataset.running = String(state.snapshot.running && !result.stale);
    status.dataset.stale = String(result.stale);
  }
  if (control) {
    control.textContent = detached ? "カウンター画面で操作" : state.snapshot.running ? "一時停止" : "再開";
    control.disabled = detached || result.stale || Boolean(state.pending) ||
      (!state.snapshot.running && !state.snapshot.canResume);
    control.setAttribute("aria-busy", String(Boolean(state.pending)));
  }
  drawLap(state, result, now);
}

function requestControl(state) {
  if (!state.mount || !state.pipWindow || state.pipWindow.closed) return;
  // Re-evaluate freshness here too: a click can arrive between drawing ticks.
  draw(state);
  const button = state.pipWindow.document.querySelector(".miniwindow-toggle");
  if (!button || button.disabled) return;
  const request = {
    action: state.snapshot.running ? "pause" : "resume",
    revision: state.snapshot.controlRevision,
  };
  state.pending = { sentAt: state.ownerWindow.performance.now() };
  draw(state);
  try {
    state.mount.sendControl(request);
  } catch (_error) {
    state.pending = null;
    setMessage(state, "小窓の操作を送信できませんでした。接続を確認して、もう一度操作してください。", true);
    draw(state);
  }
}

function stopDrawing(state, pip) {
  if (state.interval !== null) {
    pip.clearInterval(state.interval);
    state.interval = null;
  }
}

function dispose(state) {
  if (state.disposed) return;
  state.disposed = true;
  if (state.mount) state.mount.button.onclick = null;
  state.mount = null;
  state.ownerWindow.removeEventListener("pagehide", state.onPageHide);
  const pip = state.pipWindow;
  state.pipWindow = null;
  state.lap = null;
  if (pip) {
    stopDrawing(state, pip);
    if (!pip.closed) pip.close();
  }
  if (state.ownerWindow[WINDOW_STATE] === state) delete state.ownerWindow[WINDOW_STATE];
}

async function openMiniwindow(state) {
  if (state.disposed || !state.supported || state.opening) return;
  if (state.pipWindow && !state.pipWindow.closed) {
    try {
      state.pipWindow.focus();
    } catch (_error) {
      setMessage(state, "小窓へ切り替えられませんでした。開いている小窓を選択してください。", true);
    }
    return;
  }
  state.opening = true;
  setMessage(state, "");
  updateButton(state);
  let pip;
  try {
    // This call stays in the user's click handler: no Python round trip or rerun.
    pip = await state.ownerWindow.documentPictureInPicture.requestWindow({ width: 300, height: 220 });
    if (state.disposed) {
      pip.close();
      return;
    }
    state.pipWindow = pip;
    state.lap = newLap();
    const doc = pip.document;
    doc.title = "現在セッション｜PROLOAG";
    doc.documentElement.lang = "ja";
    const style = doc.createElement("style");
    style.textContent = `
      html { height: 100%; background: var(--mini-card); color: var(--mini-ink); }
      body { margin: 0; min-height: 100%; display: grid; place-items: center; font-family: system-ui, sans-serif; }
      .miniwindow-display { text-align: center; padding: 10px 12px; box-sizing: border-box; width: 100%; }
      .miniwindow-label { color: var(--mini-muted); font-size: 12px; margin: 0 0 2px; }
      .miniwindow-time { font-family: ui-monospace, Consolas, monospace; font-variant-numeric: tabular-nums; font-size: clamp(24px, 14vw, 42px); line-height: 1.25; }
      .miniwindow-status { color: var(--mini-muted); font-size: 12px; }
      .miniwindow-session { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; margin-top: 4px; }
      .miniwindow-lap-panel { margin-top: 9px; padding-top: 9px; border-top: 1px solid color-mix(in srgb, var(--mini-muted) 35%, transparent); }
      .miniwindow-status[data-running="true"] { color: var(--mini-green); }
      .miniwindow-status[data-stale="true"] { color: var(--mini-amber); }
      .miniwindow-laps { display: flex; justify-content: center; gap: 4px 16px; flex-wrap: wrap; color: var(--mini-muted); font-size: 12px; }
      .miniwindow-laps > span { white-space: nowrap; }
      .miniwindow-laps .miniwindow-lap-value { color: var(--mini-ink); font: 13px ui-monospace, Consolas, monospace; font-variant-numeric: tabular-nums; }
      .miniwindow-actions { display: flex; justify-content: center; gap: 8px; flex-wrap: wrap; margin-top: 6px; }
      .miniwindow-display button { min-height: 36px; min-width: 72px; padding: 5px 12px; border: 1px solid var(--mini-muted); border-radius: 7px; background: var(--mini-card); color: var(--mini-ink); font: inherit; font-size: 13px; cursor: pointer; }
      .miniwindow-display button:hover:not(:disabled) { border-color: var(--mini-green); }
      .miniwindow-display button:focus-visible { outline: 2px solid var(--mini-ink); outline-offset: 2px; }
      .miniwindow-actions .miniwindow-lap { font-weight: 600; }
      .miniwindow-display button:disabled { cursor: default; opacity: .5; }
    `;
    doc.head.appendChild(style);
    const content = doc.createElement("div");
    content.className = "miniwindow-display";
    const label = doc.createElement("p");
    label.className = "miniwindow-label";
    label.textContent = "現在セッション";
    const time = doc.createElement("div");
    time.className = "miniwindow-time";
    time.setAttribute("role", "timer");
    time.setAttribute("aria-label", "現在セッションの時間");
    const status = doc.createElement("div");
    status.className = "miniwindow-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    const laps = doc.createElement("div");
    laps.className = "miniwindow-laps";
    for (const [kind, caption] of [["current", "区間"], ["previous", "前回"]]) {
      const item = doc.createElement("span");
      item.textContent = caption + " ";
      const value = doc.createElement("span");
      value.className = "miniwindow-lap-value miniwindow-lap-" + kind;
      value.setAttribute("aria-label", caption + "の時間");
      if (kind === "current") {
        value.setAttribute("role", "timer");
      } else {
        value.setAttribute("aria-live", "polite");
      }
      item.appendChild(value);
      laps.appendChild(item);
    }
    const actions = doc.createElement("div");
    actions.className = "miniwindow-actions";
    const lapButton = doc.createElement("button");
    lapButton.className = "miniwindow-lap";
    lapButton.setAttribute("type", "button");
    lapButton.textContent = "ラップ";
    lapButton.onclick = () => recordLap(state);
    const lapSwitch = doc.createElement("button");
    lapSwitch.className = "miniwindow-lap-switch";
    lapSwitch.setAttribute("type", "button");
    lapSwitch.onclick = () => toggleLap(state);
    const control = doc.createElement("button");
    control.className = "miniwindow-toggle";
    control.setAttribute("type", "button");
    control.onclick = () => requestControl(state);
    content.appendChild(label);
    content.appendChild(time);
    const session = doc.createElement("div");
    session.className = "miniwindow-session";
    session.appendChild(status);
    session.appendChild(control);
    content.appendChild(session);
    const lapPanel = doc.createElement("div");
    lapPanel.className = "miniwindow-lap-panel";
    lapPanel.appendChild(laps);
    actions.appendChild(lapButton);
    actions.appendChild(lapSwitch);
    lapPanel.appendChild(actions);
    content.appendChild(lapPanel);
    doc.body.appendChild(content);
    pip.addEventListener("pagehide", () => {
      if (state.pipWindow !== pip) return;
      stopDrawing(state, pip);
      state.pipWindow = null;
      state.lap = null;
      state.pending = null;
      reportOpen(state, false);
      if (state.mount) {
        setMessage(state, "小窓を閉じても、本体の計測は続きます。");
        updateButton(state);
      } else {
        dispose(state);
      }
    }, { once: true });
    updateTheme(state);
    draw(state);
    state.interval = pip.setInterval(() => draw(state), 200);
    reportOpen(state, true);
    setMessage(state, "小窓でラップ・一時停止・再開ができます。時間の補正と保存は本体で行ってください。");
  } catch (_error) {
    if (pip && !pip.closed) pip.close();
    state.pipWindow = null;
    state.lap = null;
    if (!state.disposed) {
      setMessage(state, "小窓を開けませんでした。ChromeまたはEdgeで開き直し、「時間を小窓で表示」をもう一度押してください。", true);
    }
  } finally {
    state.opening = false;
    if (!state.mount && !state.pipWindow) {
      dispose(state);
    } else {
      updateButton(state);
    }
  }
}

export default function(component) {
  const { parentElement, data } = component;
  if (!parentElement.isConnected) return;
  const ownerWindow = parentElement.ownerDocument.defaultView;
  let state = ownerWindow[WINDOW_STATE];
  if (!state || state.disposed) {
    state = {
      mount: null, ownerWindow, pipWindow: null, interval: null,
      disposed: false, opening: false, message: "", messageError: false,
      pending: null,
      embedded: Boolean(ownerWindow.frameElement),
      supported: !ownerWindow.frameElement && typeof ownerWindow.documentPictureInPicture?.requestWindow === "function",
    };
    state.onPageHide = () => dispose(state);
    ownerWindow.addEventListener("pagehide", state.onPageHide);
    ownerWindow[WINDOW_STATE] = state;
  }
  const button = parentElement.querySelector(".miniwindow-button");
  const launcher = parentElement.querySelector(".miniwindow-control");
  if (launcher) launcher.hidden = data?.bridge === true;
  if (state.mount && state.mount.button !== button) state.mount.button.onclick = null;
  const mount = {
    parentElement, button,
    sendControl: request => component.setTriggerValue("control", request),
    reportVisibility: data?.report_visibility === true,
    reportedOpen: data?.known_window_open === true,
    sendVisibility: isOpen => component.setStateValue("window_open", isOpen),
  };
  state.mount = mount;
  const revision = Number.isSafeInteger(data?.control_revision) && data.control_revision >= 0 ? data.control_revision : 0;
  const previous = state.snapshot;
  if (previous && previous.controlRevision !== revision) state.pending = null;
  state.snapshot = {
    elapsedSeconds: Number.isFinite(data?.elapsed_seconds) ? Math.max(data.elapsed_seconds, 0) : 0,
    running: data?.running === true,
    controlRevision: revision,
    canResume: data?.can_resume === true,
    sessionStartedAt: typeof data?.session_started_at === "string" ? data.session_started_at : null,
  };
  if (state.lap && previous?.sessionStartedAt !== state.snapshot.sessionStartedAt) {
    state.lap = newLap();
  }
  state.receivedAt = ownerWindow.performance.now();
  button.onclick = () => openMiniwindow(state);
  if (state.embedded) {
    setMessage(state, "小窓を使うには、秒給カウンターを別タブで開いてください。");
  } else if (!state.supported) {
    setMessage(state, "このブラウザでは小窓表示を利用できません。対応するChromeまたはEdgeで開いてください。");
  } else {
    setMessage(state, state.message, state.messageError);
  }
  updateButton(state);
  updateTheme(state);
  draw(state);
  reportOpen(state, Boolean(state.pipWindow && !state.pipWindow.closed));
  return () => {
    if (state.mount !== mount) return;
    button.onclick = null;
    state.mount = null;
    state.pending = null;
    // Navigation within the app removes the control, not the owning document.
    if (state.opening || (state.pipWindow && !state.pipWindow.closed)) {
      draw(state);
    } else {
      dispose(state);
    }
  };
}
"""


def _get_component():
    """Register identical assets in the current runtime, keeping one mount key.

    Streamlit permits re-registering the same name. A process-level cached
    callable can outlive the runtime registry (notably in AppTest), so use the
    public registration API here rather than retaining a stale registration.
    """
    return st.components.v2.component(
        "proloag_timer_miniwindow", html=_HTML, css=_CSS, js=_JS,
    )


def _control_changed() -> None:
    """Register the trigger; the page consumes it outside callback execution."""


def render_timer_miniwindow(
    elapsed_seconds: float,
    running: bool,
    *,
    control_revision: int = 0,
    can_resume: bool = False,
    bridge: bool = False,
    session_started_at: str | None = None,
) -> dict | None:
    """Update the snapshot and return an explicit mini-window control request."""
    try:
        elapsed = float(elapsed_seconds)
    except (TypeError, ValueError, OverflowError):
        elapsed = 0.0
    if not math.isfinite(elapsed):
        elapsed = 0.0
    if not hasattr(st.components, "v2"):
        st.caption("現在のアプリ環境では小窓表示を利用できません。")
        return
    revision = control_revision if type(control_revision) is int and 0 <= control_revision <= 2**53 - 1 else 0
    # Paused snapshots also need to refresh the open window's liveness.
    data = {"elapsed_seconds": max(elapsed, 0.0), "running": bool(running),
            "control_revision": revision, "can_resume": bool(can_resume),
            "heartbeat": str(time.perf_counter_ns())}
    if session_started_at is not None:
        data["session_started_at"] = session_started_at
    if bridge:
        data["bridge"] = True
    scope = st.session_state.get(SCOPE_KEY)
    reporting = scope is not None and not st.session_state.get(PANE_KEY)
    callbacks = {"on_control_change": _control_changed}
    if reporting:
        data.update(report_visibility=True, known_window_open=scope.miniwindow_open)
        callbacks["on_window_open_change"] = _control_changed
    result = _get_component()(key=MINIWINDOW_KEY, data=data, width="content", **callbacks)
    if reporting and type(result.get("window_open")) is bool:
        scope.miniwindow_open = result["window_open"]
    request = result.get("control")
    return request if isinstance(request, dict) else None
