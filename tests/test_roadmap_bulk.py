from copy import deepcopy
from datetime import date
import unittest
from unittest.mock import patch
from uuid import uuid4

from streamlit.testing.v1 import AppTest

from app_core import json_store
from app_core import roadmap_service as service
from app_core.roadmap_bulk import apply_bulk_preview, build_bulk_preview
from data_utils import daily_plan_path
import test_roadmap_service as fixtures


class BulkRoadmapTests(unittest.TestCase):
    def setUp(self):
        self.fixture = fixtures.RoadmapTests()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        self.root = self.fixture.root

    def seed(self, *, allow_undated=False):
        f = self.fixture
        f.save(f.payload(title="Synthetic first stage"))
        self.first = f.item()["id"]
        f.save(f.payload(
            title="Synthetic second stage",
            start_date="2026-11-11",
            end_date="2026-11-14",
            predecessor_ids=[self.first],
        ))
        self.second = service.load_roadmap(self.root)["items"][1]["id"]
        service.save_entry(
            self.root,
            "milestones",
            {"title": "Synthetic exam", "date": "2026-12-01", "project_id": "",
             "memo": "", "is_archived": False},
            expected_revision=f.revision(),
            operation_id=uuid4().hex,
        )
        self.milestone = service.load_roadmap(self.root)["milestones"][0]["id"]
        f.allocate(self.first, target=date(2026, 11, 1), title="Allocated synthetic task")
        f.allocate(self.first, target=date(2026, 11, 2), title="Inactive allocation task")
        f.allocate(self.second, target=date(2026, 11, 11), title="Separate stage task")
        data = service.load_roadmap(self.root)
        data["allocations"][1]["is_active"] = False
        f.put(f.path.relative_to(self.root), data)
        self.plan = daily_plan_path(self.root, date(2026, 11, 1))
        self.inactive_plan = daily_plan_path(self.root, date(2026, 11, 2))
        self.separate_plan = daily_plan_path(self.root, date(2026, 11, 11))
        first_plan = json_store.load_json_safe(self.plan, {})
        first_plan["tasks"].append({"task_id": "manual", "title": "Manual task", "status": "done"})
        f.put(self.plan.relative_to(self.root), first_plan)
        carried = deepcopy(first_plan["tasks"][0])
        carried.update(task_id="legacy_carry", status="done")
        carried.pop("roadmap_item_id")
        self.carry_plan = f.put("daily_plans/2026/11/20261104.json", {
            "date": "2026-11-04", "tasks": [carried],
        })
        legacy = {"task_id": "old", "title": "Old task", "roadmap_item_id": self.first}
        legacy_plan = {"tasks": [legacy]}
        if not allow_undated:
            legacy_plan["date"] = "2026-11-05"
        self.legacy_plan = f.put("daily_plans/2026/11/20261105.json", legacy_plan)
        self.log = f.put("study_logs/2026/11/20261101.json", {
            "sessions": [{"session_id": "synthetic", "task_id": "legacy_carry", "duration_seconds": 120}]
        })

    def test_archive_is_reversible_and_keeps_existing_allocations_and_plans(self):
        self.seed()
        before = self.fixture.snapshot()
        old_data = service.load_roadmap(self.root)
        preview = build_bulk_preview(self.root, [self.first, self.milestone], "archive")
        self.assertEqual(self.fixture.snapshot(), before)
        self.assertEqual(preview["tasks"], [])
        self.assertTrue(apply_bulk_preview(self.root, preview))
        self.assertFalse(apply_bulk_preview(self.root, preview))
        data = service.load_roadmap(self.root)
        self.assertEqual(
            [(row["id"], row["is_archived"]) for row in data["items"]],
            [(self.first, True), (self.second, False)],
        )
        self.assertTrue(data["milestones"][0]["is_archived"])
        self.assertEqual(data["allocations"], old_data["allocations"])
        self.assertEqual(data["items"][1]["predecessor_ids"], [self.first])
        self.assertEqual(
            {key: val for key, val in self.fixture.snapshot().items() if key.startswith(("daily_plans", "study_logs"))},
            {key: val for key, val in before.items() if key.startswith(("daily_plans", "study_logs"))},
        )
        with self.assertRaises(ValueError):
            self.fixture.allocate(self.first, target=date(2026, 11, 6))
        self.fixture.save(self.fixture.payload(is_archived=False), self.first)
        self.assertFalse(self.fixture.item()["is_archived"])

    def test_delete_detaches_exact_links_and_preserves_daily_tasks_and_logs(self):
        self.seed(allow_undated=True)
        before = self.fixture.snapshot()
        plans = (self.plan, self.inactive_plan, self.carry_plan, self.legacy_plan)
        originals = {path: json_store.load_json_safe(path, {}) for path in plans}
        preview = build_bulk_preview(self.root, [self.first, self.milestone], "delete")
        self.assertEqual(self.fixture.snapshot(), before)
        self.assertEqual(preview["allocation_count"], 2)
        self.assertEqual(preview["dependencies"], [
            {"title": "Synthetic second stage", "parents": ["Synthetic first stage"]}
        ])
        self.assertEqual([row["date"] for row in preview["tasks"]], [
            "2026-11-01", "2026-11-02", "2026-11-04", "2026-11-05",
        ])
        self.assertTrue(apply_bulk_preview(self.root, preview))
        self.assertFalse(apply_bulk_preview(self.root, preview))
        data = service.load_roadmap(self.root)
        self.assertEqual([row["id"] for row in data["items"]], [self.second])
        self.assertEqual(data["items"][0]["predecessor_ids"], [])
        self.assertEqual(data["milestones"], [])
        self.assertEqual([row["item_id"] for row in data["allocations"]], [self.second])
        for path, plan in originals.items():
            for key in ("roadmap_item_id", "roadmap_allocation_id"):
                plan["tasks"][0].pop(key, None)
            self.assertEqual(json_store.load_json_safe(path, {}), plan)
        for path in (self.log, self.separate_plan):
            self.assertEqual(before[str(path.relative_to(self.root))], path.read_bytes())

    def test_stale_existing_and_new_link_reject_confirmation(self):
        self.seed()
        f = self.fixture
        for changed_path in (self.plan, self.separate_plan):
            with self.subTest(path=changed_path):
                preview = build_bulk_preview(self.root, [self.first], "delete")
                raw = json_store.load_json_safe(changed_path, {})
                raw["tasks"].append({"task_id": "new", "title": "New synthetic link",
                                     "roadmap_item_id": self.first})
                f.put(changed_path.relative_to(self.root), raw)
                before = f.snapshot()
                with self.assertRaises(json_store.JsonConflictError):
                    apply_bulk_preview(self.root, preview)
                self.assertEqual(f.snapshot(), before)

    def test_conflicting_stage_references_keep_unrelated_allocation(self):
        self.seed()
        plan = json_store.load_json_safe(self.separate_plan, {})
        plan["tasks"][0]["roadmap_item_id"] = self.first
        self.fixture.put(self.separate_plan.relative_to(self.root), plan)
        before = self.fixture.snapshot()
        with self.assertRaises(json_store.JsonConflictError):
            build_bulk_preview(self.root, [self.first], "delete")
        self.assertEqual(self.fixture.snapshot(), before)

    def test_partial_delete_rolls_back_and_can_retry(self):
        self.seed()
        preview = build_bulk_preview(self.root, [self.first], "delete")
        before = self.fixture.snapshot()
        save = json_store.save_json_safe

        def fail_on_roadmap(path, *args, **kwargs):
            if path == self.fixture.path:
                raise OSError("synthetic write failure")
            return save(path, *args, **kwargs)

        with patch.object(json_store, "save_json_safe", side_effect=fail_on_roadmap):
            with self.assertRaises(json_store.JsonStoreError):
                apply_bulk_preview(self.root, preview)
        self.assertEqual(self.fixture.snapshot(), before)
        self.assertTrue(apply_bulk_preview(self.root, preview))

    def test_workspace_toolbar_preview_cancel_and_confirm(self):
        self.seed()
        self.fixture.save(self.fixture.payload(title="Synthetic first stage"))
        duplicate = service.load_roadmap(self.root)["items"][-1]["id"]
        snapshot = self.fixture.snapshot()
        import streamlit as st

        link_patch = patch.object(st, "page_link", return_value=None)
        link_patch.start()
        self.addCleanup(link_patch.stop)
        def open_bulk():
            app = AppTest.from_string(
                "from pathlib import Path\n"
                "from app_core.roadmap_ui import render_roadmap\n"
                f"render_roadmap(Path({str(self.root)!r}))\n",
                default_timeout=30,
            ).run()
            self.assertFalse(app.exception)
            button(app, "一括管理").click().run()
            self.assertFalse(app.exception)
            return app

        def button(app, label):
            return next(widget for widget in app.button if widget.label == label)

        def preview_delete(app):
            scope = app.radio[0].key.removesuffix("mode")
            app.radio(key=scope + "bulk_action").set_value("delete").run()
            app.radio(key=scope + "bulk_scope").set_value("日程を選ぶ").run()
            selection = app.multiselect(key=scope + "bulk_items_delete")
            self.assertEqual(len(selection.options), len(set(selection.options)))
            selection.set_value([self.first]).run()
            button(app, "対象を確認する").click().run()
            self.assertFalse(app.exception)
            self.assertEqual(self.fixture.snapshot(), snapshot)
            return scope

        app = open_bulk()
        scope = preview_delete(app)
        button(app, "確認を取り消す").click().run()
        self.assertFalse(app.exception)
        self.assertEqual(self.fixture.snapshot(), snapshot)
        self.assertEqual(app.multiselect(key=scope + "bulk_items_delete").value, [self.first])

        # AppTest retains removed confirmation widgets after a full rerun.
        app = open_bulk()
        preview_delete(app)
        self.assertTrue(button(app, "確認した日程を削除").disabled)
        next(box for box in app.checkbox if box.label == "確認した日程を削除する").check().run()
        self.assertFalse(button(app, "確認した日程を削除").disabled)
        button(app, "確認した日程を削除").click().run()
        self.assertFalse(app.exception)
        data = service.load_roadmap(self.root)
        self.assertEqual([row["id"] for row in data["items"]], [self.second, duplicate])

        # Open again to exercise the all-selected path and leave records in place.
        app = open_bulk()
        button(app, "対象を確認する").click().run()
        button(app, "確認した日程を非反映にする").click().run()
        self.assertFalse(app.exception)
        data = service.load_roadmap(self.root)
        self.assertTrue(all(row["is_archived"] for row in data["items"]))
        self.assertTrue(data["milestones"][0]["is_archived"])
