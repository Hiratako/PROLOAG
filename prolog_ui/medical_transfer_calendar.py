"""Interactive task cells for the medical transfer calendar."""
from pathlib import Path

import streamlit as st


_JS = r"""
export default function (component) {
  const {data, parentElement} = component;
  const host = parentElement.querySelector(".mt-calendar");
  if (!host) return;
  const doc = host.ownerDocument;
  const state = host.medicalTransferState ||= {
    draft: null, pending: null, drag: null, focus: "", view: "",
  };
  if (data.notice?.id === state.pending?.id && state.pending) {
    if (data.notice.ok && ["add", "edit", "delete"].includes(state.pending.kind)) {
      state.focus = state.draft?.returnFocus || "";
      state.draft = null;
    }
    state.pending = null;
  }
  const active = host.getRootNode().activeElement;
  if (host.contains(active) && active.dataset.focus && !state.focus) state.focus = active.dataset.focus;
  if (state.view !== data.view && host.querySelector(".mt-viewport")) {
    host.querySelector(".mt-viewport").scrollLeft = 0;
  }
  state.view = data.view;

  function node(tag, className = "", text = "") {
    const element = doc.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  }
  function button(text, className, callback, accessibleName, focusKey) {
    const element = node("button", className, text);
    element.type = "button";
    if (accessibleName) {
      element.setAttribute("aria-label", accessibleName);
      element.title = accessibleName;
    }
    if (focusKey) element.dataset.focus = focusKey;
    element.addEventListener("click", callback);
    return element;
  }
  function send(kind, value = {}) {
    if (state.pending) return false;
    const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    state.pending = {id, kind};
    host.setAttribute("aria-busy", "true");
    component.setTriggerValue("action", {id, kind, ...value});
    return true;
  }
  function open(day, task, focusDate = false) {
    if (state.pending) return;
    state.draft = {
      day, task, title: task?.title || "", category: task?.category || "none",
      target: day || "", confirmDelete: false,
      returnFocus: task ? `edit-${task.id}` : day === null ? "add-inbox" : `add-${day}`,
    };
    state.focus = focusDate ? "draft-date" : "draft-title";
    draw();
  }
  function closeDraft() {
    state.focus = state.draft.returnFocus;
    state.draft = null;
    draw();
  }
  function field(label, input) {
    const container = node("label", "mt-field");
    container.append(node("span", "", label), input);
    return container;
  }
  function editor(draft) {
    const form = node("form", "mt-editor");
    const title = node(draft.task ? "input" : "textarea");
    if (draft.task) title.type = "text";
    else {
      title.rows = 2;
      title.placeholder = "1行につき1件";
    }
    title.required = true;
    title.value = draft.title;
    title.dataset.focus = "draft-title";
    title.addEventListener("input", () => { draft.title = title.value; });
    const category = node("select");
    category.dataset.focus = "draft-category";
    for (const [code, label] of Object.entries(data.categories)) {
      const option = node("option", "", label);
      option.value = code;
      category.append(option);
    }
    category.value = draft.category;
    category.addEventListener("change", () => { draft.category = category.value; });
    form.append(field(draft.task ? "予定名" : "予定を入力", title), field("カテゴリ", category));
    if (draft.task) {
      const target = node("input");
      target.type = "date";
      target.value = draft.target;
      target.dataset.focus = "draft-date";
      target.addEventListener("input", () => { draft.target = target.value; });
      form.append(field("日付（空欄は未割り当て）", target));
    }
    const actions = node("div", "mt-editor-actions");
    const save = node("button", "mt-primary", !draft.task && draft.day === null ? "メモに追加" : "保存");
    save.type = "submit";
    actions.append(save, button("キャンセル", "mt-neutral", closeDraft));
    if (draft.task) {
      actions.append(button(draft.confirmDelete ? "削除を確定" : "削除", "mt-delete", () => {
        if (draft.confirmDelete) send("delete", {day: draft.day, task: draft.task});
        else {
          draft.confirmDelete = true;
          draw();
        }
      }));
    }
    form.append(actions);
    form.addEventListener("submit", event => {
      event.preventDefault();
      const payload = {day: draft.day, title: draft.title, category: draft.category};
      if (draft.task) send("edit", {...payload, task: draft.task, target: draft.target || null});
      else send("add", payload);
    });
    return form;
  }
  function clearDrag() {
    state.drag = null;
    host.querySelectorAll(".mt-drop").forEach(cell => cell.classList.remove("mt-drop"));
  }
  function taskRow(day, task) {
    const row = node("li", `mt-task mt-category-${task.category}${task.done ? " mt-done" : ""}`);
    const done = node("input", "mt-check");
    done.type = "checkbox";
    done.checked = task.done;
    done.dataset.focus = `check-${task.id}`;
    done.setAttribute("aria-label", `${task.title}を${task.done ? "未完了に戻す" : "完了にする"}`);
    done.addEventListener("change", () => {
      state.focus = done.dataset.focus;
      if (!send("toggle", {day, task, done: done.checked})) done.checked = task.done;
    });
    const details = node("div", "mt-task-details");
    const edit = button(task.title, "mt-task-title", () => open(day, task),
                        `${task.title}を編集`, `edit-${task.id}`);
    details.append(edit);
    if (task.category !== "none" || task.done) {
      const metadata = node("div", "mt-task-meta");
      if (task.category !== "none") metadata.append(node("span", "mt-category-label", data.categories[task.category]));
      if (task.done) metadata.append(node("span", "mt-done-label", "完了"));
      details.append(metadata);
    }
    const move = button("⠿", "mt-move", () => open(day, task, true),
                        `${task.title}をドラッグ、またはクリックして日付を変更`);
    if (day === null || data.view !== "day") {
      move.draggable = true;
      const handle = day === null ? row : move;
      if (day === null) row.draggable = true;
      handle.addEventListener("dragstart", event => {
        if (state.pending) {
          event.preventDefault();
          return;
        }
        state.drag = {day, task};
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", task.id);
      });
      handle.addEventListener("dragend", clearDrag);
    }
    row.append(done, details, move);
    return row;
  }
  function taskList(day, tasks, draft) {
    const list = node("ul", "mt-tasks");
    let editorShown = false;
    for (const task of tasks) {
      list.append(taskRow(day, task));
      if (draft?.task?.id === task.id) {
        const editRow = node("li");
        editRow.append(editor(draft));
        list.append(editRow);
        editorShown = true;
      }
    }
    if (draft?.task && !editorShown) {
      const editRow = node("li");
      editRow.append(editor(draft));
      list.append(editRow);
    }
    return list;
  }
  function dropZone(element, target) {
    element.addEventListener("dragover", event => {
      if (!state.drag || state.drag.day === target) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      element.classList.add("mt-drop");
    });
    element.addEventListener("dragleave", event => {
      if (!element.contains(event.relatedTarget)) element.classList.remove("mt-drop");
    });
    element.addEventListener("drop", event => {
      const drag = state.drag;
      if (!drag || drag.day === target) return;
      event.preventDefault();
      clearDrag();
      send("move", {day: drag.day, task: drag.task, target});
    });
  }
  function inbox() {
    const panel = node("section", "mt-inbox");
    const header = node("div", "mt-inbox-header");
    header.append(
      node("h3", "mt-inbox-title", "未割り当てメモ"),
      button("メモを書く", "mt-neutral", () => open(null), null, "add-inbox"),
    );
    panel.append(header, node("p", "mt-inbox-hint", "メモを日付枠へドラッグ。⠿ を押して日付を指定することもできます。"));
    const draft = state.draft?.day === null ? state.draft : null;
    if (draft && !draft.task) panel.append(editor(draft));
    if (data.inbox.length || draft?.task) panel.append(taskList(null, data.inbox, draft));
    dropZone(panel, null);
    return panel;
  }
  function dayCell(day) {
    if (!day) return node("div", "mt-day mt-blank");
    const cell = node("section", `mt-day${day.today ? " mt-today" : ""}${day.outside ? " mt-outside" : ""}`);
    cell.setAttribute("aria-label", day.label);
    const header = node("div", "mt-day-header");
    const label = data.view === "month" && !day.outside ? String(day.number) : day.label;
    if (data.view === "day") header.append(node("span", "mt-day-label", label));
    else header.append(button(label, "mt-day-label", () => send("open_day", {day: day.date}),
                              `${day.label}の日表示を開く`, `day-${day.date}`));
    if (day.today) header.append(node("span", "mt-today-label", "今日"));
    cell.append(header);
    const draft = state.draft?.day === day.date ? state.draft : null;
    if (day.tasks.length || draft?.task) {
      cell.append(taskList(day.date, day.tasks, draft));
    } else if (data.view === "day") {
      cell.append(node("p", "mt-empty", "この日の予定はありません。"));
    }
    if (draft && !draft.task) cell.append(editor(draft));
    else if (!draft && data.view === "day") {
      cell.append(button("この日に追加", "mt-add", () => open(day.date),
                         `${day.label}に予定を追加`, `add-${day.date}`));
    }
    dropZone(cell, day.date);
    return cell;
  }
  function draw() {
    const oldScroll = host.querySelector(".mt-viewport")?.scrollLeft || 0;
    const memoScroll = host.querySelector(".mt-inbox")?.querySelector(".mt-tasks")?.scrollTop || 0;
    host.dataset.theme = data.dark ? "dark" : "light";
    host.setAttribute("aria-busy", String(Boolean(state.pending)));
    const heading = node("div", "mt-toolbar");
    const title = node("h2", "mt-period", data.title);
    heading.append(title);
    const controls = node("div", "mt-controls");
    const previous = button("‹", "mt-neutral mt-arrow", () => send("shift", {direction: -1}),
                            data.view === "month" ? "前月" : data.view === "week" ? "前週" : "前日", "previous");
    previous.disabled = !data.previous;
    const next = button("›", "mt-neutral mt-arrow", () => send("shift", {direction: 1}),
                        data.view === "month" ? "翌月" : data.view === "week" ? "翌週" : "翌日", "next");
    next.disabled = !data.next;
    controls.append(previous, button("今日", "mt-neutral", () => send("today"), null, "today"), next);
    const views = node("div", "mt-views");
    views.setAttribute("role", "group");
    views.setAttribute("aria-label", "表示範囲");
    for (const [value, label] of Object.entries(data.views)) {
      const tab = button(label, "mt-view", () => send("view", {view: value}), `${label}表示`, `view-${value}`);
      tab.setAttribute("aria-pressed", String(data.view === value));
      views.append(tab);
    }
    controls.append(views);
    heading.append(controls);
    const feedback = node("div", "mt-feedback");
    if (data.total) feedback.append(node("span", "mt-count", `${data.done} / ${data.total} 件完了`));
    const status = node("span", data.notice?.ok === false ? "mt-error" : "", data.notice?.message || "");
    status.setAttribute("role", data.notice?.ok === false ? "alert" : "status");
    feedback.append(status);
    const viewport = node("div", "mt-viewport");
    const grid = node("div", `mt-grid mt-${data.view}`);
    if (data.view === "month") {
      for (const weekday of data.weekdays) grid.append(node("div", "mt-weekday", weekday));
    }
    for (const day of data.cells) grid.append(dayCell(day));
    viewport.append(grid);
    const memoPanel = inbox();
    host.replaceChildren(memoPanel, heading, feedback, viewport);
    viewport.scrollLeft = oldScroll;
    const memoTasks = memoPanel.querySelector(".mt-tasks");
    if (memoTasks) memoTasks.scrollTop = memoScroll;
    if (state.focus) {
      const target = [...host.querySelectorAll("[data-focus]")].find(el => el.dataset.focus === state.focus);
      if (target) target.focus({preventScroll: !state.focus.startsWith("draft-")});
      state.focus = "";
    }
  }
  draw();
}
"""


def render_component(data: dict) -> dict | None:
    component = st.components.v2.component(
        "proloag_medical_transfer_calendar",
        html='<div class="mt-calendar"></div>',
        css=Path(__file__).with_suffix(".css").read_text(encoding="utf-8"),
        js=_JS,
    )
    result = component(data=data, key="medical_transfer_calendar", on_action_change=lambda: None, width="stretch")
    action = result.get("action")
    return action if isinstance(action, dict) else None
