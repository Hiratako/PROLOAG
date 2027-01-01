"""Check the desktop-style preview's sample stays local to a visitor."""

from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from app_core.diary_service import load_diary_entry, save_diary_entry
from app_core.exercise_service import add_exercise_record
from app_core.health_service import load_health_log, save_health_log
from app_core.life_health_service import build_life_health_dashboard_summary
from app_core.medical_transfer_calendar import add_tasks, load_calendar
from app_core.study_log_service import load_study_sessions_by_date
from data_utils import load_daily_plan
from web_demo.data import REFERENCE_DATE, data_fingerprint
from web_demo.full_preview_seed import prepare_sample_day
from web_demo.sandbox import create_sandbox, destroy_sandbox, sandbox_context


class FullPreviewTests(unittest.TestCase):
    def test_sample_day_is_saved_once_and_keeps_visitor_edits(self):
        hashes = data_fingerprint()
        with TemporaryDirectory(prefix="fwp-") as folder:
            visitor = create_sandbox(base_dir=Path(folder))
            try:
                with sandbox_context(visitor) as root:
                    prepare_sample_day(root)
                    records = load_study_sessions_by_date(REFERENCE_DATE, root)
                    self.assertEqual(sum(row["duration_sec"] for row in records), 45 * 60)
                    tasks = load_daily_plan(root, REFERENCE_DATE)["tasks"]
                    self.assertEqual([row["status"] for row in tasks], ["done", "done", "not_started", "not_started"])
                    self.assertEqual({task["linked_session_ids"][0] for task in tasks[:2]},
                                     {row["session_id"] for row in records})
                    calendar = load_calendar(root)
                    self.assertEqual(len(calendar[REFERENCE_DATE]), 2)
                    add_tasks(root, REFERENCE_DATE, "ブラウザーで追加する予定", "study", event_id="visitor-plan")
                    prepare_sample_day(root)
                    self.assertEqual(load_study_sessions_by_date(REFERENCE_DATE, root), records)
                    self.assertEqual(load_calendar(root)[REFERENCE_DATE][-1].title, "ブラウザーで追加する予定")
            finally:
                destroy_sandbox(visitor)
        self.assertEqual(data_fingerprint(), hashes)

    def test_dashboard_combines_saved_study_and_lifelog_changes(self):
        with TemporaryDirectory(prefix="fwp-") as folder:
            visitor = create_sandbox(base_dir=Path(folder))
            try:
                with sandbox_context(visitor) as root:
                    prepare_sample_day(root)
                    self.assertEqual(load_diary_entry(REFERENCE_DATE)["title"], "財務・会計の復習メモ")
                    today = build_life_health_dashboard_summary(REFERENCE_DATE, REFERENCE_DATE)[0]
                    self.assertEqual(today["study_duration_sec"], 45 * 60)
                    self.assertEqual(today["sleep_duration_min"], 341)
                    self.assertEqual(today["exercise_duration_min"], 37)

                    health = load_health_log(REFERENCE_DATE)
                    health["sleep"].update(wake_time="05:09", sleep_duration_min=401)
                    save_health_log(REFERENCE_DATE, health)
                    add_exercise_record(REFERENCE_DATE, {"type": "walking", "title": "散歩", "duration_min": 15})
                    save_diary_entry(REFERENCE_DATE, {"title": "保存後の日記"})
                    prepare_sample_day(root)

                    today = build_life_health_dashboard_summary(REFERENCE_DATE, REFERENCE_DATE)[0]
                    self.assertEqual(today["study_session_count"], 2)
                    self.assertEqual(today["sleep_duration_min"], 401)
                    self.assertEqual(today["exercise_duration_min"], 52)
                    self.assertEqual(load_diary_entry(REFERENCE_DATE)["title"], "保存後の日記")
            finally:
                destroy_sandbox(visitor)
