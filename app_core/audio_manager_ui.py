"""Local Streamlit workspace for Audio Manager."""
from collections import defaultdict
import csv
import io
import json
from pathlib import Path
import re
from threading import Event, Lock, Thread
from uuid import uuid4

import streamlit as st

from app_core.audio_jobs import AudioHistory
from app_core.audio_library import (
    BITRATES, FORMATS, TAG_FIELDS, csv_mapping, directory, inventory, ordered, plan_job, simulate,
)
from app_core.media_conversion import MediaError, discover_tools


LABELS = {
    "rename": "リネーム", "convert": "変換・圧縮", "copy": "コピー",
    "split": "メディア分割", "verify": "整合性検証", "tags": "ID3タグ編集", "restore": "ファイル名の復元",
}
ORDER = {"name": "ファイル名順", "artist": "アーティスト順", "random": "ランダム"}
STATUS = {"queued": "待機中", "running": "実行中", "done": "完了", "failed": "エラー", "stopped": "中断"}


def _mb(size) -> str:
    return "—" if size is None else f"{size / 1_000_000:,.2f} MB"


def _input_path(value: str) -> Path:
    return directory(Path(value.strip().strip('"')).expanduser())


class AudioRunner:
    def __init__(self, root: Path):
        self.history = AudioHistory(root)
        self.thread = None
        self.job_id = None
        self.cancel = Event()
        self.error = ""
        self._lock = Lock()

    def active(self) -> bool:
        return self.thread is not None and self.thread.is_alive()

    def start(self, tools, *, plan=None, job_id=None):
        def work():
            try:
                self.history.run(job_id, tools, self.cancel)
            except (OSError, ValueError) as exc:
                self.error = str(exc)

        with self._lock:
            if self.active():
                raise MediaError("別の処理が実行中です。")
            if plan is not None:
                job_id = self.history.create(plan)
            self.job_id = job_id
            self.error = ""
            self.cancel = Event()
            self.thread = Thread(target=work, daemon=True)
            self.thread.start()


@st.cache_resource
def _runner(root: str) -> AudioRunner:
    return AudioRunner(Path(root))


def _csv(headers, rows) -> bytes:
    stream = io.StringIO(newline="")
    writer = csv.writer(stream)
    writer.writerow(headers)
    for row in rows:
        writer.writerow(["'" + value if isinstance(value, str) and value.lstrip()[:1] in {"=", "-", "+", "@"}
                         else value for value in row])
    return stream.getvalue().encode("utf-8-sig")


def _report(run, plan, files):
    rows = [[item["source"], item["target"] or "", item["identity"][0], result["after_bytes"],
             result["before_hash"] or "", result["after_hash"] or "", result["state"], result["error"]]
            for item, result in zip(plan["items"], files)]
    done = sum(row["state"] == "done" for row in files)
    failed = sum(bool(row["error"]) for row in files)
    header = (
        f"{run['created']} {LABELS[plan['kind']]} / {STATUS.get(run['status'], run['status'])}\n"
        f"対象: {plan['source']}\n保存先: {plan['output']}\n設定: {json.dumps(plan['settings'], ensure_ascii=False)}\n"
        f"処理時間: {run['elapsed']:.2f} 秒\n"
        f"成功 {done} / 失敗 {failed} / 対象外 {plan.get('skipped', 0)} / 未処理 {len(files)-done-failed}\n"
        f"{run['error']}\n\n"
    )
    plain = header + "\n".join(" | ".join("" if value is None else str(value) for value in row) for row in rows)
    data = _csv(["実行日時", "処理時間秒", "処理", "対象フォルダー", "保存先フォルダー", "設定",
                 "元ファイル", "出力ファイル", "元バイト", "出力バイト", "元SHA256", "出力SHA256", "状態", "エラー"],
                [[run["created"], run["elapsed"], LABELS[plan["kind"]], plan["source"], plan["output"],
                  json.dumps(plan["settings"], ensure_ascii=False), *row] for row in rows])
    return plain.encode("utf-8-sig"), data


