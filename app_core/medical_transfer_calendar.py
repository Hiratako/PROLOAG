"""Persistent medical transfer exam tasks, including the original month-file format."""
from dataclasses import asdict, dataclass, replace
from datetime import date
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from app_core.json_store import JsonConflictError, JsonReadError, json_transaction, load_json_safe, save_json_safe


CATEGORIES = {
    "none": "未分類",
    "study": "学習",
    "application": "出願",
    "exam": "模試・試験",
    "materials": "教材",
    "other": "その他",
}


class _MissingCalendar:
    def __deepcopy__(self, memo):
        # The Web preview reads defaults through the staged transaction.
        return self


_MISSING = _MissingCalendar()


@dataclass(frozen=True)
class Task:
    id: str
    title: str
    category: str = "none"
    done: bool = False


def _store(root: Path) -> Path:
    return root / "settings" / "medical_transfer_calendar" / "calendar.json"


def _id(key: str) -> str:
    return uuid5(NAMESPACE_URL, f"proloag/medical-transfer/{key}").hex


def parse_day(value: str) -> date:
    if not isinstance(value, str):
        raise ValueError("日付を指定してください。")
    try:
        parsed = date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError("有効な日付を指定してください。") from exc
    if value != parsed.isoformat():
        raise ValueError("有効な日付を指定してください。")
    return parsed


def _title(value: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValueError("予定名を入力してください。")
    title = value.strip()
    if len(title.splitlines()) != 1:
        raise ValueError("予定名は1行で入力してください。")
    return title


def _category(value: str) -> str:
    if not isinstance(value, str) or value not in CATEGORIES:
        raise ValueError("カテゴリを選択してください。")
    return value


def parse_task(row: dict) -> Task:
    if not isinstance(row, dict):
        raise ValueError("予定の形式が不正です。")
    identifier = row.get("id")
    if not isinstance(identifier, str) or not identifier or type(row.get("done")) is not bool:
        raise ValueError("予定の形式が不正です。")
    return Task(identifier, _title(row.get("title")), _category(row.get("category")), row["done"])


def load_calendar(root: Path) -> dict[date | None, tuple[Task, ...]]:
    path = _store(root)
    payload = load_json_safe(path, _MISSING)
    result: dict[date | None, tuple[Task, ...]] = {}
    try:
        if payload is _MISSING:
            for month in sorted(path.parent.glob("????-??.json")):
                values = load_json_safe(month, {})
                if not isinstance(values, dict):
                    raise ValueError("Invalid month")
                for key, entries in values.items():
                    day = parse_day(key)
                    if key[:7] != month.stem or not isinstance(entries, list):
                        raise ValueError("Invalid month entry")
                    result[day] = tuple(
                        Task(_id(f"legacy/{key}/{index}/{title}"), _title(title))
                        for index, title in enumerate(entries)
                    )
            return result
        if not isinstance(payload, dict) or payload.get("version") != 1 or not isinstance(payload.get("days"), dict):
            raise ValueError("Invalid calendar format")
        seen = set()
        rows = [(None, payload.get("inbox", []))]
        rows.extend((parse_day(key), entries) for key, entries in payload["days"].items())
        for day, entries in rows:
            if not isinstance(entries, list):
                raise ValueError("Invalid day")
            tasks = tuple(parse_task(row) for row in entries)
            for task in tasks:
                if task.id in seen:
                    raise ValueError("Duplicate task id")
                seen.add(task.id)
            if tasks:
                result[day] = tasks
    except ValueError as exc:
        raise JsonReadError("カレンダーの保存データの形式を確認してください。") from exc
    return result


def _save(path: Path, days: dict[date | None, tuple[Task, ...]]) -> None:
    scheduled = sorted((day, tasks) for day, tasks in days.items() if day is not None and tasks)
    save_json_safe(path, {
        "version": 1,
        "inbox": [asdict(task) for task in days.get(None, ())],
        "days": {day.isoformat(): [asdict(task) for task in tasks] for day, tasks in scheduled},
    })


def add_tasks(root: Path, day: date | None, text: str, category: str, *, event_id: str) -> None:
    _category(category)
    if not isinstance(text, str) or not text.strip():
        raise ValueError("予定名を入力してください。")
    titles = [_title(line) for line in text.splitlines() if line.strip()]
    path = _store(root)
    with json_transaction(path):
        days = load_calendar(root)
        existing = {task.id for entries in days.values() for task in entries}
        added = tuple(
            Task(identifier, title, category)
            for index, title in enumerate(titles)
            if (identifier := _id(f"event/{event_id}/{index}")) not in existing
        )
        if added:
            days[day] = days.get(day, ()) + added
            _save(path, days)


def update_task(
    root: Path, day: date | None, expected: Task, *,
    target: date | None, title: str, category: str, done: bool,
) -> None:
    if type(done) is not bool:
        raise ValueError("完了状態が不正です。")
    updated = replace(expected, title=_title(title), category=_category(category), done=done)
    _replace_task(root, day, expected, target, updated)


def delete_task(root: Path, day: date | None, expected: Task) -> None:
    _replace_task(root, day, expected, day, None)


def _replace_task(
    root: Path, day: date | None, expected: Task, target: date | None, updated: Task | None,
) -> None:
    path = _store(root)
    with json_transaction(path):
        days = load_calendar(root)
        tasks = days.get(day, ())
        for index, task in enumerate(tasks):
            if task.id == expected.id:
                if task == expected:
                    if day == target and updated is not None:
                        days[day] = tasks[:index] + (updated,) + tasks[index + 1:]
                    else:
                        days[day] = tasks[:index] + tasks[index + 1:]
                        if updated is not None:
                            days[target] = days.get(target, ()) + (updated,)
                    if day != target or task != updated:
                        _save(path, days)
                    return
                break
        # A replay may arrive after the same change has already been stored.
        if updated is not None and updated in days.get(target, ()):
            return
        if updated is None and not any(task.id == expected.id for entries in days.values() for task in entries):
            return
        raise JsonConflictError("別の画面で予定が更新されています。最新の内容を確認してから再度操作してください。")
