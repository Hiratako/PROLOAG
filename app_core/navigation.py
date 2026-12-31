"""Navigation metadata and display-only sidebar preferences.

Hidden pages remain available through direct links and the portal. The settings
page cannot be hidden, so every preference can always be reversed from the UI.
"""
from __future__ import annotations

from typing import Any


SETTINGS_PAGE_PATH = "pages/98_ユーザー設定.py"
STUDY_MANAGEMENT_TITLE = "Study Management"

_PAGE_GROUPS = [
    {
        "title": STUDY_MANAGEMENT_TITLE,
        "items": [
            {
                "title": "今日の記録・計画",
                "path": "pages/09_今日の学習プラン.py",
                "sidebar_section": "routine",
                "description": "今日の学習計画、主要な生活記録、タスク、復習対象をまとめて確認・入力します。",
            },
            {
                "title": "学習ロードマップ",
                "path": "pages/19_学習ロードマップ.py",
                "sidebar_section": "planning",
                "description": "学習工程をガントで見渡し、日程・進捗・日別タスク・実績をつなぎます。",
            },
            {
                "title": "カレンダー",
                "path": "pages/27_学士編入カレンダー.py",
                "sidebar_section": "routine",
                "description": "医学部学士編入に向けた勉強や出願の予定を、月間カレンダーに書き込めます。",
            },
            {
                "title": "カレンダー②",
                "path": "pages/30_カレンダー②.py",
                "sidebar_section": "planning",
                "description": "Googleスプレッドシートの学習ガントチャートを確認します。",
            },
            {
                "title": "記事で英語",
                "path": "pages/25_記事で英語.py",
                "sidebar_section": "practice",
                "description": "今日の英文記事を読み、英語の概要・詳細・議論を聴きます。",
            },
            {
                "title": "秒給カウンター",
                "path": "pages/01_時は金なり｜秒給カウンター.py",
                "sidebar_section": "routine",
                "description": "勉強セッション中の時間、換算金額、分類、コンディションを記録します。",
            },
            {
                "title": "ただの時計ページ",
                "path": "pages/24_時計.py",
                "sidebar_section": "tools",
                "description": "シンプル、ロンドンの時計塔、窓辺の小さな部屋。好みの風景に現在時刻を表示します。",
            },
            {
                "title": "勉強ログ",
                "path": "pages/02_勉強ログ.py",
                "sidebar_section": "routine",
                "description": "過去の学習セッション、日別集計、関連ノート、分類フィルターを確認します。",
            },
            {
                "title": "可視化ダッシュボード",
                "path": "pages/03_可視化_ダッシュボード.py",
                "sidebar_section": "analysis",
                "description": "学習時間、金額、曜日・時間帯、勉強内容の傾向をグラフで確認します。",
            },
            {
                "title": "学習パフォーマンス・条件分析",
                "path": "pages/17_学習パフォーマンス・条件分析.py",
                "sidebar_section": "analysis",
                "description": "成果が高く翌日も崩れにくかった条件を、睡眠・計画・カフェイン・運動から横断的に検証します。",
            },
            {
                "title": "マイデータ統計演習",
                "path": "pages/05_高度AI分析.py",
                "sidebar_section": "practice",
                "description": "自分の学習・生活ログを固定した問題データに変換し、統計学の計算と結果の読み方を練習します。",
            },
            {
                "title": "学習蓄積ビジュアライザー",
                "path": "pages/11_学習蓄積ビジュアライザー.py",
                "sidebar_section": "analysis",
                "description": "日々の学習時間、ノート、カード、復習予定の蓄積を視覚的に確認します。",
            },
            {
                "title": "マスタ管理",
                "path": "pages/10_マスタ管理.py",
                "sidebar_section": "tools",
                "description": "プロジェクト、科目、教材、単元、タグを管理し、分類精度を高めます。",
            },
        ],
    },
    {
        "title": "Knowledge & Review",
        "items": [
            {
                "title": "ノート・知識ベース",
                "path": "pages/04_ノート・知識ベース.py",
                "description": "学習メモ、関連セッション、カード、復習予定を知識ベースとして整理します。",
            },
            {
                "title": "知識都市ビュー",
                "path": "pages/15_知識都市ビュー.py",
                "description": "科目を街区、単元を建物として、学習時間・ノート・カード・復習予定の蓄積をカラフルに俯瞰します。",
            },
            {
                "title": "記憶フラッシュ",
                "path": "pages/07_記憶フラッシュ.py",
                "description": "重要事項をカード化し、要復習項目を中心に確認します。",
            },
            {
                "title": "復習リマインダー",
                "path": "pages/08_忘却曲線リマインダー.py",
                "description": "ノートやキーワードを復習予定として管理します。",
            },
        ],
    },
    {
        "title": "Life & Healthcare",
        "items": [
            {
                "title": "日記・ライフログ",
                "path": "pages/06_日記.py",
                "description": "日々の出来事、気分、天気、成分摂取、自己投資費用を記録します。",
            },
            {"title": "服薬ログ", "path": "pages/18_カフェイン記録.py"},
            {
                "title": "睡眠・体調ログ",
                "path": "pages/12_睡眠・体調ログ.py",
                "description": "睡眠、疲労、ストレス、集中しやすさを記録し、学習との関係を振り返ります。",
            },
            {
                "title": "運動ログ",
                "path": "pages/13_運動ログ.py",
                "description": "ランニングや運動の記録を残し、体調や学習状況との関係を振り返ります。",
            },
            {
                "title": "生活・健康ダッシュボード",
                "path": "pages/14_生活・健康ダッシュボード.py",
                "description": "睡眠、体調、運動、勉強ログ、学習プランを日付軸で統合して確認します。",
            },
            {
                "title": "成分リズム・コンディション分析",
                "path": "pages/16_カフェイン・運動分析.py",
                "description": "成分別の推定残存量を比較し、カフェインと勉強・睡眠・集中・運動の傾向を確認します。",
            },
        ],
    },
    {
        "title": "Hobby & Tools",
        "items": [
            {
                "title": "メディア変換",
                "path": "pages/20_メディア変換.py",
                "description": "MKVをMP4へ変換し、MP4からMP3音声を取り出します。大容量動画はPC内のパスで指定できます。",
            },
            {
                "title": "音声・動画の文字起こし",
                "path": "pages/21_音声・動画の文字起こし.py",
                "description": "日本語・英語のMKV／MP4／MP3を文字起こしし、聞き直し・修正・字幕出力します。",
            },
            {
                "title": "録音・文字起こしメモ",
                "path": "pages/23_録音・文字起こしメモ.py",
                "description": "最大3時間のマイク録音を順次保存し、文字起こし・全文編集・TXT保存を行います。",
            },
            {
                "title": "画像・PDFの文字読み取り",
                "path": "pages/22_画像・PDFの文字読み取り.py",
                "description": "日英の教材画像やPDFを読み取り、原本を見ながら修正・保存・出力します。",
            },
            {
                "title": "PDF節インク変換",
                "path": "pages/26_PDF節インク変換.py",
                "description": "教材PDFの影や裏写りを抑え、印刷用の白黒PDFを作成します。",
            },
            {
                "title": "Audio Manager",
                "path": "pages/28_Audio_Manager.py",
                "description": "音楽ファイルの一覧・変換・一括整理・データディスク用の分割を行います。",
            },
        ],
    },
    {
        "title": "Administration",
        "items": [
            {
                "title": "使い方ガイド",
                "path": "pages/95_使い方ガイド.py",
                "description": "初期設定から毎日の記録、修正、振り返りまで、PROLOAGの基本的な使い方を確認します。",
            },
            {
                "title": "Google連携ガイド",
                "path": "pages/96_Google連携ガイド.py",
                "description": "Google連携の初期設定から、学習実績の共有・相談レポート・提案の取り込みまでの使い方を確認します。",
            },
            {
                "title": "データエクスポート",
                "path": "pages/97_データエクスポート.py",
                "description": "全記録を属性を保った種類別CSVとして、個別または一括ZIPで取り出します。",
            },
            {
                "title": "旧版ログ移行",
                "path": "pages/94_旧版ログ移行.py",
                "description": "旧式カウンターのCSVを診断し、重複・分類を確認してから勉強ログへ取り込みます。",
            },
            {
                "title": "ユーザー設定",
                "path": SETTINGS_PAGE_PATH,
                "description": "タイマー、日記、睡眠・体調、運動ログの初期値と、成分ごとの残存推定・表示設定を管理します。",
            },
            {
                "title": "データ整合性チェック",
                "path": "pages/99_データ整合性チェック.py",
                "description": "JSONデータのID重複、欠損、参照切れ、不正値を確認します。",
            },
        ],
    },
]


