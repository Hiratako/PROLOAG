import streamlit as st

from app_core.audio_manager_ui import render_audio_manager
from app_core.settings_service import load_user_settings
from config import PROJECT_ROOT
import prolog_ui.components as ui


settings = load_user_settings()
st.set_page_config(page_title="Audio Manager", layout="wide")
ui.inject_css(settings=settings)
ui.sidemenu("音楽ファイルをローカルで整理。", settings=settings)
ui.topbar("Audio Manager", "音楽フォルダーの確認、変換・複製、ファイル名の整理を行います。")
render_audio_manager(PROJECT_ROOT)
