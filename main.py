from __future__ import annotations

from datetime import date
from app_core.app_clock import app_today, demo_mode_label, is_demo_mode
from pathlib import Path
from typing import Any

import streamlit as st

import prolog_ui.components as ab
from app_core.branding import BRAND_EXPANSION, BRAND_NAME, BRAND_TAGLINE_JA
from app_core.diary_service import investment_total, load_diary_entry
from app_core.navigation import portal_feature_groups
from app_core.rough_study_service import load_rough_study_records
from config import DIARY_ENTRIES_DIR, STUDY_LOGS_DIR
from data_utils import load_study_sessions_file


from app_core.settings_service import load_user_settings as _load_page_settings
PAGE_SETTINGS = _load_page_settings()

ROOT = Path(__file__).resolve().parent


def ensure_dirs() -> None:
    STUDY_LOGS_DIR.mkdir(parents=True, exist_ok=True)
    DIARY_ENTRIES_DIR.mkdir(parents=True, exist_ok=True)


def today_json_path(base_dir: Path, target: date) -> Path:
    return base_dir / f"{target:%Y}" / f"{target:%m}" / f"{target:%Y%m%d}.json"


def sec_to_hms(seconds: int | float) -> str:
    total = max(int(seconds or 0), 0)
    h, rem = divmod(total, 3600)
    m, s = divmod(rem, 60)
    return f"{h:02d}:{m:02d}:{s:02d}"


def yen(value: int | float) -> str:
    return f"{int(value or 0):,}円"


def summarize_today(target: date) -> dict[str, Any]:
    study_data = load_study_sessions_file(today_json_path(STUDY_LOGS_DIR, target))
    diary_data = load_diary_entry(target)

    duration = sum(float(item.get("duration_sec", 0) or 0) for item in study_data if isinstance(item, dict))
    try:
        rough_records = load_rough_study_records(ROOT)
    except (OSError, ValueError) as exc:
        st.warning(f"ざっくり記録を読み込めませんでした。{exc}")
    else:
        target_day = target.isoformat()
        duration += sum(
            row["duration_sec"] or 0 for row in rough_records if row["study_date"] == target_day
        )
    money = sum(float(item.get("money", 0) or 0) for item in study_data if isinstance(item, dict))
    mood = diary_data.get("mood") or "未記録"
    weather = diary_data.get("weather") or "未記録"
    return {
        "duration": duration,
        "money": money,
        "mood_weather": f"{mood} / {weather}",
        "investment": investment_total(diary_data),
    }


def render_home_feature_card(page: dict[str, str]) -> None:
    with st.container(border=True):
        path = page.get("path", "")
        if path and (ROOT / path).exists():
            st.page_link(path, label=page["title"])
        else:
            st.markdown(f"**{page['title']}**")
            st.caption("準備中")
        st.caption(page["description"])


def render_feature_group(title: str, items: list[dict[str, str]]) -> None:
    st.markdown(f"#### {title}")
    for index in range(0, len(items), 2):
        left, right = st.columns(2)
        with left:
            render_home_feature_card(items[index])
        if index + 1 < len(items):
            with right:
                render_home_feature_card(items[index + 1])


st.set_page_config(page_title=f"{BRAND_NAME} | ポータル", layout="wide")
ensure_dirs()
ab.inject_css(settings=PAGE_SETTINGS)
ab.sidemenu("メニューから各機能へ移動してください。", settings=PAGE_SETTINGS)

ab.topbar(BRAND_NAME, BRAND_TAGLINE_JA, eyebrow=BRAND_EXPANSION)

today = app_today()
if is_demo_mode():
    st.info(f"{demo_mode_label()} / 表示基準日: {today.year:04d}年{today.month:02d}月{today.day:02d}日")

summary = summarize_today(today)

st.subheader("本日のクイックサマリー")
cols = st.columns(4)
with cols[0]:
    ab.metric_block("今日の勉強時間", sec_to_hms(summary["duration"]), "本日記録済みの累計")
with cols[1]:
    ab.metric_block("今日の換算金額", yen(summary["money"]), "勉強時間の価値換算")
with cols[2]:
    ab.metric_block("今日の気分・天気", summary["mood_weather"], "日記から自動反映")
with cols[3]:
    ab.metric_block("今日の自己投資額", yen(summary["investment"]), "本日の費用ログ合計")

st.markdown("### 今日の入口")
ab.workspace_link()
ab.card(
    "まずは今日の記録・計画から",
    "学習計画、気分、カフェイン、自己投資、睡眠・体調、運動の簡易記録をまとめて扱えます。勉強セッション中の詳細は秒給カウンターで記録します。",
)

st.markdown("### 機能ガイド")
for group in portal_feature_groups():
    render_feature_group(group["title"], group["items"])