def _inventory_table(tracks, key):
    metrics = st.columns(3)
    metrics[0].metric("曲数", len(tracks))
    metrics[1].metric("合計容量", _mb(sum(item.get("identity", [0])[0] for item in tracks)))
    metrics[2].metric("合計再生時間", f"{sum(item['duration'] or 0 for item in tracks) / 60:,.1f} 分")
    display = [
        {"ファイル": row["path"], "バイト": row.get("identity", [None])[0],
         "秒": round(row["duration"], 2) if row["duration"] else None, "kbps": row["bitrate"],
         "形式": row["codec"], "曲名": row["tags"].get("title", ""),
         "アーティスト": row["tags"].get("artist", ""), "アルバム": row["tags"].get("album", ""),
         "エラー": row["error"]}
        for row in tracks
    ]
    event = st.dataframe(display, hide_index=True, width="stretch", height=250, key=f"audio_track_selection_{key}",
                         on_select="rerun", selection_mode="multi-row")
    selected = event.selection.rows
    st.caption(f"対象 {len(selected) or len(tracks)} 曲。行を選ぶと対象を絞れます。")
    with st.expander("一覧・メタデータの出力"):
        if display:
            st.download_button("一覧をCSVで保存", _csv(display[0].keys(), (r.values() for r in display)),
                               "audio-inventory.csv", "text/csv")
        if tracks:
            st.download_button("全メタデータを保存", json.dumps(tracks, ensure_ascii=False, indent=2),
                               "audio-metadata.json", "application/json")
    return [tracks[index] for index in selected] if selected else tracks


def _settings(kind):
    if kind == "rename":
        rules = {"replace": "文字列置換", "regex": "正規表現", "number": "連番を付ける", "csv": "CSVで指定"}
        rule = st.selectbox("変更方法", tuple(rules), format_func=rules.__getitem__)
        if rule == "csv":
            csv_file = st.file_uploader("変更一覧CSV（UTF-8、列は source,target）", type="csv", key="audio_rename_csv")
            return {"rule": rule, "file": csv_file.getvalue() if csv_file else None}
        if rule == "number":
            prefix = st.text_input("連番の前に付ける文字", key="audio_number_prefix")
            start = st.number_input("開始番号", min_value=0, value=1)
            width = st.number_input("桁数", min_value=1, max_value=9, value=3)
            return {"rule": rule, "prefix": prefix, "start": start, "width": width}
        return {"rule": rule, "find": st.text_input("変更前の文字・パターン"),
                "replace": st.text_input("変更後の文字")}
    if kind == "convert":
        fmt = st.selectbox("出力形式", tuple(FORMATS), format_func=lambda value: "AAC（M4A）" if value == "AAC" else value)
        bitrate = st.selectbox("ビットレート（kbps）", BITRATES, index=2, disabled=fmt not in {"AAC", "MP3"})
        return {"format": fmt, "bitrate": bitrate}
    if kind == "split":
        modes = {"discs": "枚数を指定", "bytes": "容量で分割", "count": "曲数で分割"}
        mode = st.selectbox("分割方法", tuple(modes), format_func=modes.__getitem__)
        label, default = {"discs": ("枚数", 2), "count": ("1枚あたりの曲数", 115),
                          "bytes": ("1枚あたりの容量（MB）", 700)}[mode]
        limit = st.number_input(label, min_value=1, value=default)
        return {"mode": mode, "limit": limit * (1_000_000 if mode == "bytes" else 1),
                "number": st.checkbox("出力名に曲順の番号を付ける", value=True)}
    if kind == "tags":
        st.caption("選択したMP3に同じ値を書き込み、別フォルダーに保存します。空欄の項目は元の値を引き継ぎます。")
        return {"tags": {key: text for key, label in zip(TAG_FIELDS, ("曲名", "アーティスト", "アルバム"))
                         if (text := st.text_input(label, key=f"audio_tag_{key}").strip())}}
    if kind == "verify":
        reference = st.file_uploader("照合するSHA-256一覧（任意、UTF-8、列は path,sha256）",
                                     type="csv", key="audio_verify_csv")
        return {"file": reference.getvalue() if reference else None}
    return {}


def _build(kind, source, output, tracks, settings):
    settings = dict(settings)
    if kind == "rename":
        if settings["rule"] == "csv":
            raw = settings.pop("file")
            if not raw:
                raise MediaError("リネーム用のCSVを選んでください。")
            settings["mapping"] = csv_mapping(raw, "source", "target")
        elif settings["rule"] in {"replace", "regex"} and not settings["find"]:
            raise MediaError("変更前の文字・パターンを入力してください。")
    if kind == "tags" and not settings["tags"]:
        raise MediaError("変更するタグを入力してください。")
    if kind == "verify" and (raw := settings.pop("file")):
        hashes = csv_mapping(raw, "path", "sha256")
        if hashes.keys() != {track["path"].casefold() for track in tracks}:
            raise MediaError("SHA-256一覧と選んだファイルの件数・ファイル名が一致しません。")
        if any(not re.fullmatch(r"[a-fA-F0-9]{64}", digest) for digest in hashes.values()):
            raise MediaError("SHA-256一覧の値を確認してください。")
        settings["hashes"] = {path: value.lower() for path, value in hashes.items()}
    return plan_job(kind, source, output, tracks, settings)


