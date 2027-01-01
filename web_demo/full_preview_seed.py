"""Give the desktop-style preview a day already in progress."""

from datetime import datetime, time, timedelta
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from app_core.diary_service import save_diary_entry
from app_core.json_operations import atomic_json_operation
from app_core.medical_transfer_calendar import add_tasks
from app_core.study_log_service import load_study_sessions_by_date, save_study_sessions_by_date
from data_utils import MASTER_KEYS, load_daily_plan, save_daily_plan
from web_demo.data import REFERENCE_DATE


_SEED_OPERATION = uuid5(NAMESPACE_URL, "proloag/web-preview/2026-11-05").hex


def prepare_sample_day(root: Path) -> None:
    """Overlay the current visitor's copy; leave the shipped sample untouched."""
    with atomic_json_operation(root=root, kind="desktop_preview_seed", operation_id=_SEED_OPERATION) as operation:
        if operation.already_committed:
            return

        plan = load_daily_plan(root, REFERENCE_DATE)
        records = load_study_sessions_by_date(REFERENCE_DATE, root)
        for index, (task, start_time, minutes) in enumerate(
            zip(plan["tasks"][:2], (time(9), time(9, 35)), (25, 20)), start=1,
        ):
            start = datetime.combine(REFERENCE_DATE, start_time)
            end = start + timedelta(minutes=minutes)
            existing_links = task.get("linked_session_ids", [])
            session_id = f"session_{REFERENCE_DATE:%Y%m%d}_preview_{index}"
            money = round(2000 * minutes / 60)
            records.append({
                **{key: task.get(key, "") for key in MASTER_KEYS},
                "session_id": session_id,
                "start_at": start.isoformat(timespec="seconds"),
                "end_at": end.isoformat(timespec="seconds"),
                "duration_sec": minutes * 60,
                "memo": task["title"],
                "hourly_rate": 2000,
                "money": money,
                "normal_money": money,
                "overtime_money": 0,
                "money_policy": {"overtime_enabled": True, "threshold_hours": 8, "multiplier": 1.25},
                "linked_task_id": task["task_id"],
                "linked_task_date": REFERENCE_DATE.isoformat(),
                "linked_note_ids": [],
            })
            task.update(status="done", linked_session_ids=[*existing_links, session_id])
        save_study_sessions_by_date(REFERENCE_DATE, records, root)
        save_daily_plan(root, plan)
        save_diary_entry(REFERENCE_DATE, {
            "title": "財務・会計の復習メモ",
            "body": "意思決定会計とNPVを45分復習。次は過去問を解いて、式を選んだ理由もノートに残す。",
        })

        add_tasks(root, REFERENCE_DATE, "財務・会計の問題演習\n企業経営理論の論点復習", "study", event_id="preview-today")
        add_tasks(root, REFERENCE_DATE + timedelta(days=2), "週末の模擬試験", "exam", event_id="preview-exam")
        add_tasks(root, REFERENCE_DATE + timedelta(days=5), "演習ノートを整理", "materials", event_id="preview-notes")
        add_tasks(root, None, "次週の学習時間を見直す", "study", event_id="preview-inbox")
