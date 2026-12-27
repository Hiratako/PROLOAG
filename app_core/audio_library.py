"""Read-only inventory and reviewed plans for the local audio library."""
from __future__ import annotations

import csv
import hashlib
import io
import json
import math
import os
from pathlib import Path, PureWindowsPath
import random
import re
from stat import S_ISDIR, S_ISLNK, S_ISREG
import subprocess

from app_core.media_conversion import MediaError, Tools, _finite_duration
from app_core.worker_runtime import process_options


EXTENSIONS = {".mp3", ".wav", ".aac", ".m4a", ".flac", ".ogg", ".opus", ".wma", ".aiff", ".aif", ".ape", ".mka", ".wv"}
BITRATES = (64, 96, 128, 160, 192, 256, 320)
FORMATS = {
    "MP3": (".mp3", "libmp3lame"),
    "AAC": (".m4a", "aac"),
    "WAV": (".wav", "pcm_s16le"),
    "FLAC": (".flac", "flac"),
}
TAG_FIELDS = ("title", "artist", "album")
WORK_PREFIX = ".proloag-audio-"
INPUT_OPTIONS = [
    "-protocol_whitelist", "file,pipe",
    "-format_whitelist", "mp3,wav,aac,mov,flac,ogg,asf,aiff,ape,matroska,wv",
]


def _safe_stat(path: Path):
    metadata = path.lstat()
    if S_ISLNK(metadata.st_mode) or getattr(metadata, "st_file_attributes", 0) & 0x400:
        raise MediaError(f"リンク・ジャンクションは処理できません。{path}")
    return metadata


def directory(value: str | Path) -> Path:
    path = Path(value)
    if not path.is_absolute() or ".." in path.parts:
        raise MediaError("既存フォルダーのフルパスを指定してください。")
    try:
        for folder in (*reversed(path.parents), path):
            if not S_ISDIR(_safe_stat(folder).st_mode):
                raise NotADirectoryError(folder)
    except OSError as exc:
        raise MediaError(f"フォルダーまたはドライブを確認してください。{path}") from exc
    return path


def _safe_name(name: str) -> str:
    if (not name or name in {".", ".."} or name.endswith((" ", "."))
            or re.search(r'[<>:"/\\|?*\x00-\x1f]', name) or PureWindowsPath(name).is_reserved()
            or len(name.encode("utf-16-le")) > 510):
        raise MediaError(f"Windowsで使えない名前です。{name}")
    return name


def scoped(root: Path, relative: str, *, create_parent: bool = False) -> Path:
    root = directory(root)
    parts = relative.split("/")
    for part in parts:
        _safe_name(part)
    parent = root
    for part in parts[:-1]:
        parent /= part
        if create_parent:
            parent.mkdir(exist_ok=True)
        try:
            if not S_ISDIR(_safe_stat(parent).st_mode):
                raise NotADirectoryError(parent)
        except FileNotFoundError:
            if create_parent:
                raise
            # The rest of a prospective new output path cannot exist yet.
            break
    path = root.joinpath(*parts)
    if os.path.lexists(path):
        _safe_stat(path)
    return path


def identity(path: Path) -> list[int]:
    item = _safe_stat(path)
    if not S_ISREG(item.st_mode):
        raise MediaError(f"通常のファイルを指定してください。{path}")
    return [item.st_size, item.st_mtime_ns, item.st_dev, item.st_ino]


def digest(path: Path) -> str:
    before = identity(path)
    with path.open("rb") as stream:
        value = hashlib.file_digest(stream, "sha256").hexdigest()
    if identity(path) != before:
        raise MediaError(f"読み取り中にファイルが変わりました。{path}")
    return value


def run_tool(executable: Path, args: list[str], *, timeout: int = 120) -> bytes:
    try:
        result = subprocess.run(
            [str(executable), *args], capture_output=True, stdin=subprocess.DEVNULL,
            timeout=timeout, check=False, **process_options(),
        )
    except subprocess.TimeoutExpired as exc:
        raise MediaError(f"{executable.stem}の処理が制限時間を超えました。") from exc
    if result.returncode:
        detail = result.stderr.decode("utf-8", "replace").strip()
        raise MediaError(f"{executable.stem}のエラー: {detail[-2000:] or result.returncode}")
    return result.stdout


