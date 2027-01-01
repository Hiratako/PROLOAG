"""Streamlit glue for the medical transfer exam calendar."""
from calendar import monthrange
from dataclasses import asdict
from datetime import date
from pathlib import Path
import re

import streamlit as st

from app_core.app_clock import app_today
from app_core.json_store import JsonStoreError
from app_core.medical_transfer_calendar import (
    CATEGORIES, add_tasks, delete_task, load_calendar, parse_day, parse_task, update_task,
)
from prolog_ui import components as ui
from prolog_ui.medical_transfer_calendar import render_component


DAY = "medical_transfer_selected_day"
VIEW = "medical_transfer_view"
NOTICE = "medical_transfer_notice"
VIEWS = {"month": "月", "week": "週", "day": "日"}
WEEKDAYS = ("日", "月", "火", "水", "木", "金", "土")


def _ordinal(value: int) -> date | None:
    if 1 <= value <= date.max.toordinal():
        return date.fromordinal(value)
    return None


def visible_days(selected: date, view: str) -> list[date | None]:
    if view == "day":
        return [selected]
    first = selected.replace(day=1) if view == "month" else selected
    leading = (first.weekday() + 1) % 7
    first_day = first.toordinal() - leading
    count = 7
    if view == "month":
        month_days = monthrange(first.year, first.month)[1]
        count = ((leading + month_days + 6) // 7) * 7
    return [_ordinal(first_day + index) for index in range(count)]


def _shift(selected: date, view: str, direction: int) -> date | None:
    if view == "month":
        year, month_index = divmod(selected.year * 12 + selected.month - 1 + direction, 12)
        if 1 <= year <= 9999:
            month = month_index + 1
            return date(year, month, min(selected.day, monthrange(year, month)[1]))
        return None
    return _ordinal(selected.toordinal() + direction * (7 if view == "week" else 1))


def _weekday(day: date) -> str:
    return WEEKDAYS[(day.weekday() + 1) % 7]


def _heading(selected: date, days: list[date], view: str) -> str:
    if view == "month":
        return f"{selected.year}年{selected.month}月"
    if view == "day":
        return f"{selected.year}年{selected.month}月{selected.day}日（{_weekday(selected)}）"
    first, last = days[0], days[-1]
    end = f"{last.month}月{last.day}日"
    if last.year != first.year:
        end = f"{last.year}年{end}"
    return f"{first.year}年{first.month}月{first.day}日〜{end}"


def _data(selected: date, today: date, view: str, entries: dict) -> dict:
    days = visible_days(selected, view)
    displayed = [day for day in days if day is not None]
    in_period = [day for day in displayed if view != "month" or day.month == selected.month]
    tasks = [task for day in in_period for task in entries.get(day, ())]
    cells = []
    for day in days:
        if day is None:
            cells.append(None)
            continue
        cells.append({
            "date": day.isoformat(), "number": day.day, "weekday": _weekday(day),
            "label": f"{day.month}月{day.day}日（{_weekday(day)}）",
            "today": day == today, "outside": view == "month" and day.month != selected.month,
            "tasks": [asdict(task) for task in entries.get(day, ())],
        })
    return {
        "title": _heading(selected, displayed, view), "view": view, "views": VIEWS,
        "weekdays": WEEKDAYS, "cells": cells, "categories": CATEGORIES,
        "inbox": [asdict(task) for task in entries.get(None, ())],
        "done": sum(task.done for task in tasks), "total": len(tasks),
        "previous": _shift(selected, view, -1) is not None, "next": _shift(selected, view, 1) is not None,
        "dark": ui.is_dark_theme(), "notice": st.session_state.get(NOTICE),
    }


def _task_date(event: dict, field: str) -> date | None:
    value = event.get(field, "")
    return None if value is None else parse_day(value)


def apply_event(root: Path, event: dict, selected: date, today: date, view: str) -> str:
    kind = event.get("kind")
    if kind == "view":
        target = event.get("view")
        if not isinstance(target, str) or target not in VIEWS:
            raise ValueError("表示の種類を確認してください。")
        st.session_state[VIEW] = target
        return ""
    if kind == "today":
        st.session_state[DAY] = today
        return ""
    if kind == "shift":
        direction = event.get("direction")
        if type(direction) is not int or direction not in (-1, 1):
            raise ValueError("移動する期間を確認してください。")
        st.session_state[DAY] = _shift(selected, view, direction) or selected
        return ""

    if kind == "open_day":
        st.session_state[DAY] = parse_day(event.get("day"))
        st.session_state[VIEW] = "day"
        return ""
    day = _task_date(event, "day")
    if kind == "add":
        add_tasks(root, day, event.get("title"), event.get("category"), event_id=event["id"])
        return "メモに追加しました。" if day is None else "予定を追加しました。"

    task = parse_task(event.get("task"))
    if kind == "delete":
        delete_task(root, day, task)
        return "予定を削除しました。"
    if kind == "toggle":
        done = event.get("done")
        update_task(root, day, task, target=day, title=task.title, category=task.category, done=done)
        return "完了にしました。" if done else "未完了に戻しました。"
    if kind == "move":
        target = _task_date(event, "target")
        update_task(root, day, task, target=target, title=task.title, category=task.category, done=task.done)
        return "未割り当てメモに戻しました。" if target is None else f"{target.month}月{target.day}日に移動しました。"
    if kind == "edit":
        target = _task_date(event, "target")
        update_task(root, day, task, target=target, title=event.get("title"),
                    category=event.get("category"), done=task.done)
        if target != day:
            return "未割り当てメモに戻しました。" if target is None else f"{target.month}月{target.day}日に移動しました。"
        return "予定を保存しました。"
    raise ValueError("予定の操作を確認してください。")


def render_calendar(root: Path, *, initial_view: str = "month") -> None:
    today = app_today()
    selected = st.session_state.setdefault(DAY, today)
    view = st.session_state.setdefault(VIEW, initial_view)
    try:
        entries = load_calendar(root)
    except (OSError, JsonStoreError) as exc:
        st.error(f"カレンダーを読み込めませんでした。{exc}")
        return
    event = render_component(_data(selected, today, view, entries))
    event_id = event.get("id") if isinstance(event, dict) else None
    if not isinstance(event_id, str) or not re.fullmatch(r"[a-zA-Z0-9-]{1,80}", event_id):
        return
    if event_id == st.session_state.get(NOTICE, {}).get("id"):
        return
    try:
        message = apply_event(root, event, selected, today, view)
        st.session_state[NOTICE] = {"id": event_id, "ok": True, "message": message}
    except (OSError, ValueError) as exc:
        st.session_state[NOTICE] = {"id": event_id, "ok": False, "message": str(exc)}
    st.rerun()
