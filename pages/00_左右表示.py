import streamlit as st

from app_core.settings_service import load_user_settings
from prolog_ui import components as ui
from prolog_ui.split_workspace import render_workspace


settings = load_user_settings()
st.set_page_config(page_title="左右表示", layout="wide", initial_sidebar_state="collapsed")
ui.inject_css(settings=settings, sidebar_width=None)
ui.sidemenu(settings=settings)
st.html("""
<style>
.stMainBlockContainer:has(.st-key-workspace_shell) {
    max-width: none;
    padding: 3.45rem clamp(.45rem, .8vw, .9rem) .45rem;
}
.stMainBlockContainer:has(.st-key-workspace_shell) > [data-testid="stVerticalBlock"] {
    gap: .35rem;
}
</style>
""")
with st.container(key="workspace_shell", gap="small"):
    render_workspace()
