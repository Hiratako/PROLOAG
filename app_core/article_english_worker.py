"""Detached NotebookLM jobs for 記事で英語."""
from __future__ import annotations

import asyncio
from contextlib import contextmanager
import os
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
import time
from uuid import uuid4

from app_core.article_english import (
    Article, ArticleEnglishError, ArticleLibrary, FORMATS, PROVIDER_VERSION,
    audio_name,
)
from app_core.media_conversion import _process_options
from app_core.transcription import atomic_json, file_lock, read_json


NOTEBOOK_TITLE = "PROLOAG｜記事で英語"
# A dedicated notebook also works on the 50-source Standard plan.
SOURCES_PER_NOTEBOOK = 50
AUDIO_INSTRUCTIONS = {
    "brief": "Give a short orientation to the main idea and the most interesting takeaway.",
    "deep_dive": "Explore the background, argument, evidence and concrete examples in a natural conversation.",
    "debate": "Discuss two plausible perspectives. Make clear where the hosts' interpretations go beyond the author.",
}


def _is_error(exc: Exception, *names: str) -> bool:
    # The optional package is imported only by the worker's live provider path.
    return any(cls.__name__ in names for cls in type(exc).__mro__)


def _failure(exc: Exception) -> str:
    if isinstance(exc, ArticleEnglishError):
        return str(exc)
    if _is_error(exc, "AuthError", "AuthenticationError", "AuthExtractionError"):
        return "NotebookLMで再ログインが必要です。「接続と保存先」から再接続してください。"
    if _is_error(exc, "RateLimitError"):
        return "NotebookLMの利用枠に達しました。時間をおいて残りを再開してください。"
    if _is_error(exc, "ArtifactFeatureUnavailableError"):
        return "NotebookLMがこの形式の生成を受け付けませんでした。利用枠とStudioの形式を確認してください。"
    if _is_error(exc, "ArtifactTimeoutError"):
        return "生成は依頼済みです。あとで再開すると、同じ音声の完了を確認します。"
    if _is_error(exc, "NotebookNotFoundError"):
        return "元のノートブックを開けません。接続中のアカウントを確認してください。"
    if isinstance(exc, TimeoutError):
        return "NotebookLMからの応答がありません。時間をおいて再試行してください。"
    if _is_error(exc, "SourceError"):
        return "記事を取り込めませんでした。記事URLを確認するか、「読む範囲の本文」に抜粋を指定してください。"
    if isinstance(exc, OSError):
        return "ファイルの読み書きに失敗しました。保存先と空き容量を確認してください。"
    return f"NotebookLMとの処理が中断しました（{type(exc).__name__}）。保存済みの分から再開できます。"


def _requires_pause(exc: Exception) -> bool:
    return _is_error(exc, "AuthError", "AuthenticationError", "AuthExtractionError", "RateLimitError")


def _environment(library: ArticleLibrary) -> dict:
    # Use only the browser session created for this installation.
    env = {key: value for key, value in os.environ.items() if not key.upper().startswith("NOTEBOOKLM_")}
    env.update(NOTEBOOKLM_HOME=str(library.auth_home), NOTEBOOKLM_BACKEND="web",
               PYTHONPATH=str(library.dependencies), PYTHONNOUSERSITE="1",
               PYTHONDONTWRITEBYTECODE="1", PYTHONIOENCODING="utf-8",
               PLAYWRIGHT_BROWSERS_PATH=str(library.base / "browsers"))
    return env


