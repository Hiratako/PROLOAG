from __future__ import annotations

import asyncio
from dataclasses import asdict
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from uuid import uuid4

from app_core.article_english import ArticleEnglishError, ArticleLibrary, FORMATS, read_plan
from app_core.article_english_worker import check_connection, generate, import_audio, preview_source, repair_audio
from app_core.transcription import read_json
from test_article_english import AUDIO, FakeNotebook, plan_text


class NotebookNotFoundError(Exception):
    pass


class AuthError(Exception):
    pass


class ArticleEnglishWorkerTests(unittest.TestCase):
    def setUp(self):
        home = TemporaryDirectory()
        self.addCleanup(home.cleanup)
        root = Path(home.name)
        self.library = ArticleLibrary(root, root / "ae")
        self.library.base.mkdir()
        self.plan = root / "plan.md"
        self.plan.write_text(plan_text(), encoding="utf-8")
        self.article, = read_plan(self.plan)
        self.provider = FakeNotebook()
        self.output = root / "out"
        self.revision = self.article.revision("")

    def job(self, action, **overrides):
        return {
            "id": uuid4().hex, "action": action, "article": asdict(self.article),
            "revision": self.revision, "plan": str(self.plan), "output": str(self.output),
            **overrides,
        }

    def run_generation(self, **overrides):
        job = self.job("generate", **overrides)
        asyncio.run(generate(self.library, job, self.provider, FORMATS))
        return job

    def test_one_format_leaves_the_remaining_two_available(self):
        self.assertEqual(self.run_generation(modes=["debate"])["stage"], "done")
        self.assertEqual([mode for mode, *_ in self.provider.generated], ["議論"])
        self.assertEqual(self.run_generation()["stage"], "done")
        self.assertEqual([mode for mode, *_ in self.provider.generated], ["議論", "概要", "詳細"])

    def test_missing_artifact_needs_confirmation_and_an_authoritative_lookup(self):
        self.provider.fail_download = {"概要-1"}
        self.assertEqual(self.run_generation(modes=["brief"])["stage"], "partial")
        self.assertEqual(len(self.provider.generated), 1)

        async def unknown(notebook_id, task_id):
            return SimpleNamespace(is_unknown=True, is_found=False)

        self.provider.artifacts.lookup = unknown
        self.assertEqual(self.run_generation(modes=["brief"], reset_missing=True)["stage"], "partial")
        self.assertEqual(len(self.provider.generated), 1)

        async def missing(notebook_id, task_id):
            return SimpleNamespace(is_unknown=False, is_found=False)

        self.provider.artifacts.lookup = missing
        self.provider.artifact_rows.clear()
        self.assertEqual(self.run_generation(modes=["brief"])["stage"], "partial")
        self.assertEqual(len(self.provider.generated), 1)
        self.assertTrue(self.library.state(self.article, self.revision)["modes"]["brief"]["missing_remote"])
        self.assertEqual(self.run_generation(modes=["brief"], reset_missing=True)["stage"], "done")
        self.assertEqual(len(self.provider.generated), 2)

    def test_other_account_remaps_only_the_selected_mode_on_confirmation(self):
        state = self.library.state(self.article, self.revision)
        state.update(notebook_id="old-book", source_id="old-source")
        state["modes"].update(
            brief={"task_id": "missing-task"},
            debate={"task_id": "another-task"},
        )
        self.library.save_state(self.article, self.revision, state)

        async def lookup(notebook_id, task_id):
            if notebook_id == "old-book":
                raise NotebookNotFoundError()
            raise AssertionError("Unexpected lookup")

        self.provider.artifacts.lookup = lookup
        self.assertEqual(self.run_generation(modes=["brief"])["stage"], "partial")
        self.assertEqual(len(self.provider.generated), 0)
        self.assertEqual(self.run_generation(modes=["brief"], reset_missing=True)["stage"], "done")
        current = self.library.state(self.article, self.revision)
        self.assertEqual(current["notebook_id"], "notebook")
        self.assertEqual(current["modes"]["brief"]["notebook_id"], "notebook")
        self.assertEqual(current["modes"]["debate"], {"task_id": "another-task", "notebook_id": "old-book"})

    def test_source_preview_persists_only_short_sample_and_starts_no_audio(self):
        content = "Synthetic imported story. " * 100 + "Full text must stay out of the job."

        async def get_fulltext(notebook_id, source_id):
            self.assertEqual((notebook_id, source_id), ("notebook", "source"))
            return SimpleNamespace(title="Example", rendered_content=content, content=content, char_count=len(content))

        self.provider.sources.get_fulltext = get_fulltext
        job = self.job("preview")
        asyncio.run(preview_source(self.library, job, self.provider))
        self.assertEqual(job["stage"], "done")
        self.assertEqual(job["preview"]["length"], len(content))
        self.assertLessEqual(len(job["preview"]["snippet"]), 360)
        self.assertNotIn("Full text must stay out", self.library.job_file.read_text(encoding="utf-8"))
        self.assertEqual(len(self.provider.source_calls), 1)
        self.assertFalse(self.provider.generated)

    def test_connection_check_refuses_stale_auth_and_keeps_no_notebook_data(self):
        job = self.job("check_connection")
        connection = self.library.base / "connection.json"
        asyncio.run(check_connection(self.library, job, self.provider))
        self.assertEqual(read_json(connection)["stage"], "ok")

        async def expired():
            raise AuthError("private server message")

        self.provider.notebooks.list = expired
        with self.assertRaisesRegex(ArticleEnglishError, "再ログイン"):
            asyncio.run(check_connection(self.library, job, self.provider))
        self.assertEqual(read_json(connection)["stage"], "error")
        self.assertNotIn("private server message", connection.read_text(encoding="utf-8"))

    def test_import_and_repair_work_without_a_notebook_connection(self):
        job = self.job("import_audio", mode="deep_dive")
        upload = self.library.base / "uploads" / f"{job['id']}.wav"
        upload.parent.mkdir()
        upload.write_bytes(AUDIO)
        job["import_path"] = str(upload)
        import_audio(self.library, job)
        self.assertEqual(job["stage"], "done")
        self.assertFalse(upload.exists())
        state = self.library.state(self.article, self.revision)
        saved = self.library.audio_file(self.article, self.revision, state, "deep_dive", self.output)
        self.assertIsNotNone(saved)
        self.assertTrue(state["modes"]["deep_dive"]["imported"])
        self.assertFalse(self.library.connected())
        saved.write_bytes(b"broken")
        repair = self.job("repair", modes=["deep_dive"])
        repair_audio(self.library, repair)
        self.assertEqual(repair["stage"], "done")
        self.assertEqual(saved.read_bytes(), AUDIO)


if __name__ == "__main__":
    unittest.main()
