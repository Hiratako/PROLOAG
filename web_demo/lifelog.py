"""Show the saved daily records on the portal and the Lifelog dashboard."""

from datetime import date

import streamlit as st

from app_core.diary_service import load_diary_entry
from app_core.exercise_service import load_exercise_log
from app_core.health_service import get_health_log_path, load_health_log
from prolog_ui import components as ui
from web_demo.navigation import PAGES_STATE_KEY


def render_lifelog_day(day: date) -> None:
    pages = st.session_state[PAGES_STATE_KEY]
    health = load_health_log(day) if get_health_log_path(day).is_file() else None
    exercise = load_exercise_log(day)["records"]
    diary = load_diary_entry(day)
    sleep_column, exercise_column = st.columns(2)
    with sleep_column:
        if health is None:
            ui.metric_block("睡眠時間", "未記録")
        else:
            hours, minutes = divmod(health["sleep"]["sleep_duration_min"], 60)
            focus = health["condition"]["focus_score"]
            ui.metric_block("睡眠時間", f"{hours}時間{minutes:02d}分", f"集中しやすさ {focus}/5")
        st.page_link(pages["sleep"], label="睡眠・体調を編集")
    with exercise_column:
        if exercise:
            exercise_minutes = sum(record["duration_min"] for record in exercise)
            ui.metric_block("運動時間", f"{exercise_minutes:g}分",
                            f"運動ログ {len(exercise)}件 · {exercise[-1]['title']}")
        else:
            ui.metric_block("運動時間", "未記録")
        st.page_link(pages["exercise"], label="運動を記録")

    if diary["title"] or diary["body"]:
        body = " ".join(diary["body"].split())
        excerpt = body[:160] + ("…" if len(body) > 160 else "")
        ui.card(diary["title"] or "日記", excerpt)
    else:
        st.caption("この日の日記は未記録です。")
    st.page_link(pages["diary"], label="日記を編集")
