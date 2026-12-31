from __future__ import annotations

import time
from collections import Counter
from datetime import date, datetime
from app_core.app_clock import app_today
from pathlib import Path
from typing import Any

import streamlit as st

import prolog_ui.components as ab
from app_core.health_service import ALCOHOL_YESTERDAY_CHOICES, get_health_log_path
from app_core.master_snapshot import MasterSnapshot
from app_core.rough_study_service import rough_study_path
from app_core.json_store import load_json_safe, record_json_files
from app_core.settings_service import load_user_settings
from app_core.timer_workspace import attach_timer_workspace, remember_timer_inputs, restore_timer_inputs, timer_operation
from app_core.study_log_service import append_study_session, calculate_session_money_with_daily_total, reserved_study_session_ids
from app_core.timer_study_summary import (
    StudyGroups, add_study_seconds, load_rough_study_groups, planned_study_groups,
    study_group, subject_study_seconds, timed_study_groups,
)
from config import STUDY_LOGS_DIR
from master_ui import render_master_quick_add
from app_core.study_category_service import study_category_options
from prolog_ui.timer_miniwindow import render_timer_miniwindow
from data_utils import (
    create_note_from_session,
    generate_id,
    link_notes_to_session,
    link_session_to_plan_task,
    load_all_notes,
    load_daily_plan,
    load_study_sessions_file,
)


ROOT = Path(__file__).resolve().parents[1]


def sec_to_hms(seconds: int | float) -> str:
    total = max(int(seconds or 0), 0)
    h, rem = divmod(total, 3600)
    m, s = divmod(rem, 60)
    return f"{h:02d}:{m:02d}:{s:02d}"


def minutes_text(seconds: int | float) -> str:
    total_min = max(int(round(float(seconds or 0) / 60)), 0)
    h, m = divmod(total_min, 60)
    return f"{h}時間{m:02d}分" if h else f"{m}分"


def yen(value: int | float) -> str:
    return f"{int(value or 0):,}円"


def clean_dict(data: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in data.items() if v not in (None, "", [])}


def calc_money(
    seconds: float,
    hourly_rate: float,
    overtime_enabled: bool,
    threshold_hours: float,
    multiplier: float,
    start_at: datetime | None = None,
    *,
    sessions: list[dict[str, Any]] | None = None,
) -> tuple[float, float, float]:
    session_start = start_at or datetime.now()
    session = {
        "start_at": session_start.isoformat(timespec="seconds"),
        "duration_sec": seconds,
        "hourly_rate": hourly_rate,
    }
    money = calculate_session_money_with_daily_total(
        session,
        sessions if sessions is not None else load_sessions(daily_path(session_start)),
        hourly_rate=hourly_rate,
        overtime_enabled=overtime_enabled,
        threshold_hours=threshold_hours,
        multiplier=multiplier,
    )
    return money["money"], money["normal_money"], money["overtime_money"]


def study_log_path(target: date | datetime) -> Path:
    target_date = target.date() if isinstance(target, datetime) else target
    return STUDY_LOGS_DIR / f"{target_date:%Y}" / f"{target_date:%m}" / f"{target_date:%Y%m%d}.json"


def daily_path(start_at: datetime) -> Path:
    return study_log_path(start_at)


def load_sessions(path: Path) -> list[dict[str, Any]]:
    return load_study_sessions_file(path)


@st.cache_data(show_spinner=False, max_entries=4)
def _cached_rough_study_groups(root: Path, signature: tuple[int, int, int]) -> dict[date, StudyGroups]:
    return load_rough_study_groups(root)


def _rough_study_groups() -> dict[date, StudyGroups]:
    try:
        info = rough_study_path(ROOT).stat()
        # The one-second display only re-parses the saved batch after a change.
        return _cached_rough_study_groups(ROOT, (info.st_mtime_ns, info.st_size, info.st_ino))
    except FileNotFoundError:
        return {}
    except (ValueError, OSError) as exc:
        st.warning(f"ざっくり記録を読み込めませんでした。{exc}")
        return {}


def load_day_totals(target: date, *, sessions: list[dict[str, Any]] | None = None) -> tuple[StudyGroups, float]:
    if sessions is None:
        sessions = load_sessions(study_log_path(target))
    total_money = sum(float(item.get("money", 0) or 0) for item in sessions if isinstance(item, dict))
    return timed_study_groups(sessions, _rough_study_groups().get(target, {})), total_money


def get_daily_health(target: date) -> dict[str, Any]:
    path = get_health_log_path(target)
    # Read only stored values. Health form defaults are not recorded measurements.
    health = load_json_safe(path, {}) if path.exists() else {}
    return health if isinstance(health, dict) else {}


def get_daily_sleep_hours(health: dict[str, Any]) -> float | None:
    sleep = health.get("sleep")
    recorded = sleep.get("sleep_duration_min") if isinstance(sleep, dict) else None
    if recorded is None or isinstance(recorded, bool):
        return None
    try:
        minutes = float(recorded)
    except (TypeError, ValueError):
        return None
    if not 0 <= minutes <= 24 * 60:
        return None
    return round(minutes / 60, 2)


