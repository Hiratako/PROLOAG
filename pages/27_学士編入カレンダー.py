import streamlit as st

from app_core.medical_transfer_calendar_ui import render_calendar
from app_core.settings_service import load_user_settings
from config import PROJECT_ROOT
import prolog_ui.components as ui


settings = load_user_settings()
st.set_page_config(page_title="カレンダー", layout="wide")
ui.inject_css(settings=settings)
ui.sidemenu("医学部学士編入の予定を日付ごとに記録。", settings=settings)
ui.topbar("カレンダー", "医学部学士編入の学習・出願・模試の予定を、カレンダーで整理します。")
render_calendar(PROJECT_ROOT)
