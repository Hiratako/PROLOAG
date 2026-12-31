"""View a linked study calendar in Google Sheets."""
import re

import streamlit as st

from app_core.json_store import load_json_safe, JsonReadError
from app_core.settings_service import load_user_settings
from config import SETTINGS_DIR
import prolog_ui.components as ui


def render_linked_calendar() -> None:
    try:
        sheet = load_json_safe(SETTINGS_DIR / "calendar_sheet.json", {})
    except JsonReadError:
        st.warning("カレンダー②の連携設定を読み込めませんでした。")
        return

    spreadsheet_id = sheet.get("spreadsheet_id") if isinstance(sheet, dict) else None
    if not isinstance(spreadsheet_id, str) or not re.fullmatch(r"[A-Za-z0-9_-]{5,160}", spreadsheet_id):
        st.info("カレンダー②に表示するGoogleスプレッドシートが設定されていません。")
        return

    tabs = {
        tab["id"]: tab["title"]
        for tab in sheet.get("tabs", [])
        if isinstance(tab, dict) and type(tab.get("id")) is int and tab["id"] >= 0
        and isinstance(tab.get("title"), str) and tab["title"]
    } if isinstance(sheet.get("tabs"), list) else {}
    if not tabs:
        st.warning("表示するシートタブが設定されていません。")
        return

    select, action = st.columns([3, 2], vertical_alignment="bottom")
    with select:
        tab_id = st.selectbox("シート", list(tabs), format_func=tabs.__getitem__)
    base = f"https://docs.google.com/spreadsheets/d/{spreadsheet_id}"
    with action:
        st.link_button("Googleスプレッドシートで開く", f"{base}/edit#gid={tab_id}")
    st.caption("シートが表示されない場合は、上のボタンから閲覧権限のあるGoogleアカウントで開いてください。")
    st.iframe(f"{base}/htmlview?gid={tab_id}&single=true&headers=false", height=640)


settings = load_user_settings()
st.set_page_config(page_title="カレンダー②", layout="wide")
ui.inject_css(settings=settings)
ui.sidemenu(settings=settings)
ui.topbar("カレンダー②", "Googleスプレッドシートの学習ガントチャート")
render_linked_calendar()
