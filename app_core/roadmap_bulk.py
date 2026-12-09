"""Reviewable bulk changes to roadmap schedules and their daily-task links."""
from __future__ import annotations

from datetime import datetime
from pathlib import Path
from uuid import uuid4

from app_core import json_store as store
from app_core.json_operations import atomic_json_operation
from app_core.roadmap_planning import content_hash
from app_core.roadmap_service import load_roadmap, parse_day, roadmap_path, validate_roadmap


def _preview_changes(
    root: Path, data: dict, ids: list[str], action: str,
) -> tuple[dict, dict[Path, dict], list[Path]]:
    if action not in ("archive", "delete"):
        raise ValueError("日程の一括操作が不正です。")
    if not isinstance(ids, list) or not ids or any(not isinstance(key, str) for key in ids):
        raise ValueError("操作する日程を選択してください。")

    selected = set(ids)
    stages = {row["id"] for row in data["items"] if row["id"] in selected}
    targets = [
        {
            "id": row["id"],
            "kind": kind,
            "title": row["title"],
            "start": row.get("start_date", row.get("date")),
            "end": row.get("end_date", row.get("date")),
            "archived": row["is_archived"],
        }
        for collection, kind in (("items", "工程"), ("milestones", "試験・節目"))
        for row in data[collection]
        if row["id"] in selected
    ]
    if len(targets) != len(ids):
        raise ValueError("対象の日程が変更されています。選び直してください。")
    if action == "archive" and any(row["archived"] for row in targets):
        raise ValueError("非反映にする対象に、すでに非反映の予定が含まれています。")

    preview = {
        "action": action,
        "ids": sorted(selected),
        "targets": targets,
        "dependencies": [],
        "allocation_count": 0,
        "tasks": [],
        "plan_revisions": {},
    }
    if action == "archive" or not stages:
        return preview, {}, []

    allocation_owners = {row["id"]: row["item_id"] for row in data["allocations"]}
    titles = {row["id"]: row["title"] for row in data["items"]}
    preview["dependencies"] = [
        {"title": row["title"], "parents": [titles[key] for key in removed]}
        for row in data["items"]
        if row["id"] not in selected
        if (removed := [key for key in row.get("predecessor_ids", []) if key in stages])
    ]
    preview["allocation_count"] = sum(owner in stages for owner in allocation_owners.values())
    paths = sorted(store.record_json_files(root / "daily_plans"))
    changes = {}
    for path in paths:
        plan = store.load_json_safe(path, None)
        if not isinstance(plan, dict) or not isinstance(plan.get("tasks", []), list):
            raise ValueError("日別計画の形式が不正です。日程は変更していません。")
        linked = []
        for task in plan.get("tasks", []):
            if not isinstance(task, dict):
                raise ValueError("日別タスクの形式が不正です。日程は変更していません。")
            stage = task.get("roadmap_item_id")
            allocation = task.get("roadmap_allocation_id")
            owner = allocation_owners.get(allocation) if isinstance(allocation, str) else None
            stage_selected = isinstance(stage, str) and stage in stages
            allocation_selected = owner in stages
            if not (stage_selected or allocation_selected):
                continue
            if (stage_selected != allocation_selected and owner is not None
                    and isinstance(stage, str) and stage in titles):
                raise store.JsonConflictError(
                    "日別タスクの工程と割当が別々の工程を参照しています。関連付けを確認してください。"
                )
            linked.append({"task_id": task.get("task_id"), "title": task.get("title")})
            task.pop("roadmap_item_id", None)
            task.pop("roadmap_allocation_id", None)
        if linked:
            changes[path] = plan
            day = plan.get("date") or datetime.strptime(path.stem, "%Y%m%d").date().isoformat()
            parse_day(day)
            preview["tasks"].extend({"date": day, **task} for task in linked)
            preview["plan_revisions"][path.relative_to(root).as_posix()] = (
                store.observed_json_revision(path)
            )
    return preview, changes, paths


def build_bulk_preview(root: Path, ids: list[str], action: str) -> dict:
    """Describe exactly which roadmap rows, task links and dependencies change."""
    root = store.resolved_json_path(root)
    data = load_roadmap(root)
    path = roadmap_path(root)
    preview, _, _ = _preview_changes(root, data, ids, action)
    return {
        **preview,
        "root": str(root),
        "roadmap_revision": store.observed_json_revision(path),
        "operation_id": uuid4().hex,
    }


def apply_bulk_preview(root: Path, preview: dict) -> bool:
    """Save one confirmed action and preserve all daily tasks and study records."""
    root = store.resolved_json_path(root)
    if preview["root"] != str(root):
        raise ValueError("日程の確認内容が失効しています。対象を確認し直してください。")
    path = roadmap_path(root)
    expected = {root / key: value for key, value in preview["plan_revisions"].items()}
    expected[path] = preview["roadmap_revision"]
    with atomic_json_operation(
        root=root,
        kind="roadmap_bulk_schedule",
        operation_id=preview["operation_id"],
        expected_revisions=expected,
        request_fingerprint=content_hash(preview),
    ) as operation:
        if operation.already_committed:
            return False
        data = load_roadmap(root)
        current, plans, paths = _preview_changes(root, data, preview["ids"], preview["action"])
        if any(preview[key] != value for key, value in current.items()):
            raise store.JsonConflictError(
                "確認後に日程または日別タスクが変わりました。対象を確認し直してください。"
            )
        selected = set(preview["ids"])
        now = datetime.now().isoformat(timespec="microseconds")
        if preview["action"] == "archive":
            for row in (*data["items"], *data["milestones"]):
                if row["id"] in selected:
                    row.update(is_archived=True, updated_at=now)
        else:
            for collection in ("items", "milestones"):
                data[collection] = [row for row in data[collection] if row["id"] not in selected]
            data["allocations"] = [row for row in data["allocations"] if row["item_id"] not in selected]
            for row in data["items"]:
                previous = row.get("predecessor_ids", [])
                remaining = [key for key in previous if key not in selected]
                if remaining != previous:
                    row.update(predecessor_ids=remaining, updated_at=now)
            if any(row["kind"] == "工程" for row in current["targets"]):
                operation.watch_inventory(root / "daily_plans", paths)
            for target, plan in plans.items():
                operation.stage(target, plan)
        operation.stage(path, validate_roadmap(data))
    return True