def load_all_totals() -> tuple[float, float]:
    total_sec = 0.0
    total_money = 0.0
    for path in record_json_files(STUDY_LOGS_DIR):
        for item in load_sessions(path):
            if isinstance(item, dict):
                total_sec += float(item.get("duration_sec", 0) or 0)
                total_money += float(item.get("money", 0) or 0)
    return total_sec + sum(sum(groups.values()) for groups in _rough_study_groups().values()), total_money


def ensure_session_id(session: dict[str, Any]) -> None:
    start_at = datetime.fromisoformat(session["start_at"])
    path = daily_path(start_at)
    existing_ids = reserved_study_session_ids(ROOT) | {item.get("session_id", "") for item in load_sessions(path) if isinstance(item, dict)}
    if not session.get("session_id"):
        session["session_id"] = generate_id("session", session["start_at"], existing_ids)
    session["linked_note_ids"] = session.get("linked_note_ids") or []


def append_session(session: dict[str, Any]) -> Path:
    return append_study_session(session, ROOT)


def note_template(session: dict[str, Any]) -> str:
    duration_min = round(float(session.get("duration_sec", 0) or 0) / 60, 1)
    start_at = datetime.fromisoformat(session["start_at"])
    return (
        "# 学習メモ\n\n"
        "## 学習内容\n\n\n"
        "## 理解できたこと\n\n\n"
        "## 不明点\n\n\n"
        "## 次回復習したいこと\n\n\n"
        "## 関連セッション\n\n"
        f"- session_id: {session.get('session_id', '')}\n"
        f"- 学習時間: {duration_min}分\n"
        f"- 記録日: {start_at:%Y-%m-%d}\n"
    )


def master_options(items: list[dict[str, Any]], id_key: str) -> dict[str, str]:
    options = {"未設定": ""}
    for item in items:
        options[f"{item.get('name', '名称未設定')} [{item.get(id_key, '')}]"] = item.get(id_key, "")
    return options


def selected_label(options: dict[str, str], value: str | None) -> str:
    for label, item_id in options.items():
        if item_id == (value or ""):
            return label
    return next(iter(options))


def ensure_selectbox_value(key: str, options: dict[str, str]) -> None:
    if key in st.session_state and st.session_state[key] not in options:
        del st.session_state[key]


def select_master_label(label: str, options: dict[str, str], key: str, value: str | None) -> str:
    ensure_selectbox_value(key, options)
    labels = list(options.keys())
    default_label = selected_label(options, value)
    default_index = labels.index(default_label) if default_label in labels else 0
    return st.selectbox(label, labels, index=default_index, key=key)


def master_selects(prefix: str, record: dict[str, Any], snapshot: MasterSnapshot) -> dict[str, str]:
    project_options = master_options(snapshot.active("projects"), "project_id")
    project_label = select_master_label("プロジェクト", project_options, f"{prefix}_project", record.get("project_id"))
    project_id = project_options[project_label]

    subject_options = master_options(snapshot.active("subjects", project_id=project_id or None), "subject_id")
    subject_label = select_master_label("科目", subject_options, f"{prefix}_subject", record.get("subject_id"))
    subject_id = subject_options[subject_label]

    material_items = snapshot.active("materials", project_id=project_id or None, subject_id=subject_id or None) if subject_id else []
    material_options = master_options(material_items, "material_id")
    material_label = select_master_label("教材", material_options, f"{prefix}_material", record.get("material_id"))
    material_id = material_options[material_label]

    unit_items = snapshot.active("units", project_id=project_id or None, subject_id=subject_id or None, material_id=material_id or None) if material_id else []
    unit_options = master_options(unit_items, "unit_id")
    unit_label = select_master_label("単元", unit_options, f"{prefix}_unit", record.get("unit_id"))
    return {"project_id": project_id, "subject_id": subject_id, "material_id": material_id, "unit_id": unit_options[unit_label]}


def timer_clock():
    clock = st.session_state.get("_proloag_timer_clock")
    return clock if clock is not None else st.session_state


def init_state() -> None:
    defaults = {
        "running": False,
        "miniwindow_control_revision": 0,
        "start_perf": None,
        "start_at": None,
        "accumulated_sec": 0.0,
        "display_adjust_sec": 0,
        "pending_session": None,
        "goal_toasted": False,
        "last_interleaving_index": 0,
        "selected_plan_task_id": "",
        "selected_plan_task_date": "",
        "condition_sleep_hours_source_date": None,
        "condition_sleep_hours_source_value": None,
        "condition_alcohol_session_day": None,
    }
    for key, value in defaults.items():
        timer_clock().setdefault(key, st.session_state.get(key, value))


def init_timer_settings(settings: dict[str, Any]) -> None:
    timer = settings.get("timer", {})
    defaults = {
        "hourly_rate": int(timer.get("hourly_rate", 2000)),
        "overtime_enabled": bool(timer.get("overtime_enabled", True)),
        "overtime_multiplier": float(timer.get("overtime_multiplier", 1.25)),
        "overtime_threshold": float(timer.get("overtime_threshold_hours", 8.0)),
        "goal_minutes": int(timer.get("goal_minutes", 120)),
        "interleaving_enabled": bool(timer.get("interleaving_enabled", True)),
        "interleaving_minutes": int(timer.get("interleaving_minutes", 120)),
    }
    for key, value in defaults.items():
        st.session_state.setdefault(key, value)


