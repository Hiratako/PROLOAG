import streamlit as st

import prolog_ui.components as ab
from app_core.settings_service import load_user_settings
from prolog_ui.clock_page import render_clock


PAGE_TITLE = "ただの時計ページ"


st.set_page_config(page_title=PAGE_TITLE, layout="wide")
settings = load_user_settings()
ab.inject_css(settings=settings)
ab.sidemenu(settings=settings)
ab.topbar(PAGE_TITLE, "好きな風景を選び、現在時刻を表示します。")
render_clock()
