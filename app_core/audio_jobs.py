"""Durable audio jobs. Each file is verified before a non-overwriting publish."""
from __future__ import annotations

from contextlib import closing
from datetime import datetime
import json
import os
from pathlib import Path
import shutil
import sqlite3
import threading
import time
from uuid import uuid4

from app_core.audio_library import (
    FORMATS, INPUT_OPTIONS, TAG_FIELDS, WORK_PREFIX, check_plan, destination_taken, digest, directory,
    identity, probe, run_tool, scoped,
)
from app_core.json_store import json_transaction
from app_core.media_conversion import MediaError, Tools


def _now() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def _publish(source: Path, target: Path) -> None:
    if os.name == "nt":
        source.rename(target)
    else:
        os.link(source, target, follow_symlinks=False)
        source.unlink()


def _exists_exact(path: Path) -> bool:
    return path.exists() and any(child.name == path.name for child in path.parent.iterdir())


def _temp_name(target: str, job_id: str, number: int) -> str:
    path = Path(target)
    return path.with_name(f"{WORK_PREFIX}{job_id}-{number}{path.suffix}").as_posix()


def _decode(tools: Tools, path: Path) -> None:
    run_tool(tools.ffmpeg, [
        "-nostdin", "-v", "error", "-xerror", "-err_detect", "explode", *INPUT_OPTIONS,
        "-i", str(path), "-map", "0:a:0", "-f", "null", "-",
    ], timeout=3600)


def _render(tools: Tools, source: Path, temp: Path, job: dict) -> None:
    kind, settings = job["kind"], job["settings"]
    if kind in {"copy", "split"}:
        with source.open("rb") as original, temp.open("xb") as destination:
            shutil.copyfileobj(original, destination, length=1024 * 1024)
        shutil.copystat(source, temp)
        return
    command = ["-nostdin", "-n", "-v", "error", "-xerror", *INPUT_OPTIONS, "-i", str(source)]
    if kind == "tags":
        command += ["-map", "0", "-c", "copy", "-id3v2_version", "3"]
        for key in TAG_FIELDS:
            if key in settings["tags"]:
                command += ["-metadata", f"{key}={settings['tags'][key]}"]
    else:
        fmt = settings["format"]
        command += ["-map", "0:a:0", "-map_metadata", "0", "-c:a", FORMATS[fmt][1]]
        if fmt in {"MP3", "AAC"}:
            command += ["-b:a", f"{settings['bitrate']}k"]
    run_tool(tools.ffmpeg, [*command, str(temp)], timeout=3600)
    probe(tools, temp)


