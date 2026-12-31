"""Real fragment interactions with isolated synthetic JSON; no server needed."""
from __future__ import annotations

from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from datetime import date, time, timedelta
import json
from pathlib import Path
import sys
import tempfile
from threading import Barrier
import unittest
from unittest.mock import patch

import data_utils
import prolog_ui.components as ab
from app_core import app_clock, diary_service, exercise_service, health_service, json_store
from app_core import reminder_service, settings_service, substance_service

PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT / "scripts"))
from smoke_timer_partial_updates import FragmentDriver

TODAY = date(2026, 9, 17)
FULL_COUNTER = "_qa_review_daily_full_runs"


class ReminderNormalizationClockTests(unittest.TestCase):
    def test_complete_dates_do_not_eagerly_load_clock(self):
        rows = [{"reminder_id": str(index), "scheduled_date": TODAY.isoformat(),
                 "registered": TODAY.isoformat(), "created_at": "stamp", "updated_at": "stamp"}
                for index in range(100)]
        with patch.object(data_utils, "app_today", side_effect=AssertionError("Unneeded clock read")):
            actual, _ = data_utils.normalize_reminders(rows)
        self.assertEqual(len(actual), 100)

    def test_missing_dates_share_one_clock_and_explicit_today_never_loads_it(self):
        def rows():
            return [{"reminder_id": str(index), "created_at": "stamp", "updated_at": "stamp"}
                    for index in range(100)]
        with patch.object(data_utils, "app_today", return_value=TODAY) as clock:
            actual, _ = data_utils.normalize_reminders(rows())
            clock.assert_called_once_with()
        self.assertTrue(all(row["registered"] == row["scheduled_date"] == TODAY.isoformat() for row in actual))
        with patch.object(data_utils, "app_today", side_effect=AssertionError("Explicit date supplied")):
            actual, _ = data_utils.normalize_reminders(rows(), today=TODAY - timedelta(days=1))
        self.assertTrue(all(row["registered"] == "2026-09-16" for row in actual))


class ReviewDailyPartialUpdateTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from streamlit import config
        config.get_config_options(options_from_flags={"global.developmentMode": False,
                                                     "browser.gatherUsageStats": False})

    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="proloag-review-daily-partial-")
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        paths = (
            (json_store, "PROJECT_ROOT", self.root),
            (settings_service, "USER_SETTINGS_PATH", self.root / "settings/user_settings.json"),
            (app_clock, "DEMO_MODE_PATH", self.root / "settings/demo_mode.json"),
            (diary_service, "DIARY_ENTRIES_DIR", self.root / "diary_entries"),
            (health_service, "HEALTH_LOGS_DIR", self.root / "health_logs"),
            (health_service, "STUDY_LOGS_DIR", self.root / "study_logs"),
            (health_service, "DAILY_PLANS_DIR", self.root / "daily_plans"),
            (health_service, "NOTES_DATA_DIR", self.root / "notes_data"),
            (health_service, "FLASHCARDS_PATH", self.root / "flashcards.json"),
            (exercise_service, "EXERCISE_LOGS_DIR", self.root / "exercise_logs"),
            (exercise_service, "STUDY_LOGS_DIR", self.root / "study_logs"),
            (substance_service, "SUBSTANCE_PROFILES_PATH", self.root / "settings/substance_profiles.json"),
        )
        for module, name, value in paths:
            self.stack.enter_context(patch.object(module, name, value))
        self.settings = {"display": {"show_task_metrics": False}}
        self.stack.enter_context(patch.object(ab, "sidemenu", return_value=self.settings))
        self.stack.enter_context(patch.object(ab, "inject_css"))
        self.stack.enter_context(patch.object(ab, "topbar"))
        import streamlit as st
        self.stack.enter_context(patch.object(st, "page_link"))
        self.reads = Counter()
        original_read = json_store._read

        def read(path):
            path = Path(path).resolve()
            self.assertTrue(path.is_relative_to(self.root), f"Read escaped synthetic root: {path}")
            self.reads[str(path.relative_to(self.root)).replace("\\", "/")] += 1
            return original_read(path)

        self.stack.enter_context(patch.object(json_store, "_read", side_effect=read))
        self.write("settings/demo_mode.json", {"enabled": True, "fixed_today": TODAY.isoformat()})
        self.write("settings/user_settings.json", self.settings)
        self.write("master_data/master.json", {"projects": [], "subjects": [], "materials": [], "units": [], "tags": []})
        self.write("notes_data/notebooks.json", {"notebooks": [{"id": "b", "name": "架空", "sections": [
            {"id": "s", "name": "架空", "pages": [{"note_id": "n", "title": "先頭ノート", "body": ""}]}]}]})
        self.cards = [{"card_id": f"c{index}", "flashcard_id": f"c{index}", "question": f"架空問題 {index}",
                       "answer": f"架空答え {index}", "source_note_id": "n", "linked_note_ids": ["n"],
                       "created_at": "2026-09-17T09:00:00", "updated_at": "2026-09-17T09:00:00"}
                      for index in range(12)]
        self.write("flashcards.json", self.cards)
        self.reminders = [{"reminder_id": "r", "title": "架空復習", "registered": TODAY.isoformat(),
                           "scheduled_date": TODAY.isoformat(), "status": "pending", "schedule_status": "active",
                           "source_note_id": "n", "created_at": "stamp", "updated_at": "stamp"}]
        self.write("reminders.json", self.reminders)
        for offset in range(6):
            target = TODAY - timedelta(days=offset)
            self.write(self.daily("study_logs", target), [{"session_id": f"s{offset}",
                       "start_at": f"{target}T10:00:00", "duration_sec": 600, "money": 100, "memo": "架空"}])
            self.write(self.daily("daily_plans", target), {"date": target.isoformat(), "target_total_minutes": 60,
                       "tasks": [{"task_id": "t1", "title": "first", "planned_minutes": 30,
                                  "linked_session_ids": ["s0"], "status": "not_started"},
                                 {"task_id": "t2", "title": "second", "planned_minutes": 30,
                                  "linked_session_ids": [], "status": "not_started"}] if offset == 0 else []})

    @staticmethod
    def daily(folder, target=TODAY):
        return f"{folder}/{target:%Y}/{target:%m}/{target:%Y%m%d}.json"

    def write(self, relative, value):
        path = self.root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")

    def read_value(self, relative):
        return json.loads((self.root / relative).read_text(encoding="utf-8"))

    def driver(self, number):
        original = next((PROJECT / "pages").glob(f"{number}_*.py"))
        source = original.read_text(encoding="utf-8-sig")
        marker = "ROOT = Path(__file__).resolve().parents[1]" if number != "13" else "today = app_today()"
        self.assertEqual(source.count(marker), 1)
        counter = f"st.session_state[{FULL_COUNTER!r}] = st.session_state.get({FULL_COUNTER!r}, 0) + 1"
        init = f"ROOT = Path({str(self.root)!r})" if number != "13" else marker
        source = source.replace(marker, f"{init}\n{counter}")
        path = self.root / "pages" / original.name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(source, encoding="utf-8")
        driver = FragmentDriver(path)
        driver.run()
        return driver

    def partial(self, driver, widget):
        before = driver.app.session_state[FULL_COUNTER]
        self.reads.clear()
        driver.run(widget)
        self.assertEqual(driver.app.session_state[FULL_COUNTER], before)
        self.assertFalse(any(path.startswith("study_logs/") for path in self.reads))

    def test_card_answer_and_next_are_partial_and_refresh_content_without_redrawing_card(self):
        with patch("random.choice", side_effect=lambda values: values[0]) as choose:
            driver = self.driver("07")
            self.assertEqual(self.reads["notes_data/notebooks.json"], 1)
            self.assertEqual(choose.call_count, 1)
            self.cards[0]["answer"] = "別画面で変えた答え"
            self.write("flashcards.json", self.cards)
            answer = driver.app.checkbox(key="p07_show_answer")
            answer.check()
            self.partial(driver, answer)
            self.assertEqual(choose.call_count, 1)
            self.assertTrue(any(item.value == "別画面で変えた答え" for item in driver.app.markdown))
            self.assertEqual(self.reads["notes_data/notebooks.json"], 1)
            next_button = driver.app.button(key="p07_next_card")
            next_button.click()
            self.partial(driver, next_button)
            self.assertEqual(choose.call_count, 2)
            self.assertFalse(driver.app.checkbox(key="p07_show_answer").value)

    def test_review_inputs_are_partial_and_hidden_external_duplicate_blocks_save(self):
        driver = self.driver("08")
        self.assertEqual(self.reads["settings/demo_mode.json"], 1)
        memo = driver.app.text_input(key="p08_review_memo_r")
        memo.input("残す復習メモ")
        self.partial(driver, memo)
        duration = driver.app.number_input(key="p08_review_duration_r")
        duration.set_value(25)
        self.partial(driver, duration)
        self.reminders.append({**self.reminders[0], "status": "done", "schedule_status": "paused"})
        self.write("reminders.json", self.reminders)
        button = next(item for item in driver.app.button if item.label == "普通")
        button.click()
        with patch("app_core.reminder_service.complete_review") as complete:
            self.partial(driver, button)
            complete.assert_not_called()
        self.assertTrue(any("重複" in item.value for item in driver.app.warning))
        draft = driver.app.session_state["p08_review_drafts"]["r"]
        self.assertEqual(draft, {"memo": "残す復習メモ", "duration": 25})

    def test_other_tab_cannot_review_or_skip_the_new_future_occurrence(self):
        reminder = {**self.reminders[0], "schedule_mode": "standard", "intervals_days": [1, 3]}
        for first_label, stale_label in (("普通", "今回はスキップ"), ("今回はスキップ", "普通")):
            with self.subTest(first_action=first_label):
                self.write("settings/demo_mode.json", {"enabled": True, "fixed_today": TODAY.isoformat()})
                self.write("reminders.json", [reminder])
                first, stale = self.driver("08"), self.driver("08")
                memo = stale.app.text_input(key="p08_review_memo_r")
                memo.input("別タブの下書き")
                self.partial(stale, memo)
                first_button = next(button for button in first.app.button if button.label == first_label)
                first.run(first_button.click())
                saved = (self.root / "reminders.json").read_bytes()
                updated = json.loads(saved)[0]
                self.assertEqual(updated["scheduled_date"], (TODAY + timedelta(days=1)).isoformat())
                self.assertEqual(len(updated["review_history"]), 1)

                stale_button = next(button for button in stale.app.button if button.label == stale_label)
                self.partial(stale, stale_button.click())
                self.assertTrue(any("復習予定は別画面で" in warning.value for warning in stale.app.warning))
                self.assertEqual(stale.app.session_state["p08_review_drafts"]["r"]["memo"], "別タブの下書き")
                self.assertEqual((self.root / "reminders.json").read_bytes(), saved)

                stale.run()
                self.assertFalse(any(widget.label == "今回の復習メモ" for widget in stale.app.text_input))
                tomorrow = TODAY + timedelta(days=1)
                self.write("settings/demo_mode.json", {"enabled": True, "fixed_today": tomorrow.isoformat()})
                stale.run()
                self.assertEqual(stale.app.text_input(key="p08_review_memo_r").value, "別タブの下書き")
                fresh_button = next(button for button in stale.app.button if button.label == "普通")
                stale.run(fresh_button.click())
                updated = self.read_value("reminders.json")[0]
                self.assertEqual(len(updated["review_history"]), 2)
                self.assertEqual(updated["review_history"][-1]["memo"], "別タブの下書き")
                self.assertEqual(updated["scheduled_date"], (tomorrow + timedelta(days=3)).isoformat())

    def test_review_click_uses_the_displayed_occurrence_even_when_next_date_matches(self):
        self.write("reminders.json", [
            {**self.reminders[0], "schedule_mode": "standard", "intervals_days": [1, 3]},
        ])
        stale = self.driver("08")
        self.assertIsNotNone(reminder_service.complete_review("r", "normal", reviewed_on=TODAY, root=self.root))
        # Another screen moves the new occurrence back to the previous displayed date.
        self.assertTrue(reminder_service.update_reminder(
            "r", {"scheduled_date": TODAY.isoformat(), "next_review_date": TODAY.isoformat()}, self.root,
        ))
        saved = (self.root / "reminders.json").read_bytes()
        button = next(button for button in stale.app.button if button.label == "普通")
        self.partial(stale, button.click())
        self.assertTrue(any("復習予定は別画面で" in warning.value for warning in stale.app.warning))
        self.assertEqual((self.root / "reminders.json").read_bytes(), saved)

        fresh = self.driver("08")
        button = next(button for button in fresh.app.button if button.label == "普通")
        fresh.run(button.click())
        updated = self.read_value("reminders.json")[0]
        self.assertEqual(len(updated["review_history"]), 2)
        self.assertEqual(updated["scheduled_date"], (TODAY + timedelta(days=3)).isoformat())

    def test_review_and_skip_compare_cycle_inside_the_save_lock(self):
        self.write("reminders.json", [
            {**self.reminders[0], "schedule_mode": "standard", "intervals_days": [1, 3]},
        ])
        expected_cycle = reminder_service.review_cycle(reminder_service.load_reminders(self.root)[0])
        start = Barrier(2)

        def submit(action, *args):
            start.wait(timeout=5)
            try:
                return action("r", *args, reviewed_on=TODAY, root=self.root, expected_cycle=expected_cycle)
            except reminder_service.StaleReviewError:
                return None

        with ThreadPoolExecutor(max_workers=2) as executor:
            complete = executor.submit(submit, reminder_service.complete_review, "normal")
            skip = executor.submit(submit, reminder_service.skip_review)
            self.assertEqual(sum(result.result() is not None for result in (complete, skip)), 1)
        updated = self.read_value("reminders.json")[0]
        self.assertEqual(len(updated["review_history"]), 1)
        self.assertEqual(updated["scheduled_date"], (TODAY + timedelta(days=1)).isoformat())

    def test_paused_or_cancelled_occurrence_does_not_accept_stale_result(self):
        reminder = {**self.reminders[0], "schedule_mode": "standard", "intervals_days": [1, 3]}
        for status in ("paused", "cancelled"):
            with self.subTest(status=status):
                self.write("reminders.json", [reminder])
                expected_cycle = reminder_service.review_cycle(reminder_service.load_reminders(self.root)[0])
                self.assertTrue(reminder_service.set_schedule_status("r", status, self.root))
                saved = (self.root / "reminders.json").read_bytes()
                with self.assertRaises(reminder_service.StaleReviewError):
                    reminder_service.complete_review(
                        "r", "normal", reviewed_on=TODAY, root=self.root, expected_cycle=expected_cycle,
                    )
                with self.assertRaises(reminder_service.StaleReviewError):
                    reminder_service.skip_review(
                        "r", reviewed_on=TODAY, root=self.root, expected_cycle=expected_cycle,
                    )
                self.assertEqual((self.root / "reminders.json").read_bytes(), saved)

    def test_daily_exercise_and_master_inputs_do_not_scan_history_or_integrity(self):
        driver = self.driver("09")
        exercise = next(item for item in driver.app.checkbox if item.label == "運動の簡易記録を保存する")
        exercise.check()
        self.partial(driver, exercise)
        self.assertEqual(sum(value for path, value in self.reads.items() if path.startswith("daily_plans/")), 2)
        self.assertNotIn("_p09_integrity_result", driver.app.session_state)
        category = driver.app.selectbox(key="daily_plan_master_quick_material_project")
        category.set_value(category.value)
        self.partial(driver, category)

    def test_daily_main_record_save_keeps_task_basic_and_add_form_drafts(self):
        driver = self.driver("09")
        app = driver.app
        next(item for item in app.text_input if str(item.key).startswith("title_") and "_t2_" in item.key).input("残す兄弟タスク")
        next(item for item in app.text_input if item.label == "今日の重点科目（カンマ区切り）").input("未保存科目")
        next(item for item in app.text_input if item.label == "タスク名" and item.key is None).input("未追加タスク")
        next(item for item in app.text_area if item.label == "今日のメモ").input("保存する主要記録")
        button = next(item for item in app.button if item.label == "今日の主要記録を保存")
        button.click()
        before = app.session_state[FULL_COUNTER]
        driver.run(button)
        self.assertGreater(driver.app.session_state[FULL_COUNTER], before)
        self.assertEqual(self.read_value(self.daily("diary_entries"))["body"], "保存する主要記録")
        self.assertEqual(next(item for item in driver.app.text_input if str(item.key).startswith("title_") and "_t2_" in item.key).value, "残す兄弟タスク")
        self.assertEqual(next(item for item in driver.app.text_input if item.label == "今日の重点科目（カンマ区切り）").value, "未保存科目")
        self.assertEqual(next(item for item in driver.app.text_input if item.label == "タスク名" and item.key is None).value, "未追加タスク")

    def test_daily_record_saves_to_the_open_date_after_midnight(self):
        driver = self.driver("09")
        next(item for item in driver.app.text_area if item.label == "今日のメモ").input("日付またぎの記録")
        tomorrow = TODAY + timedelta(days=1)
        self.write("settings/demo_mode.json", {"enabled": True, "fixed_today": tomorrow.isoformat()})
        button = next(item for item in driver.app.button if item.label == "今日の主要記録を保存")
        driver.run(button.click())
        self.assertEqual(self.read_value(self.daily("diary_entries"))["body"], "日付またぎの記録")
        self.assertFalse((self.root / self.daily("diary_entries", tomorrow)).exists())
        self.assertFalse((self.root / self.daily("health_logs")).exists())

    def test_health_log_keeps_the_open_date_when_submitted_after_midnight(self):
        driver = self.driver("12")
        next(item for item in driver.app.text_area if item.label == "メモ").input("表示日の体調")
        tomorrow = TODAY + timedelta(days=1)
        self.write("settings/demo_mode.json", {"enabled": True, "fixed_today": tomorrow.isoformat()})
        button = next(item for item in driver.app.button if item.label == "保存する")
        driver.run(button.click())
        stored = self.read_value(self.daily("health_logs"))
        self.assertEqual(stored["sleep"], {})
        self.assertEqual(stored["condition"], {"memo": "表示日の体調"})
        self.assertFalse((self.root / self.daily("health_logs", tomorrow)).exists())

    def test_manual_study_log_keeps_the_date_and_omits_unentered_condition(self):
        driver = self.driver("02")
        next(item for item in driver.app.text_input if item.label == "勉強内容").input("架空の手動記録")
        next(item for item in driver.app.time_input if item.label == "開始時刻").set_value(time(11))
        next(item for item in driver.app.time_input if item.label == "終了時刻").set_value(time(12))
        tomorrow = TODAY + timedelta(days=1)
        self.write("settings/demo_mode.json", {"enabled": True, "fixed_today": tomorrow.isoformat()})
        button = next(item for item in driver.app.button if item.label == "追加する")
        driver.run(button.click())
        self.assertFalse(driver.app.exception)
        self.assertFalse(driver.app.error)
        record = self.read_value(self.daily("study_logs"))[-1]
        self.assertEqual(record["memo"], "架空の手動記録")
        self.assertNotIn("effort", record.get("condition", {}))
        self.assertNotIn("sleep_hours", record.get("condition", {}))
        self.assertFalse((self.root / self.daily("study_logs", tomorrow)).exists())

    def test_exercise_log_keeps_the_open_date_when_submitted_after_midnight(self):
        driver = self.driver("13")
        next(item for item in driver.app.text_area if item.label == "メモ").input("表示日の運動")
        tomorrow = TODAY + timedelta(days=1)
        self.write("settings/demo_mode.json", {"enabled": True, "fixed_today": tomorrow.isoformat()})
        button = next(item for item in driver.app.button if item.label == "運動記録を保存する")
        driver.run(button.click())
        self.assertFalse(driver.app.exception)
        self.assertEqual(self.read_value(self.daily("exercise_logs"))["records"][0]["memo"], "表示日の運動")
        self.assertFalse((self.root / self.daily("exercise_logs", tomorrow)).exists())

    def test_forgot_restarts_a_fixed_schedule_even_at_its_last_step(self):
        self.write("reminders.json", [{**self.reminders[0], "schedule_mode": "standard",
                                       "intervals_days": [1, 3, 7], "current_step": 3}])
        result = reminder_service.complete_review("r", "forgot", reviewed_on=TODAY, root=self.root)
        self.assertEqual((result["status"], result["current_step"]), ("pending", 1))
        tomorrow = TODAY + timedelta(days=1)
        self.assertEqual(result["scheduled_date"], tomorrow.isoformat())
        self.assertEqual(result["review_history"][-1]["result"], "forgot")
        following = reminder_service.complete_review("r", "normal", reviewed_on=tomorrow, root=self.root)
        self.assertEqual(following["scheduled_date"], (tomorrow + timedelta(days=3)).isoformat())

    def test_recent_carryover_uses_latest_unfinished_copy_and_avoids_duplicates(self):
        older, moved = TODAY - timedelta(days=4), TODAY - timedelta(days=2)
        self.write(self.daily("daily_plans", older), {"date": older.isoformat(), "tasks": [
            {"task_id": "source", "status": "not_started", "title": "繰越元"},
            {"task_id": "missed", "status": "not_started", "title": "数日前のタスク"},
        ]})
        self.write(self.daily("daily_plans", moved), {"date": moved.isoformat(), "tasks": [
            {"task_id": "child", "status": "done", "title": "完了した繰越先", "carried_from_task_id": "source"},
        ]})
        driver = self.driver("09")
        checkbox = next(item for item in driver.app.checkbox if item.label == "直近14日を対象にする")
        self.partial(driver, checkbox.check())
        button = next(item for item in driver.app.button if item.label == "未完了タスクを今日に繰り越す")
        driver.run(button.click())
        tasks = self.read_value(self.daily("daily_plans"))["tasks"]
        self.assertEqual([task["carried_from_task_id"] for task in tasks if task["carried_from_task_id"]], ["missed"])
        driver.run()
        self.assertFalse(any(item.label == "未完了タスクを今日に繰り越す" for item in driver.app.button))

    def test_overdue_review_postpones_from_today_and_rejects_stale_repeat(self):
        self.write("reminders.json", [
            {**self.reminders[0], "scheduled_date": (TODAY - timedelta(days=5)).isoformat()},
        ])
        driver = self.driver("08")
        stale = reminder_service.review_cycle(self.read_value("reminders.json")[0])
        button = next(item for item in driver.app.button if item.label == "明日に延期")
        driver.run(button.click())
        saved = self.read_value("reminders.json")[0]
        self.assertEqual(saved["scheduled_date"], (TODAY + timedelta(days=1)).isoformat())
        self.assertEqual(saved["next_review_date"], saved["scheduled_date"])
        with self.assertRaises(reminder_service.StaleReviewError):
            reminder_service.defer_reminder("r", 1, self.root, expected_cycle=stale)
        self.assertEqual(self.read_value("reminders.json")[0], saved)

    def test_integrity_is_explicit_and_own_save_discards_the_dated_result(self):
        driver = self.driver("09")
        self.assertEqual(sum(value for path, value in self.reads.items() if path.startswith("daily_plans/")), 2)
        button = driver.app.button(key="p09_check_integrity")
        button.click()
        self.reads.clear()
        driver.run(button)
        self.assertGreater(sum(value for path, value in self.reads.items() if path.startswith("daily_plans/")), 2)
        self.assertIn("_p09_integrity_result", driver.app.session_state)
        self.assertTrue(any("確認日時:" in item.value for item in driver.app.caption))
        button = next(item for item in driver.app.button if item.label == "基本計画を保存")
        button.click()
        driver.run(button)
        self.assertNotIn("_p09_integrity_result", driver.app.session_state)


if __name__ == "__main__":
    unittest.main()