NAV_GROUPS = [
    {
        "title": group["title"],
        "items": [{"title": page["title"], "path": page["path"]} for page in group["items"]],
    }
    for group in _PAGE_GROUPS
]


def portal_feature_groups() -> list[dict[str, Any]]:
    """Show only pages with portal descriptions, in their navigation order."""
    groups = []
    for group in _PAGE_GROUPS:
        items = [
            {key: page[key] for key in ("title", "path", "description")}
            for page in group["items"]
            if "description" in page
        ]
        if items:
            groups.append({"title": group["title"], "items": items})
    return groups


_STUDY_SIDEBAR_SECTIONS = (
    ("routine", "いつものルーティン", True),
    ("planning", "予定・長期計画", True),
    ("analysis", "振り返り・分析", True),
    ("practice", "教材・演習", True),
    ("tools", "補助ツール", False),
)
_STUDY_SIDEBAR_BY_PATH = {
    page["path"]: page["sidebar_section"]
    for group in _PAGE_GROUPS
    if group["title"] == STUDY_MANAGEMENT_TITLE
    for page in group["items"]
    if "sidebar_section" in page
}


def study_sidebar_sections(items: list[dict[str, str]]) -> list[dict[str, Any]]:
    """Group the Study Management links already filtered for this sidebar."""
    sections = []
    for key, title, collapsible in _STUDY_SIDEBAR_SECTIONS:
        links = [item for item in items if _STUDY_SIDEBAR_BY_PATH.get(item["path"], "tools") == key]
        if not links:
            continue
        sections.append({"key": key, "title": title, "collapsible": collapsible, "items": links})
    return sections


def hidden_sidebar_pages(settings: Any) -> set[str]:
    """Read valid opt-out page paths without changing the settings object."""
    if not isinstance(settings, dict):
        return set()
    display = settings.get("display")
    if not isinstance(display, dict):
        return set()
    values = display.get("hidden_sidebar_pages")
    if not isinstance(values, list):
        return set()
    known = {item["path"] for group in NAV_GROUPS for item in group["items"]}
    return {
        value for value in values
        if isinstance(value, str) and value in known and value != SETTINGS_PAGE_PATH
    }


def visible_nav_groups(settings: Any) -> list[dict[str, Any]]:
    """Return independent ordered groups, omitting groups with no visible links."""
    hidden = hidden_sidebar_pages(settings)
    groups = []
    for group in NAV_GROUPS:
        items = [dict(item) for item in group["items"] if item["path"] not in hidden]
        if items:
            groups.append({"title": group["title"], "items": items})
    return groups
