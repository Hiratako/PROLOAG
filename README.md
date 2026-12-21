# PROLOAG

**Progress & Reflection OS for Learning, Organization, And Growth**

今日の記録を、次の物語へ。

PROLOAGは、学習計画、学習時間の計測、ノートと復習、睡眠・体調などの生活記録をまとめる個人開発アプリです。長期の計画を日々のタスクや実績につなげ、学習と生活の記録を振り返れます。Windows版 v1.1には、ホームと全35画面が含まれます。

[**Web体験版**](https://proloag-demo.streamlit.app/) · [**Windows通常版 v1.1**](https://github.com/Hiratako/PROLOAG/releases/download/v1.1/proloag-v1.1.0-windows-x64.zip) · [**Windows Demo版 v1.1**](https://github.com/Hiratako/PROLOAG/releases/download/v1.1/proloag-demo-consultant-v1.1.0-windows-x64.zip) · [**設計図ポータル**](https://hiratako.github.io/PROLOAG/v1.0/PROLOAG-Portal/index.html)

ご利用前に [適正利用と免責](#適正利用と免責) をご確認ください。

## 画面例

ホームと秒給カウンターは、Windows Demo版 v1.0を架空データで起動した画面です。ホームの表示基準日は2026年11月5日です。

### ホーム

![ホームの学習・生活サマリーと機能ガイド](docs/images/home-demo-v1.0.png)

### 秒給カウンター

![秒給カウンターの計測時間、今日の累計、操作ボタン](docs/images/timer-demo-v1.0.png)

### 学習ロードマップ

![学習ロードマップで工程と進捗を確認する画面](docs/images/roadmap-demo.png)

学習ロードマップは、初期公開時の架空データを使った画面例です。

## 主な機能

| 分野 | Windows版でできること |
|---|---|
| 学習計画 | ロードマップで長期計画を管理し、日別タスクに配分。AIで作成した計画JSONを確認して取り込み |
| 学習時間 | 秒給カウンターで計測し、プロジェクト別・科目別に集計。時間が分からない日のざっくり記録も管理 |
| 知識と復習 | ノート、カード、復習リマインダーを使い、知識都市や学習蓄積ビジュアライザーで振り返る |
| 生活記録と分析 | 日記、睡眠・体調・運動などを記録し、日々の学習と合わせて傾向を見る |
| カレンダー・左右表示 | 月・週・日ごとの予定を管理し、カレンダーなどを別ページと左右に並べて使う |
| 記事で英語 | 読書計画のMarkdownを取り込み、日ごとの記事を読む。任意のNotebookLM連携で英語音声を生成・保存 |
| 記録の活用 | 学習・生活記録をCSV・ZIPへ出力。記録の整合性確認、旧版勉強ログの移行、統計演習にも対応 |

[v1.1の更新内容](docs/releases/v1.1.md) · [リリース一覧](https://github.com/Hiratako/PROLOAG/releases)

## 試す方法を選ぶ

| 方法 | 内容と記録の保存先 |
|---|---|
| [Web体験版](https://proloag-demo.streamlit.app/) | ブラウザーで主要機能を試せます。インストール不要で、編集は閲覧者専用の一時データに反映されます。 |
| [Windows通常版 v1.1](https://github.com/Hiratako/PROLOAG/releases/download/v1.1/proloag-v1.1.0-windows-x64.zip) | 個人記録が空の状態で、自分の学習・生活記録を始められます。記録は展開先のPC内に保存します。 |
| [Windows Demo版 v1.1](https://github.com/Hiratako/PROLOAG/releases/download/v1.1/proloag-demo-consultant-v1.1.0-windows-x64.zip) | 通常版と同じアプリを180日分の架空データとサンプルのロードマップで試せます。表示基準日は2026年11月5日です。編集内容はDemo版の展開先に保存します。 |

Web体験版の変更はそのセッション内で保持されます。録音・メディア変換などのHobby & Toolsと、Googleへの接続・送信はWindows版で利用できます。Web体験版の構成は `codex/web-demo` ブランチで管理しています。

Windowsの両版はWindows x64向けで、Python 3.11を同梱しています。ZIPを新しい書き込み可能なフォルダーへすべて展開して、`PROLOAG.exe` を開いてください。初回の基本ライブラリ導入にはインターネット接続が必要です。起動手順は同梱の `README_FIRST.md` を参照してください。

[v1.1リリース](https://github.com/Hiratako/PROLOAG/releases/tag/v1.1) · [配布ZIPのSHA-256](https://github.com/Hiratako/PROLOAG/releases/download/v1.1/SHA256SUMS-proloag-v1.1.0.txt)

## 追加準備が必要な機能

基本の学習・生活記録は、Windows版の初回セットアップで使えます。次の機能は、使うものだけ準備してください。

- 録音・メディア処理は、Windowsの録音ライブラリ、FFmpeg、認識エンジンなどを機能に応じて導入します。[録音メモ](docs/audio-memos.md) · [メディア変換](docs/media-conversion.md) · [文字起こし](docs/transcription.md) · [OCR](docs/ocr.md)
- Audio ManagerはFFmpegとFFprobe、PDF節インク変換は既存のPDF Ink Saver本体と専用Python環境が必要です。各ページの案内に沿って準備してください。
- Googleへの共有は、自分のGoogle設定と認証を使って手動で行います。[Google Sheets共有](docs/google-sheets-setup.md) · [Google Docs相談レポート](docs/google-docs-reports.md)
- 「記事で英語」の音声生成は、任意で非公式のNotebookLMクライアントを使います。[記事で英語の利用ガイド](docs/article-english.md)

## 記録の保管と既知の制限

Windows版の記録は、展開先の `app/` 内の `study_logs/`、`daily_plans/`、`notes_data/`、`settings/` などに保存します。公開・再配布には公開用ソースや未使用の配布ZIPを使ってください。更新やデータ移行は、配布物に同梱の `UPDATE_GUIDE.md` を参照してください。

CSV・ZIPによるデータ出力は記録の閲覧・分析用です。入力・編集・動作環境に関する制限も確認できます。[既知の制限](docs/known-limitations.md)

## 設計・開発

PROLOAGはPython 3.11とStreamlitで実装し、画面、機能サービス、共通UIを分けています。記録はPC内のJSONに保存します。更新時は版確認・排他・一時ファイルからの置換を使い、複数ファイルの操作はジャーナルで途中状態を復旧できます。録音や認識など時間のかかる処理はバックグラウンドで実行します。開発には生成AIの支援も活用しています。

設計図ポータルでは、ホームと全31画面を操作やデータから探し、ER図・データフロー図・状態遷移図を相互に参照できます。[設計図ポータル](https://hiratako.github.io/PROLOAG/v1.0/PROLOAG-Portal/index.html) · [設計図集の案内](docs/design/v1.0/README.md) · [アーキテクチャ](docs/architecture.md) · [現行仕様](docs/current-specification.md)

### ソースから起動する

開発・検証の基準はWindows x64とPython 3.11です。ソースを新しい書き込み可能なフォルダーへ配置し、そのフォルダーでPowerShellを開きます。

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-release.lock.txt
.\.venv\Scripts\python.exe scripts/init_local_data.py
.\.venv\Scripts\python.exe -m streamlit run main.py --server.address localhost --server.port 8502
```

`init_local_data.py` は、まだ存在しない空の初期JSONと必要なフォルダーを作ります。起動後に `http://localhost:8502/` を開きます。Windowsでは初期セットアップ後に `run_app.bat` からも起動できます。[開発ガイド](docs/development.md) · [配布物の作成](docs/building.md)

### テストと配布

保存・復元、競合、参照の整合性、計画の取り込みなどを、架空データと一時フォルダーを使って `unittest` とStreamlit `AppTest` で検証します。

v1.0の基本テストでは1,674件を実行し、失敗・エラーは0件、スキップは4件でした。Windowsの通常版とDemo版は、ホームと全31画面の表示、初期データの整合性、同梱Pythonでの起動を確認しています。配布物の検証範囲はZIPに同梱した `RELEASE_MANIFEST.json` に記録しています。[テスト手順と範囲](docs/testing.md) · [v1.0リリース](https://github.com/Hiratako/PROLOAG/releases/tag/v1.0)

## 利用ガイド

- [学習ロードマップ](docs/study-roadmap.md) · [AI計画の取り込み](docs/roadmap-ai-import.md) · [AIに渡す指示書](docs/ai-roadmap-import-prompt.md)
- [旧版勉強ログの移行](docs/legacy-study-import.md) · [相談提案の取り込み](docs/consultation-proposals.md)

## 利用条件

このソースには独自の[PROLOAG 利用条件（販売・有料提供禁止）第2版](LICENSE)（`LicenseRef-PROLOAG-No-Sale-2.0`）が適用されます。利用・複製・改変・無料再配布を許可します。本体・改変版・コードの販売、有料Web提供、有料製品への組み込み、バンドル、有料会員限定配布など、ソフトウェアまたは利用権への対価を伴う提供は禁止します。内部業務での利用と、ソフトを含まない独立成果物の販売は許可します。無料再配布の際も著作権表示と利用条件を保持してください。詳しい範囲と条件はLICENSE本文を確認してください。第三者ソフトにはそれぞれの利用条件が適用されます。

### 適正利用と免責

- **録音・文字起こし・OCR・メディア変換**では、必要な権限を確認し、法令や許諾が認める範囲で素材を扱ってください。認識結果や変換後のファイルは、利用前に原本と照合してください。
- **健康・服薬の記録と分析**は振り返りに使い、診断・治療や服薬の開始・中止・変更に関する専門家の判断の代わりに使わないでください。
- **Google連携・ファイルの共有**では、送信内容と相手先、公開範囲を確認してください。日記・健康記録・機密情報を含む出力や使用済みフォルダーの取り扱いに注意してください。
- **YouTube等からの取得機能を備える版・構成**では、コンテンツを取得・利用する権限と、取得方法に対するサービス側の許可を確認してください。規約や許諾条件が求める事前許可を取得し、アクセス制限やコピー保護を権限なく回避する取得、許諾範囲を超える転載・再配布は行わないでください。

法令・本利用条件・外部サービスの規約に違反する利用者自身の行為のみに起因する当該利用者の損害について、提供者は責任を負いません。提供者側の故意・重大な過失による責任や法令上免除・制限できない責任には、この免責を適用しません。

配布ZIPを使う場合は、同梱の LICENSE をご確認ください。アプリの **使い方ガイド → はじめに → 適正利用と免責** からも確認できます。

[YouTube利用規約（日本向け）](https://www.youtube.com/static?gl=JP&template=terms)
