"""Read an article and use its English audio in PROLOAG."""
from __future__ import annotations

from collections import Counter
from datetime import date
from pathlib import Path
from urllib.parse import quote

import streamlit as st
from streamlit.runtime.media_file_storage import MediaFileStorageError

from app_core.article_english import (
    AUDIO_MIME, ArticleEnglishError, ArticleLibrary, FORMATS, MAX_EXCERPT,
)
from app_core.article_english_templates import READING_PLAN_AI_PROMPT, READING_PLAN_TEMPLATE
from app_core.worker_runtime import read_json


BROWSERS = {"msedge": "Microsoft Edge", "chrome": "Google Chrome", "chromium": "Chromium"}
FORMAT_DETAILS = {
    "brief": "短く要点をつかむ",
    "deep_dive": "背景や具体例まで聴く",
    "debate": "異なる視点からの議論を聴く",
}
READ_TAB = "読む・聴く"
ARCHIVE_TAB = "保存済み音声"
SETTINGS_TAB = "接続と保存先"
TAB_KEY = "article_english_tab"
DAY_KEY = "article_english_day"
CURRENT_DAY_KEY = "article_english_current_day"
BROWSER_KEY = "article_english_preferred_browser"
PLAY_KEY = "article_english_play"
AUTOPLAY_KEY = "article_english_autoplay"
CONNECTION_ACTIONS = {"connect", "check_connection"}
AUDIO_ACTIONS = {"generate", "repair", "import_audio"}


def _start(library, action, **options):
    try:
        library.launch(action, **options)
    except ArticleEnglishError as exc:
        st.error(str(exc))
    except OSError:
        st.error("処理を開始できません。PCの保存先を確認してください。")
    else:
        st.rerun()


def _show_job(job, busy, actions, revision=None):
    belongs = job.get("action") in actions and (
        revision is None or job.get("revision") in {revision, None}
    )
    if busy:
        st.info(job["message"] if belongs and job.get("message") else "別の操作を処理中です。")
    elif belongs and job.get("message"):
        if job.get("stage") == "done":
            st.success(job["message"])
        else:
            st.warning(job["message"])
        if job.get("index_error"):
            st.caption(job["index_error"])


def _watch_job(library, busy_at_render):
    job, busy = library.job_status()
    if busy_at_render and not busy:
        st.rerun()
    return job, busy


def _status(library, busy_at_render, actions):
    @st.fragment(run_every=2 if busy_at_render else None)
    def monitor():
        job, busy = _watch_job(library, busy_at_render)
        _show_job(job, busy, actions)

    monitor()


def _connection(library):
    try:
        connection = read_json(library.base / "connection.json", {})
    except (OSError, ValueError):
        return {}
    return connection if isinstance(connection, dict) else {}


def _connect(library, *, fresh=False):
    _start(library, "connect", browser=st.session_state.get(BROWSER_KEY, "msedge"), fresh=fresh)