def init_daily_condition_defaults() -> tuple[float | None, date, bool]:
    today = app_today()
    # Use the date of an ongoing or unsaved session even when midnight passes.
    if timer_clock().start_at is not None or timer_clock().pending_session:
        alcohol_day = timer_clock().condition_alcohol_session_day or today
        timer_clock().condition_alcohol_session_day = alcohol_day
    else:
        alcohol_day = today
        timer_clock().condition_alcohol_session_day = None
    health = get_daily_health(alcohol_day)
    sleep_day = alcohol_day.isoformat()
    source_value = get_daily_sleep_hours(health)
    previous_source_value = timer_clock().get("condition_sleep_hours_source_value")
    if (
        timer_clock().get("condition_sleep_hours_source_date") != sleep_day
        or "condition_sleep_hours" not in st.session_state
        or st.session_state.get("condition_sleep_hours") == previous_source_value
    ):
        st.session_state.condition_sleep_hours = source_value
    timer_clock().condition_sleep_hours_source_date = sleep_day
    timer_clock().condition_sleep_hours_source_value = source_value

    condition = health.get("condition")
    default_alcohol = condition.get("alcohol_yesterday", "") if isinstance(condition, dict) else ""
    if default_alcohol not in ALCOHOL_YESTERDAY_CHOICES:
        default_alcohol = ""
    override_day, override = st.session_state.get("condition_alcohol_override", (None, ""))
    uses_default = override_day != alcohol_day
    selection = default_alcohol if uses_default else override
    if st.session_state.get("condition_alcohol") != selection:
        st.session_state.condition_alcohol = selection
    return source_value, alcohol_day, bool(default_alcohol and uses_default)


def remember_alcohol_override(target: date) -> None:
    st.session_state.condition_alcohol_override = (target, st.session_state.condition_alcohol)


def clear_session_effort_and_sleep() -> None:
    scope = st.session_state.get("_proloag_timer_workspace")
    for key in ("condition_effort", "condition_sleep_hours"):
        st.session_state.pop(key, None)
        if scope is not None:
            scope.inputs.pop(key, None)


def current_elapsed() -> float:
    elapsed = float(timer_clock().accumulated_sec)
    if timer_clock().running and timer_clock().start_perf is not None:
        elapsed += time.perf_counter() - float(timer_clock().start_perf)
    return max(elapsed + int(timer_clock().display_adjust_sec), 0)


def freeze_pending() -> None:
    duration = int(current_elapsed())
    if duration <= 0 and not timer_clock().pending_session:
        return
    now = datetime.now()
    start_at = timer_clock().start_at or now
    shared = st.session_state.get("_proloag_timer_workspace")
    pricing = shared.inputs if shared is not None else st.session_state
    total_money, normal_money, overtime_money = calc_money(
        duration, pricing["hourly_rate"], pricing["overtime_enabled"],
        pricing["overtime_threshold"], pricing["overtime_multiplier"], start_at,
    )
    previous = timer_clock().pending_session or {}
    timer_clock().pending_session = {
        "start_at": start_at.isoformat(timespec="seconds"),
        "end_at": now.isoformat(timespec="seconds"),
        "duration_sec": int(duration),
        "money": round(total_money),
        "normal_money": round(normal_money),
        "overtime_money": round(overtime_money),
        "hourly_rate": pricing["hourly_rate"],
        "linked_task_id": timer_clock().get("selected_plan_task_id") or "",
        "linked_task_date": (timer_clock().get("selected_plan_task_date") or previous.get("linked_task_date") or start_at.date().isoformat()) if timer_clock().get("selected_plan_task_id") else "",
        **{key: previous[key] for key in ("session_id", "_save_operation_id") if key in previous},
    }


def update_pending_duration(duration: float) -> None:
    """Update the unsaved duration and price without changing its timestamps."""
    session = dict(timer_clock().pending_session)
    duration = max(int(duration), 0)
    total_money, normal_money, overtime_money = calc_money(
        duration,
        session.get("hourly_rate", st.session_state.hourly_rate),
        st.session_state.overtime_enabled,
        st.session_state.overtime_threshold,
        st.session_state.overtime_multiplier,
        datetime.fromisoformat(session["start_at"]),
    )
    session.update({
        "duration_sec": duration,
        "money": round(total_money),
        "normal_money": round(normal_money),
        "overtime_money": round(overtime_money),
    })
    timer_clock().pending_session = session


@timer_operation
def adjust_elapsed(delta: int) -> None:
    if not timer_clock().running and timer_clock().pending_session:
        paused = timer_clock().start_at is not None
        elapsed = current_elapsed() if paused else float(timer_clock().pending_session["duration_sec"])
        duration = max(elapsed + delta, 0.0)
        update_pending_duration(duration)
        timer_clock().accumulated_sec = duration if paused else 0.0
        timer_clock().display_adjust_sec = 0
        return

    # Fold any adjustment into the elapsed time once, without negative debt.
    timer_clock().accumulated_sec = max(current_elapsed() + delta, 0.0)
    timer_clock().display_adjust_sec = 0
    if timer_clock().running:
        timer_clock().start_perf = time.perf_counter()
    elif timer_clock().start_at is not None:
        freeze_pending()


