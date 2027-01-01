"""The desktop portal and navigation over the Web preview's disposable data."""

from html import escape
import logging

import streamlit as st

from app_core.branding import BRAND_EXPANSION, BRAND_NAME, BRAND_TAGLINE_JA
from app_core.medical_transfer_calendar import load_calendar
from app_core.medical_transfer_calendar_ui import render_calendar
from app_core.navigation import (
    NAV_GROUPS,
    STUDY_MANAGEMENT_TITLE,
    hidden_sidebar_pages,
    portal_feature_groups,
    study_sidebar_sections,
)
from app_core.note_service import load_all_notes
from app_core.plan_service import load_daily_plan, update_task
from app_core.settings_service import load_user_settings
from app_core.study_log_service import load_study_sessions_by_date
from config import get_data_root
from prolog_ui import components as ui
from web_demo.app import about
from web_demo.catalog import LIFELOG_VIEWS, PRODUCT_VIEWS, VIEW_RENDER_LOCK, render_product_view
from web_demo.data import REFERENCE_DATE
from web_demo.full_preview_examples import (
    article_english,
    learning_performance,
    render_study_trend,
    simple_clock,
    statistics_practice,
)
from web_demo.full_preview_seed import prepare_sample_day
from web_demo.lifelog import render_lifelog_day
from web_demo.navigation import PAGE_PATHS_STATE_KEY, PAGES_STATE_KEY
from web_demo.sandbox import (
    SESSION_KEY,
    SandboxLimitError,
    ensure_session_sandbox,
    reset_session_sandbox,
    sandbox_context,
)


LOGGER = logging.getLogger(__name__)
SIDEBAR_WIDTH = 360
SEED_STATE_KEY = "_desktop_preview_sample"
HOBBY_TITLE = "Hobby & Tools"
TITLES_BY_PATH = {page["path"]: page["title"] for group in NAV_GROUPS for page in group["items"]}


def calendar_page() -> None:
    ui.topbar("カレンダー", "学習・模試・教材の予定を、月・週・日ごとに整理します。")
    render_calendar(get_data_root())


def _render_plan_panel() -> None:
    root = get_data_root()
    tasks = load_daily_plan(REFERENCE_DATE, root)["tasks"]
    if not tasks:
        st.info("今日のタスクがありません。")
    for task in tasks:
        done = task["status"] == "done"
        description, action = st.columns([3, 1.7], vertical_alignment="center")
        with description:
            st.write(f"{'✓ ' if done else ''}{task['title']}")
            st.caption(f"予定 {task.get('planned_minutes', 0)}分")
        with action:
            label = "未着手に戻す" if done else "完了する"
            if st.button(label, key=f"preview_workspace_task_{task['task_id']}"):
                if update_task(REFERENCE_DATE, task["task_id"], {"status": "not_started" if done else "done"}, root):
                    st.rerun()
                st.warning("タスクを確認できませんでした。")


def _render_log_panel() -> None:
    records = load_study_sessions_by_date(REFERENCE_DATE)
    if records:
        st.dataframe(
            [{"時刻": row["start_at"][11:16], "学習内容": row.get("memo", ""),
              "分": round(float(row.get("duration_sec", 0)) / 60, 1)} for row in records],
            hide_index=True,
        )
    else:
        st.info("今日の学習ログがありません。")


def _render_note_panel() -> None:
    notes = load_all_notes()
    if notes:
        st.table([{"ノート": row["title"]} for row in notes[:8]])
    else:
        st.info("ノートがありません。")


def _render_calendar_panel() -> None:
    render_calendar(get_data_root(), initial_view="day")


_PANELS = {
    "今日の記録・計画": ("today", _render_plan_panel),
    "カレンダー": ("calendar", _render_calendar_panel),
    "勉強ログ": ("logs", _render_log_panel),
    "ノート・知識ベース": ("notes", _render_note_panel),
}


def workspace_page() -> None:
    ui.topbar("左右表示", "同じ体験データを使いながら、2つの画面を横に並べます。")
    pages = st.session_state[PAGES_STATE_KEY]
    left_control, right_control = st.columns(2)
    with left_control:
        left = st.selectbox("左の画面", list(_PANELS), key="preview_left_pane")
    with right_control:
        right = st.selectbox("右の画面", [name for name in _PANELS if name != left], key="preview_right_pane")
    with st.container(key="desktop_preview_workspace"):
        left_pane, right_pane = st.columns(2)
        for column, name in ((left_pane, left), (right_pane, right)):
            with column, st.container(border=True):
                route, render = _PANELS[name]
                st.subheader(name)
                st.page_link(pages[route], label="この画面を単独で開く")
                render()


def _reference_page(route: str):
    def display():
        render_product_view(route, include_lifelog=True)

    display.__name__ = "preview_" + route.replace("-", "_")
    return display