def connect(library: ArticleLibrary, job: dict) -> None:
    env = _environment(library)
    if not (library.dependencies / "notebooklm" / "__init__.py").is_file():
        library.update_job(job, "installing", "NotebookLM連携用のライブラリを準備しています。")
        try:
            with TemporaryDirectory(prefix="install-", dir=library.base) as staging:
                target = Path(staging) / "packages"
                subprocess.run(
                    [sys.executable, "-B", "-m", "pip", "install", "--disable-pip-version-check",
                     "--no-input", "--no-cache-dir", "--target", str(target),
                     f"notebooklm-py[browser]=={PROVIDER_VERSION}"],
                    cwd=library.base, env=env, check=True, timeout=600, **_process_options(),
                )
                target.rename(library.dependencies)
        except (OSError, subprocess.SubprocessError) as exc:
            raise ArticleEnglishError("NotebookLM連携用のライブラリを準備できませんでした。インターネット接続を確認して再試行してください。") from exc
    library.update_job(job, "signing_in", "ブラウザーが開いたら、NotebookLMを使うGoogleアカウントでログインしてください。")
    browser = job["browser"] if job["browser"] in {"msedge", "chrome", "chromium"} else "msedge"
    library.auth_file.parent.mkdir(parents=True, exist_ok=True)
    try:
        command = [sys.executable, "-B", "-m", "notebooklm", "login", "--browser", browser,
                   "--browser-timeout", "300", "--storage", str(library.auth_file)]
        if job.get("fresh"):
            command.append("--fresh")
        subprocess.run(
            command, cwd=library.base, env=env, check=True,
            timeout=660 if browser == "chromium" else 450, **_process_options(),
        )
    except (OSError, subprocess.SubprocessError) as exc:
        raise ArticleEnglishError("ログインを完了できませんでした。開くブラウザーを選んで再接続してください。") from exc
    if not library.auth_file.is_file():
        raise ArticleEnglishError("NotebookLMのログインが保存されませんでした。もう一度接続してください。")


def _provider_context(library: ArticleLibrary):
    if not library.connected():
        raise ArticleEnglishError("先に「接続と保存先」からNotebookLMに接続してください。")
    env = _environment(library)
    for key in tuple(os.environ):
        if key.upper().startswith("NOTEBOOKLM_"):
            del os.environ[key]
    os.environ.update(env)
    sys.path.insert(0, str(library.dependencies))
    from notebooklm import AudioFormat, NotebookLMClient

    provider = NotebookLMClient.from_storage(str(library.auth_file), backend="web", allow_headless=False)
    return provider, {mode: getattr(AudioFormat, mode.upper()) for mode in FORMATS}


def _connection_result(library, stage, message):
    atomic_json(library.base / "connection.json", {"stage": stage, "message": message})


async def check_connection(library: ArticleLibrary, job: dict, provider=None) -> None:
    library.update_job(job, "working", "NotebookLMとの接続を確認しています。")

    async def verify():
        context = provider if provider is not None else _provider_context(library)[0]
        async with context as client:
            # Verify the current session without changing the user's notebooks.
            await client.notebooks.list()

    try:
        await asyncio.wait_for(verify(), timeout=30)
    except Exception as exc:
        message = _failure(exc)
        _connection_result(library, "error", message)
        raise ArticleEnglishError(message) from exc
    message = "NotebookLMとの接続を確認しました。"
    _connection_result(library, "ok", message)
    library.update_job(job, "done", message)


async def _find_or_add_source(client, article, revision, excerpt, state, save) -> None:
    if state.get("source_id"):
        try:
            await client.sources.wait_until_ready(state["notebook_id"], state["source_id"], timeout=150)
            return
        except Exception as exc:
            if not _is_error(exc, "SourceNotFoundError", "SourceProcessingError"):
                raise
            state.pop("source_id")
            save()
            if _is_error(exc, "SourceProcessingError"):
                raise

    pairs = []
    if state.get("notebook_id"):
        # Existing audio IDs remain bound to the notebook where they were submitted.
        pairs.append((0, state["notebook_id"]))
    else:
        for notebook in await client.notebooks.list():
            match = re.fullmatch(re.escape(NOTEBOOK_TITLE) + r" (\d+)", notebook.title or "")
            if match:
                pairs.append((int(match[1]), notebook.id))
        pairs.sort(reverse=True)

    excerpt_title = f"{article.article_id} {article.title} [{revision}]"
    notebook_id = source = None
    if pairs:
        notebook_id = pairs[0][1]
        sources = await client.sources.list(notebook_id)
        for candidate in sources:
            matches = candidate.title == excerpt_title if excerpt else candidate.url == article.url
            if matches and not candidate.is_error:
                source = candidate
                break
        if source is None and len(sources) >= SOURCES_PER_NOTEBOOK:
            if state.get("notebook_id"):
                raise ArticleEnglishError("音声にひも付くノートブックのソースが上限に達しています。Studioで空きがあるか確認してください。")
            notebook_id = None
    if notebook_id is None:
        volume = pairs[0][0] + 1 if pairs else 1
        notebook_id = (await client.notebooks.create(f"{NOTEBOOK_TITLE} {volume:02d}")).id

    if source is None:
        if excerpt:
            source = await client.sources.add_text(notebook_id, excerpt_title, excerpt, idempotent=True)
        else:
            source = await client.sources.add_url(notebook_id, article.url)
    state.update(notebook_id=notebook_id, source_id=source.id)
    save()
    await client.sources.wait_until_ready(notebook_id, source.id, timeout=150)


