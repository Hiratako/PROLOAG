"""Local Streamlit controls for PDF Ink Saver's isolated worker."""
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread

import streamlit as st


MODES = {
    "auto": "自動（推奨）",
    "gentle": "弱め（白いスキャン向け）",
    "standard": "標準（撮影PDF向け）",
    "strong": "強め（影・裏写りが多い場合）",
}
WORKER = Path(__file__).with_name("pdf_ink_saver_worker.py")
FILE_INPUT = "pdf_ink_saver_files"


def _command(engine, folder, request):
    (folder / "request.json").write_text(json.dumps(request), encoding="utf-8")
    return [
        str(engine.parent / ".venv" / "Scripts" / "python.exe"),
        "-I", "-B", "-X", "utf8", str(WORKER), str(engine), str(folder),
    ]


def _events(text):
    # Ignore dependency diagnostics and a background worker's unfinished line.
    prefix = "PROLOAG_INK "
    return [json.loads(line[len(prefix):]) for line in text.splitlines(keepends=True)
            if line.startswith(prefix) and line.endswith("\n")]


def _immediate(engine, request):
    with TemporaryDirectory(prefix="proloag-ink-") as directory:
        folder = Path(directory)
        process = subprocess.run(
            _command(engine, folder, request), check=False,
            capture_output=True, encoding="utf-8", errors="replace",
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        result = _events(process.stdout)
        if process.returncode or not result:
            raise ValueError(result[-1]["message"] if result else "PDF節インク変換の実行環境を確認してください。")
        if request["action"] == "preview":
            return result[-1], (folder / "before.png").read_bytes(), (folder / "after.png").read_bytes()
        return result[-1]["paths"]


class Conversion:
    def __init__(self):
        self.workspace = None
        self.folder = None
        self.process = None

    def active(self):
        return self.process is not None and self.process.poll() is None

    def start(self, engine, request):
        if self.active():
            raise ValueError("変換中です。完了してから新しい変換を開始してください。")
        self.close()
        self.workspace = TemporaryDirectory(prefix="proloag-ink-")
        self.folder = Path(self.workspace.name)
        try:
            with (self.folder / "events.jsonl").open("w", encoding="utf-8") as log:
                self.process = subprocess.Popen(
                    _command(engine, self.folder, request), stdout=log, stderr=subprocess.DEVNULL,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                )
        except OSError:
            self.close()
            raise

    def events(self):
        if self.folder:
            return _events((self.folder / "events.jsonl").read_text(encoding="utf-8"))
        return []

    def cancelling(self):
        return self.folder is not None and (self.folder / "cancel").exists()

    def cancel(self):
        if self.active():
            (self.folder / "cancel").touch()

    def close(self):
        if self.workspace is None:
            return
        if self.active():
            self.cancel()
            process, workspace = self.process, self.workspace

            def clean_after_stop():
                process.wait()
                workspace.cleanup()

            Thread(target=clean_after_stop, daemon=True).start()
        else:
            self.workspace.cleanup()
        self.workspace = self.folder = self.process = None


@st.cache_resource(scope="session", on_release=Conversion.close)
def _conversion():
    return Conversion()


def _paths(raw):
    paths = []
    for name in raw:
        path = Path(name).expanduser()
        if not path.is_absolute() or path.suffix.lower() != ".pdf" or not path.is_file():
            raise ValueError(f"PDFのフルパスを確認してください。{name}")
        paths.append(str(path.resolve()))
    return list(dict.fromkeys(paths))


def _show_job(job, active_on_render):
    events = job.events()
    progress = next((entry for entry in reversed(events) if entry["event"] == "progress"), None)
    if job.active():
        label = "PDFを確認しています…"
        if progress:
            label = progress["file"]
            if progress.get("page"):
                label += f"（原本 {progress['page']}ページ）"
        st.progress(progress["fraction"] if progress else 0.0, text=label)
        if st.button("変換を中止", disabled=job.cancelling()):
            job.cancel()
        if job.cancelling():
            st.caption("処理中のページが終わり次第、停止します。")
    elif active_on_render:
        st.rerun()

    done = next((entry for entry in reversed(events) if entry["event"] == "done"), None)
    if done:
        status = f"{done['saved']}件を保存"
        if done["failed"]:
            status += f"、{done['failed']}件でエラー"
        if done["cancelled"]:
            st.info(f"変換を中止しました。{status}。")
        elif done["saved"]:
            st.success(status)
    for event in events:
        if event["event"] == "saved":
            ratio = event["reduction"]
            st.caption(f"{event['pages']}ページ"
                       + (f"　·　画素濃度の低下 {ratio:.1f}%" if ratio is not None else ""))
            st.text(event["path"])
        elif event["event"] == "failed":
            st.error(event["message"])
    if job.process is not None and job.process.poll() not in (None, 0) and not events:
        st.error("変換を起動できませんでした。PDF節インク変換の実行環境を確認してください。")


def render_pdf_ink_saver(root):
    engine = root / "PDF_InkSaver_v1.0" / "PDF_InkSaver" / "ink_saver.py"
    if not engine.is_file() or not (engine.parent / ".venv" / "Scripts" / "python.exe").is_file():
        st.warning("PDF節インク変換を使うには、PDF Ink Saver本体と専用Python環境が必要です。")
        st.caption("アプリのフォルダー内の PDF_InkSaver_v1.0/PDF_InkSaver に、ink_saver.py と .venv を配置してください。")
        return

    job = _conversion()
    busy = job.active()
    st.subheader("変換するPDF")
    if st.button("PDFを選択", disabled=busy):
        try:
            selected = _immediate(engine, {"action": "pick"})
            if selected:
                st.session_state[FILE_INPUT] = "\n".join(selected)
        except (OSError, ValueError) as exc:
            st.error(str(exc))
    files = [line.strip().strip('"') for line in st.text_area(
        "PDFのフルパス", key=FILE_INPUT, disabled=busy, placeholder=r"C:\教材\テキスト.pdf",
        help="複数のPDFは1行に1ファイルのパスを入力します。",
    ).splitlines() if line.strip()]

    st.subheader("変換設定")
    left, right = st.columns(2)
    mode = left.selectbox("補正の強さ", list(MODES), format_func=MODES.__getitem__, disabled=busy)
    dpi = right.selectbox("画像化時の解像度（dpi）", [150, 200, 300, 400], index=2, disabled=busy)
    pages = left.text_input("変換するページ", placeholder="全ページ（例 2-10,15）", disabled=busy)
    remove_marker = right.checkbox("マーカー色を軽減", help="色付きの図表も薄くなる場合があります。", disabled=busy)
    force_raster = st.checkbox(
        "全ページを画像化", help="画像化されたページの文字検索・コピー機能は失われます。", disabled=busy)
    request = {"settings": {"mode": mode, "dpi": dpi, "pages": pages,
                            "remove_marker": remove_marker, "force_raster": force_raster}}

    with st.expander("変換前後をプレビュー"):
        selected = st.selectbox("比較するPDF", files, format_func=lambda name: Path(name).name, disabled=busy)
        page = st.number_input("プレビューページ", min_value=1, value=1, disabled=busy)
        signature = (selected, page, mode, dpi, remove_marker, force_raster)
        if st.button("変換前後を比較", disabled=busy or not selected):
            st.session_state.pop("pdf_ink_preview", None)
            try:
                with st.spinner("プレビューを作成しています…"):
                    result = _immediate(engine, {**request, "action": "preview",
                                                  "files": _paths([selected]), "page": page})
                st.session_state["pdf_ink_preview"] = (signature, result)
            except (OSError, ValueError) as exc:
                st.error(str(exc))
        previous = st.session_state.get("pdf_ink_preview")
        if previous and previous[0] == signature:
            info, before, after = previous[1]
            st.caption(info["method"])
            original, converted = st.columns(2)
            original.image(before, caption="変換前", width="stretch")
            converted.image(after, caption="変換後", width="stretch")

    output = st.text_input("保存先フォルダー（任意）", disabled=busy,
                           help="空欄の場合は、各PDFと同じフォルダーに節インク版を作成します。")
    st.caption("変換結果は別名で保存します。画素濃度の値は、印刷時のインク消費量の目安です。"
               "画像化が必要なページでは文字検索が使えなくなることがあります。")
    if st.button("節インク版を作成", type="primary", disabled=busy or not files):
        try:
            sources = _paths(files)
            folder = output.strip().strip('"')
            if folder:
                target = Path(folder).expanduser()
                if not target.is_absolute() or not target.is_dir():
                    raise ValueError("保存先には存在するフォルダーのフルパスを指定してください。")
                folder = str(target.resolve())
            job.start(engine, {**request, "action": "convert", "files": sources, "output": folder})
            st.rerun()
        except (OSError, ValueError) as exc:
            st.error(str(exc))

    @st.fragment(run_every=1 if busy else None)
    def show_job():
        _show_job(job, busy)

    show_job()
