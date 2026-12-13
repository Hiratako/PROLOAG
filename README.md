# PROLOAG

**Progress & Reflection OS for Learning, Organization, And Growth**

今日の記録を、次の物語へ。

PROLOAGは、学習計画・計測・ノート・復習と、睡眠・体調・運動などの生活記録をまとめる個人開発アプリです。中期の計画を日々のタスクと学習実績につなぎ、記録を振り返ることを目的にしています。Python / Streamlitを用い、生成AIの支援も活用して開発しています。

[**Web体験版**](https://proloag-demo.streamlit.app/) · [**Windows通常版 v1.0**](https://github.com/Hiratako/PROLOAG/releases/download/v1.0/proloag-v1.0.0-windows-x64.zip) · [**Windows Demo版 v1.0**](https://github.com/Hiratako/PROLOAG/releases/download/v1.0/proloag-demo-consultant-v1.0.0-windows-x64.zip) · [**設計図ポータル**](https://hiratako.github.io/PROLOAG/v1.0/PROLOAG-Portal/index.html)

Web体験版はインストール不要です。架空180日分のデータを使い、計画・記録・ノート・復習・分析などの主要機能をブラウザで試せます。追加・編集・保存は閲覧者専用の一時データへ反映され、共通サンプルや他の閲覧者には影響しません。操作内容は永続保存されないため、実際の記録の保管用ではありません。

Web体験版にはHobby & Toolsを含めず、Google連携による接続・データ送信も行いません。Web公開向けの構成は `codex/web-demo` ブランチで管理しています。

> 独自の[利用条件](LICENSE)でソース公開しています。利用・複製・改変・無料再配布は可能ですが、ソフトウェアまたは利用権への対価を伴う提供は禁止します。

このREADMEと `main` ブランチは、アプリを実行するPC内のJSONへ記録を保存するローカル版の説明・ソースです。Streamlitを使い、ブラウザで操作します。Google連携は任意の手動操作で、基本機能にGoogleアカウントやAIのAPI接続は不要です。

## できること（ローカル版）

| 分野 | 主な機能 |
|---|---|
| 学習の計画と実行 | 今日のタスク、繰越、ガント形式のロードマップ、日別配分、AIが作成した計画JSONの確認・取り込み |
| 学習時間の記録 | 秒給カウンター、Chrome/Edge対応の小窓、一時停止・再開、手動ログ、ざっくり記録（週まとめ・期間から入力）、編集・削除・復元 |
| 知識と復習 | ノート、カード、復習リマインダー、知識都市、学習蓄積ビジュアライザー |
| 生活記録と振り返り | 日記、服薬・カフェイン、睡眠・体調、運動、生活と学習の推移・条件比較 |
| データの利用 | 全記録CSV・ZIP、旧版勉強ログの移行、データ整合性チェック、マイデータ統計演習 |
| Hobby & Tools | 最大3時間の録音・文字起こしメモ、メディア変換（MKV→MP4／MP4→MP3）、MP4／MP3／MKVの文字起こし、画像・PDFの文字読み取り（追加準備が必要） |

v1.0のローカル版は、全31画面とホームを目的別のナビゲーションにまとめています。すべての機能を使わず、必要な記録から始められます。

`0.1.0-preview.3`では、Windowsのマイクで最大3時間録音し、音声を順次保存する[録音・文字起こしメモ](docs/audio-memos.md)を追加しました。一時停止・再開・中断後の復旧、全文編集、TXT保存に対応します。録音ライブラリと認識エンジンは任意の追加導入です。録音・保存だけなら認識エンジンは不要です。

`0.1.0-preview.4` では、通常版とDemo版にMKVからMP4への変換とMKVの直接文字起こし、音声認識の高精度モデルと任意のGPU加速、文字層と画像が混在するPDFの読み取りを追加しました。詳しくは[更新内容](docs/releases/v0.1.0-preview.4.md)をご覧ください。

`0.1.0-preview.5` では、時間が分からない日の内容や、期間内のおおよその学習時間を記録できます。週まとめの下書き、学習タスク、復習の保存処理と、学習時間の集計も改善しました。 [更新内容](docs/releases/v0.1.0-preview.5.md)

`0.1.0-preview.6` では、Windowsで展開先が長いと保存や復旧が止まる問題を修正しました。 [更新内容](docs/releases/v0.1.0-preview.6.md)

## v1.0の主な更新

- [記事で英語](docs/article-english.md)で読書計画のMarkdownを読み込み、英文記事を日付別に開けます。テンプレートとAI向け作成指示書をアプリから取得できます。
- NotebookLMで記事の概要・詳細・議論の英語音声を生成し、PCで再生・保存できます。NotebookLMへの接続は任意です。
- 科目はプロジェクト内、教材は科目内で名前順に表示します。学習記録との紐づけには従来と同じIDを使います。
- ER図・データフロー図・状態遷移図を、同じ画面や操作からたどれる[設計図ポータル](https://hiratako.github.io/PROLOAG/v1.0/PROLOAG-Portal/index.html)にまとめました。

- 秒給カウンターでは今日の累計をプロジェクト別に切り替え、科目別の内訳を表示できます。
- ざっくり記録の時間も、日別・期間別の学習時間に合算します。
- 学習ロードマップの「一括管理」から、登録済みの工程と試験・節目をまとめて非反映または削除できます。日別タスクと勉強ログは保持されます。
- 「今日の記録・計画」で保存した前日の飲酒を、秒給カウンターの当日の初期値として使います。
- 「ただの時計ページ」では、シンプルな時計、昼・夜のロンドン、小さな部屋を選べます。

Windows配布ZIPの機能は、各リリースの更新内容で確認できます。

## 画面例

![学習ロードマップの架空Demo](docs/images/roadmap-demo.png)

架空Demoの画面例です。2026年11月5日を基準にしたサンプル計画で、実際の試験日程・学習成果を示すものではありません。

## 試す方法を選ぶ

| 方法 | 用途 | 公開状況・必要な準備 |
|---|---|---|
| [Web体験版](https://proloag-demo.streamlit.app/) | 架空データで主要機能をブラウザから試す | 公開中。インストール不要。閲覧者専用の一時データを使用 |
| [ソースコード（main）](https://github.com/Hiratako/PROLOAG) | コードを読む・自分のPCでローカル版を動かす | 公開中。実行にはPython 3.11と依存ライブラリの導入が必要 |
| [Windows通常版ZIP v1.0](https://github.com/Hiratako/PROLOAG/releases/download/v1.0/proloag-v1.0.0-windows-x64.zip) | 自分の記録を空の状態から始める | Windows x64。Python 3.11同梱 |
| [Windows Demo版ZIP v1.0](https://github.com/Hiratako/PROLOAG/releases/download/v1.0/proloag-demo-consultant-v1.0.0-windows-x64.zip) | 架空データでローカル版の画面・入力・分析を試す | Windows x64。180日分の架空データとサンプルのロードマップ付き。表示基準日は2026年11月5日 |

Windows x64で、ZIPを新しい書き込み可能なフォルダーにすべて展開し、フォルダー内の `PROLOAG.exe` を起動してください。初回の基本ライブラリ導入にはインターネット接続が必要です。 詳細は[v1.0リリース](https://github.com/Hiratako/PROLOAG/releases/tag/v1.0)を参照してください。

過去の配布ファイルは[preview.6](https://github.com/Hiratako/PROLOAG/releases/tag/v0.1.0-preview.6)、[preview.5](https://github.com/Hiratako/PROLOAG/releases/tag/v0.1.0-preview.5)、[preview.4](https://github.com/Hiratako/PROLOAG/releases/tag/v0.1.0-preview.4)、[preview.3](https://github.com/Hiratako/PROLOAG/releases/tag/v0.1.0-preview.3)、[preview.2](https://github.com/Hiratako/PROLOAG/releases/tag/v0.1.0-preview.2)から取得できます。[既知の制限](docs/known-limitations.md)と同梱の更新内容をご確認ください。インストールせずに試す場合は[Web体験版](https://proloag-demo.streamlit.app/)をご利用ください。Web体験版には録音を含めません。このmainブランチから得るソースには、Pythonランタイム・導入済みライブラリ・個人記録を含めません。

公開用の成分初期例は、Web体験版と同じ「カフェイン」「アセトアミノフェン」です。Windows配布版もこの初期例を使用し、ZIPには独自の利用条件を同梱しています。Demo版の成分記録は独立して生成した架空サンプルです。成分・量・モデルは表示機能の例で、実際の服用や推奨を示しません。既存利用者が保存した独自成分や過去の記録を削除する変更ではありません。

## ソースから起動する

このmainブランチのローカル版の検証基準は **Windows x64 / Python 3.11** です。ローカル版のほかのOSでの動作は今回の検証範囲に含めていません。

ソースを新しい書き込み可能なフォルダへ配置し、そのフォルダでPowerShellを開いて実行します。

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-release.lock.txt
.\.venv\Scripts\python.exe scripts/init_local_data.py
.\.venv\Scripts\python.exe -m streamlit run main.py --server.address localhost --server.port 8502
```

`init_local_data.py`は空の初期JSONと必要なフォルダを用意し、既存ファイルを上書きしません。準備が終わったら、ブラウザで `http://localhost:8502/` を開きます。終了は起動したコンソールで Ctrl+C を押します。同じポートで別のアプリが起動している場合は、対象を確認してから、未使用のポートを手動指定して使い分けてください。

Windowsでは`run_app.bat`からも起動できます。READMEの初期セットアップ後、この公開用ランチャーはPython 3.11の専用`.venv`を使います。依存は初期セットアップで固定定義から導入します。

`requirements-release.lock.txt`はWindows/Python 3.11で確認した基本依存の固定定義です。ソース用の`requirements.txt`と、任意機能用の依存定義も分けています。

初回は「マスタ管理」で分類、「ユーザー設定」で入力初期値を確認し、「今日の記録・計画」や「秒給カウンター」から記録できます。詳しい操作はアプリ内の「使い方ガイド」にあります。

## 追加準備が必要な機能

- [メディア変換](docs/media-conversion.md)：FFmpeg/FFprobe。
- [録音・文字起こしメモ](docs/audio-memos.md)：Windows PC録音用の専用ライブラリ。認識には次項の追加準備も必要。
- [文字起こし](docs/transcription.md)：FFmpeg/FFprobe、専用エンジン、初回モデル取得。
- [画像・PDFの文字読み取り](docs/ocr.md)：専用エンジン・モデル等。
- [Google Sheets共有](docs/google-sheets-setup.md)・[Google Docs相談レポート](docs/google-docs-reports.md)：任意依存と、自分のGoogle設定・認証。

これらを準備しなくても、基本の学習・生活記録を利用できます。認証情報・モデル・教材や音声の原本は公開ソースに含めません。

## 構成と設計の見どころ

- ページ、機能サービス、共通UI部品を分け、保存や集計を共用しています。
- JSONの版確認・排他・一時ファイルからの置換を使い、複数ファイルの操作にはジャーナルと復旧処理を用意しています。
- タイマーの秒表示と入力を部分更新で分け、入力のたびに周囲の集計を実行しない構成を使っています。
- ロードマップは期間・数量進捗・記録時間を分け、AIからの取り込みもプレビュー確認後に保存します。
- 時間のかかる変換・認識はバックグラウンド処理へ分け、進捗・中止・結果の確認を用意しています。
- PC録音は別プロセスで分割保存し、ブラウザのページ移動と分離しています。上限停止・中断後の復旧・検証済み認識区間の再利用を用意しています。

実装の全体像は[アーキテクチャ](docs/architecture.md)、実装の振る舞いは[現行仕様](docs/current-specification.md)、図集の見方は[設計図集の案内](docs/design/v1.0/README.md)にまとめています。開発の手順は[開発ガイド](docs/development.md)をご覧ください。

## テストと配布

自動テストは`unittest`を使っています。保存・競合・入力保持・集計・取り込み・配布物の除外などを、架空データと一時ディレクトリで確認します。[テスト手順と範囲](docs/testing.md)を参照してください。

録音機能追加時の確認結果と未検証の範囲は[preview.3の検証記録](docs/verification-audio-memos.md)にあります。

```powershell
.\.venv\Scripts\python.exe scripts/run_tests.py --suite core
```

FFmpegやOCR専用依存が必要な検証は別のintegration群です。使用済みの実記録があるフォルダをテスト対象にせず、テストガイドに従って実行してください。

Windows通常版ZIPとWindows Demo版ZIPは同じアプリコードを使い、初期データとDemo設定を分けます。ビルド・Demo生成・検査の手順は[配布物の作成](docs/building.md)にあります。Web体験版は、公開向けに機能範囲と一時保存の仕組みを調整した別ブランチです。過去の配布検証結果を、今後の変更すべての動作保証とは扱いません。

[初期公開用ソースの検証記録](https://github.com/Hiratako/PROLOAG/blob/66511380cf03a0c9b35b7fd7e5ca9baafebf565f/docs/verification.md)と[SOURCE_MANIFEST.json](https://github.com/Hiratako/PROLOAG/blob/66511380cf03a0c9b35b7fd7e5ca9baafebf565f/SOURCE_MANIFEST.json)は、2026年11月6日の準備時点の情報です。現行の本体利用条件は[LICENSE](LICENSE)です。当時の検証記録と、その後の文書・利用条件の更新を区別して参照してください。

## 記録の保管と既知の制限

記録はプロジェクト内の`study_logs/`、`rough_study_logs/`、`daily_plans/`、`notes_data/`、`settings/`等へ保存します。録音・認識結果・編集メモは`transcription_data/`に保存します。使用後のフォルダには個人情報が残るため、Gitへ登録・再配布するのは公開用ソースと未使用の配布物だけにしてください。CSV・ZIP出力は一覧・分析用で、アプリ全体の完全復元機能ではありません。

この版には入力・表示・編集導線の既知の制限があります。[既知の制限](docs/known-limitations.md)を確認してください。分析は記録上の傾向を示し、因果関係・理解度・健康状態を確定するものではありません。

## 利用ガイド

- [学習ロードマップ](docs/study-roadmap.md)
- [AI計画の取り込み](docs/roadmap-ai-import.md)・[GPT/Geminiへ渡す指示書](docs/ai-roadmap-import-prompt.md)
- [旧版勉強ログの移行](docs/legacy-study-import.md)
- [相談提案の取り込み](docs/consultation-proposals.md)

## 利用条件

PROLOAG本体には独自の[PROLOAG 利用条件（販売・有料提供禁止）第1版](LICENSE)（`LicenseRef-PROLOAG-No-Sale-1.0`）が適用されます。利用・複製・改変・無料再配布を許可します。本体・改変版・コードの販売、有料Web提供、有料製品への組み込み、バンドル、有料会員限定配布など、ソフトウェアまたは利用権への対価を伴う提供は禁止します。内部業務での利用と、ソフトを含まない独立成果物の販売は許可します。無料再配布の際も著作権表示と利用条件を保持してください。詳しい範囲と条件はLICENSE本文を確認してください。第三者ソフトにはそれぞれの利用条件が適用されます。