def _instructions(article: Article, mode: str, excerpt: str, reference: str) -> str:
    focus = "Use the supplied excerpt as the source." if excerpt else (
        f"Focus on this assigned reading scope within the selected source: {article.scope}."
    )
    return (
        "Speak in natural English. Use only the selected article for factual claims. "
        f"{focus} {AUDIO_INSTRUCTIONS[mode]} "
        f"Internal job reference: {reference}. Omit the reference from the spoken audio."
    )


def _clear_source_mapping(state, notebook_id):
    if state.get("notebook_id") != notebook_id:
        return
    # Older states kept only an article-wide notebook ID. Keep each existing
    # remote request anchored there even when future requests use another notebook.
    for record in state["modes"].values():
        if record.get("task_id") or "before_submit" in record:
            record.setdefault("notebook_id", notebook_id)
    state.pop("notebook_id", None)
    state.pop("source_id", None)


async def _ready_source(client, article, revision, excerpt, state, save):
    previous = state.get("notebook_id")
    try:
        if previous and hasattr(client.notebooks, "get"):
            await client.notebooks.get(previous)
        await _find_or_add_source(client, article, revision, excerpt, state, save)
    except Exception as exc:
        if not previous or not _is_error(exc, "NotebookNotFoundError"):
            raise
        _clear_source_mapping(state, previous)
        save()
        await _find_or_add_source(client, article, revision, excerpt, state, save)


def _article_context(library, job):
    article = Article(**job["article"])
    revision = job["revision"]
    excerpt = library.excerpt(article)
    if article.revision(excerpt) != revision:
        raise ArticleEnglishError("記事の抜粋が変わりました。ページで記事を確認してから再実行してください。")
    return article, revision, excerpt


async def preview_source(library: ArticleLibrary, job: dict, provider=None) -> None:
    article, revision, excerpt = _article_context(library, job)
    state = library.state(article, revision)

    def save():
        library.save_state(article, revision, state)

    library.update_job(job, "working", "NotebookLMが取り込んだ本文を確認しています。")
    context = provider if provider is not None else _provider_context(library)[0]
    async with context as client:
        await _ready_source(client, article, revision, excerpt, state, save)
        fulltext = await client.sources.get_fulltext(state["notebook_id"], state["source_id"])
    content = fulltext.rendered_content or fulltext.content
    snippet = " ".join(content[:2_000].split())[:360]
    if not snippet:
        raise ArticleEnglishError("NotebookLMで記事本文を読み取れませんでした。「読む範囲の本文」に抜粋を指定できます。")
    job["preview"] = {
        "title": " ".join((fulltext.title or article.title).split())[:160],
        "length": fulltext.char_count,
        "snippet": snippet,
    }
    library.update_job(job, "done", "取り込んだ本文を確認できます。")


REMOTE_MISSING = "前回の音声がStudioの一覧に見つかりません。Studioで確認してから、この形式を再依頼できます。"


async def _previous_task_is_present(client, notebook_id, task_id):
    if hasattr(client.artifacts, "lookup"):
        result = await client.artifacts.lookup(notebook_id, task_id)
        if result.is_unknown:
            raise ArticleEnglishError("Studioの一覧を確認できません。時間をおいて、同じ依頼を確認してください。")
        return result.is_found
    return any(artifact.id == task_id for artifact in await client.artifacts.list(notebook_id))


