from pathlib import Path
import tempfile
from threading import Event
import time
import unittest
from unittest.mock import patch
import wave

from app_core.audio_jobs import AudioHistory, _publish
from app_core.audio_library import (
    csv_mapping, digest, inventory, ordered, plan_job, probe, scoped, simulate, split_tracks,
)
from app_core.media_conversion import MediaError, discover_tools


def _render(root):
    from pathlib import Path
    from app_core.audio_manager_ui import render_audio_manager

    render_audio_manager(Path(root))


class AudioManagerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        try:
            cls.tools = discover_tools(Path.cwd())
        except MediaError as exc:
            raise unittest.SkipTest(str(exc)) from exc

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="audio-test-")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.source = self.root / "original"
        self.source.mkdir()
        for index in range(1, 3):
            with wave.open(str(self.source / f"曲{index}.wav"), "wb") as track:
                track.setparams((1, 2, 8000, 0, "NONE", "not compressed"))
                track.writeframes(b"\x00\x00" * (8000 * index // 4))
        self.output = self.root / "output"
        self.output.mkdir()
        self.history = AudioHistory(self.root)
        self.tracks = inventory(self.source, self.tools, False)

    def execute(self, kind, settings, output=None, source=None, tracks=None, stop=None):
        plan = plan_job(kind, source or self.source, output or self.source,
                        tracks if tracks is not None else self.tracks, settings)
        job = self.history.create(plan)
        self.history.run(job, self.tools, stop or Event())
        result = self.history.details(job)
        self.assertEqual(result[0]["status"], "done", result[0]["error"])
        return result

    def test_formats_tags_copy_split_and_hash_verification(self):
        original = {row["path"]: digest(self.source / row["path"]) for row in self.tracks}
        self.assertEqual([row["duration"] for row in self.tracks], [.25, .5])
        self.assertEqual(len(split_tracks(self.tracks, "discs", 2, [1, 2])), 2)
        self.assertEqual(simulate(self.tracks, 128, 100_000), (12_000, 1))
        self.assertEqual(ordered(self.tracks, "random", 42), ordered(self.tracks, "random", 42))
        self.execute("split", {"mode": "count", "limit": 1, "number": True}, self.output)
        for index in range(1, 3):
            path = self.output / f"Disc {index:02d}" / f"001 - 曲{index}.wav"
            self.assertEqual(digest(path), original[f"曲{index}.wav"])
        duplicate_dir = self.root / "copies"
        duplicate_dir.mkdir()
        self.execute("copy", {}, duplicate_dir)
        self.execute("verify", {"hashes": {key.casefold(): value for key, value in original.items()}},
                     source=duplicate_dir, tracks=inventory(duplicate_dir, self.tools, False))
        for fmt, suffix, codec in (("MP3", ".mp3", "mp3"), ("AAC", ".m4a", "aac"),
                                   ("WAV", ".wav", "pcm_s16le"), ("FLAC", ".flac", "flac")):
            output = self.root / fmt
            output.mkdir()
            self.execute("convert", {"format": fmt, "bitrate": 128}, output, tracks=self.tracks[:1])
            self.assertEqual(probe(self.tools, output / f"曲1{suffix}")["codec"], codec)
        converted = self.root / "MP3"
        tagged = self.root / "tagged"
        tagged.mkdir()
        self.execute("tags", {"tags": {"title": "架空の楽曲", "artist": "架空の奏者", "album": "テスト"}},
                     tagged, converted, inventory(converted, self.tools, False))
        self.assertEqual(probe(self.tools, tagged / "曲1.mp3")["tags"]["title"], "架空の楽曲")
        self.assertEqual({key: digest(self.source / key) for key in original}, original)

    def test_rename_recovers_after_interruption_and_can_restore(self):
        mapping = csv_mapping("source,target\r\n曲1.wav,練習.wav\r\n曲2.wav,復習.wav\r\n".encode("utf-8-sig"),
                              "source", "target")
        plan = plan_job("rename", self.source, self.source, self.tracks, {"rule": "csv", "mapping": mapping})
        before = [digest(self.source / track["path"]) for track in self.tracks]
        job = self.history.create(plan)

        def interrupt(source, target):
            if target.name == "練習.wav":
                raise OSError("synthetic interruption")
            _publish(source, target)
        with patch("app_core.audio_jobs._publish", side_effect=interrupt):
            self.history.run(job, self.tools, Event())
        run, _, rows = self.history.details(job)
        self.assertEqual(run["status"], "failed")
        self.assertEqual([row["state"] for row in rows], ["ready", "pending"])
        self.assertFalse((self.source / "練習.wav").exists())
        self.assertTrue((self.source / "曲2.wav").exists())
        def interrupt_after_publish(source, target):
            _publish(source, target)
            if target.name == "復習.wav":
                raise OSError("synthetic exit after publish")
        with patch("app_core.audio_jobs._publish", side_effect=interrupt_after_publish):
            self.history.run(job, self.tools, Event())
        self.assertEqual(self.history.details(job)[0]["status"], "failed")
        self.assertTrue((self.source / "復習.wav").exists())
        self.history.run(job, self.tools, Event())
        self.assertEqual([digest(self.source / name) for name in ("練習.wav", "復習.wav")], before)
        restore = self.history.create(self.history.restore_plan(job))
        self.history.run(restore, self.tools, Event())
        self.assertEqual([digest(self.source / track["path"]) for track in self.tracks], before)
        self.assertFalse((self.source / "練習.wav").exists())

    def test_conflicts_and_cancellation_preserve_files(self):
        with self.assertRaises(MediaError):
            scoped(self.source, "../escape.mp3")
        first = plan_job("copy", self.source, self.output, self.tracks, {})
        job = self.history.create(first)
        (self.output / "曲2.wav").write_bytes(b"untouched")
        self.history.run(job, self.tools, Event())
        self.assertEqual(self.history.details(job)[0]["status"], "failed")
        self.assertFalse((self.output / "曲1.wav").exists())
        self.assertEqual((self.output / "曲2.wav").read_bytes(), b"untouched")
        cancel = Event()
        cancel.set()
        self.history.run(job, self.tools, cancel)
        self.assertEqual(self.history.details(job)[0]["status"], "stopped")

    def test_page_does_not_create_files_until_approved(self):
        from streamlit import config
        from streamlit.testing.v1 import AppTest

        config.get_config_options(force_reparse=True, options_from_flags={"global.developmentMode": False})
        app = AppTest.from_function(_render, args=(str(self.root),), default_timeout=50).run()

        def widget(items, label):
            self.assertFalse(app.exception, [entry.message for entry in app.exception])
            self.assertFalse(app.error, [entry.value for entry in app.error])
            return next(item for item in items if item.label == label)

        widget(app.radio, "操作").set_value("copy").run()
        widget(app.text_input, "音楽フォルダーのフルパス").set_value(str(self.source)).run()
        widget(app.button, "ファイル一覧を取得").click().run()
        widget(app.text_input, "保存先フォルダーのフルパス").set_value(str(self.output)).run()
        widget(app.button, "処理をプレビュー").click().run()
        self.assertTrue(widget(app.button, "承認して実行").disabled)
        self.assertFalse(list(self.output.iterdir()))
        widget(app.checkbox, "対象と保存先を確認し、この処理の実行を承認する").check().run()
        widget(app.button, "承認して実行").click().run()
        for _ in range(40):
            if self.history.list_runs() and self.history.list_runs()[0]["status"] == "done":
                break
            time.sleep(.1)
        self.assertEqual(self.history.list_runs()[0]["status"], "done")
        for track in self.tracks:
            self.assertEqual(digest(self.output / track["path"]), digest(self.source / track["path"]))