def _settings(library, plan, output_setting, busy):
    _status(library, busy, CONNECTION_ACTIONS | {"index"})
    st.subheader("NotebookLM")
    connected = library.connected()
    connection = _connection(library)
    if connected and connection.get("message"):
        st.caption(connection["message"])
    elif connected:
        st.caption("ログイン情報があります。「接続を確認」で現在の状態を確認できます。")
    else:
        st.caption("初回接続時にブラウザーが開きます。NotebookLMで使うGoogleアカウントでログインしてください。")

    browser_key = "article_english_browser"
    browser = st.selectbox(
        "ログインに使うブラウザー", list(BROWSERS), format_func=BROWSERS.get,
        key=browser_key, disabled=busy, width=340,
        index=list(BROWSERS).index(st.session_state.get(BROWSER_KEY, "msedge")),
    )
    st.session_state[BROWSER_KEY] = browser
    fresh = connected and st.checkbox("別のGoogleアカウントでログインする", disabled=busy,
                                      key="article_english_fresh")
    with st.container(horizontal=True):
        if st.button("NotebookLMに再接続" if connected else "NotebookLMに接続",
                     key="article_english_connect", type="primary", disabled=busy):
            _connect(library, fresh=fresh)
        if connected and st.button("接続を確認", key="article_english_connection_check", disabled=busy):
            _start(library, "check_connection")

    st.subheader("読書計画と音声ファイル")
    st.caption(
        "テンプレートの記事を差し替えるか、AI向け指示書で読書計画を作成し、"
        "保存したMarkdownファイルのパスを下に入力してください。"
    )
    with st.container(horizontal=True):
        st.download_button(
            "読書計画テンプレート（.md）", READING_PLAN_TEMPLATE.encode("utf-8"),
            file_name="PROLOAG_読書計画テンプレート.md", mime="text/markdown",
            on_click="ignore", key="article_english_plan_template",
        )
        st.download_button(
            "AI向け作成指示書（.md）", READING_PLAN_AI_PROMPT.encode("utf-8"),
            file_name="PROLOAG_記事で英語_AI向け作成指示書.md", mime="text/markdown",
            on_click="ignore", key="article_english_plan_prompt",
        )
    with st.form("article_english_paths"):
        plan_value = st.text_input("読書計画のMarkdown", value=plan,
                                   placeholder=r"G:\マイドライブ\英語教材\読書計画.md")
        output_value = st.text_input(
            "音声の保存先", value=output_setting,
            help="空欄の場合は、Markdownと同じ場所に「記事で英語の音声」フォルダーを作ります。",
        )
        if st.form_submit_button("設定を保存", disabled=busy):
            try:
                library.save_settings(plan_value.strip().strip('"'), output_value.strip().strip('"'))
            except ArticleEnglishError as exc:
                st.error(str(exc))
            except OSError:
                st.error("設定を書き込めませんでした。")
            else:
                st.toast("読書計画と保存先を設定しました。")
                st.rerun()
    if plan:
        st.caption(f"現在の保存先　{library.output_path(plan, output_setting)}")
        if st.button("Driveの記事一覧を更新", key="article_english_index", disabled=busy):
            _start(library, "index", plan=plan, output=output_setting)


def _choose_article(articles):
    by_date = {article.planned_for: article for article in articles}
    dates = list(by_date)
    today = date.today().isoformat()

    def select_day(day):
        st.session_state[DAY_KEY] = day
        st.session_state[CURRENT_DAY_KEY] = day

    def shift(offset):
        index = dates.index(st.session_state[DAY_KEY])
        select_day(dates[max(0, min(len(dates) - 1, index + offset))])

    current = st.session_state.get(CURRENT_DAY_KEY)
    if current not in dates:
        current = next((planned for planned in dates if planned >= today), dates[-1])
    if st.session_state.get(DAY_KEY) != current:
        select_day(current)

    with st.container(horizontal=True, vertical_alignment="bottom", gap="small"):
        selected = st.selectbox(
            "読む日", dates, key=DAY_KEY, width=360,
            format_func=lambda value: f"{value}　Day {by_date[value].day:02d}｜{by_date[value].topic}",
            on_change=lambda: st.session_state.update({CURRENT_DAY_KEY: st.session_state[DAY_KEY]}),
        )
        st.button("前の記事", key="article_prev", on_click=shift, args=(-1,), disabled=current == dates[0])
        st.button("次の記事", key="article_next", on_click=shift, args=(1,), disabled=current == dates[-1])
        if today in dates and current != today:
            st.button("今日に戻る", key="article_today", on_click=select_day, args=(today,))
        st.button("計画を再読み込み", key="article_reload")
    return by_date[selected]


def _plan_notices(result):
    warnings = result.warnings
    if not warnings:
        return
    if len(warnings) == 1:
        st.warning(warnings[0])
    else:
        summary = warnings[0] if result.using_cached else "読書計画に確認が必要な項目があります。"
        st.warning(summary)
        details = warnings[1:] if result.using_cached else warnings
        with st.expander("読書計画の確認箇所"):
            for warning in details:
                st.text(warning)


