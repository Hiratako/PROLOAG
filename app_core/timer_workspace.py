"""In-memory timer state shared by one PROLOAG tab and its workspace panes."""

from collections.abc import Callable
from functools import wraps
from threading import RLock
from uuid import uuid4
from weakref import WeakValueDictionary

import streamlit as st

SCOPE_KEY = "_proloag_timer_workspace"
CLOCK_KEY = "_proloag_timer_clock"
PANE_KEY = "_proloag_timer_pane"
INPUT_KEYS = {
    "hourly_rate", "goal_minutes", "overtime_enabled", "overtime_multiplier",
    "overtime_threshold", "interleaving_enabled", "interleaving_minutes",
    "condition_alcohol_override", "condition_effort", "condition_environment",
    "condition_sleep_hours", "condition_alcohol", "condition_mood", "condition_category", "condition_io_type",
}
DRAFT_KEYS = {"pending_memo", "pending_notes", "pending_create_note", "pending_new_note_title"}
CLOCK_KEYS = {
    "running", "miniwindow_control_revision", "start_perf", "start_at", "accumulated_sec",
    "display_adjust_sec", "pending_session", "goal_toasted", "last_interleaving_index",
    "selected_plan_task_id", "selected_plan_task_date", "condition_sleep_hours_source_date",
    "condition_sleep_hours_source_value", "condition_alcohol_session_day",
}


class TimerClock(dict):
    def __getattr__(self, key):
        try:
            return self[key]
        except KeyError as exc:
            raise AttributeError(key) from exc

    def __setattr__(self, key, value):
        self[key] = value


class TimerWorkspace:
    def __init__(self):
        self.token = uuid4().hex
        self.clock = TimerClock()
        self.inputs = {}
        self.lock = RLock()
        self.bridge: Callable[[], None] | None = None
        self.miniwindow_open = False


_workspaces = WeakValueDictionary()
_registry_lock = RLock()


def attach_timer_workspace(*, create=False):
    session = st.session_state
    scope = session.get(SCOPE_KEY)
    if scope is not None:
        return scope
    pane = st.query_params.get("workspace_pane") == "1"
    token = st.query_params.get("workspace_timer") if pane else None
    with _registry_lock:
        scope = _workspaces.get(token) if token else None
        if scope is None and create:
            scope = TimerWorkspace()
            scope.clock.update({key: session[key] for key in CLOCK_KEYS if key in session})
            _workspaces[scope.token] = scope
    if scope is not None:
        session[SCOPE_KEY] = scope
        session[CLOCK_KEY] = scope.clock
        session[PANE_KEY] = pane
    return scope


def timer_operation(function):
    @wraps(function)
    def guarded(*args, **kwargs):
        scope = st.session_state.get(SCOPE_KEY)
        if scope is None:
            return function(*args, **kwargs)
        with scope.lock:
            return function(*args, **kwargs)
    return guarded


def restore_timer_inputs(scope):
    with scope.lock:
        for key, value in scope.inputs.items():
            st.session_state.setdefault(key, value)


def remember_timer_inputs(scope):
    with scope.lock:
        prefix = f"timer_master_{scope.clock.get('selected_plan_task_id') or 'none'}"
        master_keys = {f"{prefix}_{field}" for field in ("project", "subject", "material", "unit")}
        inputs = INPUT_KEYS | master_keys
        if scope.clock.get("pending_session"):
            inputs |= DRAFT_KEYS
        else:
            for key in DRAFT_KEYS:
                scope.inputs.pop(key, None)
        for key in inputs:
            if key in st.session_state:
                scope.inputs[key] = st.session_state[key]


def render_background_miniwindow():
    scope = attach_timer_workspace()
    if scope is not None and scope.bridge and not st.session_state.get(PANE_KEY):
        scope.bridge()