def summary_project_labels(context: dict[str, Any], groups: StudyGroups) -> dict[str | None, str]:
    names = context.get("projects", {})
    identifiers = dict.fromkeys([*context.get("active_projects", []), *(project for project, _ in groups if project)])
    labels = {key: names.get(key, "未登録のプロジェクト") for key in identifiers}
    duplicates = Counter([*labels.values(), "全プロジェクト", "プロジェクト未設定"])
    return {
        None: "全プロジェクト",
        **{key: f"{name} [{key}]" if duplicates[name] > 1 else name for key, name in labels.items()},
        "": "プロジェクト未設定",
    }


def remember_summary_option(widget_key: str, setting_key: str) -> None:
    st.session_state[setting_key] = st.session_state[widget_key]


def render_daily_study_total(
    saved: StudyGroups, current: StudyGroups, live_group: tuple[str, str], elapsed: int,
    context: dict[str, Any],
) -> str | None:
    labels = summary_project_labels(context, current)
    preferred = st.session_state.get("timer_summary_project_choice")
    if preferred not in labels:
        preferred = None
    if st.session_state.get("timer_display_project") not in labels:
        st.session_state.pop("timer_display_project", None)
    metric_slot = st.container()
    project_id = st.selectbox(
        "表示するプロジェクト", list(labels), index=list(labels).index(preferred), format_func=labels.__getitem__,
        key="timer_display_project", on_change=remember_summary_option,
        args=("timer_display_project", "timer_summary_project_choice"),
        help="今日の累計と科目別内訳の表示範囲を切り替えます。",
    )
    selected_total = sum(subject_study_seconds(current, project_id).values())
    saved_total = sum(subject_study_seconds(saved, project_id).values())
    caption = [f"保存済み {sec_to_hms(saved_total)}"]
    if project_id is not None:
        caption.append(f"全プロジェクト {sec_to_hms(sum(current.values()))}")
    if elapsed > 0 and (project_id is None or live_group[0] == project_id):
        caption.append("計測中・一時停止分を含む")
    with metric_slot:
        ab.metric_block("今日の累計勉強時間", sec_to_hms(selected_total), " / ".join(caption))
    return project_id


def render_subject_breakdown(
    groups: StudyGroups, project_id: str | None, target: date, context: dict[str, Any],
) -> None:
    if not st.toggle(
        "科目別の内訳を表示", value=st.session_state.get("timer_summary_show_subjects", False),
        key="timer_show_subject_breakdown", on_change=remember_summary_option,
        args=("timer_show_subject_breakdown", "timer_summary_show_subjects"),
    ):
        return
    planned = context.get("planned") if target == context.get("plan_day") else None
    totals = subject_study_seconds(groups, project_id, planned)
    if not totals:
        st.caption("この範囲には勉強時間の記録がありません。")
        return
    subjects = context.get("subjects", {})
    names = {key: subjects.get(key, "未登録の科目") if key else "科目未設定" for key in totals}
    duplicates = Counter(names.values())
    names = {key: f"{name} [{key}]" if key and duplicates[name] > 1 else name for key, name in names.items()}
    total = sum(totals.values())
    rows = [
        {"科目": names[key], "勉強時間": sec_to_hms(seconds), "割合": seconds / total if total else 0.0}
        for key, seconds in sorted(totals.items(), key=lambda item: (-item[1], names[item[0]], item[0]))
    ]
    st.dataframe(
        rows, hide_index=True, width="stretch",
        column_config={"割合": st.column_config.ProgressColumn("割合", min_value=0, max_value=1, format="percent")},
    )