_EXTRA_PAGES = {
    "calendar": ("pages/27_学士編入カレンダー.py", calendar_page),
    "performance": ("pages/17_学習パフォーマンス・条件分析.py", learning_performance),
    "statistics": ("pages/05_高度AI分析.py", statistics_practice),
    "articles": ("pages/25_記事で英語.py", article_english),
    "clock": ("pages/24_時計.py", simple_clock),
}
_PATHS_BY_ROUTE = {
    **{route: f"pages/{filename}" for route, filename in PRODUCT_VIEWS.items()},
    **{route: f"pages/{filename}" for route, filename in LIFELOG_VIEWS.items()},
    **{route: entry[0] for route, entry in _EXTRA_PAGES.items()},
}
_DESCRIPTIONS = {
    "today": "今日の学習タスクと復習を確認し、進み具合を記録します。",
    "timer": "取り組んだ時間を計測し、勉強ログに残します。",
    "calendar": "月・週・日ごとに予定を見たり、追加や完了を試せます。",
    "performance": "この体験中の記録を含め、直近の学習時間を見ます。",
    "statistics": "架空の学習ログを使った統計演習を解けます。",
    "articles": "短い見本の英文と要点を読みます。",
    "clock": "現在の時刻を大きく表示します。",
    "diary": "日記や気分、自己投資を記録し、同日の睡眠や運動を確認します。",
    "life": "睡眠・体調、運動と学習の推移を日付で見比べます。",
}


def preview_home() -> None:
    pages = st.session_state[PAGES_STATE_KEY]
    paths = st.session_state[PAGE_PATHS_STATE_KEY]
    ui.topbar(BRAND_NAME, BRAND_TAGLINE_JA, eyebrow=BRAND_EXPANSION)
    st.info(f"架空の学習・生活ログ180日分 · 基準日 {REFERENCE_DATE:%Y年%m月%d日}。"
            "このタブで保存した記録は、各ログと集計に反映されます。")

    records = load_study_sessions_by_date(REFERENCE_DATE)
    tasks = load_daily_plan(REFERENCE_DATE)["tasks"]
    done_count = sum(task["status"] == "done" for task in tasks)
    seconds = int(sum(float(row.get("duration_sec", 0) or 0) for row in records))
    money = int(sum(float(row.get("money", 0) or 0) for row in records))
    appointments = load_calendar(get_data_root())
    month_count = sum(len(items) for day, items in appointments.items()
                      if day and (day.year, day.month) == (REFERENCE_DATE.year, REFERENCE_DATE.month))
    st.subheader("本日のクイックサマリー")
    metrics = (
        ("今日の勉強時間", f"{seconds // 3600:02d}:{seconds % 3600 // 60:02d}:{seconds % 60:02d}", "本日記録済みの累計"),
        ("今日の換算金額", f"{money:,}円", "架空の時給による換算"),
        ("今日の計画", f"{done_count}/{len(tasks)}件", "完了したタスク"),
        ("今月の予定", f"{month_count}件", "カレンダーに登録済み"),
    )
    for column, (label, value, caption) in zip(st.columns(4), metrics):
        with column:
            ui.metric_block(label, value, caption)

    study, life = st.columns(2)
    with study, st.container(border=True):
        st.subheader("今日の勉強ログ")
        st.caption(f"保存済み {len(records)}件")
        for record in sorted(records, key=lambda row: row["start_at"], reverse=True)[:3]:
            hour = record["start_at"][11:16]
            minutes, seconds = divmod(int(record["duration_sec"]), 60)
            duration = f"{minutes}分" if seconds == 0 else f"{minutes}分{seconds:02d}秒"
            ui.card(record.get("memo") or "学習セッション", f"{hour}　{duration}")
        st.page_link(pages["logs"], label="勉強ログを開く")
    with life, st.container(border=True):
        st.subheader("今日のライフログ")
        render_lifelog_day(REFERENCE_DATE)
        st.page_link(pages["life"], label="生活・健康ダッシュボードを開く")

    st.subheader("今日の入口")
    with st.container(border=True):
        st.page_link(pages["today"], label="今日の記録・計画から始める", icon=":material/arrow_forward:")
        left, middle, right = st.columns(3)
        for column, route, label in ((left, "calendar", "カレンダー"), (middle, "timer", "秒給カウンター"),
                                     (right, "workspace", "左右表示")):
            with column:
                st.page_link(pages[route], label=label)

    st.subheader("直近7日の学習時間")
    render_study_trend()
    st.page_link(pages["study"], label="可視化ダッシュボードを開く")

    st.subheader("機能ガイド")
    routes = {path: route for route, path in _PATHS_BY_ROUTE.items()}
    for group in portal_feature_groups():
        visible = [item for item in group["items"] if item["path"] in paths]
        if not visible:
            continue
        st.markdown(f"#### {group['title']}")
        for index in range(0, len(visible), 2):
            for column, item in zip(st.columns(2), visible[index:index + 2]):
                with column, st.container(border=True):
                    st.page_link(paths[item["path"]], label=item["title"])
                    st.caption(_DESCRIPTIONS.get(routes[item["path"]], item["description"]))


