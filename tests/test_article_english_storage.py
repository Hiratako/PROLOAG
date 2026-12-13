from dataclasses import replace
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import wave

from app_core.article_english import Article, ArticleEnglishError, ArticleLibrary


def make_wav(path: Path, sample: int = 7) -> None:
    with wave.open(str(path), "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(8_000)
        audio.writeframes(sample.to_bytes(2, "little") * 800)


class ArticleEnglishStorageTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.lib = ArticleLibrary(self.root, self.root / "pc")
        self.drive = self.root / "drive"
        self.article = Article(1, "2026-12-11", "Science", "SC01", "Original article",
                               "https://example.com/science", "研究の概要")
        self.revision = self.article.revision("")
        self.plan = self.root / "plan.md"
        self.input = self.root / "tone.wav"
        make_wav(self.input)
        self.state = self.lib.state(self.article, self.revision)
        self.local = self.lib.store_audio(self.article, self.revision, self.state, "brief", self.input)
        self.lib.publish(self.article, self.revision, self.local, self.drive)
        self.saved = self.lib.folder(self.article, self.revision, self.drive) / self.local.name

    def test_corrupt_drive_copy_can_be_repaired_and_old_bytes_survive(self):
        broken = self.saved.read_bytes()[:32]
        self.saved.write_bytes(broken)
        self.assertIsNone(self.lib.audio_file(self.article, self.revision, self.state, "brief", self.drive))

        self.lib.publish(self.article, self.revision, self.local, self.drive)

        self.assertEqual(self.lib.audio_file(self.article, self.revision, self.state, "brief", self.drive), self.saved)
        self.assertEqual(self.saved.read_bytes(), self.local.read_bytes())
        self.assertEqual([file.read_bytes() for file in self.saved.parent.glob("*.bak")], [broken])

    def test_different_intact_recording_is_preserved(self):
        make_wav(self.saved, sample=41)
        original = self.saved.read_bytes()
        self.assertIsNone(self.lib.audio_file(self.article, self.revision, self.state, "brief", self.drive))

        with self.assertRaisesRegex(ArticleEnglishError, "同名"):
            self.lib.publish(self.article, self.revision, self.local, self.drive)

        self.assertEqual(self.saved.read_bytes(), original)

    def test_fresh_pc_can_find_saved_audio_after_title_change(self):
        clean_pc = ArticleLibrary(self.root, self.root / "new-pc")
        renamed = replace(self.article, title="A different title")
        state = clean_pc.state(renamed, self.revision)

        self.assertEqual(clean_pc.audio_file(renamed, self.revision, state, "brief", self.drive), self.saved)
        archived, = clean_pc.saved_items(self.drive, [renamed])
        self.assertEqual(archived.title, self.article.title)
        self.assertEqual(archived.audio["brief"], self.saved)
        self.assertEqual(clean_pc.validate_audio(archived.audio["brief"]).seconds, 0.1)

        # Files shipped by the previous version have no portable metadata yet.
        (self.saved.parent / ".proloag-audio.json").unlink()
        self.assertEqual(clean_pc.audio_file(renamed, self.revision, state, "brief", self.drive), self.saved)
        legacy, = clean_pc.saved_items(self.drive)
        self.assertEqual(legacy.title, "Original article")

    def test_changed_scope_keeps_the_previous_audio_in_the_index(self):
        self.plan.write_text(
            "- [ ] **Day 01｜2026/12/11（金）｜Science｜★★☆☆**\n"
            "  - [Original article](https://example.com/science)\n"
            "  - SC01｜Example\n"
            "  - 読む範囲：結論だけ\n", encoding="utf-8",
        )
        self.lib.publish_index(self.plan, self.drive)
        index = (self.drive / "記事一覧.md").read_text(encoding="utf-8")
        self.assertIn("保存済みの版", index)
        self.assertIn(self.revision, index)
        self.assertIn("研究の概要", index)

        archived, = self.lib.saved_items(None)
        self.assertEqual(archived.audio["brief"], self.local)


if __name__ == "__main__":
    unittest.main()
