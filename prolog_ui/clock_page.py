from base64 import b64encode
from pathlib import Path

import streamlit as st


COMPONENT_DIR = Path(__file__).with_name("clock")


def render_clock() -> None:
    try:
        html = (COMPONENT_DIR / "clock.html").read_text(encoding="utf-8")
        css = (COMPONENT_DIR / "clock.css").read_text(encoding="utf-8")
        js = (COMPONENT_DIR / "clock.js").read_text(encoding="utf-8")
        assets = {
            name: "data:image/webp;base64,"
            + b64encode((COMPONENT_DIR / "assets" / f"{name}.webp").read_bytes()).decode("ascii")
            for name in ("london-day", "london", "room", "room-mint", "room-lavender", "room-cream")
        }
    except OSError:
        st.error("時計ページの素材を読み込めませんでした。")
        return

    clock = st.components.v2.component("proloag_clock", html=html, css=css, js=js)
    clock(key="proloag_clock", data={"assets": assets})
