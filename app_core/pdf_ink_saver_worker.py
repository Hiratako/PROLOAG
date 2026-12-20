"""Run the existing PDF Ink Saver engine in its own Python installation."""
import json
from pathlib import Path
import sys


def emit(event, **fields):
    print("PROLOAG_INK " + json.dumps({"event": event, **fields}), flush=True)


def pick_files():
    import tkinter as tk
    from tkinter import filedialog

    window = tk.Tk()
    try:
        window.withdraw()
        window.attributes("-topmost", True)
        files = filedialog.askopenfilenames(
            parent=window, title="変換するPDFを選択", filetypes=[("PDFファイル", "*.pdf")]
        )
        emit("files", paths=list(files))
    finally:
        window.destroy()


def preview(engine, work, request, settings):
    path = Path(request["files"][0])
    number = request["page"]
    with engine.fitz.open(path) as source, engine.fitz.open() as output:
        if not source.is_pdf or source.needs_pass:
            raise ValueError(f"{path.name}：暗号化されたPDFまたは非PDFには対応していません。")
        if not 1 <= number <= len(source):
            raise ValueError(f"プレビューは1～{len(source)}ページの範囲で指定してください。")
        original = engine.render_page(source[number - 1], 110)
        mode, before, after, method = engine.append_page(source, number - 1, output, settings)
        converted = engine.render_page(output[0], 110)
        for filename, image in (("before.png", original), ("after.png", converted)):
            image.thumbnail((760, 1040))
            image.save(work / filename)
    emit("preview", mode=mode, method=method, before=before, after=after)


def convert(engine, work, request, settings):
    files = [Path(name) for name in request["files"]]
    target = Path(request["output"]) if request["output"] else None
    # Check every page specification before creating any outputs in a batch.
    for path in files:
        with engine.fitz.open(path) as source:
            try:
                if not source.is_pdf or source.needs_pass:
                    raise ValueError("暗号化されたPDFまたは非PDFには対応していません。")
                engine.parse_pages(settings.pages, len(source))
            except ValueError as exc:
                raise ValueError(f"{path.name}：{exc}") from exc

    class Cancellation:
        def is_set(self):
            return (work / "cancel").exists()

    stop = Cancellation()
    saved = failed = 0
    for index, path in enumerate(files):
        if stop.is_set():
            break
        emit("progress", file=path.name, fraction=index / len(files))

        def progress(current, total, page, _mode, _method):
            emit("progress", file=path.name, page=page, fraction=(index + current / total) / len(files))

        try:
            dest, rows, reduction = engine.convert_pdf(path, target or path.parent, settings, progress, stop)
        except engine.Cancelled:
            break
        except Exception as exc:
            failed += 1
            emit("failed", message=f"{path.name}：{exc}")
        else:
            saved += 1
            emit("saved", path=str(dest), pages=len(rows), reduction=reduction)
    emit("done", saved=saved, failed=failed, cancelled=stop.is_set())


def main(engine_path: Path, work: Path):
    request = json.loads((work / "request.json").read_text(encoding="utf-8"))
    if request["action"] == "pick":
        pick_files()
        return
    sys.path.insert(0, str(engine_path.parent))
    import ink_saver as engine

    settings = engine.Settings(**request["settings"])
    if request["action"] == "preview":
        preview(engine, work, request, settings)
    else:
        convert(engine, work, request, settings)


if __name__ == "__main__":
    try:
        main(Path(sys.argv[1]), Path(sys.argv[2]))
    except Exception as exc:
        emit("failed", message=str(exc))
        sys.exit(1)
