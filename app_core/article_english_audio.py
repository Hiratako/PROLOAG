"""Validate article audio before accepting a download, import, or restored file."""
from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
import hashlib
from pathlib import Path
import subprocess
import wave

from app_core.media_conversion import MediaError, _finite_duration, _probe, discover_tools
from app_core.worker_runtime import process_options


AUDIO_MIME = {".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".wav": "audio/wav"}


class AudioValidationError(ValueError):
    pass


class AudioToolsUnavailable(AudioValidationError):
    pass


@dataclass(frozen=True)
class AudioInfo:
    suffix: str
    size: int
    seconds: float
    sha256: str

    def record(self, name: str) -> dict:
        return {"file": name, "size": self.size, "seconds": self.seconds, "sha256": self.sha256}


def detected_suffix(path: Path) -> str:
    with path.open("rb") as source:
        header = source.read(24)
    if len(header) >= 24 and header[4:8] == b"ftyp":
        return ".m4a"
    if len(header) >= 12 and (header.startswith(b"ID3") or
                              (header[0] == 0xff and header[1] & 0xe0 == 0xe0)):
        return ".mp3"
    if len(header) >= 24 and header[:4] in (b"RIFF", b"RF64") and header[8:12] == b"WAVE":
        return ".wav"
    raise AudioValidationError("音声を読み取れません。M4A・MP3・WAVのファイルを指定してください。")


def _stamp(path: Path) -> tuple:
    stat = path.stat()
    return stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns, stat.st_ino, stat.st_dev


@lru_cache(maxsize=512)
def _file_sha256(path: Path, stamp: tuple) -> str:
    with path.open("rb") as source:
        hashed = hashlib.file_digest(source, "sha256").hexdigest()
    if _stamp(path) != stamp:
        raise OSError("Audio changed during verification")
    return hashed


def _pcm_duration(path: Path) -> float | None:
    try:
        with wave.open(str(path), "rb") as pcm:
            frames = pcm.getnframes()
            pcm.setpos(frames - 1)
            if len(pcm.readframes(1)) != pcm.getnchannels() * pcm.getsampwidth():
                raise AudioValidationError("WAVの音声が途中で切れています。")
            return _finite_duration(frames / pcm.getframerate())
    except (wave.Error, EOFError, ZeroDivisionError):
        # FFmpeg can read WAV variants unsupported by the standard PCM reader.
        return None


def _decoded_duration(root: Path, path: Path) -> float:
    try:
        tools = discover_tools(root)
    except MediaError as exc:
        raise AudioToolsUnavailable("音声の確認にFFmpegとFFprobeが必要です。音声・動画の変換ページで設定できます。") from exc
    try:
        meta = _probe(tools, path)
    except MediaError as exc:
        if isinstance(exc.__cause__, (OSError, subprocess.TimeoutExpired)):
            raise AudioToolsUnavailable("FFprobeで音声の状態を確認できませんでした。") from exc
        raise AudioValidationError("音声を最後まで読み取れません。ファイルの状態を確認してください。") from exc
    audio_stream = next((stream for stream in meta.get("streams", []) if stream.get("codec_type") == "audio"), None)
    seconds = _finite_duration(meta.get("format", {}).get("duration"))
    if audio_stream is None or seconds is None:
        raise AudioValidationError("再生時間のある音声トラックが見つかりません。")
    # ffprobe alone can accept a file whose metadata is intact but whose frames are truncated.
    command = [str(tools.ffmpeg), "-nostdin", "-v", "error", "-xerror", "-protocol_whitelist", "file,pipe",
               "-i", str(path), "-map", "0:a:0", "-f", "null", "-"]
    try:
        checked = subprocess.run(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                 timeout=120, check=False, **process_options())
    except subprocess.TimeoutExpired as exc:
        raise AudioToolsUnavailable("音声の確認が時間内に完了しませんでした。") from exc
    if checked.returncode:
        raise AudioValidationError("音声を最後まで再生できません。ファイルの状態を確認してください。")
    return seconds


@lru_cache(maxsize=128)
def _new_audio(root: Path, path: Path, stamp: tuple) -> AudioInfo:
    suffix = detected_suffix(path)
    duration = _pcm_duration(path) if suffix == ".wav" else None
    if duration is None:
        duration = _decoded_duration(root, path)
    return AudioInfo(suffix, stamp[0], duration, _file_sha256(path, stamp))


def inspect_audio(root: Path, path: Path, recorded: dict | None = None) -> AudioInfo:
    """Verify a previously validated file by hash or inspect a file without metadata."""
    stamp = _stamp(path)
    if recorded is not None:
        suffix = path.suffix.lower()
        seconds = _finite_duration(recorded.get("seconds"))
        hashed = recorded.get("sha256")
        if suffix in AUDIO_MIME and seconds is not None and isinstance(hashed, str) and len(hashed) == 64:
            if recorded.get("size") != stamp[0] or hashed != _file_sha256(path, stamp):
                raise AudioValidationError("保存後に音声の内容が変わっています。")
            return AudioInfo(suffix, stamp[0], seconds, hashed)
    return _new_audio(root, path, stamp)
