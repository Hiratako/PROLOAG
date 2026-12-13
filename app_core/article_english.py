"""Reading plan, local audio library and worker state for 記事で英語."""
from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import date
import errno
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import threading
import time
from urllib.parse import quote, urlsplit
from uuid import uuid4

from app_core.article_english_audio import (
    AUDIO_MIME, AudioInfo, AudioToolsUnavailable, AudioValidationError, detected_suffix, inspect_audio,
)
from app_core.media_conversion import _process_options
from app_core.transcription import atomic_json, file_lock, read_json


FORMATS = {"brief": "概要", "deep_dive": "詳細", "debate": "議論"}
OUTPUT_FOLDER = "記事で英語の音声"
SETTINGS_FILE = Path("settings/article_english.json")
PROVIDER_VERSION = "0.8.7"
MAX_EXCERPT = 60_000

DAY_START = re.compile(r"^\s*-\s*(?:\[[ xX]\]\s*)?\*{0,2}Day(?=\s|[｜|]|$)")
PLAN_FENCE = re.compile(r"^\s*(`{3,}|~{3,})")
DAY_HEADER = re.compile(
    r"\bDay\s+(\d+)\s*[｜|]\s*(\d{4}[-/]\d{1,2}[-/]\d{1,2})"
    r"(?:\s*[（(][^）)]*[）)])?\s*[｜|]\s*([^｜|*]+)"
)
ARTICLE_LINK = re.compile(r"^\s*-\s*\[(.+)\]\((https?://\S+)\)\s*$", re.I)
ARTICLE_ID = re.compile(r"^\s*-\s*([A-Za-z][A-Za-z0-9_-]{0,31})\s*[｜|]")
READING_SCOPE = re.compile(r"^\s*-\s*読む範囲[：:]\s*(.*)$")
ACTIVE = {"starting", "installing", "signing_in", "working"}


class ArticleEnglishError(RuntimeError):
    """An error phrased for the page, with no provider payload or account data."""