def probe(tools: Tools, path: Path) -> dict:
    raw = run_tool(tools.ffprobe, [
        "-v", "error", *INPUT_OPTIONS, "-show_format", "-show_streams",
        "-of", "json", "-i", str(path),
    ], timeout=40)
    try:
        parsed = json.loads(raw)
        stream = next((item for item in parsed.get("streams", []) if item.get("codec_type") == "audio"), None)
        if not stream:
            raise MediaError("音声トラックがありません。")
        file_data = parsed.get("format", {})
        tags = {key.lower(): str(value) for item in (stream, file_data) for key, value in item.get("tags", {}).items()}
        bitrate = _finite_duration(stream.get("bit_rate") or file_data.get("bit_rate"))
        return {
            "codec": stream.get("codec_name", ""),
            "duration": _finite_duration(stream.get("duration")) or _finite_duration(file_data.get("duration")),
            "bitrate": round(bitrate / 1000, 1) if bitrate else None,
            "tags": tags,
        }
    except (ValueError, TypeError, AttributeError) as exc:
        if isinstance(exc, MediaError):
            raise
        raise MediaError("音声情報を読み取れません。") from exc


def inventory(root: Path, tools: Tools, recursive: bool, progress=lambda *_: None) -> list[dict]:
    root = directory(root)
    names = []
    for parent, dirs, files in os.walk(root, followlinks=False):
        def accessible(name):
            try:
                return S_ISDIR(_safe_stat(Path(parent) / name).st_mode)
            except (OSError, MediaError):
                return False
        dirs[:] = [name for name in dirs if recursive and accessible(name)]
        for name in files:
            path = Path(parent) / name
            if path.suffix.lower() in EXTENSIONS and not name.startswith(WORK_PREFIX):
                names.append(path.relative_to(root).as_posix())
    tracks = []
    for index, name in enumerate(sorted(names, key=str.casefold), 1):
        progress(index, len(names), name)
        row = {"path": name, "tags": {}, "duration": None, "bitrate": None, "codec": "", "error": ""}
        try:
            path = scoped(root, name)
            row["identity"] = identity(path)
            row.update(probe(tools, path))
            if identity(path) != row["identity"]:
                raise MediaError("一覧の読み取り中にファイルが更新されました。")
        except (OSError, MediaError) as exc:
            row["error"] = str(exc)
        tracks.append(row)
    return tracks


def ordered(tracks: list[dict], order: str, seed: int) -> list[dict]:
    by_name = sorted(tracks, key=lambda track: (Path(track["path"]).name.casefold(), track["path"].casefold()))
    if order == "random":
        random.Random(seed).shuffle(by_name)
    elif order == "artist":
        by_name.sort(key=lambda track: track["tags"].get("artist", "").casefold())
    return by_name


def split_tracks(tracks: list[dict], mode: str, limit: int, sizes: list[int]) -> list[list[dict]]:
    if limit < 1 or len(sizes) != len(tracks):
        raise MediaError("分割の設定を確認してください。")
    if mode == "discs":
        if limit > len(tracks):
            raise MediaError("枚数は曲数以下にしてください。")
        each, extra = divmod(len(tracks), limit)
        result = []
        start = 0
        for index in range(limit):
            end = start + each + (index < extra)
            result.append(tracks[start:end])
            start = end
        return result
    if mode == "count":
        return [tracks[index:index + limit] for index in range(0, len(tracks), limit)]
    if mode != "bytes":
        raise MediaError("分割方式を確認してください。")
    result = []
    used = 0
    for track, size in zip(tracks, sizes):
        if size > limit:
            raise MediaError(f"1枚に収まりません。{track['path']}")
        if not result or used + size > limit:
            result.append([])
            used = 0
        result[-1].append(track)
        used += size
    return result


def simulate(tracks: list[dict], bitrate: int, capacity: int) -> tuple[int, int]:
    if not tracks or any(not track["duration"] for track in tracks):
        raise MediaError("再生時間を取得できた曲を選んでください。")
    sizes = [math.ceil(track["duration"] * bitrate * 125) for track in tracks]
    return sum(sizes), len(split_tracks(tracks, "bytes", capacity, sizes))