async def _recover_remote(client, state, record, save, reset_missing):
    task_id = record.get("task_id")
    if not task_id and "before_submit" not in record:
        return
    notebook_id = record.get("notebook_id") or state.get("notebook_id")
    record["notebook_id"] = notebook_id
    missing_notebook = not notebook_id
    try:
        if notebook_id and task_id and await _previous_task_is_present(client, notebook_id, task_id):
            if record.pop("missing_remote", None):
                save()
            return
        if notebook_id and not task_id:
            # Lost acknowledgements can be reconciled by the generation marker.
            # A removed notebook was established on the preceding attempt.
            if not record.get("missing_notebook"):
                return
            if hasattr(client.notebooks, "get"):
                await client.notebooks.get(notebook_id)
                record.pop("missing_remote", None)
                record.pop("missing_notebook", None)
                save()
                return
            missing_notebook = True
    except Exception as exc:
        if not _is_error(exc, "NotebookNotFoundError"):
            raise
        missing_notebook = True
    if not reset_missing:
        record.update(missing_remote=True, missing_notebook=missing_notebook)
        raise ArticleEnglishError(REMOTE_MISSING)
    if missing_notebook:
        _clear_source_mapping(state, notebook_id)
    for field in ("task_id", "notebook_id", "before_submit", "failed", "rename_pending",
                  "rename_message", "missing_remote", "missing_notebook"):
        record.pop(field, None)
    save()



async def _audio_task(client, audio_format, article, revision, excerpt, state, mode, record, save, resubmit) -> str:
    notebook_id = record.get("notebook_id") or state["notebook_id"]
    reference = f"PROLOAG-{revision}-{mode}"
    if "before_submit" in record:
        candidates = [item for item in await client.artifacts.list(notebook_id)
                      if item.id not in record["before_submit"]]
        matched = []
        for item in candidates:
            try:
                prompt = item.generation_prompt or await client.artifacts.get_prompt(notebook_id, item.id)
            except Exception as exc:
                if not _is_error(exc, "ArtifactNotFoundError"):
                    raise
                continue
            if prompt and reference in prompt:
                matched.append(item.id)
        if len(matched) == 1:
            record["task_id"] = matched[0]
            record.pop("before_submit")
            save()
        elif matched or not resubmit:
            raise ArticleEnglishError("前回の生成依頼を照合できません。Studioを確認し、音声がなければ再依頼を選べます。")
        else:
            record.pop("before_submit")
            save()

    if not record.get("task_id"):
        ids = await client.artifacts.list(notebook_id)
        record["notebook_id"] = notebook_id
        record["before_submit"] = [item.id for item in ids]
        save()
        try:
            status = await client.artifacts.generate_audio(
                notebook_id, source_ids=[state["source_id"]], language="en", audio_format=audio_format,
                instructions=_instructions(article, mode, excerpt, reference),
            )
        except Exception as exc:
            if _requires_pause(exc) or _is_error(exc, "ArtifactFeatureUnavailableError", "ValidationError"):
                record.pop("before_submit")
                save()
            raise
        if not status.task_id:
            raise ArticleEnglishError("NotebookLMから生成IDを受け取れませんでした。Studioで受付を確認してください。")
        record.update(task_id=status.task_id, failed=status.is_failed)
        record.pop("before_submit")
        save()
    elif record.get("failed"):
        await client.artifacts.retry_failed(notebook_id, record["task_id"])
        record["failed"] = False
        save()

    status = await client.artifacts.wait_for_completion(
        notebook_id, record["task_id"], timeout=1_200, initial_interval=5,
    )
    if status.is_failed:
        record["failed"] = True
        save()
    if not status.is_complete:
        raise ArticleEnglishError("音声が完成していません。NotebookLMのStudioを確認してから再開できます。")
    return record["task_id"]


async def _download(client, library, article, revision, state, mode, task_id):
    folder = library.folder(article, revision)
    target = folder / f".{uuid4().hex}.m4a"
    record = state["modes"][mode]
    try:
        await client.artifacts.download_audio(record["notebook_id"], str(target), artifact_id=task_id)
        return library.store_audio(article, revision, state, mode, target)
    finally:
        target.unlink(missing_ok=True)


async def _rename_audio(client, state, mode, record):
    try:
        notebook_id = record.get("notebook_id") or state["notebook_id"]
        await client.artifacts.rename(notebook_id, record["task_id"], audio_name(state, mode))
    except Exception as exc:
        if not _is_error(exc, "NotebookNotFoundError", "ArtifactNotFoundError"):
            record["rename_pending"] = True
            record["rename_message"] = _failure(exc)
            return
    record.pop("rename_pending", None)
    record.pop("rename_message", None)


