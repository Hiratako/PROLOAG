"""Daily rhythm table formatting and CSV output."""

from __future__ import annotations

from typing import Any

import pandas as pd


def seconds_label(seconds: int | float) -> str:
    if pd.isna(seconds):
        return "未記録"
    total = max(int(seconds or 0), 0)
    hours, rem = divmod(total, 3600)
    minutes = rem // 60
    return f"{hours}時間{minutes:02d}分"


def minutes_label(minutes: int | float) -> str:
    if pd.isna(minutes):
        return "未記録"
    total = max(int(minutes or 0), 0)
    hours, mins = divmod(total, 60)
    return f"{hours}時間{mins:02d}分" if hours else f"{mins}分"


def measured_label(value: Any, unit: str) -> str:
    return "未記録" if pd.isna(value) else f"{float(value):.2f}{unit}"


def display_table(df: pd.DataFrame, *, show_task_metrics: bool = True) -> pd.DataFrame:
    if df.empty:
        return pd.DataFrame()
    table = df.sort_values(
        "date",
        ascending=False,
        na_position="last",
        kind="stable",
    ).copy()
    table["日付"] = table["date"].dt.date.astype(str)
    table["勉強時間"] = table["study_duration_sec"].apply(seconds_label)
    table["夜勉強"] = table["night_study_hours"].map(lambda value: measured_label(value, "時間"))
    table["インプット"] = table["input_hours"].map(lambda value: measured_label(value, "時間"))
    table["アウトプット"] = table["output_hours"].map(lambda value: measured_label(value, "時間"))
    table["アウトプット比率"] = table["output_ratio"].map(lambda value: "-" if pd.isna(value) else f"{float(value):.1f}%")
    table["予定時間"] = table["planned_hours"].map(lambda value: measured_label(value, "時間"))
    if show_task_metrics:
        table["タスク達成率"] = table["task_completion_rate"].map(lambda value: "-" if pd.isna(value) else f"{float(value):.1f}%")
    table["睡眠時間"] = table["sleep_duration_min"].apply(lambda value: "-" if pd.isna(value) else minutes_label(value))
    table["ラン時間"] = table["running_duration_min"].apply(minutes_label)
    table["ラン距離"] = table["running_distance_km"].map(lambda value: measured_label(value, " km"))
    table["学習記録"] = table["study_recorded"].map({True: "あり", False: "未記録"})
    table["健康記録"] = table["health_recorded"].map({True: "あり", False: "未記録"})
    table["カフェイン記録"] = table["caffeine_recorded"].map({True: "あり", False: "未記録"})
    table.loc[table["caffeine_imputed_zero"], "カフェイン記録"] = "未記録（0mg扱い）"
    table["初回摂取"] = table["first_caffeine_hour"].map(
        lambda value: "-" if pd.isna(value) else f"{int(value):02d}:{int(round((float(value) % 1) * 60)) % 60:02d}"
    )
    table["最終摂取"] = table["last_caffeine_hour"].map(
        lambda value: "-" if pd.isna(value) else f"{int(value):02d}:{int(round((float(value) % 1) * 60)) % 60:02d}"
    )
    display_columns = [
        "日付",
        "カフェイン記録",
        "学習記録",
        "健康記録",
        "running_state",
        "caffeine_mg",
        "caffeine_band",
        "timed_caffeine_mg",
        "caffeine_untimed_mg",
        "caffeine_record_count",
        "初回摂取",
        "最終摂取",
        "caffeine_after_18_mg",
        "勉強時間",
        "study_session_count",
        "夜勉強",
        "インプット",
        "アウトプット",
        "アウトプット比率",
        "予定時間",
    ]
    if show_task_metrics:
        display_columns.append("タスク達成率")
    display_columns.extend(
        [
            "avg_effort",
            "睡眠時間",
            "sleep_quality",
            "morning_sleepiness",
            "focus_score",
            "fatigue",
            "stress",
            "ラン時間",
            "ラン距離",
            "running_avg_intensity",
            "running_avg_fatigue_after",
            "next_morning_sleepiness",
            "next_focus_score",
        ]
    )
    return table[display_columns].rename(
        columns={
            "caffeine_mg": "カフェインmg",
            "running_state": "ランニング記録",
            "caffeine_band": "カフェイン帯",
            "timed_caffeine_mg": "時刻付きmg",
            "caffeine_untimed_mg": "時刻不明mg",
            "caffeine_record_count": "摂取記録数",
            "caffeine_after_18_mg": "18時以降mg",
            "study_session_count": "学習セッション数",
            "avg_effort": "平均頑張り度",
            "sleep_quality": "睡眠の質",
            "morning_sleepiness": "朝の眠気",
            "focus_score": "集中しやすさ",
            "fatigue": "疲労感",
            "stress": "ストレス",
            "running_avg_intensity": "ラン平均きつさ",
            "running_avg_fatigue_after": "ラン後疲労",
            "next_morning_sleepiness": "翌朝眠気",
            "next_focus_score": "翌日集中しやすさ",
        }
    )


def to_csv_bytes(df: pd.DataFrame) -> bytes:
    return df.to_csv(index=False).encode("utf-8-sig")