def csv_mapping(data: bytes, left: str, right: str) -> dict[str, str]:
    reader = csv.DictReader(io.StringIO(data.decode("utf-8-sig")))
    if not reader.fieldnames or not {left, right}.issubset(reader.fieldnames):
        raise MediaError(f"CSVの列は {left},{right} を指定してください。")
    result = {}
    for row in reader:
        name = (row.get(left) or "").strip().replace("\\", "/")
        if left == "path" and name.startswith("'") and name[1:2] in {"=", "-", "+", "@"}:
            name = name[1:]
        value = (row.get(right) or "").strip()
        if not name or not value or name.casefold() in result:
            raise MediaError("CSVに空欄または重複する元ファイル名があります。")
        result[name.casefold()] = value
    if not result:
        raise MediaError("CSVにデータ行がありません。")
    return result


def plan_job(kind: str, source: Path, output: Path, tracks: list[dict], settings: dict) -> dict:
    source, output = directory(source), directory(output)
    if kind == "rename" and source != output:
        raise MediaError("リネームは元のフォルダー内で実行してください。")
    if not tracks:
        raise MediaError("対象ファイルを選んでください。")
    if any("identity" not in track for track in tracks):
        raise MediaError("一覧でファイルを確認できなかった項目を対象から外してください。")
    if kind in {"convert", "tags"} and any(track["error"] for track in tracks):
        raise MediaError("音声情報を取得できない項目を対象から外してください。")

    pairs = []
    if kind == "split":
        groups = split_tracks(tracks, settings["mode"], settings["limit"], [t["identity"][0] for t in tracks])
        for disc, group in enumerate(groups, 1):
            for number, track in enumerate(group, 1):
                name = Path(track["path"]).name
                if settings["number"]:
                    name = f"{number:0{max(3, len(str(len(group))))}d} - {name}"
                pairs.append((track, f"Disc {disc:02d}/{name}"))
    else:
        mapping = settings.get("mapping", {})
        if kind == "rename" and settings["rule"] == "csv":
            unknown = mapping.keys() - {t["path"].casefold() for t in tracks}
            if unknown:
                raise MediaError("選択対象に含まれない元ファイル名がCSVにあります。")
        for index, track in enumerate(tracks, settings.get("start", 1)):
            relative = track["path"]
            current = Path(relative)
            if kind == "rename":
                rule = settings["rule"]
                stem = current.stem
                if rule == "csv":
                    name = mapping.get(relative.casefold())
                    if not name:
                        continue
                    if Path(_safe_name(name)).suffix.lower() != current.suffix.lower():
                        raise MediaError("リネームでは拡張子を変更できません。")
                else:
                    if rule == "replace":
                        stem = stem.replace(settings["find"], settings["replace"])
                    elif rule == "regex":
                        stem = re.sub(settings["find"], settings["replace"], stem)
                    elif rule == "number":
                        stem = f"{settings['prefix']}{index:0{settings['width']}d} - {stem}"
                    name = stem + current.suffix
                relative = current.with_name(_safe_name(name)).as_posix()
                if relative == track["path"]:
                    continue
            elif kind == "convert":
                relative = current.with_suffix(FORMATS[settings["format"]][0]).as_posix()
            elif kind == "tags" and current.suffix.lower() != ".mp3":
                raise MediaError("ID3タグ編集の対象はMP3です。")
            pairs.append((track, relative if kind != "verify" else None))
    if not pairs:
        raise MediaError("変更対象はありません。")
    job = {"kind": kind, "source": str(source), "output": str(output), "settings": settings,
           "skipped": len(tracks) - len(pairs),
           "items": [{"source": track["path"], "target": target, "identity": track["identity"],
                      "metadata": {key: track.get(key) for key in ("duration", "codec", "tags")}}
                     for track, target in pairs]}
    check_plan(job)
    return job


def destination_taken(source: Path, target: Path, kind: str) -> bool:
    if not os.path.lexists(target):
        return False
    case_change = kind in {"rename", "restore"} and str(source).casefold() == str(target).casefold()
    return (not case_change or source.name == target.name
            or any(entry.name == target.name for entry in target.parent.iterdir()))


def check_plan(job: dict) -> None:
    source, output = directory(job["source"]), directory(job["output"])
    destinations = set()
    for item in job["items"]:
        path = scoped(source, item["source"])
        if identity(path) != item["identity"]:
            raise MediaError(f"一覧の確認後にファイルが変わりました。{path}")
        if item["target"] is None:
            continue
        dest = scoped(output, item["target"])
        key = str(dest).casefold()
        if key in destinations:
            raise MediaError(f"出力名が重複しています。{dest}")
        destinations.add(key)
        if destination_taken(path, dest, job["kind"]):
            raise MediaError(f"保存先に同名のファイルまたはフォルダーがあります。{dest}")
