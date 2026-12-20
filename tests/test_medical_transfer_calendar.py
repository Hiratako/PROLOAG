from dataclasses import asdict
from datetime import date
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from streamlit.components.v2.bidi_component.main import _make_trigger_id
from streamlit.proto.WidgetStates_pb2 import WidgetStates
from streamlit.testing.v1 import AppTest

from app_core.json_store import JsonConflictError, JsonReadError
from app_core.medical_transfer_calendar import add_tasks, delete_task, load_calendar, update_task


TODAY = date(2026, 12, 17)


def _calendar(directory):
    from pathlib import Path
    from app_core.medical_transfer_calendar_ui import render_calendar

    render_calendar(Path(directory))


class MedicalTransferCalendarTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory(prefix="med_calendar_")
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.folder = self.root / "data" / "medical_transfer_calendar"

    def test_legacy_tasks_keep_titles_order_and_identity_when_updated(self):
        self.folder.mkdir(parents=True)
        source = self.folder / "2026-12.json"
        original = json.dumps({TODAY.isoformat(): ["復習", "復習", "模試"]}, ensure_ascii=False).encode()
        source.write_bytes(original)
        tasks = load_calendar(self.root)[TODAY]
        self.assertEqual([task.title for task in tasks], ["復習", "復習", "模試"])
        self.assertEqual(len({task.id for task in tasks}), 3)
        self.assertEqual(load_calendar(self.root)[TODAY], tasks)
        self.assertFalse((self.folder / "calendar.json").exists())
        update_task(self.root, TODAY, tasks[1], target=TODAY, title="復習", category="study", done=True)
        current = load_calendar(self.root)[TODAY]
        self.assertEqual([task.id for task in current], [task.id for task in tasks])
        self.assertEqual([task.done for task in current], [False, True, False])
        self.assertEqual(current[1].category, "study")
        self.assertEqual(source.read_bytes(), original)

    def test_cross_month_move_preserves_completed_task_and_rejects_stale_edits(self):
        other = date(2027, 1, 2)
        add_tasks(self.root, TODAY, " 過去問を解く \n\n出願書類を確認 ", "application", event_id="one")
        add_tasks(self.root, TODAY, " 過去問を解く \n\n出願書類を確認 ", "application", event_id="one")
        first, second = load_calendar(self.root)[TODAY]
        update_task(self.root, TODAY, first, target=other, title=first.title, category=first.category, done=True)
        update_task(self.root, TODAY, first, target=other, title=first.title, category=first.category, done=True)
        entries = load_calendar(self.root)
        self.assertEqual(entries[TODAY], (second,))
        moved, = entries[other]
        self.assertEqual(moved.id, first.id)
        self.assertTrue(moved.done)
        with self.assertRaises(JsonConflictError):
            update_task(self.root, TODAY, first, target=TODAY, title="古い入力", category="study", done=False)
        delete_task(self.root, other, moved)
        self.assertNotIn(other, load_calendar(self.root))

    def test_corrupt_legacy_or_current_calendar_is_preserved(self):
        self.folder.mkdir(parents=True)
        legacy = self.folder / "2026-12.json"
        legacy.write_bytes(b'{"2026-12-17": "invalid format"}')
        with self.assertRaises(JsonReadError):
            add_tasks(self.root, TODAY, "新しい予定", "study", event_id="one")
        current = self.folder / "calendar.json"
        current.write_bytes(b'{"version":1,"days":null}')
        with self.assertRaises(JsonReadError):
            add_tasks(self.root, TODAY, "新しい予定", "study", event_id="two")
        self.assertEqual(current.read_bytes(), b'{"version":1,"days":null}')

    def test_memo_is_persistent_and_assignment_moves_the_same_task(self):
        add_tasks(self.root, None, "出願書類を確認\n過去問", "application", event_id="memo")
        first, second = load_calendar(self.root)[None]
        update_task(
            self.root, None, first, target=TODAY, title=first.title,
            category=first.category, done=first.done,
        )
        self.assertEqual(load_calendar(self.root), {None: (second,), TODAY: (first,)})
        update_task(
            self.root, TODAY, first, target=None, title=first.title,
            category=first.category, done=first.done,
        )
        self.assertEqual(load_calendar(self.root), {None: (second, first)})

    def test_component_events_edit_check_and_move_tasks_and_switch_views(self):
        from streamlit import config

        config.get_config_options(force_reparse=True, options_from_flags={"global.developmentMode": False})
        with patch("app_core.medical_transfer_calendar_ui.app_today", return_value=TODAY):
            app = AppTest.from_function(_calendar, args=(str(self.root),), default_timeout=30).run()
            proto = app.get("bidi_component")[0].proto
            component_id = proto.id
            event_count = 0

            def data():
                self.assertFalse(app.exception, [entry.message for entry in app.exception])
                component = app.get("bidi_component")[-1].proto
                self.assertEqual(component.id, component_id)
                return json.loads(component.json)

            def send(kind, **fields):
                nonlocal event_count
                event_count += 1
                state = WidgetStates()
                state.widgets.add(
                    id=_make_trigger_id(component_id, "events"),
                    json_trigger_value=json.dumps([
                        {"event": "action", "value": {"id": f"test-{event_count}", "kind": kind, **fields}}
                    ]),
                )
                app._run(state)
                updated = data()
                self.assertTrue(updated["notice"]["ok"], updated["notice"])
                return updated

            self.assertEqual(data()["title"], "2026年12月")
            self.assertFalse(self.folder.exists())
            day = TODAY.isoformat()
            memo_data = send("add", day=None, title="出願要項を読む\n面接練習", category="application")
            self.assertEqual([item["title"] for item in memo_data["inbox"]], ["出願要項を読む", "面接練習"])
            memo_task = memo_data["inbox"][0]
            assigned = send("move", day=None, target="2026-12-19", task=memo_task)
            self.assertEqual([item["title"] for item in assigned["inbox"]], ["面接練習"])
            assigned_cell = next(cell for cell in assigned["cells"] if cell and cell["date"] == "2026-12-19")
            self.assertEqual(assigned_cell["tasks"], [memo_task])
            send("add", day=day, title="生命科学\n模試に申し込む", category="study")
            task = asdict(load_calendar(self.root)[TODAY][0])
            send("edit", day=day, task=task, target=day, title="生命科学の復習", category="materials")
            task = asdict(load_calendar(self.root)[TODAY][0])
            complete = send("toggle", day=day, task=task, done=True)
            self.assertEqual(complete["done"], 1)
            date_cell = next(cell for cell in complete["cells"] if cell and cell["date"] == day)
            self.assertEqual(date_cell["tasks"][0]["title"], "生命科学の復習")
            self.assertEqual(date_cell["tasks"][0]["category"], "materials")
            self.assertTrue(date_cell["tasks"][0]["done"])
            self.assertEqual(len(send("view", view="week")["cells"]), 7)
            self.assertEqual(len(send("view", view="day")["cells"]), 1)
            send("view", view="month")
            send("move", day=day, task=asdict(load_calendar(self.root)[TODAY][0]), target="2027-01-02")
            january = send("shift", direction=1)
            self.assertEqual(january["title"], "2027年1月")
            moved = next(cell for cell in january["cells"] if cell and cell["date"] == "2027-01-02")["tasks"][0]
            self.assertTrue(moved["done"])
            reopened = AppTest.from_function(_calendar, args=(str(self.root),), default_timeout=30).run()
            self.assertFalse(reopened.exception)
            reopened_data = json.loads(reopened.get("bidi_component")[0].proto.json)
            self.assertEqual(reopened_data["inbox"][0]["title"], "面接練習")
            self.assertEqual(load_calendar(self.root)[date(2027, 1, 2)][0].id, moved["id"])