def _preview(plan):
    st.dataframe([
        {"元ファイル": row["source"], "出力": row["target"] or "デコード・SHA-256",
         "元ファイルの容量": _mb(row["identity"][0])} for row in plan["items"]
    ], hide_index=True, width="stretch", height=235)
    st.caption(f"{len(plan['items'])} 件 · 元フォルダー {plan['source']} · 保存先 {plan['output']}")


def _approve(runner, tools, *, plan=None, job_id=None, key):
    allowed = st.checkbox("対象と保存先を確認し、この処理の実行を承認する", key=f"audio_ok_{key}")
    if st.button("承認して実行" if plan is not None else "承認して再開", type="primary",
                 disabled=not allowed or runner.active(), key=f"audio_run_{key}"):
        try:
            runner.start(tools, plan=plan, job_id=job_id)
        except (OSError, ValueError) as exc:
            st.error(str(exc))
        else:
            st.session_state.pop("audio_preview", None)
            st.session_state.pop("audio_undo_preview", None)
            st.rerun()


def _operations(kind, source, tracks, runner, tools):
    if kind in {"rename", "verify"}:
        target = str(source)
        if kind == "rename":
            st.caption("元のフォルダーでファイル名を変更します。実行履歴から元の名前を復元できます。")
    else:
        target = st.text_input("保存先フォルダーのフルパス", key=f"audio_output_{kind}")
    options = _settings(kind)
    signature = (kind, str(source), target, options, [(track["path"], track.get("identity")) for track in tracks])
    if st.button("処理をプレビュー", disabled=runner.active(), type="primary"):
        st.session_state.pop("audio_preview", None)
        try:
            plan = _build(kind, source, _input_path(target), tracks, options)
        except (OSError, ValueError, re.error) as exc:
            st.error(str(exc))
        else:
            st.session_state["audio_preview"] = (signature, plan, uuid4().hex)
    saved = st.session_state.get("audio_preview")
    if saved and saved[0] == signature:
        _preview(saved[1])
        _approve(runner, tools, plan=saved[1], key=saved[2])


def _duplicates(tracks):
    titles = defaultdict(list)
    for track in tracks:
        title = " ".join(track["tags"].get("title", "").casefold().split())
        if title and track["duration"]:
            titles[title].append(track)
    pairs = []
    for label, entries in titles.items():
        entries.sort(key=lambda row: row["duration"])
        for index, first in enumerate(entries):
            for second in entries[index + 1:]:
                difference = second["duration"] - first["duration"]
                if difference > 2:
                    break
                pairs.append({"曲名": label, "ファイル1": first["path"], "ファイル2": second["path"],
                              "再生時間差（秒）": round(difference, 2)})
    if pairs:
        st.dataframe(pairs, hide_index=True, width="stretch")
    else:
        st.caption("曲名が同じで再生時間が2秒以内の候補はありません。")


def _history(runner, tools):
    entries = runner.history.list_runs()
    if not entries:
        st.info("実行履歴はまだありません。")
        return
    job_id = st.selectbox("実行履歴", [entry["id"] for entry in entries],
                          format_func=lambda value: next(entry["created"] + " · " + STATUS.get(entry["status"], entry["status"])
                                                         for entry in entries if entry["id"] == value))
    run, plan, files = runner.history.details(job_id)
    st.subheader(LABELS[plan["kind"]])
    st.caption(f"{plan['source']} → {plan['output']}")
    if run["error"]:
        st.error(run["error"])
    st.dataframe([
        {"元ファイル": item["source"], "出力": item["target"], "状態": result["state"],
         "容量": _mb(result["after_bytes"]), "SHA-256": result["after_hash"], "エラー": result["error"]}
        for item, result in zip(plan["items"], files)
    ], hide_index=True, width="stretch", height=270)
    txt, csv = _report(run, plan, files)
    downloads = st.columns(2)
    downloads[0].download_button("TXTログ", txt, f"audio-{job_id}.txt", "text/plain")
    downloads[1].download_button("CSVログ", csv, f"audio-{job_id}.csv", "text/csv")
    if plan["kind"] == "verify":
        grouped = defaultdict(list)
        for item, result in zip(plan["items"], files):
            if result["after_hash"]:
                grouped[result["after_hash"]].append(item["source"])
        st.download_button("SHA-256一覧", _csv(["path", "sha256"], (
            [name, value] for value, names in grouped.items() for name in names
        )), f"audio-sha256-{job_id}.csv", "text/csv")
        with st.expander("SHA-256が一致するファイル"):
            duplicates = [{"SHA-256": value, "ファイル": name} for value, names in grouped.items()
                          if len(names) > 1 for name in names]
            if duplicates:
                st.dataframe(duplicates, hide_index=True, width="stretch")
            else:
                st.caption("完了した検証の範囲では一致候補がありません。")
    reversed_job = any(entry["undo_of"] == job_id for entry in entries)
    if run["status"] != "done" and not reversed_job and not runner.active():
        st.caption("実行済みのファイルは再処理せず、残りのファイルから再開します。")
        _approve(runner, tools, job_id=job_id, key=f"resume_{job_id}")
    if plan["kind"] in {"rename", "restore"} and not reversed_job and not runner.active():
        if st.button("元の名前への復元をプレビュー"):
            try:
                restored = runner.history.restore_plan(job_id)
            except (OSError, ValueError) as exc:
                st.error(str(exc))
            else:
                st.session_state["audio_undo_preview"] = (job_id, restored, uuid4().hex)
        saved = st.session_state.get("audio_undo_preview")
        if saved and saved[0] == job_id:
            _preview(saved[1])
            _approve(runner, tools, plan=saved[1], key=saved[2])


