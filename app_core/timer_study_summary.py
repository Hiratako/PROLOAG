"""Summaries for the timer's daily project and subject totals."""
from __future__ import annotations

from datetime import date
from math import isfinite
from pathlib import Path
from typing import Any

from app_core.rough_study_service import load_rough_study_records
from app_core.study_log_service import session_duration_sec


StudyGroups = dict[tuple[str, str], float]


def study_group(record: dict[str, Any]) -> tuple[str, str]:
    return str(record.get("project_id") or ""), str(record.get("subject_id") or "")


def add_study_seconds(groups: StudyGroups, group: tuple[str, str], seconds: float) -> None:
    if seconds > 0 and isfinite(seconds):
        groups[group] = groups.get(group, 0) + seconds


def load_rough_study_groups(root: Path) -> dict[date, StudyGroups]:
    by_day: dict[date, StudyGroups] = {}
    for row in load_rough_study_records(root):
        duration = row["duration_sec"]
        if duration is not None:
            groups = by_day.setdefault(date.fromisoformat(row["study_date"]), {})
            add_study_seconds(groups, study_group(row), duration)
    return by_day


def timed_study_groups(sessions: list[dict[str, Any]], groups: StudyGroups) -> StudyGroups:
    totals = groups.copy()
    for session in sessions:
        if isinstance(session, dict):
            add_study_seconds(totals, study_group(session), session_duration_sec(session))
    return totals


def subject_study_seconds(
    groups: StudyGroups, project_id: str | None, planned: set[tuple[str, str]] | None = None,
) -> dict[str, float]:
    """None selects every project. The empty string selects unassigned time."""
    totals: dict[str, float] = {}
    for (project, subject), seconds in groups.items():
        if project_id is None or project == project_id:
            totals[subject] = totals.get(subject, 0) + seconds
    for project, subject in planned or ():
        if project_id is None or project == project_id:
            totals.setdefault(subject, 0)
    return totals


def planned_study_groups(plan: dict[str, Any], subjects: list[dict[str, Any]]) -> set[tuple[str, str]]:
    """Resolve explicit task IDs and unambiguous names in the daily plan."""
    by_id = {subject["subject_id"]: subject for subject in subjects}
    by_name: dict[str, list[dict[str, Any]]] = {}
    for subject in subjects:
        name = str(subject.get("name") or "").strip()
        if name:
            by_name.setdefault(name, []).append(subject)

    groups = set()
    tasks = [*plan.get("tasks", []), *({"subject": name} for name in plan.get("focus_subjects", []))]
    for task in tasks:
        project, subject_id = study_group(task)
        name = str(task.get("subject") or "").strip()
        subject = by_id.get(subject_id)
        if not subject_id and name:
            matches = [item for item in by_name.get(name, []) if not project or item.get("project_id") == project]
            if len(matches) == 1:
                subject = matches[0]
        if subject is not None:
            groups.add((project or str(subject.get("project_id") or ""), subject["subject_id"]))
    return groups
