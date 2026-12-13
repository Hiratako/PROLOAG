from __future__ import annotations

import asyncio
from io import BytesIO
import wave
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from app_core.article_english import ArticleEnglishError, ArticleLibrary, FORMATS, read_plan
from app_core.article_english_worker import generate


# Store short PCM audio without fetching media or signing in to Google.
def sample_audio():
    data = BytesIO()
    with wave.open(data, "wb") as audio:
        audio.setparams((1, 2, 8000, 0, "NONE", ""))
        audio.writeframes(b"\0\0" * 2_000)
    return data.getvalue()


AUDIO = sample_audio()


def plan_text(day="2026/12/11", scope="要旨と考察", day_number=1):
    return (
        f'- [ ] **Day {day_number:02d}｜{day}（金）｜研究メモ｜★★☆☆**\n'
        '  - [A test article](https://example.com/paper_(sample))\n'
        '  - QA01｜Example (2026)\n'
        f'  - 読む範囲：{scope}\n'
    )


class FakeNotebook:
    def __init__(self):
        self.source_calls = []
        self.generated = []
        self.downloaded = []
        self.artifact_rows = {}
        self.fail_download = set()
        self.lose_response = set()
        self.fail_rename = set()
        self.notebooks = SimpleNamespace(list=self.notebook_list, create=self.create)
        self.sources = SimpleNamespace(list=self.source_list, add_url=self.add_url, add_text=self.add_text,
                                       wait_until_ready=self.wait_source)
        self.artifacts = SimpleNamespace(list=self.artifact_list, generate_audio=self.generate_audio,
                                         get_prompt=self.get_prompt, wait_for_completion=self.wait_for_completion,
                                         download_audio=self.download_audio, rename=self.rename)

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc_info):
        pass

    async def notebook_list(self):
        return []

    async def create(self, title):
        return SimpleNamespace(id="notebook")

    async def source_list(self, notebook_id):
        return []

    async def add_url(self, notebook_id, url):
        self.source_calls.append(("url", notebook_id, url))
        return SimpleNamespace(id="source")

    async def add_text(self, notebook_id, title, excerpt, *, idempotent):
        self.source_calls.append(("excerpt", notebook_id, excerpt))
        return SimpleNamespace(id="source")

    async def wait_source(self, notebook_id, source_id, timeout):
        return SimpleNamespace(id=source_id)

    async def artifact_list(self, notebook_id):
        return list(self.artifact_rows.values())

    async def get_prompt(self, notebook_id, artifact_id):
        return self.artifact_rows[artifact_id].generation_prompt

    async def generate_audio(self, notebook_id, *, source_ids, language, audio_format, instructions):
        self.generated.append((audio_format, source_ids, language, instructions))
        task_id = f"{audio_format}-{len(self.generated)}"
        self.artifact_rows[task_id] = SimpleNamespace(id=task_id, generation_prompt=instructions)
        if audio_format in self.lose_response:
            self.lose_response.remove(audio_format)
            raise ConnectionError("synthetic lost response")
        return SimpleNamespace(task_id=task_id, is_failed=False)

    async def wait_for_completion(self, notebook_id, task_id, timeout, initial_interval):
        return SimpleNamespace(is_complete=True, is_failed=False)

    async def download_audio(self, notebook_id, path, *, artifact_id):
        self.downloaded.append(artifact_id)
        if artifact_id in self.fail_download:
            self.fail_download.remove(artifact_id)
            raise ConnectionError("synthetic download failure")
        Path(path).write_bytes(AUDIO)

    async def rename(self, notebook_id, task_id, name):
        if task_id in self.fail_rename:
            self.fail_rename.remove(task_id)
            raise ConnectionError("synthetic rename failure")