def _source(library, options, job, busy):
    article, excerpt = options["article"], options["excerpt"]
    checking = job.get("action") == "preview" and job.get("revision") == article.revision(excerpt)
    with st.expander("読む範囲の本文・取り込み確認", expanded=checking):
        st.caption("URLから本文を取り込めない場合や、特定の段落だけを使う場合は、ここに抜粋を貼れます。")
        with st.form(f"article_excerpt_{article.key}"):
            value = st.text_area("NotebookLMに渡す本文（任意）", value=excerpt, max_chars=MAX_EXCERPT,
                                 key=f"article_excerpt_text_{article.key}")
            if st.form_submit_button("本文を保存", disabled=busy):
                try:
                    library.save_excerpt(article, value)
                except (ArticleEnglishError, OSError):
                    st.error("本文を保存できませんでした。")
                else:
                    st.toast("音声に使う本文を保存しました。")
                    st.rerun()
        if library.connected() and st.button("取り込んだ本文を確認", key="article_english_preview", disabled=busy):
            _start(library, "preview", **options)
        if checking and not busy:
            if preview := job.get("preview"):
                st.markdown(f"**NotebookLMが読み取った本文**　{preview['length']:,}文字")
                st.text(preview["snippet"])
            elif job.get("message"):
                st.warning(job["message"])


def _play(path: Path | None, *, library=None, autoplay=False):
    try:
        if path is not None:
            if library is not None:
                library.validate_audio(path)
            st.audio(str(path), format=AUDIO_MIME[path.suffix.lower()], autoplay=autoplay)
            return
    except (OSError, ArticleEnglishError, MediaFileStorageError):
        pass
    st.warning("音声を再生できません。Driveの接続を確認するか、該当する音声を取り込み直してください。")


def _needs_studio(record):
    return bool(record.get("missing_remote") or "before_submit" in record)


def _audio_files(library, article, revision, output, state):
    return {
        mode: (library.audio_file(article, revision, state, mode),
               library.audio_file(article, revision, state, mode, output))
        for mode in FORMATS
    }


def _mode_controls(library, mode, record, files, busy, queued, connected, options, revision):
    label = FORMATS[mode]
    local, saved = files
    st.markdown(f"**{label}**")
    st.caption(FORMAT_DETAILS[mode])
    selection = (revision, mode)
    autoplay = st.session_state.get(AUTOPLAY_KEY) == selection
    if autoplay:
        st.session_state.pop(AUTOPLAY_KEY)
    if local or saved:
        st.caption("保存先へコピー済み" if saved else "PCに保存済み")
        if st.button(f"{label}を再生", key=f"article_play_{mode}", width="stretch"):
            st.session_state[PLAY_KEY] = selection
            st.session_state[AUTOPLAY_KEY] = selection
            st.rerun()
        if st.session_state.get(PLAY_KEY) == selection:
            _play(local or saved, autoplay=autoplay)
        if local and not saved:
            if st.button("保存先へコピー・修復", key=f"article_repair_{mode}", disabled=busy):
                _start(library, "repair", modes=(mode,), **options)
        elif record.get("rename_pending"):
            if st.button("Studioの音声名を更新", key=f"article_rename_{mode}", disabled=busy or not connected):
                _start(library, "generate", modes=(mode,), **options)
    elif _needs_studio(record):
        st.caption("受付状況を確認できます。見つからない場合は、下のStudioから確認してください。")
        if connected and st.button(f"{label}の受付を確認", key=f"article_generate_{mode}", disabled=busy):
            _start(library, "generate", modes=(mode,), **options)
    else:
        if queued:
            status = "処理中" if record.get("stage") == "working" else "順番待ち"
        elif record.get("task_id"):
            status = "受付済み・再開できます"
        else:
            status = "未作成"
        st.caption(status)
        if connected:
            action = "を再開" if record.get("task_id") else "を用意"
            if st.button(label + action, key=f"article_generate_{mode}", disabled=busy, width="stretch"):
                _start(library, "generate", modes=(mode,), **options)
    if record.get("message"):
        st.caption(record["message"])