def digest(*parts: str) -> str:
    data = json.dumps(parts, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(data.encode("utf-8")).hexdigest()[:20]


@dataclass(frozen=True)
class Article:
    day: int
    planned_for: str
    topic: str
    article_id: str
    title: str
    url: str
    scope: str

    @property
    def key(self) -> str:
        return digest(self.article_id, self.url, self.scope)

    def revision(self, excerpt: str) -> str:
        return digest(self.key, excerpt)


@dataclass(frozen=True)
class PlanResult:
    articles: list[Article]
    warnings: list[str]
    using_cached: bool = False


def _parse_day(block: list[str], label: str) -> Article:
    header = DAY_HEADER.search(block[0])
    links = [match for line in block[1:] if (match := ARTICLE_LINK.match(line))]
    ids = [match for line in block[1:] if (match := ARTICLE_ID.match(line))]
    scopes = [match for line in block[1:] if (match := READING_SCOPE.match(line))]
    if not header or len(links) != 1 or len(ids) != 1 or len(scopes) > 1:
        raise ArticleEnglishError(f"{label}に日付・テーマ・記事ID・記事リンクを1つずつ指定してください。")
    try:
        day = int(header[1])
        iso = date(*map(int, re.split("[-/]", header[2]))).isoformat()
        parsed_url = urlsplit(links[0][2])
        if not parsed_url.hostname or parsed_url.username or parsed_url.password:
            raise ValueError
        # Validate explicit ports and malformed hosts before they reach the page or provider.
        _ = parsed_url.port
    except ValueError as exc:
        raise ArticleEnglishError(f"{label}の日付または記事URLを確認してください。") from exc
    topic = header[3].strip()
    title = links[0][1].strip()
    if not topic or not title:
        raise ArticleEnglishError(f"{label}のテーマと記事タイトルを入力してください。")
    scope = " ".join(scopes[0][1].split()) if scopes else "全文"
    if not scope or len(scope) > 1_000:
        raise ArticleEnglishError(f"{label}の「読む範囲」を1〜1,000文字で指定してください。")
    return Article(day, iso, topic, ids[0][1].upper(), title, links[0][2], scope)


def _read_plan(path: Path) -> PlanResult:
    if path.suffix.lower() != ".md":
        raise ArticleEnglishError("読書計画には Markdown（.md）を指定してください。")
    try:
        with path.open(encoding="utf-8-sig") as source:
            content = source.read(1_000_001)
    except (OSError, UnicodeError) as exc:
        raise ArticleEnglishError("読書計画を開けません。Driveの接続とファイルの場所を確認してください。") from exc
    if len(content) > 1_000_000:
        raise ArticleEnglishError("読書計画が大きすぎます。Markdownを1 MB程度までにしてください。")

    lines = []
    fence = ""
    for line in content.splitlines():
        marker = PLAN_FENCE.match(line)
        if not fence and marker:
            fence = marker[1]
            lines.append("")
        elif fence:
            if marker and marker[1].startswith(fence) and not line[marker.end():].strip():
                fence = ""
            lines.append("")
        else:
            lines.append(line)
    starts = [index for index, line in enumerate(lines) if DAY_START.match(line)]
    if not starts:
        raise ArticleEnglishError("読書計画に「Day 01｜日付｜テーマ」の項目が見つかりません。")

    articles, warnings = [], []
    keys, days = {}, set()
    for start, end in zip(starts, starts[1:] + [len(lines)]):
        label = f"Markdownの{start + 1}行目"
        try:
            article = _parse_day(lines[start:end], label)
            if article.planned_for in days:
                raise ArticleEnglishError(f"{label}の読書予定日（{article.planned_for}）が重複しています。")
            if keys.get(article.article_id, article.key) != article.key:
                raise ArticleEnglishError(f"{label}の記事ID「{article.article_id}」が異なる記事または範囲に使われています。")
        except ArticleEnglishError as exc:
            warnings.append(str(exc))
            continue
        keys[article.article_id] = article.key
        days.add(article.planned_for)
        articles.append(article)
    return PlanResult(sorted(articles, key=lambda article: article.planned_for), warnings)


def read_plan(path: Path) -> list[Article]:
    """Read a complete plan, rejecting malformed entries."""
    result = _read_plan(path)
    if result.warnings:
        raise ArticleEnglishError(result.warnings[0])
    return result.articles


@dataclass(frozen=True)
class SavedRevision:
    article_id: str
    revision: str
    title: str
    planned_for: str
    scope: str
    audio: dict[str, Path]


def audio_suffix(path: Path) -> str:
    try:
        return detected_suffix(path)
    except AudioValidationError as exc:
        raise ArticleEnglishError(str(exc)) from exc


def _fresh_start(job: dict) -> bool:
    return job.get("stage") == "starting" and time.time() - job["started"] < 30


def _busy_error(exc: OSError) -> bool:
    return exc.errno in {errno.EACCES, errno.EAGAIN, errno.EDEADLK} or getattr(exc, "winerror", 0) in {32, 33}


class ArticleLibrary:
    def __init__(self, root: Path, base: Path | None = None):
        self.root = root.resolve()
        local = Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".local" / "share")
        self.base = base or local / "PROLOAG" / "ArticleEnglish" / digest(os.path.normcase(str(self.root)))
        self.job_file = self.base / "job.json"
        self.lock_file = self.base / "worker.lock"
        self.auth_home = self.base / "notebooklm"
        self.auth_file = self.auth_home / "profiles" / "default" / "storage_state.json"
        self.dependencies = self.base / f"notebooklm-{PROVIDER_VERSION}-py{sys.version_info.major}{sys.version_info.minor}"

    def connected(self) -> bool:
        return self.auth_file.is_file() and (self.dependencies / "notebooklm" / "__init__.py").is_file()

    def settings(self) -> tuple[str, str]:
        settings = read_json(self.root / SETTINGS_FILE, {})
        if not isinstance(settings, dict):
            raise ArticleEnglishError("読書計画の設定を読み取れません。")
        plan, output = settings.get("plan", ""), settings.get("output", "")
        if not isinstance(plan, str) or not isinstance(output, str):
            raise ArticleEnglishError("読書計画の設定を読み取れません。")
        return plan, output

    def load_plan(self, plan: str | Path) -> PlanResult:
        """Keep the last complete plan on this PC for use without Drive."""
        plan = Path(plan)
        key = digest(os.path.normcase(os.path.abspath(plan)))
        cache = self.base / "plan" / f"{key}.json"
        try:
            result = _read_plan(plan)
        except ArticleEnglishError as exc:
            result = PlanResult([], [str(exc)])

        if result.warnings and result.articles:
            return result

        try:
            saved = read_json(cache, None)
        except (OSError, ValueError):
            saved = None

        if result.articles:
            snapshot = [asdict(article) for article in result.articles]
            if saved != snapshot:
                try:
                    cache.parent.mkdir(parents=True, exist_ok=True)
                    atomic_json(cache, snapshot)
                except OSError:
                    return PlanResult(result.articles, ["読書計画の控えをこのPCに保存できませんでした。"])
            return result

        try:
            cached = [Article(**row) for row in saved] if isinstance(saved, list) else []
            if any(type(article.day) is not int or
                   any(not isinstance(value, str) for name, value in asdict(article).items() if name != "day")
                   for article in cached):
                cached = []
        except TypeError:
            cached = []
        if cached:
            return PlanResult(
                cached,
                [*result.warnings, "このPCに保存した前回の読書計画を表示しています。"],
                using_cached=True,
            )
        return result

    def save_settings(self, plan: str, output: str) -> None:
        if not plan or not Path(plan).is_absolute() or (output and not Path(output).is_absolute()):
            raise ArticleEnglishError("読書計画と保存先は、ドライブ名を含む絶対パスで指定してください。")
        result = self.load_plan(plan)
        if not result.articles:
            raise ArticleEnglishError(result.warnings[0])
        config = self.root / SETTINGS_FILE
        config.parent.mkdir(parents=True, exist_ok=True)
        atomic_json(config, {"plan": plan, "output": output})

    @staticmethod
    def output_path(plan: str, output: str) -> Path:
        return Path(output) if output else Path(plan).parent / OUTPUT_FOLDER

    def excerpt(self, article: Article) -> str:
        return read_json(self.base / "excerpts" / f"{article.key}.json", "")

    def save_excerpt(self, article: Article, excerpt: str) -> None:
        if len(excerpt) > MAX_EXCERPT:
            raise ArticleEnglishError(f"抜粋は{MAX_EXCERPT:,}文字以内にしてください。")
        path = self.base / "excerpts" / f"{article.key}.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        atomic_json(path, excerpt.strip())

    def folder(self, article: Article, revision: str, output: Path | None = None) -> Path:
        return (self.base / "audio" if output is None else output) / f"article-{article.article_id}" / revision

    def state(self, article: Article, revision: str) -> dict:
        title = re.sub(r"[^\w -]", " ", article.title, flags=re.UNICODE)
        title = re.sub(r"\s+", " ", title).strip(" .-_")[:46].rstrip()
        return read_json(self.folder(article, revision) / "state.json", {
            "stem": f"{article.article_id}_{title or 'Article'}",
            "modes": {},
        })

    def save_state(self, article: Article, revision: str, state: dict) -> None:
        folder = self.folder(article, revision)
        folder.mkdir(parents=True, exist_ok=True)
        atomic_json(folder / "state.json", state)

    def audio_file(self, article: Article, revision: str, state: dict, mode: str,
                   output: Path | None = None) -> Path | None:
        folder = self.folder(article, revision, output)
        metadata = _audio_metadata(folder)
        for path in _audio_candidates(folder, article.article_id, mode, metadata, state.get("stem", "")):
            try:
                self.validate_audio(path)
                return path
            except (OSError, ArticleEnglishError):
                continue
        return None

    def validate_audio(self, path: Path) -> AudioInfo:
        metadata = _audio_metadata(path.parent)
        record = next((item for item in metadata.get("files", {}).values()
                       if isinstance(item, dict) and item.get("file") == path.name), None)
        try:
            info = inspect_audio(self.root, path, record)
        except AudioValidationError as exc:
            raise ArticleEnglishError(str(exc)) from exc
        if info.suffix != path.suffix.lower():
            raise ArticleEnglishError("音声の拡張子とファイルの形式が一致しません。")
        return info

    def store_audio(self, article: Article, revision: str, state: dict, mode: str, source: Path) -> Path:
        try:
            info = inspect_audio(self.root, source)
        except AudioValidationError as exc:
            raise ArticleEnglishError(str(exc)) from exc
        folder = self.folder(article, revision)
        folder.mkdir(parents=True, exist_ok=True)
        existing = self.audio_file(article, revision, state, mode)
        target = existing or folder / audio_name(state, mode, info.suffix)
        self._copy_audio(source, target, info)
        _record_audio(article, revision, mode, target, info)
        return target

    def saved_items(self, output: Path | None, articles=()) -> list[SavedRevision]:
        roots = [self.base / "audio"]
        if output is not None:
            roots.insert(0, output)
        return self._saved_revisions(roots, articles)

    def _saved_revisions(self, roots, articles) -> list[SavedRevision]:
        current = {(article.article_id, article.revision(self.excerpt(article))): article for article in articles}
        saved: dict[tuple[str, str], SavedRevision] = {}
        for root in roots:
            for identity in _list_dir(root):
                if not re.fullmatch(r"article-[A-Z][A-Z0-9_-]{0,31}", identity.name) or not identity.is_dir():
                    continue
                article_id = identity.name.removeprefix("article-")
                for folder in _list_dir(identity):
                    if not re.fullmatch(r"[a-f0-9]{20}", folder.name) or not folder.is_dir():
                        continue
                    key = article_id, folder.name
                    metadata = _audio_metadata(folder)
                    audio = {}
                    entries = _list_dir(folder)
                    for mode in FORMATS:
                        for path in _audio_candidates(folder, article_id, mode, metadata, entries=entries):
                            if _listed_audio(path, metadata.get("files", {}).get(mode)):
                                audio[mode] = path
                                break
                    if not audio:
                        continue
                    previous = saved.get(key)
                    article = current.get(key)
                    metadata_title = metadata.get("title")
                    metadata_date = metadata.get("planned_for")
                    metadata_scope = metadata.get("scope")
                    fallback = next(iter(audio.values())).stem[len(article_id) + 1:].rsplit("_", 2)[0]
                    saved[key] = SavedRevision(
                        article_id, folder.name,
                        metadata_title or (previous.title if previous else article.title if article else fallback),
                        metadata_date or (previous.planned_for if previous else article.planned_for if article else ""),
                        metadata_scope or (previous.scope if previous else article.scope if article else ""),
                        {**(previous.audio if previous else {}), **audio},
                    )
        return sorted(saved.values(), key=lambda entry: (entry.planned_for, entry.article_id, entry.revision), reverse=True)

    def _copy_audio(self, source: Path, target: Path, info: AudioInfo) -> None:
        if target.exists():
            try:
                inspect_audio(self.root, target, info.record(target.name))
            except AudioValidationError:
                # A different decodable recording or inaccessible validation tool is a conflict.
                try:
                    inspect_audio(self.root, target)
                except AudioToolsUnavailable as exc:
                    raise ArticleEnglishError(str(exc)) from exc
                except AudioValidationError:
                    pass
                else:
                    raise ArticleEnglishError("同名の正常な別音声があります。既存の音声を保持しました。")
            else:
                return
        temp = target.with_name(f".copy-{uuid4().hex}{info.suffix}")
        try:
            shutil.copyfile(source, temp)
            inspect_audio(self.root, temp, info.record(temp.name))
            if target.exists():
                # Preserve the original bytes in the same folder when repairing a corrupt copy.
                try:
                    inspect_audio(self.root, target)
                except AudioToolsUnavailable as exc:
                    raise ArticleEnglishError(str(exc)) from exc
                except AudioValidationError:
                    damaged = target.with_name(f"破損音声-{uuid4().hex}.bak")
                    shutil.copyfile(target, damaged)
                    os.replace(temp, target)
                else:
                    raise ArticleEnglishError("保存先に別の音声があります。既存の音声を保持しました。")
            else:
                temp.rename(target)
        except AudioValidationError as exc:
            raise ArticleEnglishError(str(exc)) from exc
        finally:
            temp.unlink(missing_ok=True)

    def job_status(self) -> tuple[dict, bool]:
        job = read_json(self.job_file, {})
        if _fresh_start(job):
            return job, True
        if job.get("stage") in ACTIVE:
            try:
                with file_lock(self.lock_file, blocking=False):
                    job = read_json(self.job_file, {})
            except OSError as exc:
                if not _busy_error(exc):
                    raise
                return job, True
            if job.get("stage") in ACTIVE and not _fresh_start(job):
                return {**job, "stage": "interrupted", "message": "処理が中断しました。もう一度実行すると保存済みの分から再開します。"}, False
        return job, _fresh_start(job)

    def launch(
        self, action: str, *, browser: str = "msedge", article: Article | None = None,
        plan: str = "", output: str = "", excerpt: str = "", resubmit: bool = False,
        modes: tuple[str, ...] | None = None, reset_missing: bool = False,
        fresh: bool = False, mode: str = "", upload=None, upload_suffix: str = "",
    ) -> None:
        self.base.mkdir(parents=True, exist_ok=True)
        try:
            with file_lock(self.lock_file, blocking=False):
                existing = read_json(self.job_file, {})
                if _fresh_start(existing):
                    raise ArticleEnglishError("記事で英語の処理が進行中です。")
                job = {
                    "id": uuid4().hex, "stage": "starting", "action": action,
                    "started": time.time(), "message": "処理を開始しています。",
                    "browser": browser, "plan": plan, "output": output, "resubmit": resubmit,
                    "reset_missing": reset_missing, "fresh": fresh,
                }
                if article is not None:
                    job.update(article=asdict(article), revision=article.revision(excerpt))
                if modes is not None:
                    job["modes"] = list(modes)
                spool = None
                try:
                    if action == "import_audio":
                        if article is None or mode not in FORMATS or upload is None or upload_suffix not in AUDIO_MIME:
                            raise ArticleEnglishError("形式と対応する音声ファイルを選んでください。")
                        uploads = self.base / "uploads"
                        uploads.mkdir(exist_ok=True)
                        spool = uploads / f"{job['id']}{upload_suffix}"
                        self._spool_audio(upload, spool)
                        job.update(mode=mode, import_path=str(spool))
                    atomic_json(self.job_file, job)
                    try:
                        process = subprocess.Popen(
                            [sys.executable, "-B", "-m", "app_core.article_english_worker",
                             str(self.base), job["id"]],
                            cwd=self.root, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL, **_process_options(),
                        )
                    except OSError as exc:
                        self.update_job(job, "error", "バックグラウンド処理を起動できませんでした。")
                        raise ArticleEnglishError("バックグラウンド処理を起動できませんでした。") from exc
                except (OSError, ArticleEnglishError):
                    if spool is not None:
                        spool.unlink(missing_ok=True)
                    raise
                threading.Thread(target=process.wait, daemon=True).start()
        except OSError as exc:
            if _busy_error(exc):
                raise ArticleEnglishError("記事で英語の処理が進行中か、保存先を開けません。") from exc
            raise

    @staticmethod
    def _spool_audio(upload, path: Path) -> None:
        upload.seek(0)
        total = 0
        with path.open("xb") as destination:
            while chunk := upload.read(1024 * 1024):
                total += len(chunk)
                if total > 200 * 1024 * 1024:
                    raise ArticleEnglishError("音声は200 MB以下のファイルを指定してください。")
                destination.write(chunk)
        if not total:
            raise ArticleEnglishError("ファイルに音声が入っていません。")

    def update_job(self, job: dict, stage: str, message: str) -> None:
        job.update(stage=stage, message=message)
        atomic_json(self.job_file, job)

    def publish(self, article: Article, revision: str, audio: Path, output: Path) -> None:
        _ensure_output(output)
        info = self.validate_audio(audio)
        folder = self.folder(article, revision, output)
        folder.mkdir(parents=True, exist_ok=True)
        mode = next(mode for mode, label in FORMATS.items() if audio.stem.endswith(f"_{label}_EN"))
        existing = self.audio_file(article, revision, {}, mode, output)
        target = existing or folder / audio.name
        self._copy_audio(audio, target, info)
        _record_audio(article, revision, mode, target, info)

    def publish_index(self, plan: Path, output: Path) -> None:
        articles = self.load_plan(plan).articles
        _ensure_output(output)
        marker = "<!-- PROLOAG: article-english -->"
        index_file = output / "記事一覧.md"
        if index_file.exists():
            with index_file.open(encoding="utf-8-sig") as existing:
                if existing.readline().strip() != marker:
                    raise ArticleEnglishError("保存先に別の「記事一覧.md」があるため、上書きできません。")
        index = [marker, "# 記事で英語", "", "| 予定日 | 記事 | 概要 | 詳細 | 議論 |",
                 "| --- | --- | --- | --- | --- |"]
        saved = {(item.article_id, item.revision): item for item in self._saved_revisions([output], articles)}
        for article in articles:
            item = saved.pop((article.article_id, article.revision(self.excerpt(article))), None)
            title = _table_text(article.title)
            url = article.url.replace("|", "%7C").replace(">", "%3E").replace("<", "%3C")
            cells = _index_audio(item.audio if item else {}, output)
            index.append(f"| {article.planned_for} | {article.article_id} [{title}](<{url}>) | {cells} |")
        if saved:
            index.extend(("", "## 保存済みの版", "", "| 予定日 | 記事 | 概要 | 詳細 | 議論 |",
                          "| --- | --- | --- | --- | --- |"))
            for item in saved.values():
                title = _table_text(item.title)
                scope = f"（{_table_text(item.scope)}）" if item.scope else ""
                cells = _index_audio(item.audio, output)
                index.append(f"| {item.planned_for or '—'} | {item.article_id} {title}{scope} | {cells} |")
        if not articles and not saved and index_file.is_file():
            return
        temp = output / f".{uuid4().hex}.part"
        try:
            temp.write_text("\n".join(index) + "\n", encoding="utf-8")
            os.replace(temp, index_file)
        finally:
            temp.unlink(missing_ok=True)


