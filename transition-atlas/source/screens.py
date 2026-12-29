"""Export the public navigation and explicitly declared on-page links."""

import ast
import json
from pathlib import Path
import re
import runpy
import sys


root = Path(sys.argv[1])
nav = runpy.run_path(str(root / "app_core/navigation.py"))


def screen_id(path):
    return "home" if path == "main.py" else Path(path).name.split("_", 1)[0]


def parse(relative_path):
    return ast.parse((root / relative_path).read_text(encoding="utf-8-sig"))


def call_links(relative_path):
    for call in ast.walk(parse(relative_path)):
        if not isinstance(call, ast.Call) or not isinstance(call.func, ast.Attribute):
            continue
        method = call.func.attr
        if method not in {"page_link", "switch_page", "sidebar_page_link"}:
            continue
        if not call.args or not isinstance(call.args[0], ast.Constant) or not isinstance(call.args[0].value, str):
            continue
        target = call.args[0].value
        if not re.fullmatch(r"(?:main\.py|pages/\d{2}_.+\.py)", target):
            continue
        label = next(
            (kw.value.value for kw in call.keywords if kw.arg == "label" and isinstance(kw.value, ast.Constant)),
            "",
        )
        yield target, method, label, f"{relative_path}:{call.lineno}"


screens = [
    {
        "id": "home", "title": "ポータル", "path": "main.py",
        "note": "本日の学習時間と記録を確認し、機能カードから各画面を開きます。",
    },
    {
        "id": "sidebar", "title": "共通サイドバー", "path": "prolog_ui/components.py",
        "note": "グループから画面を開きます。表示する項目はユーザー設定で変更できます。",
    },
    {
        "id": "00", "title": "左右表示", "path": "pages/00_左右表示.py",
        "note": "同じタブで2画面を並べます。初期表示は左がカレンダー、右が秒給カウンターです。",
    },
]
groups = []
screen_titles = {
    "Study Management": "学習管理",
    "Knowledge & Review": "知識と復習",
    "Life & Healthcare": "生活と健康",
    "Hobby & Tools": "趣味とツール",
    "Administration": "管理",
}
for group in nav["_PAGE_GROUPS"]:
    name = group["title"]
    entries = group["items"]
    if name == nav["STUDY_MANAGEMENT_TITLE"]:
        entries = [
            {**entry, "section": section["title"]}
            for section in nav["study_sidebar_sections"](entries)
            for entry in entries
            if any(item["path"] == entry["path"] for item in section["items"])
        ]
    groups.append({"title": screen_titles.get(name, name), "screens": [screen_id(entry["path"]) for entry in entries]})
    screens.extend(
        {
            "id": screen_id(entry["path"]), "title": entry["title"], "path": entry["path"],
            "note": entry.get("description") or "成分の摂取を記録し、分析や設定を開きます。",
            "section": entry.get("section", ""),
        }
        for entry in entries
    )

paths = {screen["path"]: screen["id"] for screen in screens}
assert len(paths) == len(screens)
assert all((root / path).is_file() for path in paths)
assert set(paths) - {"main.py", "prolog_ui/components.py"} == {
    path.relative_to(root).as_posix() for path in (root / "pages").glob("*.py")
}

links = []
delegate = {
    "19": "app_core/roadmap_ui.py",
    "21": "app_core/transcription_ui.py",
    "96": "app_core/google_guide_ui.py",
}
for screen in screens:
    source = screen["id"]
    if source in {"home", "sidebar"}:
        continue
    files = [screen["path"]]
    if source in delegate:
        files.append(delegate[source])
    for relative_path in files:
        for path, method, label, reference in call_links(relative_path):
            assert path in paths, path
            kind = "補助リンク" if method == "sidebar_page_link" else "本文リンク"
            links.append([source, paths[path], kind, label, reference])

guide = "app_core/user_guide_ui.py"
mapping = next(
    node for node in parse(guide).body
    if isinstance(node, ast.Assign)
    and any(isinstance(target, ast.Name) and target.id == "PAGE_LINKS" for target in node.targets)
)
for title, path in ast.literal_eval(mapping.value).items():
    assert path in paths, path
    links.append(["95", paths[path], "ガイド内リンク", f"{title}を開く", f"{guide}:{mapping.lineno}"])

cards = [
    paths[item["path"]]
    for group in nav["portal_feature_groups"]()
    for item in group["items"]
]
print(json.dumps({"screens": screens, "groups": groups, "links": links, "cards": cards}, ensure_ascii=False))