def _selected_modes(job):
    selection = job.get("modes")
    if selection is None:
        return tuple(FORMATS)
    if not isinstance(selection, (list, tuple)) or not selection or any(mode not in FORMATS for mode in selection):
        raise ArticleEnglishError("概要・詳細・議論の中から形式を指定してください。")
    return tuple(mode for mode in FORMATS if mode in selection)


def _publish_audio(library, article, revision, output, state, mode, audio):
    record = state["modes"].setdefault(mode, {})
    issue = None
    try:
        library.publish(article, revision, audio, output)
        record.update(message="", stage="ready")
    except (OSError, ArticleEnglishError) as exc:
        message = str(exc) if isinstance(exc, ArticleEnglishError) else (
            "PCには保存済みです。Driveへの保存を再試行できます。"
        )
        record.update(message=message, stage="drive_pending")
        issue = FORMATS[mode]
    library.save_state(article, revision, state)
    return issue


def _finish_audio(library, job, output, modes, issues, done_message):
    try:
        if output.is_dir():
            library.publish_index(Path(job["plan"]), output)
    except (OSError, ArticleEnglishError) as exc:
        if isinstance(exc, ArticleEnglishError):
            job["index_error"] = str(exc)
        issues.append("Driveの一覧")
    if issues:
        names = "・".join(dict.fromkeys(issues))
        library.update_job(job, "partial", f"{names}に未完了があります。保存済みの音声から聴けます。")
    elif done_message:
        library.update_job(job, "done", done_message)
    else:
        formats = "・".join(FORMATS[mode] for mode in modes)
        library.update_job(job, "done", f"{formats}の英語音声をDriveフォルダーに保存しました。")


def repair_audio(library: ArticleLibrary, job: dict) -> None:
    article, revision, _ = _article_context(library, job)
    output = library.output_path(job["plan"], job["output"])
    state = library.state(article, revision)
    modes = _selected_modes(job)
    issues = []
    for mode in modes:
        audio = library.audio_file(article, revision, state, mode)
        if audio:
            issue = _publish_audio(library, article, revision, output, state, mode, audio)
            if issue:
                issues.append(issue)
        elif not library.audio_file(article, revision, state, mode, output):
            issues.append(FORMATS[mode])
    _finish_audio(library, job, output, modes, issues, "選んだ音声のDriveフォルダーへの保存を確認しました。")


def import_audio(library: ArticleLibrary, job: dict) -> None:
    spool = Path(job["import_path"])
    source = spool.resolve()
    if (
        source.parent != (library.base / "uploads").resolve()
        or source.name != spool.name
        or not re.fullmatch(r"[a-f0-9]{32}\.(?:m4a|mp3|wav)", source.name)
        or source.stem != job["id"]
    ):
        raise ArticleEnglishError("取り込む音声をページから選び直してください。")
    try:
        mode = job.get("mode")
        if mode not in FORMATS:
            raise ArticleEnglishError("取り込む音声の形式を選んでください。")
        article, revision, _ = _article_context(library, job)
        output = library.output_path(job["plan"], job["output"])
        state = library.state(article, revision)
        if library.audio_file(article, revision, state, mode) or library.audio_file(article, revision, state, mode, output):
            raise ArticleEnglishError(f"{FORMATS[mode]}は保存済みです。取り込む形式を確認してください。")
        audio = library.store_audio(article, revision, state, mode, source)
        record = state["modes"].setdefault(mode, {})
        for field in ("rename_pending", "rename_message", "missing_remote", "missing_notebook", "before_submit"):
            record.pop(field, None)
        record["imported"] = True
        issue = _publish_audio(library, article, revision, output, state, mode, audio)
        _finish_audio(library, job, output, (mode,), [issue] if issue else [],
                      f"{FORMATS[mode]}の英語音声を取り込みました。")
    finally:
        source.unlink(missing_ok=True)