_AUDIO_INDEX = ".proloag-audio.json"


def _audio_metadata(folder: Path) -> dict:
    try:
        metadata = read_json(folder / _AUDIO_INDEX, {})
    except (OSError, ValueError):
        return {}
    if (not isinstance(metadata, dict) or metadata.get("version") != 1
            or not isinstance(metadata.get("files"), dict)
            or any(not isinstance(metadata.get(key), str) for key in ("title", "planned_for", "scope"))):
        return {}
    planned_for = metadata["planned_for"]
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", planned_for):
        return {}
    return metadata


def _record_audio(article: Article, revision: str, mode: str, path: Path, info: AudioInfo) -> None:
    folder = path.parent
    metadata = _audio_metadata(folder)
    current = metadata or {
        "version": 1, "article_id": article.article_id, "revision": revision, "title": article.title,
        "planned_for": article.planned_for, "scope": article.scope, "files": {},
    }
    files = {**current["files"], mode: info.record(path.name)}
    updated = {**current, "files": files}
    if metadata != updated:
        index_path = folder / _AUDIO_INDEX
        if index_path.exists() and not metadata:
            raise ArticleEnglishError("保存先に読み取れない音声索引があります。既存の索引を保持しました。")
        atomic_json(index_path, updated)


def _list_dir(folder: Path) -> list[Path]:
    try:
        return sorted(folder.iterdir())
    except OSError:
        return []


