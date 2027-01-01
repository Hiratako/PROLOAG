"""Supplementary learning activities in the desktop-style preview."""

from datetime import datetime, timedelta

import streamlit as st

from app_core.study_log_service import load_study_sessions_by_date
from config import get_data_root
from prolog_ui import components as ui
from web_demo.data import REFERENCE_DATE


def render_study_trend(*, show_table: bool = False) -> None:
    root = get_data_root()
    rows = []
    for offset in reversed(range(7)):
        day = REFERENCE_DATE - timedelta(days=offset)
        records = load_study_sessions_by_date(day, root)
        minutes = round(sum(float(row.get("duration_sec", 0) or 0) for row in records) / 60, 1)
        rows.append({"日付": f"{day:%m/%d}", "学習時間（分）": minutes, "記録件数": len(records)})
    st.bar_chart(rows, x="日付", y="学習時間（分）", height=225)
    if show_table:
        st.dataframe(rows, hide_index=True)


def learning_performance() -> None:
    ui.topbar("学習パフォーマンス・条件分析", "勉強ログから、直近の学習の積み上がりを確認します。")
    st.subheader("直近7日の学習時間")
    render_study_trend(show_table=True)


def statistics_practice() -> None:
    ui.topbar("マイデータ統計演習", "学習ログを題材に、統計の計算と読み方を練習します。")
    values = [25, 40, 35, 0, 50]
    st.subheader("学習時間の平均を求める")
    st.caption("演習用の5日間の学習時間")
    st.dataframe([{"日": f"{i + 1}日目", "学習時間（分）": value} for i, value in enumerate(values)],
                 hide_index=True)
    answer = st.number_input("平均学習時間（分）", min_value=0.0, value=None, step=1.0)
    if st.button("答え合わせ", type="primary", disabled=answer is None):
        if answer == sum(values) / len(values):
            st.success("正解です。150分を5日で割ると30分です。")
        else:
            st.info("5日分の合計を日数で割ります。0分の日も1日として数えます。")


def article_english() -> None:
    ui.topbar("記事で英語", "短い英文を読み、要点と語句を確認します。")
    st.caption("体験用に作成した英文")
    st.subheader("Why a short review still helps")
    st.write(
        "Many learners wait until they have a long block of free time to review. "
        "A short review can help, too. Try explaining one idea in your own words, "
        "then write down what you were unable to explain. That note gives you a clear starting point next time."
    )
    with st.expander("要点と語句を確認"):
        st.write("短い復習でも、一つの考えを自分の言葉で説明してみると、次に見直す場所がはっきりします。")
        st.table([{"語句": "in your own words", "意味": "自分の言葉で"},
                  {"語句": "starting point", "意味": "出発点、取りかかる場所"}])


@st.fragment(run_every=1)
def _real_clock() -> None:
    st.metric("現在時刻", datetime.now().strftime("%H:%M:%S"))


def simple_clock() -> None:
    ui.topbar("ただの時計ページ", "時計を見ながら、今日の学習を進められます。")
    _real_clock()