async def generate(library: ArticleLibrary, job: dict, provider=None, audio_formats=None) -> None:
    article, revision, excerpt = _article_context(library, job)
    output = library.output_path(job["plan"], job["output"])
    state = library.state(article, revision)
    modes = _selected_modes(job)

    def save():
        library.save_state(article, revision, state)

    save()
    pending = []
    rename_pending = []
    issues = []
    for mode in modes:
        audio = library.audio_file(article, revision, state, mode)
        if audio is not None:
            issue = _publish_audio(library, article, revision, output, state, mode, audio)
            if issue:
                issues.append(issue)
        if audio or library.audio_file(article, revision, state, mode, output):
            if state["modes"].get(mode, {}).get("rename_pending"):
                rename_pending.append(mode)
        else:
            pending.append(mode)

    if pending or rename_pending:
        if provider is None:
            provider, audio_formats = _provider_context(library)
        async with provider as client:
            for mode in rename_pending:
                await _rename_audio(client, state, mode, state["modes"][mode])
                save()
            for mode in pending:
                record = state["modes"].setdefault(mode, {})
                library.update_job(job, "working", f"{FORMATS[mode]}を準備しています。")
                record.update(stage="working", message="")
                save()
                try:
                    await _recover_remote(client, state, record, save, job.get("reset_missing", False))
                    if not record.get("task_id") and "before_submit" not in record:
                        await _ready_source(client, article, revision, excerpt, state, save)
                    task_id = await _audio_task(client, audio_formats[mode], article, revision, excerpt,
                                                state, mode, record, save, job.get("resubmit", False))
                    library.update_job(job, "working", f"{FORMATS[mode]}の音声を保存しています。")
                    record["rename_pending"] = True
                    save()
                    audio = await _download(client, library, article, revision, state, mode, task_id)
                    issue = _publish_audio(library, article, revision, output, state, mode, audio)
                    if issue:
                        issues.append(issue)
                    await _rename_audio(client, state, mode, record)
                    save()
                except Exception as exc:
                    message = _failure(exc)
                    if record.get("task_id") or "before_submit" in record:
                        if _is_error(exc, "NotebookNotFoundError"):
                            record.update(missing_remote=True, missing_notebook=True)
                        elif _is_error(exc, "ArtifactNotFoundError") or getattr(exc, "last_status", None) == "not_found":
                            record["missing_remote"] = True
                        if record.get("missing_remote") and not _requires_pause(exc):
                            message = REMOTE_MISSING
                    record.update(stage="error", message=message)
                    issues.append(FORMATS[mode])
                    save()
                    if _is_error(exc, "AuthError", "AuthenticationError", "AuthExtractionError"):
                        _connection_result(library, "error", message)
                    if _requires_pause(exc) or _is_error(exc, "SourceError"):
                        break

    if any(state["modes"].get(mode, {}).get("rename_pending") and
           library.audio_file(article, revision, state, mode) for mode in modes):
        issues.append("Studioの音声名")
    _finish_audio(library, job, output, modes, issues, "")


@contextmanager
def _worker_lock(library):
    # The launching process holds the same lock until the detached process is started.
    deadline = time.monotonic() + 15
    while True:
        lock = file_lock(library.lock_file, blocking=False)
        try:
            lock.__enter__()
        except OSError:
            if time.monotonic() >= deadline:
                raise
            time.sleep(0.1)
        else:
            break
    try:
        yield
    finally:
        lock.__exit__(None, None, None)


def main() -> None:
    library = ArticleLibrary(Path.cwd(), Path(sys.argv[1]))
    with _worker_lock(library):
        job = read_json(library.job_file, {})
        if job.get("id") != sys.argv[2] or job.get("stage") != "starting":
            return
        library.update_job(job, "working", "処理を開始しています。")
        try:
            action = job["action"]
            if action == "connect":
                connect(library, job)
                asyncio.run(check_connection(library, job))
            elif action == "check_connection":
                asyncio.run(check_connection(library, job))
            elif action == "preview":
                asyncio.run(preview_source(library, job))
            elif action == "repair":
                repair_audio(library, job)
            elif action == "import_audio":
                import_audio(library, job)
            elif action == "index":
                output = library.output_path(job["plan"], job["output"])
                library.publish_index(Path(job["plan"]), output)
                library.update_job(job, "done", "Driveの記事一覧を更新しました。")
            elif action == "generate":
                asyncio.run(generate(library, job))
            else:
                raise ArticleEnglishError("選んだ処理を開始できませんでした。")
        except Exception as exc:
            message = _failure(exc)
            if job.get("action") == "connect" or _is_error(exc, "AuthError", "AuthenticationError", "AuthExtractionError"):
                _connection_result(library, "error", message)
            library.update_job(job, "error", message)


if __name__ == "__main__":
    main()