def render_realtime() -> None:
    elapsed = int(current_elapsed())
    start_at = timer_clock().start_at or datetime.combine(app_today(), datetime.now().time())
    # Share only within this tick; the next tick and saving still read afresh.
    saved_sessions = load_sessions(daily_path(start_at))
    current_money, normal_money, overtime_money = calc_money(
        elapsed,
        st.session_state.hourly_rate,
        st.session_state.overtime_enabled,
        st.session_state.overtime_threshold,
        st.session_state.overtime_multiplier,
        start_at,
        sessions=saved_sessions,
    )
    current_money = round(current_money)
    normal_money = round(normal_money)
    overtime_money = round(overtime_money)
    saved_groups, saved_money = load_day_totals(start_at.date(), sessions=saved_sessions)
    context = st.session_state.get("timer_daily_summary", {})
    live_group = context.get("live_group", ("", ""))
    current_groups = saved_groups.copy()
    add_study_seconds(current_groups, live_group, elapsed)
    today_total_sec = sum(current_groups.values())
    today_total_money = saved_money + current_money
    goal_sec = max(int(st.session_state.goal_minutes) * 60, 1)
    progress = min(today_total_sec / goal_sec, 1.0)

    if progress >= 1 and not timer_clock().goal_toasted:
        st.toast("今日の目標時間に到達しました。")
        timer_clock().goal_toasted = True

    if st.session_state.interleaving_enabled:
        interval = max(int(st.session_state.interleaving_minutes) * 60, 1)
        current_index = int(elapsed // interval)
        if elapsed > 0 and current_index > timer_clock().last_interleaving_index:
            timer_clock().last_interleaving_index = current_index
            st.toast("トピック切り替えのタイミングです。")

    cols = st.columns(4)
    with cols[0]:
        ab.metric_block("現在セッション", sec_to_hms(elapsed), "画面上の計測時間")
    with cols[1]:
        selected_project = render_daily_study_total(saved_groups, current_groups, live_group, elapsed, context)
    with cols[2]:
        ab.metric_block("現在セッション換算", yen(current_money), f"通常 {yen(normal_money)} / 残業 {yen(overtime_money)}")
    with cols[3]:
        ab.metric_block("今日の換算金額", yen(today_total_money), f"目標達成率 {progress * 100:.1f}%")
    st.progress(progress)
    render_subject_breakdown(current_groups, selected_project, start_at.date(), context)


@st.fragment(run_every="1s")
@timer_operation
def ticking_realtime() -> None:
    clock = timer_clock()
    revision = clock.miniwindow_control_revision
    if st.session_state.get("_timer_controls_revision", revision) != revision:
        st.rerun()
    render_realtime()
    # Keep one component identity across start/pause and refresh paused prices too.
    command = render_timer_miniwindow(
        current_elapsed(), bool(clock.running),
        control_revision=revision,
        can_resume=not clock.running and clock.start_at is not None,
        session_started_at=clock.start_at.isoformat() if clock.start_at is not None else None,
    )
    if apply_miniwindow_control(command):
        # The controls and unsaved form live outside this one-second fragment.
        st.rerun()


def render_timer_bridge() -> None:
    scope = attach_timer_workspace()
    was_open = scope.miniwindow_open

    @st.fragment(run_every="2s" if was_open else None)
    @timer_operation
    def relay():
        clock = scope.clock
        command = render_timer_miniwindow(
            current_elapsed(), clock.running, control_revision=clock.miniwindow_control_revision,
            can_resume=not clock.running and clock.start_at is not None, bridge=True,
            session_started_at=clock.start_at.isoformat() if clock.start_at is not None else None,
        )
        apply_miniwindow_control(command)
        if scope.miniwindow_open != was_open:
            # Reconfigure the periodic fragment only when the window opens/closes.
            st.rerun()

    relay()


def apply_estimated_rate(rate: int) -> None:
    st.session_state.hourly_rate = rate


def render_timer_settings() -> None:
    with st.expander("タイマー設定", expanded=False):
        st.caption("通常使う初期値はユーザー設定ページで変更できます。この画面では今回の計測に使う値を調整します。")
        calc_col, setting_col = st.columns([1, 2])
        with calc_col:
            st.markdown("##### 時給換算")
            monthly_salary = st.number_input("月給", min_value=0, value=300000, step=10000, key="calc_monthly_salary")
            work_days = st.number_input("月間稼働日数", min_value=1, value=20, step=1, key="calc_work_days")
            work_hours = st.number_input("1日の労働時間", min_value=1.0, value=8.0, step=0.5, key="calc_work_hours")
            estimated_rate = monthly_salary / work_days / work_hours
            st.caption(f"目安時給: {yen(estimated_rate)}")
            st.button("目安時給を適用", key="apply_estimated_rate", on_click=apply_estimated_rate, args=(int(estimated_rate),))
        with setting_col:
            st.markdown("##### 計測設定")
            c1, c2, c3 = st.columns(3)
            c1.number_input("適用時給", min_value=0, step=100, key="hourly_rate")
            c2.number_input("今日の目標時間（分）", min_value=1, step=15, key="goal_minutes")
            c3.number_input("残業閾値（時間）", min_value=0.5, step=0.5, key="overtime_threshold")
            c4, c5, c6 = st.columns(3)
            c4.toggle("残業計算を有効化", key="overtime_enabled")
            c5.number_input("残業倍率", min_value=1.0, step=0.05, key="overtime_multiplier")
            c6.number_input("警報周期（分）", min_value=5, step=5, key="interleaving_minutes")
            st.toggle("インタリービング警報を有効化", key="interleaving_enabled")


def render_plan_task_selection(
    *, today: date | None = None, today_plan: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Retain the selected task's owning day through midnight and reruns."""
    today = today or app_today()
    current_id = timer_clock().get("selected_plan_task_id", "")
    pending = timer_clock().get("pending_session") or {}
    owner = timer_clock().get("selected_plan_task_date") or pending.get("linked_task_date") or today.isoformat()
    task_options = {"選択しない": ("", "")}
    task_records = {}
    for owner_day in dict.fromkeys([today.isoformat()] + ([owner] if current_id else [])):
        if today_plan is not None and owner_day == today.isoformat():
            plan = today_plan
        else:
            plan = load_daily_plan(ROOT, date.fromisoformat(owner_day))
        for task in plan.get("tasks", []):
            task_id = task.get("task_id", "")
            if not task_id or (owner_day != today.isoformat() and task_id != current_id):
                continue
            identity = (task_id, owner_day)
            label = f"{task.get('title', '無題のタスク')} / {task.get('planned_minutes', 0)}分 [{task_id}]"
            if owner_day != today.isoformat():
                label = f"{owner_day} / {label}"
            task_options[label] = identity
            task_records[identity] = task
    current = (current_id, owner) if current_id else ("", "")
    if current_id and current not in task_records:
        task_options[f"選択中（削除・無効の可能性） / {owner} [{current_id}]"] = current
    selected_label = st.selectbox("今日の記録・計画からタスクを選択", list(task_options), index=list(task_options.values()).index(current))
    selected_id, selected_day = task_options[selected_label]
    timer_clock().selected_plan_task_id = selected_id
    timer_clock().selected_plan_task_date = selected_day
    if selected_day and selected_day != today.isoformat():
        st.caption(f"選択中タスクの所属日: {selected_day}（保存もこの日の計画へ連携します）")
    return task_records.get((selected_id, selected_day), {})


def render_session_context(
    snapshot: MasterSnapshot, today: date, today_plan: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, str], dict[str, Any]]:
    daily_sleep, alcohol_day, alcohol_from_hub = init_daily_condition_defaults()
    with st.expander("このセッションの記録内容", expanded=True):
        selected_task = render_plan_task_selection(today=today, today_plan=today_plan)
        if selected_task:
            names = snapshot.names(selected_task)
            st.caption(f"分類: {names['project_name']} / {names['subject_name']} / {names['material_name']} / {names['unit_name']}")

        st.markdown("##### 分類")
        st.caption("必要な分類がない場合は、この画面から簡易追加できます。")
        render_master_quick_add(ROOT, "timer_master_quick_add", snapshot=snapshot)
        master_values = master_selects(f"timer_master_{timer_clock().selected_plan_task_id or 'none'}", selected_task or {}, snapshot)

        st.markdown("##### コンディション")
        c1, c2, c3, c4 = st.columns(4)
        effort = c1.select_slider(
            "頑張り度", options=[None, *range(1, 11)], key="condition_effort",
            format_func=lambda value: "未記録" if value is None else str(value),
        )
        environment = c2.selectbox("勉強環境", ["", "自宅", "カフェ", "図書館", "ワーキングスペース", "職場", "移動中"], key="condition_environment")
        sleep_hours = c3.number_input(
            "睡眠時間", min_value=0.0, max_value=24.0, value=None, step=0.25,
            placeholder="未記録", key="condition_sleep_hours",
        )
        if daily_sleep is not None:
            c3.caption("睡眠・体調ログから初期入力")
        else:
            c3.caption("睡眠・体調ログ未記録時は手入力")
        alcohol_yesterday = c4.selectbox(
            "前日の飲酒", ALCOHOL_YESTERDAY_CHOICES, key="condition_alcohol",
            on_change=remember_alcohol_override, args=(alcohol_day,),
        )
        if alcohol_from_hub:
            c4.caption("今日の記録・計画から初期入力")
        c5, c6, c7 = st.columns(3)
        mood = c5.selectbox("気分", ["", "1", "2", "3", "4", "5"], key="condition_mood")
        category = c6.selectbox("勉強カテゴリ", study_category_options(ROOT, current=str(st.session_state.get("condition_category") or "")), key="condition_category")
        io_type = c7.selectbox("インプット/アウトプット", ["", "インプット", "アウトプット", "両方"], key="condition_io_type")

    condition = clean_dict(
        {
            "effort": effort,
            "environment": environment,
            "sleep_hours": sleep_hours,
            "alcohol_yesterday": alcohol_yesterday,
            "mood": mood,
            "category": category,
            "io_type": io_type,
        }
    )
    return selected_task, master_values, condition


def advance_timer_control_revision() -> None:
    timer_clock().miniwindow_control_revision += 1


@timer_operation
def apply_miniwindow_control(command: Any) -> bool:
    """Apply an explicit command only to the timer state the small window saw."""
    if not isinstance(command, dict):
        return False
    revision = command.get("revision")
    if type(revision) is not int or revision != timer_clock().miniwindow_control_revision:
        return False
    if command.get("action") == "pause" and timer_clock().running:
        pause_timer()
        return True
    if command.get("action") == "resume" and not timer_clock().running and timer_clock().start_at is not None:
        start_timer()
        return bool(timer_clock().running)
    return False


@timer_operation
def start_timer() -> None:
    if timer_clock().running or (timer_clock().pending_session and timer_clock().start_at is None):
        return
    timer_clock().running = True
    timer_clock().start_perf = time.perf_counter()
    if timer_clock().start_at is None:
        timer_clock().start_at = datetime.now()
        timer_clock().condition_alcohol_session_day = app_today()
    advance_timer_control_revision()


@timer_operation
def pause_timer() -> None:
    if not timer_clock().running:
        return
    timer_clock().accumulated_sec = current_elapsed()
    timer_clock().display_adjust_sec = 0
    timer_clock().running = False
    timer_clock().start_perf = None
    freeze_pending()
    advance_timer_control_revision()


@timer_operation
def reset_timer() -> None:
    if current_elapsed() > 0 or (timer_clock().start_at is not None and timer_clock().pending_session):
        freeze_pending()
    timer_clock().running = False
    timer_clock().start_perf = None
    timer_clock().start_at = None
    timer_clock().accumulated_sec = 0.0
    timer_clock().display_adjust_sec = 0
    advance_timer_control_revision()


def render_controls() -> None:
    st.subheader("コントロール")
    reset_pending = bool(timer_clock().pending_session) and timer_clock().start_at is None
    if reset_pending:
        st.caption("未保存セッションを保存または破棄してから、新しい計測を開始してください。±60秒は未保存セッションを補正します。")
    # Callbacks run before the page redraw, preserving later input widgets.
    c1, c2, c3, c4 = st.columns(4)
    c1.button("開始", type="primary", disabled=timer_clock().running or reset_pending, on_click=start_timer, width="stretch")
    c2.button("一時停止", disabled=not timer_clock().running, on_click=pause_timer, width="stretch")
    c3.button("リセット", on_click=reset_timer, width="stretch")
    with c4:
        left, right = st.columns(2)
        left.button("-60秒", on_click=adjust_elapsed, args=(-60,), width="stretch")
        right.button("+60秒", on_click=adjust_elapsed, args=(60,), width="stretch")


@timer_operation
def render_pending_save(master_values: dict[str, str], condition: dict[str, Any]) -> None:
    if not timer_clock().pending_session:
        return
    running = timer_clock().running
    if running:
        st.info("計測を再開しています。一時停止すると、最新の時間を保存・破棄できます。")
    else:
        duration = current_elapsed() if timer_clock().start_at is not None else timer_clock().pending_session["duration_sec"]
        update_pending_duration(duration)

    with st.expander("未保存セッション", expanded=True):
        session = dict(timer_clock().pending_session)
        ab.metric_block("保存予定時間", sec_to_hms(session.get("duration_sec", 0)), f"換算金額 {yen(session.get('money', 0))}")
        if running:
            st.caption("この欄は前回の一時停止時点です。入力内容は保持したまま、保存・破棄を一時的に無効にしています。")
        else:
            st.caption("±60秒の補正は、この保存予定時間と換算金額にも反映されます。")
        if session["duration_sec"] <= 0:
            st.info("保存予定時間が0秒です。時間を加算するか、このセッションを破棄してください。")
        memo = st.text_area("勉強内容・メモ", value="", key="pending_memo")
        notes = load_all_notes(ROOT)
        note_options = {f"{note['title']} [{note['note_id']}]": note["note_id"] for note in notes}
        selected_note_labels = st.multiselect("関連ノート", options=list(note_options.keys()), key="pending_notes")
        create_note = st.checkbox("このセッションから新規ノートを作成", key="pending_create_note")
        default_title_date = datetime.fromisoformat(session["start_at"]).strftime("%Y-%m-%d")
        default_note_title = f"{default_title_date} {memo or condition.get('category') or '学習メモ'}"
        new_note_title = ""
        if create_note:
            new_note_title = st.text_input("新規ノートタイトル", value=default_note_title, key="pending_new_note_title")

        save_col, discard_col = st.columns(2)
        if save_col.button("保存する", type="primary", disabled=running or session["duration_sec"] <= 0, width="stretch"):
            from uuid import uuid4
            from app_core.json_operations import atomic_json_operation

            if running or session["duration_sec"] <= 0:
                return
            session_start = datetime.fromisoformat(session["start_at"])
            total_money, normal_money, overtime_money = calc_money(
                session.get("duration_sec", 0),
                session.get("hourly_rate", st.session_state.hourly_rate),
                st.session_state.overtime_enabled,
                st.session_state.overtime_threshold,
                st.session_state.overtime_multiplier,
                session_start,
            )
            session["money"] = round(total_money)
            session["normal_money"] = round(normal_money)
            session["overtime_money"] = round(overtime_money)
            session["money_policy"] = {
                "overtime_enabled": bool(st.session_state.overtime_enabled),
                "threshold_hours": float(st.session_state.overtime_threshold),
                "multiplier": float(st.session_state.overtime_multiplier),
            }
            session.update(clean_dict({"memo": memo, "condition": condition}))
            session.update(master_values)
            operation_id = timer_clock().pending_session.setdefault("_save_operation_id", uuid4().hex)
            session.pop("_save_operation_id", None)
            saved_path = daily_path(session_start)
            try:
                # The operation is outermost: it stages every participating file
                # before acquiring commit locks, then journals/rolls back as a set.
                with atomic_json_operation(root=ROOT, kind="study_append", operation_id=operation_id) as operation:
                    if not operation.already_committed:
                        if any(label not in note_options for label in selected_note_labels):
                            raise ValueError("選択した関連ノートを確認できません。入力を残したまま、関連ノートを選び直してください。")
                        linked_note_ids = [note_options[label] for label in selected_note_labels]
                        if linked_note_ids:
                            live_note_ids = {note["note_id"] for note in load_all_notes(ROOT)}
                            if set(linked_note_ids) - live_note_ids:
                                raise ValueError("選択した関連ノートが別の操作で削除されています。関連ノートを選び直してから保存してください。")
                        ensure_session_id(session)
                        timer_clock().pending_session["session_id"] = session["session_id"]
                        if create_note:
                            note_tags = [tag for tag in [condition.get("category"), "勉強ログ由来"] if tag]
                            created_note_id = create_note_from_session(
                                ROOT,
                                session,
                                new_note_title or default_note_title,
                                note_tags,
                                note_template(session),
                            )
                            linked_note_ids.append(created_note_id)
                        session["linked_note_ids"] = sorted(set(linked_note_ids))
                        session["linked_task_id"] = timer_clock().get("selected_plan_task_id", session.get("linked_task_id", ""))
                        session["linked_task_date"] = (timer_clock().get("selected_plan_task_date") or session.get("linked_task_date") or session_start.date().isoformat()) if session["linked_task_id"] else ""
                        link_notes_to_session(ROOT, session["linked_note_ids"], session["session_id"])
                        link_session_to_plan_task(ROOT, session.get("linked_task_id"), session["session_id"], target_date=session.get("linked_task_date") or None, require_existing=True)
                        saved_path = append_session(session)
            except (OSError, ValueError) as exc:
                ab.show_action_error(f"セッションを保存できませんでした。入力は保持しています。{exc}")
                return
            timer_clock().pending_session = None
            timer_clock().running = False
            timer_clock().start_perf = None
            timer_clock().accumulated_sec = 0.0
            timer_clock().display_adjust_sec = 0
            timer_clock().start_at = None
            st.session_state.pop("condition_alcohol_override", None)
            clear_session_effort_and_sleep()
            st.session_state.last_saved_path = str(saved_path)
            advance_timer_control_revision()
            ab.queue_success("セッションを保存しました。")
            st.rerun()
        if discard_col.button("破棄する", disabled=running, width="stretch"):
            if running:
                return
            timer_clock().pending_session = None
            timer_clock().running = False
            timer_clock().start_perf = None
            timer_clock().accumulated_sec = 0.0
            timer_clock().display_adjust_sec = 0
            timer_clock().start_at = None
            st.session_state.pop("condition_alcohol_override", None)
            clear_session_effort_and_sleep()
            advance_timer_control_revision()
            st.rerun()


@st.fragment
@timer_operation
def render_session_entry() -> None:
    # Load once per fragment run, including selection changes; never cache JSON.
    # Saving lives in this fragment so it uses the current selection values,
    # rather than return values frozen at the last full-page render.
    # Settings share this fragment so pending money updates immediately too.
    render_timer_settings()
    snapshot = MasterSnapshot.load(ROOT)
    today = app_today()
    plan = load_daily_plan(ROOT, today)
    _selected_task, master_values, condition = render_session_context(snapshot, today, plan)
    subjects = snapshot.data["subjects"]
    st.session_state["timer_daily_summary"] = {
        "projects": {item["project_id"]: item["name"] for item in snapshot.data["projects"]},
        "active_projects": [item["project_id"] for item in snapshot.active("projects")],
        "subjects": {item["subject_id"]: item["name"] for item in subjects},
        "plan_day": today,
        "planned": planned_study_groups(plan, subjects),
        "live_group": study_group(master_values),
    }
    try:
        render_pending_save(master_values, condition)
    finally:
        remember_timer_inputs(attach_timer_workspace(create=True))


st.set_page_config(page_title="秒給カウンター", layout="wide")
STUDY_LOGS_DIR.mkdir(parents=True, exist_ok=True)
scope = attach_timer_workspace(create=True)
scope.bridge = render_timer_bridge
restore_timer_inputs(scope)
init_state()
USER_SETTINGS = load_user_settings()
init_timer_settings(USER_SETTINGS)
remember_timer_inputs(scope)
st.session_state["_timer_controls_revision"] = timer_clock().miniwindow_control_revision

ab.inject_css(settings=USER_SETTINGS)
sidebar_settings = ab.sidemenu("勉強セッション中の計測と記録を行います。", settings=USER_SETTINGS, timer_page=True)

with st.sidebar:
    st.subheader("学習サマリー")
    total_sec, total_money = load_all_totals()
    st.metric("全期間の総勉強時間", sec_to_hms(total_sec))
    st.metric("全期間の総換算金額", yen(total_money))
    ab.sidebar_page_link("pages/09_今日の学習プラン.py", label="今日の記録・計画を開く", settings=sidebar_settings)

ab.topbar("秒給カウンター", "勉強セッション中の時間、価値換算、分類、コンディションを記録します。")

realtime_panel = st.container()
render_controls()
render_session_entry()
with realtime_panel:
    ticking_realtime()

with st.expander("利用上の注意", expanded=False):
    st.write("一時停止またはリセット後、未保存セッションとして保存・破棄を選択できます。保存するまでは勉強ログには反映されません。")
    st.write("±60秒は計測中の時間、または停止・リセット後の未保存セッションを補正します。保存予定時間と換算金額にも反映されます。保存済みの過去ログは変更しません。")
