from __future__ import annotations

from typing import Any

import streamlit as st

import prolog_ui.components as ab
from app_core.form_snapshot import discard_form_snapshot, form_snapshot
from app_core.settings_edit_service import save_settings_form_patch
from app_core.personalization_ui import render_personalization_settings
from config import USER_SETTINGS_PATH
from app_core.settings_service import (
    load_user_settings,
    reset_user_settings,
    should_show_task_metrics,
)
from app_core.settings_service import load_user_settings as _load_page_settings
PAGE_SETTINGS = _load_page_settings()

PERIOD_OPTIONS = ["直近7日", "直近14日", "直近30日", "今月"]


def save_settings_form(updates: dict[str, Any], edit: dict[str, Any]) -> bool:
    try:
        save_settings_form_patch(st.session_state, "user_settings_form", edit, updates)
    except (ValueError, OSError) as exc:
        ab.show_action_error(f"保存できませんでした。入力は保持しています。{exc}")
        return False
    return True


st.set_page_config(page_title="ユーザー設定", layout="wide")
ab.inject_css(settings=PAGE_SETTINGS)
ab.sidemenu("カウントダウン、ページ表示、学習記録の初期値を管理します。", settings=PAGE_SETTINGS)
ab.topbar("ユーザー設定", "目標日、サイドバー表示、秒給カウンターと表示の初期値を管理します。")

settings = PAGE_SETTINGS
page_rerun_requested = render_personalization_settings(settings)
settings_edit = form_snapshot(st.session_state, "user_settings_form", [USER_SETTINGS_PATH], settings)
if st.button("設定の入力を破棄して最新データを再読込", key="reload_user_settings_form"):
    discard_form_snapshot(st.session_state, "user_settings_form")
    page_rerun_requested = True
settings = settings_edit["data"]
timer = settings.get("timer", {})
display = settings.get("display", {})

with st.form(f"user_settings_form_{settings_edit['version']}"):
    st.subheader("秒給カウンター")
    timer_cols = st.columns(3)
    hourly_rate = timer_cols[0].number_input("初期時給", min_value=0, value=int(timer.get("hourly_rate", 2000) or 2000), step=100)
    goal_minutes = timer_cols[1].number_input("初期目標時間（分）", min_value=1, value=int(timer.get("goal_minutes", 120) or 120), step=15)
    interleaving_minutes = timer_cols[2].number_input("インタリービング周期（分）", min_value=5, value=int(timer.get("interleaving_minutes", 120) or 120), step=5)
    timer_cols = st.columns(3)
    overtime_enabled = timer_cols[0].checkbox("残業計算を初期状態で有効化", value=bool(timer.get("overtime_enabled", True)))
    overtime_multiplier = timer_cols[1].number_input("残業倍率", min_value=1.0, value=float(timer.get("overtime_multiplier", 1.25) or 1.25), step=0.05)
    overtime_threshold = timer_cols[2].number_input("残業閾値（時間）", min_value=0.5, value=float(timer.get("overtime_threshold_hours", 8.0) or 8.0), step=0.5)
    interleaving_enabled = st.checkbox("インタリービング警報を初期状態で有効化", value=bool(timer.get("interleaving_enabled", True)))

    st.divider()
    st.subheader("表示")
    default_period = st.selectbox(
        "過去データ表示期間の初期値",
        PERIOD_OPTIONS,
        index=PERIOD_OPTIONS.index(display.get("period_label", "直近30日")) if display.get("period_label", "直近30日") in PERIOD_OPTIONS else 2,
    )
    show_task_metrics = st.checkbox(
        "タスク関連指標を表示",
        value=should_show_task_metrics(settings),
        help="タスク達成率・件数・相関・関連コメントの表示を切り替えます。タスクの入力機能は引き続き利用できます。",
    )

    submitted = st.form_submit_button("設定を保存", type="primary", width="stretch")

if submitted:
    settings_saved = save_settings_form(
        {
            "timer": {
                "hourly_rate": int(hourly_rate),
                "goal_minutes": int(goal_minutes),
                "overtime_enabled": bool(overtime_enabled),
                "overtime_multiplier": float(overtime_multiplier),
                "overtime_threshold_hours": float(overtime_threshold),
                "interleaving_enabled": bool(interleaving_enabled),
                "interleaving_minutes": int(interleaving_minutes),
            },
            "display": {
                "period_label": default_period,
                "theme_mode": display.get("theme_mode", "standard"),
                "show_task_metrics": bool(show_task_metrics),
            },
        }, settings_edit
    )
    if settings_saved:
        ab.queue_success("ユーザー設定を保存しました。")
        page_rerun_requested = True

if st.button("初期値に戻す", width="content"):
    try:
        reset_user_settings()
    except (ValueError, OSError) as exc:
        ab.show_action_error(f"ユーザー設定を初期値に戻せませんでした。入力は保持しています。{exc}")
    else:
        discard_form_snapshot(st.session_state, "user_settings_form")
        discard_form_snapshot(st.session_state, "countdown_settings_form")
        discard_form_snapshot(st.session_state, "sidebar_visibility_form")
        ab.reset_theme_state()
        ab.queue_success("ユーザー設定を初期値に戻しました。")
        page_rerun_requested = True

with st.expander("設定の保存について", expanded=False):
    st.caption("設定の変更は、このブラウザの体験用データにだけ保存されます。体験をリセットすると初期状態へ戻ります。")

if page_rerun_requested:
    st.rerun()