def _audio_candidates(folder: Path, article_id: str, mode: str, metadata: dict, stem: str = "", entries=None):
    label = FORMATS[mode]
    entry = metadata.get("files", {}).get(mode)
    name = entry.get("file") if isinstance(entry, dict) else None
    preferred = [folder / name] if (isinstance(name, str) and Path(name).name == name and ":" not in name) else []
    if stem and Path(stem).name == stem and ":" not in stem:
        preferred += [folder / f"{stem}_{label}_EN{suffix}" for suffix in AUDIO_MIME]
    visited = set()
    for group in (preferred, None):
        paths = group if group is not None else _list_dir(folder) if entries is None else entries
        for path in paths:
            if (path not in visited and path.stem.startswith(f"{article_id}_")
                    and path.stem.endswith(f"_{label}_EN") and path.suffix.lower() in AUDIO_MIME):
                visited.add(path)
                yield path


def _listed_audio(path: Path, record) -> bool:
    try:
        size = path.stat().st_size
        if not path.is_file() or size < 24:
            return False
        return not isinstance(record, dict) or record.get("file") != path.name or record.get("size") == size
    except OSError:
        return False


def _table_text(value: str) -> str:
    return re.sub(r"[\[\]|\r\n]", " ", value)


def _index_audio(audio: dict[str, Path], output: Path) -> str:
    return " | ".join(
        f"[{label}]({quote(audio[mode].relative_to(output).as_posix())})" if mode in audio else "—"
        for mode, label in FORMATS.items()
    )


def _ensure_output(output: Path) -> None:
    if not output.parent.is_dir():
        raise ArticleEnglishError("Driveの保存先の親フォルダを開けません。Driveの接続と保存先を確認してください。")
    output.mkdir(exist_ok=True)


def audio_name(state: dict, mode: str, suffix: str = "") -> str:
    return f"{state['stem']}_{FORMATS[mode]}_EN{suffix}"