class AudioHistory:
    def __init__(self, root: Path):
        self.root = root

    def _database(self) -> Path:
        return scoped(directory(self.root), "data/audio_manager/history.sqlite3", create_parent=True)

    def _connect(self):
        conn = sqlite3.connect(self._database(), timeout=10)
        conn.row_factory = sqlite3.Row
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS runs (
                id TEXT PRIMARY KEY, plan TEXT NOT NULL, created TEXT NOT NULL,
                status TEXT NOT NULL, elapsed REAL NOT NULL DEFAULT 0, error TEXT NOT NULL DEFAULT '',
                undo_of TEXT UNIQUE
            );
            CREATE TABLE IF NOT EXISTS files (
                run_id TEXT NOT NULL, number INTEGER NOT NULL, state TEXT NOT NULL,
                before_hash TEXT, after_hash TEXT, after_bytes INTEGER, error TEXT NOT NULL DEFAULT '',
                PRIMARY KEY(run_id, number)
            );
        """)
        return conn

    def create(self, plan: dict) -> str:
        job_id = uuid4().hex
        try:
            with json_transaction(self._database().with_name("job-guard"), timeout=.5):
                if plan.get("undo_of") and self.restore_plan(plan["undo_of"]) != plan:
                    raise MediaError("元の処理状況が変わりました。復元をもう一度プレビューしてください。")
                check_plan(plan)
                with closing(self._connect()) as conn, conn:
                    conn.execute(
                        "INSERT INTO runs(id,plan,created,status,undo_of) VALUES(?,?,?,'queued',?)",
                        (job_id, json.dumps(plan, ensure_ascii=False), _now(), plan.get("undo_of")),
                    )
                    conn.executemany("INSERT INTO files(run_id,number,state) VALUES(?,?,'pending')",
                                     [(job_id, index) for index in range(len(plan["items"]))])
        except sqlite3.Error as exc:
            raise MediaError(f"実行履歴に登録できませんでした。{exc}") from exc
        return job_id

    def list_runs(self) -> list[dict]:
        with closing(self._connect()) as conn:
            return [dict(row) for row in conn.execute(
                "SELECT id,created,status,elapsed,error,undo_of FROM runs ORDER BY created DESC,rowid DESC"
            )]

    def details(self, job_id: str) -> tuple[dict, dict, list[dict]]:
        with closing(self._connect()) as conn:
            record = conn.execute("SELECT * FROM runs WHERE id=?", (job_id,)).fetchone()
            if record is None:
                raise MediaError("実行履歴が見つかりません。")
            run = dict(record)
            plan = json.loads(run.pop("plan"))
            files = [dict(row) for row in conn.execute(
                "SELECT * FROM files WHERE run_id=? ORDER BY number", (job_id,)
            )]
        return run, plan, files

    def _checkpoint(self, conn, row, **changes):
        # Column names come from the job implementation, never from a request.
        assignments = ", ".join(f"{key}=?" for key in changes)
        with conn:
            conn.execute(f"UPDATE files SET {assignments} WHERE run_id=? AND number=?",
                         (*changes.values(), row["run_id"], row["number"]))
        row.update(changes)

    def run(self, job_id: str, tools: Tools, cancel: threading.Event) -> None:
        with json_transaction(self._database().with_name("job-guard"), timeout=.5):
            run, plan, files = self.details(job_id)
            if run["status"] == "done":
                return
            started = time.monotonic()
            with closing(self._connect()) as conn:
                if conn.execute("SELECT 1 FROM runs WHERE undo_of=?", (job_id,)).fetchone():
                    raise MediaError("復元を開始した元の処理は再開できません。")
                status, error = "stopped", ""
                current = None
                try:
                    if run["status"] == "queued":
                        check_plan(plan)
                    with conn:
                        conn.execute("UPDATE runs SET status='running',error='' WHERE id=?", (job_id,))
                    for row, item in zip(files, plan["items"]):
                        if row["state"] == "done":
                            continue
                        if cancel.is_set():
                            break
                        current = row
                        self._file(conn, tools, plan, item, row)
                        current = None
                    else:
                        status = "done"
                except (OSError, ValueError, sqlite3.Error) as exc:
                    status, error = "failed", str(exc)
                    if current is not None:
                        self._checkpoint(conn, current, error=error)
                finally:
                    with conn:
                        conn.execute("UPDATE runs SET status=?,error=?,elapsed=elapsed+? WHERE id=?",
                                     (status, error, time.monotonic() - started, job_id))

    def _file(self, conn, tools: Tools, plan: dict, item: dict, row: dict) -> None:
        kind = plan["kind"]
        src_root, dst_root = Path(plan["source"]), Path(plan["output"])
        source = scoped(src_root, item["source"])
        if kind == "verify":
            value = self._source_hash(source, item)
            expected = plan["settings"].get("hashes", {}).get(item["source"].casefold())
            if expected and value != expected:
                raise MediaError(f"SHA-256が一致しません。{item['source']}")
            _decode(tools, source)
            if identity(source) != item["identity"]:
                raise MediaError(f"デコード中に原本が変わりました。{source}")
            self._checkpoint(conn, row, state="done", before_hash=value, after_hash=value,
                             after_bytes=item["identity"][0], error="")
            return

        target = scoped(dst_root, item["target"], create_parent=True)
        temp_file = _temp_name(item["target"], row["run_id"], row["number"])
        temp = scoped(dst_root, temp_file)
        rename = kind in {"rename", "restore"}
        if row["state"] == "pending":
            if os.path.lexists(temp):
                raise MediaError(f"一時ファイルの名前が使われています。{temp}")
            if destination_taken(source, target, kind):
                raise MediaError(f"保存先はすでに使用されています。{target}")
            before = self._source_hash(source, item)
            self._checkpoint(conn, row, state="working", before_hash=before, error="")
        if row["state"] == "working":
            if rename:
                if not temp.exists():
                    self._match(source, row["before_hash"], item["identity"])
                    _publish(source, temp)
                after = digest(temp)
                if after != row["before_hash"]:
                    raise MediaError(f"リネーム対象の内容が変わっています。{temp}")
            else:
                if os.path.lexists(target):
                    raise MediaError(f"保存先はすでに使用されています。{target}")
                if temp.exists():
                    identity(temp)
                    temp.unlink()
                self._match(source, row["before_hash"], item["identity"])
                _render(tools, source, temp, plan)
                self._match(source, row["before_hash"], item["identity"])
                after = digest(temp)
                if kind in {"copy", "split"} and after != row["before_hash"]:
                    raise MediaError(f"コピーのSHA-256が原本と一致しません。{source}")
            self._checkpoint(conn, row, state="ready", after_hash=after, after_bytes=identity(temp)[0])
        if row["state"] == "ready":
            # A crash after publishing can leave the target ready but the journal one step behind.
            if temp.exists():
                self._match(temp, row["after_hash"])
                target = scoped(dst_root, item["target"])
                _publish(temp, target)
            elif not _exists_exact(target):
                raise MediaError(f"一時ファイルも出力ファイルも見つかりません。{target}")
            self._match(target, row["after_hash"])
            self._checkpoint(conn, row, state="done", error="")

    @staticmethod
    def _match(path: Path, expected_hash: str, expected_identity: list[int] | None = None) -> None:
        if (expected_identity is not None and identity(path) != expected_identity) or digest(path) != expected_hash:
            raise MediaError(f"予定していたファイルの内容と一致しません。{path}")

    @staticmethod
    def _source_hash(path: Path, item: dict) -> str:
        if identity(path) != item["identity"]:
            raise MediaError(f"一覧の確認後にファイルが変わりました。{path}")
        value = digest(path)
        if identity(path) != item["identity"]:
            raise MediaError(f"確認中にファイルが変わりました。{path}")
        return value

    def restore_plan(self, job_id: str) -> dict:
        run, plan, files = self.details(job_id)
        if plan["kind"] not in {"rename", "restore"}:
            raise MediaError("ファイル名の復元はリネーム履歴が対象です。")
        if any(record["undo_of"] == job_id for record in self.list_runs()):
            raise MediaError("この履歴にはすでに復元処理があります。")
        root = Path(plan["source"])
        items = []
        for row, item in reversed(list(zip(files, plan["items"]))):
            if row["state"] == "pending":
                continue
            temp = _temp_name(item["target"], run["id"], row["number"])
            if _exists_exact(scoped(root, temp)):
                current = temp
            elif row["state"] in {"ready", "done"}:
                current = item["target"]
            else:
                original = scoped(root, item["source"])
                self._match(original, row["before_hash"], item["identity"])
                continue
            path = scoped(root, current)
            self._match(path, row["before_hash"])
            items.append({"source": current, "target": item["source"], "identity": identity(path),
                          "metadata": item.get("metadata", {})})
        if not items:
            raise MediaError("復元対象はありません。")
        result = {"kind": "restore", "source": str(root), "output": str(root),
                  "settings": {}, "undo_of": job_id, "items": items}
        check_plan(result)
        return result
