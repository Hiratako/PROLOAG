# PROLOAG ローカル版の設計書を更新する

全体図と3つの詳細図を、ブラウザーで開ける一つのHTMLにまとめています。HTMLはオフラインで閲覧でき、設計書の上部で図を切り替えられます。箱や線を選ぶと、説明と実装の参照先が表示されます。

## 編集するファイル

| ファイル | 内容 |
| --- | --- |
| [data/overview.json](data/overview.json) | 全体図の画面・処理・保存先、接続、経路、照合日 |
| [data/timer.json](data/timer.json) | 秒給カウンターの保存順序と復旧経路 |
| [data/learning.json](data/learning.json) | 学習データの保存先、参照キー、集計条件 |
| [data/article.json](data/article.json) | 「記事で英語」の音声の状態と遷移条件 |
| [src/template.html](src/template.html) | 出力HTMLの骨組み。スタイルと操作は同じフォルダーのCSS・JSに記載 |

- 説明・参照先だけを直す場合は、対象の箱や線の `detail` と `refs` を変更します。参照先はPROLOAGのリポジトリからの相対パスです。行番号は `app_core/navigation.py:13` のように指定します。
- 箱の `id` は線の `from`・`to` でも使います。詳細図の `mapNode` と `related` は全体図の箱のIDです。画面を追加・改名したら、全体図の `code`・`title`・画面ファイルの参照も更新します。
- 箱を動かす場合は `x`・`y`・`w`・`h` を編集します。接続の `ports` は出発側と到着側の順で、Lは左、Rは右、Tは上、Bは下です。全体図は配置や接続を変えたときに線を引き直します。詳細図では `slots` に箱の辺での位置（0〜1）、`via` に経由する座標、`labelAt` に説明札の中心座標を指定できます。
- 保存シーケンスの手順は `steps` の順に並びます。下段の分岐から関係する手順をたどれるよう、`branches[].stepIds` に該当手順のIDを指定します。手順を増やしたら、必要に応じて図の高さ `H` を調整します。

`src/overview-geometry.json` は全体図の初版で使った線の座標です。箱や接続の配置を維持している間は、その座標を再利用します。

## HTMLを再生成する

このフォルダーで、Node.js 22を使って実行します。パッケージのインストールは不要です。

```powershell
node build.mjs
```

一つ上のフォルダーに `PROLOAG-design-handbook.html` を生成します。`--out` で別の出力先を指定できます。

画面名と画面ファイルのパスをサイドバー定義から確認し、参照ファイルと行番号も照合するには、ローカル版のソースフォルダーを渡します。

```powershell
node build.mjs --repo "C:\path\to\PROLOAG"
```

仕様を更新するときは、`--repo` で照合したうえで、参照先のコードで分岐やデータ項目も確認してください。生成したHTMLを開き、変更した図の配置と前後の線を確認します。