def _studio_link(notebook):
    base = "https://notebooklm.google.com/"
    url = f"{base}notebook/{quote(notebook, safe='')}" if notebook else base
    st.link_button("NotebookLMでStudioを開く" if notebook else "NotebookLMを開く", url)


def _recovery(library, revision, options, job, busy, state, files):
    records = state["modes"]
    needed = [mode for mode, paths in files.items() if not any(paths)]
    affected = [mode for mode in needed if _needs_studio(records.get(mode, {}))]
    importing = job.get("action") == "import_audio" and job.get("revision") == revision
    with st.expander("Studioで確認・音声を取り込む", expanded=bool(affected) or importing):
        if affected:
            mode = st.selectbox("確認する形式", affected, format_func=FORMATS.get,
                                key=f"article_missing_mode_{revision}", disabled=busy)
            record = records[mode]
            _studio_link(record.get("notebook_id") or state.get("notebook_id"))
            verified = st.checkbox(
                "Studioでこの音声が見つからないことを確認しました。",
                key=f"article_missing_confirm_{revision}_{mode}_{job.get('id', '')}", disabled=busy,
            )
            if st.button("この形式だけ再依頼", disabled=busy or not library.connected() or not verified):
                _start(library, "generate", modes=(mode,), reset_missing=bool(record.get("missing_remote")),
                       resubmit="before_submit" in record, **options)
        else:
            _studio_link(state.get("notebook_id"))
        if needed:
            st.caption("NotebookLMから自分でダウンロードした音声を、選択中の記事に保存できます。")
            with st.form(f"article_import_{revision}", clear_on_submit=True):
                mode = st.selectbox("取り込む形式", needed, format_func=FORMATS.get)
                upload = st.file_uploader("音声ファイル", type=[ext[1:] for ext in AUDIO_MIME], disabled=busy)
                if st.form_submit_button("音声を取り込む", disabled=busy):
                    if upload is None:
                        st.warning("音声ファイルを選んでください。")
                    else:
                        _start(library, "import_audio", mode=mode, upload=upload,
                               upload_suffix=Path(upload.name).suffix.lower(), **options)


def _audio(library, revision, output, options, job, busy_at_render):
    st.subheader("英語音声")
    article = options["article"]
    state_at_render = library.state(article, revision)
    files_at_render = _audio_files(library, article, revision, output, state_at_render)

    @st.fragment(run_every=2 if busy_at_render else None)
    def controls():
        latest, busy = _watch_job(library, busy_at_render)
        actions = AUDIO_ACTIONS | CONNECTION_ACTIONS | ({"preview"} if busy else set())
        _show_job(latest, busy, actions, revision)
        if busy_at_render:
            state = library.state(article, revision)
            files = _audio_files(library, article, revision, output, state)
        else:
            state, files = state_at_render, files_at_render
        records = state["modes"]
        missing = [mode for mode, paths in files.items() if not any(paths)]
        ready_to_request = [mode for mode in missing if not _needs_studio(records.get(mode, {}))]
        repair = tuple(mode for mode, (local, saved) in files.items() if local and not saved)
        connected = library.connected()
        needs_reconnect = bool(missing and connected and _connection(library).get("stage") == "error")
        if missing and not connected and not busy:
            st.caption("英語音声を作るには、初回だけGoogleへのログインが必要です。")
            if st.button("NotebookLMに接続", key="article_connect_quick", type="primary"):
                _connect(library)
        elif needs_reconnect and not busy:
            if st.button("NotebookLMに再接続", key="article_connect_quick", type="primary"):
                _connect(library)
        if connected and len(ready_to_request) > 1:
            count = len(ready_to_request)
            label = "英語音声3本を用意" if count == len(FORMATS) else f"残りの{count}本を用意"
            priority = "secondary" if needs_reconnect else "primary"
            if st.button(label, type=priority, key="article_english_generate", disabled=busy):
                _start(library, "generate", modes=tuple(ready_to_request), **options)
        if len(repair) > 1 and st.button("PCの音声をまとめて保存先にコピー", disabled=busy):
            _start(library, "repair", modes=repair, **options)

        requested = latest.get("modes", FORMATS) if busy and latest.get("revision") == revision and (
            latest.get("action") == "generate"
        ) else ()
        for column, mode in zip(st.columns(len(FORMATS), border=True), FORMATS, strict=True):
            with column:
                _mode_controls(library, mode, records.get(mode, {}), files[mode], busy,
                               mode in requested, connected, options, revision)

    controls()

    _source(library, options, job, busy_at_render)
    _recovery(library, revision, options, job, busy_at_render, state_at_render, files_at_render)