def preview_about() -> None:
    about(lifelog_available=True)


def hobby_overview() -> None:
    ui.topbar(HOBBY_TITLE, "PC版のPROLOAGで利用できるツールを紹介します。")
    tools = next(group["items"] for group in portal_feature_groups() if group["title"] == HOBBY_TITLE)
    for index in range(0, len(tools), 2):
        for column, tool in zip(st.columns(2), tools[index:index + 2]):
            with column:
                ui.card(tool["title"], tool["description"])


def _make_pages() -> dict:
    pages = {
        "welcome": st.Page(preview_home, title="PROLOAG ポータル", default=True),
        "workspace": st.Page(workspace_page, title="左右表示", url_path="workspace"),
        "hobby": st.Page(hobby_overview, title=HOBBY_TITLE, url_path="hobby"),
        "about": st.Page(preview_about, title="このDemoについて", url_path="about"),
    }
    for route, path in _PATHS_BY_ROUTE.items():
        render = _EXTRA_PAGES[route][1] if route in _EXTRA_PAGES else _reference_page(route)
        pages[route] = st.Page(render, title=TITLES_BY_PATH[path], url_path=route)
    return pages


def _sidebar(pages: dict, selected: str, token: str) -> None:
    paths = st.session_state[PAGE_PATHS_STATE_KEY]
    hidden = hidden_sidebar_pages(load_user_settings())

    def show_links(items):
        for item in items:
            st.page_link(paths[item["path"]], label=item["title"])

    with st.sidebar:
        st.markdown(f'<div class="ab-sidebar-title">{escape(BRAND_NAME)} Navigation</div>', unsafe_allow_html=True)
        st.toggle("ダークモード", value=ui.is_dark_theme(), key=ui.THEME_TOGGLE_KEY,
                  on_change=ui._theme_toggle_changed)
        st.divider()
        st.page_link(pages["welcome"], label="PROLOAG ポータル")
        st.page_link(pages["workspace"], label="左右表示")
        st.divider()
        for group in NAV_GROUPS:
            title = group["title"]
            if title == HOBBY_TITLE:
                st.page_link(pages["hobby"], label=title)
                continue
            items = [item for item in group["items"] if item["path"] in paths and item["path"] not in hidden]
            if not items:
                continue
            if title == STUDY_MANAGEMENT_TITLE:
                st.markdown(f'<div class="ab-sidebar-group">{escape(title)}</div>', unsafe_allow_html=True)
                for section in study_sidebar_sections(items):
                    key = section["key"]
                    links = section["items"]
                    if section["collapsible"]:
                        active = any(paths[item["path"]].url_path == selected for item in links)
                        with st.expander(section["title"], expanded=key == "routine" or active,
                                         key=f"study_foldout_{key}"):
                            with st.container(key=f"study_link_list_{key}", gap=None):
                                show_links(links)
                    else:
                        st.caption(section["title"])
                        show_links(links)
            else:
                active = any(paths[item["path"]].url_path == selected for item in items)
                with st.expander(title, expanded=active, key=f"sidebar_group_{title}"):
                    show_links(items)
        st.divider()
        st.page_link(pages["about"], label="このDemoについて")
        with st.expander("体験データを最初に戻す"):
            confirm = st.checkbox("このタブの操作内容をリセットする", key=f"preview_reset_confirm_{token}")
            if st.button("体験をリセット", disabled=not confirm, key=f"preview_reset_{token}"):
                replacement = reset_session_sandbox()
                st.session_state.clear()
                st.session_state[SESSION_KEY] = replacement
                st.rerun()


def run() -> None:
    st.set_page_config(page_title=f"{BRAND_NAME} | Web体験版", page_icon="📘", layout="wide",
                       initial_sidebar_state=SIDEBAR_WIDTH)
    try:
        handle = ensure_session_sandbox()
        if st.session_state.get(SEED_STATE_KEY) != handle.token:
            with sandbox_context(handle) as root:
                prepare_sample_day(root)
            st.session_state[SEED_STATE_KEY] = handle.token
    except SandboxLimitError:
        st.warning("ただいま体験中の利用者が多いため、少し時間をおいて再試行してください。")
        if st.button("再試行", type="primary"):
            st.rerun()
        return
    except (OSError, ValueError, RuntimeError):
        LOGGER.exception("Could not prepare the desktop-style preview")
        st.error("体験データを準備できませんでした。")
        if st.button("再試行", type="primary"):
            st.rerun()
        return

    with sandbox_context(handle):
        pages = _make_pages()
        st.session_state[PAGES_STATE_KEY] = pages
        st.session_state[PAGE_PATHS_STATE_KEY] = {path: pages[route] for route, path in _PATHS_BY_ROUTE.items()}
        selected = st.navigation(list(pages.values()), position="hidden")
        with VIEW_RENDER_LOCK:
            ui.inject_css()
        _sidebar(pages, selected.url_path, handle.token)
        selected.run()
