"""Markdown downloads for the Article English reading plan."""


READING_PLAN_TEMPLATE = """\
# 記事で英語 読書計画テンプレート

日付・テーマ・記事タイトル・リンク・記事ID・媒体名を差し替えて使います。例のリンクは見本です。

- [ ] **Day 01｜2026/12/12｜科学**
  - [Example English Article One](https://example.com/article-1)
  - EN01｜Example Publisher
  - 読む範囲：要旨と考察

- [ ] **Day 02｜2026/12/13｜社会**
  - [Example English Article Two](https://example.com/article-2)
  - EN02｜Example Publisher
"""


READING_PLAN_AI_PROMPT = """\
# PROLOAG「記事で英語」の読書計画を作る指示書

以下の「読み込ませるMarkdownを作成」からコピーし、希望期間・テーマ・記事候補を添えてAIに渡してください。出力はUTF-8で「読書計画.md」として保存し、アプリの「接続と保存先」でファイルを指定します。

## 読み込ませるMarkdownを作成

PROLOAGの「記事で英語」で読める読書計画を作ってください。期間とテーマはこの依頼で指定したものを使い、日付順に並べてください。記事候補の指定がある場合は、そのタイトルとURLを使ってください。実在を確認できない記事やURLは掲載せず、必要に応じて質問してください。

1記事ごとに、下記の書式で出力してください。

```markdown
- [ ] **Day 01｜2026/12/12｜科学**
  - [English article title](https://example.com/article)
  - EN01｜Publisher
  - 読む範囲：要旨と考察
```

- 予定日は実在する日付を `YYYY/MM/DD` で書き、同じ日付は1件だけにしてください。
- Day番号、予定日、テーマを1行目に書き、1件につき記事タイトル付きのMarkdownリンクを1つ入れてください。URLは記事の `https://` または `http://` の直接リンクにしてください。
- 記事IDは英字で始め、英数字・アンダースコア・ハイフンで最大32文字にしてください。別の記事には別のIDを付けてください。記事IDの直後は `｜` で区切り、媒体名を添えてください。
- 「読む範囲」は必要な場合だけ1行で指定してください。省略した場合、PROLOAGでは「全文」になります。
- 最終出力には実際の読書計画だけを含め、全体をコードフェンスで囲まないでください。そのまま `.md` として保存できる本文を返してください。
"""
