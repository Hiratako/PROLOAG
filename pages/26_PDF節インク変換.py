import streamlit as st

from app_core.pdf_ink_saver_ui import render_pdf_ink_saver
from app_core.settings_service import load_user_settings
from config import PROJECT_ROOT
import prolog_ui.components as ui


settings = load_user_settings()
st.set_page_config(page_title="PDF節インク変換", layout="wide")
ui.inject_css(settings=settings)
ui.sidemenu("教材PDFを印刷しやすく。", settings=settings)
ui.topbar("PDF節インク変換", "スキャンや撮影の影・裏写りを抑え、印刷用PDFを作ります。",
          eyebrow="HOBBY & TOOLS")
render_pdf_ink_saver(PROJECT_ROOT)