def _archive(library, output, articles):
    items = library.saved_items(output, articles=articles)
    if not items:
        st.info("保存済みの音声が見つかりません。音声を作成するか、保存先の接続を確認してください。")
        return
    by_revision = {(item.article_id, item.revision): item for item in items}
    item_counts = Counter(item.article_id for item in items)
    labels = {}
    suffixes = Counter()
    for key, item in by_revision.items():
        label = "　".join(filter(None, (item.planned_for, f"{item.title}（{item.article_id}）")))
        if item_counts[item.article_id] > 1:
            label += f"　｜　{item.scope or '範囲の記録なし'}"
        suffixes[label] += 1
        labels[key] = label if suffixes[label] == 1 else f"{label}（別の保存版 {suffixes[label]}）"

    selected = st.selectbox("保存済みの記事を選ぶ", list(by_revision), format_func=labels.get,
                            key="article_english_archive_item")
    item = by_revision[selected]
    if item.scope:
        st.caption(f"読む範囲　{item.scope}")
    options = [mode for mode in FORMATS if mode in item.audio]
    if len(options) > 1:
        mode = st.radio("聴く形式", options, horizontal=True, format_func=FORMATS.get,
                        key=f"article_archive_mode_{item.article_id}_{item.revision}")
    else:
        mode = options[0]
        st.markdown(f"**{FORMATS[mode]}**")
    _play(item.audio[mode], library=library)


def _reader(library, plan, output_setting, result, job, busy):
    _plan_notices(result)
    output = library.output_path(plan, output_setting)
    if not result.articles:
        _status(library, busy, CONNECTION_ACTIONS)
        st.button("計画を再読み込み", key="article_reload", type="tertiary")
        st.subheader("保存済み音声")
        _archive(library, output, ())
        return
    article = _choose_article(result.articles)
    with st.container(border=True):
        if article.planned_for == date.today().isoformat():
            st.caption("今日の予定")
        st.subheader(article.title)
        with st.container(horizontal=True, vertical_alignment="center", gap="medium"):
            st.link_button("記事を読む", article.url)
            st.caption(f"読む範囲　{article.scope}")
    excerpt = library.excerpt(article)
    options = {"article": article, "plan": plan, "output": output_setting, "excerpt": excerpt}
    _audio(library, article.revision(excerpt), output, options, job, busy)


def render_article_english(root: Path) -> None:
    library = ArticleLibrary(root)
    try:
        plan, output_setting = library.settings()
        job, busy = library.job_status()
    except (ArticleEnglishError, OSError, ValueError):
        st.error("記事で英語の設定または処理状況を開けませんでした。")
        return

    reader, archive, settings = st.tabs(
        [READ_TAB, ARCHIVE_TAB, SETTINGS_TAB], key=TAB_KEY, on_change="rerun",
    )
    if settings.open:
        with settings:
            _settings(library, plan, output_setting, busy)
        return

    result = library.load_plan(plan) if plan else None
    if archive.open:
        output = library.output_path(plan, output_setting) if plan else None
        with archive:
            _status(library, busy, {"index"})
            _archive(library, output, result.articles if result else ())
    else:
        with reader:
            if result is None:
                _status(library, busy, CONNECTION_ACTIONS)
                st.info("読書計画のMarkdownを指定すると、読む記事を日付で選べます。")
                st.button("読書計画を設定", type="primary", on_click=st.session_state.update,
                          args=({TAB_KEY: SETTINGS_TAB},))
            else:
                _reader(library, plan, output_setting, result, job, busy)