def render_audio_manager(root: Path) -> None:
    try:
        tools = discover_tools(root)
    except MediaError as exc:
        st.error(str(exc))
        st.caption("FFmpegとFFprobeの両方を、PCのPATHまたは PROLOAG_FFMPEG_DIR に設定してください。")
        return
    runner = _runner(str(root))
    was_active = runner.active()

    @st.fragment(run_every=1 if was_active else None)
    def running():
        if runner.error:
            st.error(runner.error)
        if runner.active():
            _, plan, files = runner.history.details(runner.job_id)
            done = sum(row["state"] == "done" for row in files)
            st.progress(done / len(files), text=f"{LABELS[plan['kind']]}　{done} / {len(files)} 件")
            if st.button("現在のファイルが終わったら中断", disabled=runner.cancel.is_set()):
                runner.cancel.set()
        elif was_active:
            st.rerun()
        elif runner.job_id and not runner.error:
            run, plan, files = runner.history.details(runner.job_id)
            message = f"{LABELS[plan['kind']]} · {STATUS[run['status']]} · {sum(row['state'] == 'done' for row in files)}/{len(files)} 件"
            if run["status"] == "failed":
                st.error(f"{message}。{run['error']}")
            else:
                st.caption(message)

    running()
    modes = {"inventory": "一覧", **LABELS, "history": "実行履歴", "simulate": "容量シミュレーター",
             "duplicates": "重複候補"}
    del modes["restore"]
    kind = st.radio("操作", tuple(modes), format_func=modes.__getitem__, horizontal=True)
    if kind == "history":
        _history(runner, tools)
        return
    value = st.text_input("音楽フォルダーのフルパス", placeholder=r"C:\Music\Albums")
    recursive = st.checkbox("サブフォルダーを含める")
    if st.button("ファイル一覧を取得", disabled=not value.strip()):
        st.session_state.pop("audio_inventory", None)
        st.session_state.pop("audio_preview", None)
        try:
            source = _input_path(value)
            meter = st.progress(0.0, text="フォルダーを確認中")
            tracks = inventory(source, tools, recursive,
                               lambda number, total, path: meter.progress(number / total, text=f"{number}/{total} {path}"))
            meter.empty()
            st.session_state["audio_inventory"] = ((value, recursive), str(source), tracks, uuid4().hex)
        except (OSError, ValueError) as exc:
            st.error(str(exc))
    saved = st.session_state.get("audio_inventory")
    if not saved or saved[0] != (value, recursive):
        return
    _, source, tracks, key = saved
    if not tracks:
        st.info("対象の音楽ファイルが見つかりません。")
        return
    selected = _inventory_table(tracks, key)
    if kind == "inventory":
        return
    if kind in {"rename", "split", "simulate", "copy"}:
        left, right = st.columns(2)
        order = left.selectbox("曲順", tuple(ORDER), format_func=ORDER.__getitem__)
        seed = right.number_input("ランダム順のシード", value=1, min_value=0, disabled=order != "random")
        selected = ordered(selected, order, seed)
    if kind == "duplicates":
        _duplicates(selected)
        st.caption("完全一致は「整合性検証」を実行すると、実行履歴で確認できます。")
    elif kind == "simulate":
        bitrate = st.selectbox("変換後のビットレート（kbps）", BITRATES, index=2)
        capacity = st.number_input("メディア1枚の容量（MB）", min_value=1, value=700)
        try:
            total, count = simulate(selected, bitrate, capacity * 1_000_000)
            left, right = st.columns(2)
            left.metric("変換後の推定容量", _mb(total))
            right.metric("データディスクの概算", f"{count} 枚")
            st.caption("指定の曲順で詰めた場合の概算です。ファイルのヘッダーや記録メディアの管理領域で変動します。")
        except MediaError as exc:
            st.warning(str(exc))
    else:
        _operations(kind, Path(source), selected, runner, tools)