class ArticleEnglishTestCase(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.plan = self.root / "plan.md"
        self.plan.write_text(plan_text(), encoding="utf-8-sig")
        self.library = ArticleLibrary(self.root, self.root / "state")
        self.library.base.mkdir()
        self.provider = FakeNotebook()
        self.article, = read_plan(self.plan)
        self.output = self.root / "音声"

    def run_job(self, article=None):
        article = article or self.article
        from dataclasses import asdict
        job = {
            "id": "job",
            "action": "generate",
            "article": asdict(article),
            "revision": article.revision(self.library.excerpt(article)),
            "plan": str(self.plan),
            "output": str(self.output),
            "resubmit": False,
        }
        asyncio.run(generate(self.library, job, self.provider, dict(zip(FORMATS, FORMATS))))
        return self.library.job_status()[0]

    def test_uses_the_plan_entry_and_ignores_sample_code_blocks(self):
        self.plan.write_text("~~~markdown\n" + plan_text() + "~~~\n" + plan_text(), encoding="utf-8")
        article, = read_plan(self.plan)
        self.assertEqual((article.day, article.article_id, article.planned_for, article.scope),
                         (1, "QA01", "2026-12-11", "要旨と考察"))
        self.assertEqual(article.url, "https://example.com/paper_(sample)")

    def test_rejects_duplicate_dates_with_a_year_boundary(self):
        text = plan_text("2027/01/01") + plan_text("2027/01/01", day_number=2)
        self.plan.write_text(text, encoding="utf-8")
        with self.assertRaisesRegex(ArticleEnglishError, "重複"):
            read_plan(self.plan)

    def test_three_english_formats_with_one_source_and_no_toefl_prompt(self):
        job = self.run_job()
        self.assertEqual(job["stage"], "done")
        self.assertEqual([mode for mode, _, _, _ in self.provider.generated], list(FORMATS))
        for _, source_ids, language, instructions in self.provider.generated:
            self.assertEqual(source_ids, ["source"])
            self.assertEqual(language, "en")
            self.assertIn("要旨と考察", instructions)
            self.assertNotIn("TOEFL", instructions)
        self.assertEqual(len(self.provider.source_calls), 1)
        self.assertEqual(len(list(self.output.rglob("*.wav"))), 3)
        index = (self.output / "記事一覧.md").read_text(encoding="utf-8")
        self.assertIn(self.article.url, index)
        self.assertIn("2026-12-11", index)

    def test_date_moves_reuse_audio_and_scope_creates_a_new_revision(self):
        self.run_job()
        self.plan.write_text(plan_text("2027/01/06", day_number=6), encoding="utf-8")
        moved, = read_plan(self.plan)
        self.assertEqual(moved.key, self.article.key)
        self.assertEqual(self.run_job(moved)["stage"], "done")
        self.assertEqual(len(self.provider.generated), 3)
        self.assertIn("2027-01-06", (self.output / "記事一覧.md").read_text(encoding="utf-8"))
        self.plan.write_text(plan_text("2027/01/06", "結論のみ", day_number=6), encoding="utf-8")
        changed, = read_plan(self.plan)
        self.assertNotEqual(changed.key, moved.key)
        self.assertEqual(self.run_job(changed)["stage"], "done")
        self.assertEqual(len(list(self.output.rglob("*.wav"))), 6)

    def test_supplied_excerpt_is_the_only_uploaded_source(self):
        self.library.save_excerpt(self.article, "A synthetic excerpt about the experiment.")
        self.assertEqual(self.run_job()["stage"], "done")
        self.assertEqual(self.provider.source_calls, [
            ("excerpt", "notebook", "A synthetic excerpt about the experiment."),
        ])
        self.assertIn("supplied excerpt", self.provider.generated[0][3])

    def test_failed_download_only_resumes_that_audio(self):
        self.provider.fail_download = {"deep_dive-2"}
        self.assertEqual(self.run_job()["stage"], "partial")
        self.assertEqual(len(list(self.output.rglob("*.wav"))), 2)
        self.assertEqual(self.run_job()["stage"], "done")
        self.assertEqual(len(self.provider.generated), 3)
        self.assertEqual(self.provider.downloaded.count("deep_dive-2"), 2)

    def test_ambiguous_submission_recovers_the_accepted_artifact(self):
        self.provider.lose_response = {"brief"}
        self.assertEqual(self.run_job()["stage"], "partial")
        self.assertEqual(self.run_job()["stage"], "done")
        self.assertEqual(len(self.provider.generated), 3)
        self.assertIn("brief-1", self.provider.downloaded)

    def test_drive_returns_and_all_local_audio_is_copied_without_new_generation(self):
        connected_output = self.output
        self.output = self.root / "not-mounted" / "audio"
        self.assertEqual(self.run_job()["stage"], "partial")
        self.assertEqual(len(list((self.library.base / "audio").rglob("*.wav"))), 3)
        self.output = connected_output
        self.assertEqual(self.run_job()["stage"], "done")
        self.assertEqual(len(self.provider.generated), 3)
        self.assertEqual(len(list(self.output.rglob("*.wav"))), 3)

    def test_failed_studio_rename_can_be_retried_without_redownloading(self):
        self.provider.fail_rename = {"debate-3"}
        self.assertEqual(self.run_job()["stage"], "partial")
        self.assertEqual(len(list(self.output.rglob("*.wav"))), 3)
        self.assertEqual(self.run_job()["stage"], "done")
        self.assertEqual(len(self.provider.generated), 3)
        self.assertEqual(len(self.provider.downloaded), 3)

    def test_existing_unrelated_catalog_is_preserved(self):
        self.output.mkdir()
        front = self.output / "記事一覧.md"
        front.write_text("My own notes\n", encoding="utf-8")
        self.assertEqual(self.run_job()["stage"], "partial")
        self.assertEqual(front.read_text(encoding="utf-8"), "My own notes\n")


class ArticleEnglishPageTests(unittest.TestCase):
    def test_page_handles_current_plan_and_playable_downloads(self):
        from streamlit.testing.v1 import AppTest

        with TemporaryDirectory() as target:
            root = Path(target)
            library = ArticleLibrary(root, root / "synthetic-state")
            plan = root / "plan.md"
            plan.write_text(plan_text(date.today().isoformat()), encoding="utf-8")
            library.save_settings(str(plan), str(root / "audio-out"))
            article, = read_plan(plan)
            revision = article.revision("")
            state = library.state(article, revision)
            library.save_state(article, revision, state)
            folder = library.folder(article, revision)
            (folder / f"{state['stem']}_概要_EN.wav").write_bytes(AUDIO)
            with patch("app_core.article_english_ui.ArticleLibrary", return_value=library):
                app = AppTest.from_string(
                    "from pathlib import Path\n"
                    "from app_core.article_english_ui import render_article_english\n"
                    f"render_article_english(Path({str(root)!r}))\n"
                ).run()
                self.assertFalse(app.exception)
                self.assertIn("A test article", [heading.value for heading in app.subheader])
                button = next(x for x in app.button if x.label == "概要を再生")
                button.click().run()
                self.assertFalse(app.exception)
                self.assertTrue(app.get("audio"))


    def test_page_submits_only_the_chosen_format(self):
        from streamlit.testing.v1 import AppTest

        with TemporaryDirectory() as target:
            root = Path(target)
            library = ArticleLibrary(root, root / "state")
            plan = root / "plan.md"
            plan.write_text(plan_text(date.today().isoformat()), encoding="utf-8")
            library.save_settings(str(plan), "")
            with patch("app_core.article_english_ui.ArticleLibrary", return_value=library), \
                 patch.object(library, "connected", return_value=True), \
                 patch.object(library, "launch") as launch:
                app = AppTest.from_string(
                    "from pathlib import Path\n"
                    "from app_core.article_english_ui import render_article_english\n"
                    f"render_article_english(Path({str(root)!r}))\n"
                ).run()
                app.button(key="article_generate_debate").click().run()
                self.assertFalse(app.exception)
                launch.assert_called_once()
                self.assertEqual(launch.call_args.args, ("generate",))
                self.assertEqual(launch.call_args.kwargs["modes"], ("debate",))

    def test_page_plays_the_saved_audio_with_the_plan_offline(self):
        from streamlit.testing.v1 import AppTest

        with TemporaryDirectory() as target:
            root = Path(target)
            library = ArticleLibrary(root, root / "state")
            plan = root / "plan.md"
            plan.write_text(plan_text(date.today().isoformat()), encoding="utf-8")
            library.save_settings(str(plan), "")
            article, = library.load_plan(plan).articles
            revision = article.revision("")
            clip = root / "clip.wav"
            clip.write_bytes(AUDIO)
            library.store_audio(article, revision, library.state(article, revision), "brief", clip)
            plan.rename(root / "drive-disconnected.md")
            with patch("app_core.article_english_ui.ArticleLibrary", return_value=library):
                app = AppTest.from_string(
                    "from pathlib import Path\n"
                    "from app_core.article_english_ui import render_article_english\n"
                    f"render_article_english(Path({str(root)!r}))\n"
                ).run()
                self.assertFalse(app.exception)
                self.assertIn("A test article", [item.value for item in app.subheader])
                app.session_state["article_english_tab"] = "保存済み音声"
                app.run()
                self.assertFalse(app.exception)
                self.assertTrue(app.get("audio"))


    def test_page_offers_initial_connection_beside_the_audio(self):
        from streamlit.testing.v1 import AppTest

        with TemporaryDirectory() as target:
            root = Path(target)
            library = ArticleLibrary(root, root / "state")
            plan = root / "plan.md"
            plan.write_text(plan_text(date.today().isoformat()), encoding="utf-8")
            library.save_settings(str(plan), "")
            with patch("app_core.article_english_ui.ArticleLibrary", return_value=library), \
                 patch.object(library, "launch") as launch:
                app = AppTest.from_string(
                    "from pathlib import Path\n"
                    "from app_core.article_english_ui import render_article_english\n"
                    "render_article_english(Path.cwd())\n"
                ).run()
                self.assertIn("A test article", [heading.value for heading in app.subheader])
                self.assertFalse(app.text_input)
                app.button(key="article_connect_quick").click().run()
                self.assertFalse(app.exception)
                launch.assert_called_once_with("connect", browser="msedge", fresh=False)

    def test_page_opens_plan_settings_from_the_empty_state(self):
        from streamlit.testing.v1 import AppTest

        with TemporaryDirectory() as target:
            root = Path(target)
            library = ArticleLibrary(root, root / "state")
            with patch("app_core.article_english_ui.ArticleLibrary", return_value=library):
                app = AppTest.from_string(
                    "from pathlib import Path\n"
                    "from app_core.article_english_ui import render_article_english\n"
                    "render_article_english(Path.cwd())\n"
                ).run()
                next(button for button in app.button if button.label == "読書計画を設定").click().run()
                self.assertFalse(app.exception)
                self.assertIn("読書計画のMarkdown", [field.label for field in app.text_input])


if __name__ == "__main__":
    unittest.main()
