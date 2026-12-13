import streamlit as st

from app_core.article_english_ui import render_article_english
from app_core.settings_service import load_user_settings
from config import PROJECT_ROOT
from prolog_ui import components as ab


settings = load_user_settings()
st.set_page_config(page_title="記事で英語", layout="wide")
ab.inject_css(settings=settings)
ab.sidemenu("記事で英語", settings=settings)
st.title("記事で英語")
render_article_english(PROJECT_ROOT)
