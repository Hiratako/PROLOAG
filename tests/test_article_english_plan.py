from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from app_core.article_english import ArticleEnglishError, ArticleLibrary, read_plan


def entry(day, planned_for, article_id, title="Synthetic article", link=True):
    article = f"  - [{title}](https://example.com/{article_id})\n" if link else ""
    return (
        f"- [ ] **Day {day:02d}｜{planned_for}｜Science｜★★☆☆**\n"
        f"{article}"
        f"  - {article_id}｜Sample publisher\n"
        "  - 読む範囲：要旨と考察\n"
    )


class ReadingPlanRecoveryTests(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory(prefix="aep")
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.library = ArticleLibrary(self.root, self.root / "pc")
        self.plan = self.root / "mounted-drive" / "plan.md"
        self.plan.parent.mkdir()

    def write(self, content):
        self.plan.write_text(content, encoding="utf-8")

    def test_good_rows_remain_visible_and_warning_points_to_bad_entry(self):
        self.write(entry(1, "2026/12/11", "A01") + entry(2, "2026/12/12", "B02", link=False)
                   + entry(3, "2026/12/13", "C03"))

        plan = self.library.load_plan(self.plan)

        self.assertEqual([article.article_id for article in plan.articles], ["A01", "C03"])
        self.assertEqual(len(plan.warnings), 1)
        self.assertIn("5行目", plan.warnings[0])
        self.assertFalse(plan.using_cached)
        with self.assertRaisesRegex(ArticleEnglishError, "5行目"):
            read_plan(self.plan)

    def test_partial_edits_do_not_replace_last_complete_snapshot(self):
        initial = entry(1, "2026/12/11", "A01") + entry(2, "2026/12/12", "B02")
        self.write(initial)
        original = self.library.load_plan(self.plan)
        self.write(entry(1, "2026/12/15", "A01") + entry(2, "2026/12/12", "B02", link=False))

        self.assertEqual(self.library.load_plan(self.plan).articles[0].planned_for, "2026-12-15")
        self.plan.rename(self.plan.with_suffix(".offline"))
        # A new Streamlit process opens the same PC snapshot.
        cached = ArticleLibrary(self.root, self.root / "pc").load_plan(self.plan)

        self.assertEqual(cached.articles, original.articles)
        self.assertTrue(cached.using_cached)
        self.assertTrue(any("前回の読書計画" in warning for warning in cached.warnings))
        unrelated = self.library.load_plan(self.plan.with_name("different.md"))
        self.assertFalse(unrelated.using_cached)
        self.assertEqual(unrelated.articles, [])

    def test_entirely_invalid_plan_falls_back_then_valid_edit_replaces_snapshot(self):
        self.write(entry(1, "2026/12/11", "A01"))
        self.library.load_plan(self.plan)
        self.plan.write_bytes(b"\xff" * 8)

        cached = self.library.load_plan(self.plan)
        self.assertTrue(cached.using_cached)
        self.assertEqual(cached.articles[0].article_id, "A01")

        self.write(entry(1, "2026/12/12", "B02"))
        self.assertFalse(self.library.load_plan(self.plan).using_cached)
        self.write(entry(1, "invalid-date", "B02"))
        rebound = self.library.load_plan(self.plan)

        self.assertTrue(rebound.using_cached)
        self.assertEqual(rebound.articles[0].article_id, "B02")
        self.assertTrue(any("1行目" in warning for warning in rebound.warnings))

    def test_settings_allow_valid_entries_in_a_partially_edited_plan(self):
        self.write(entry(1, "2026/12/11", "A01") + entry(2, "2026/12/12", "B02", link=False))
        output = self.root / "output"

        self.library.save_settings(str(self.plan), str(output))

        self.assertEqual(self.library.settings(), (str(self.plan), str(output)))
        self.assertEqual([article.article_id for article in self.library.load_plan(self.plan).articles], ["A01"])


if __name__ == "__main__":
    unittest.main()
