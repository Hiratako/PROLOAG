export const domains = {
  study: ["学習・計画", "計測、記録、タスク、ロードマップ、学習分析"],
  "knowledge-life": ["知識・生活", "ノート、カード、復習、日記、健康、時計と設定"],
  peripheral: ["録音・メディア", "PCワーカー、認識、成果物、NotebookLM"],
  administration: ["起動・外部連携・復旧", "共通保存、提案、Google共有、出力、検査"],
};

export const kinds = {
  stored: ["保存値", "ファイルなどに記録する値、レコードまたは成果物の有無"],
  session: ["画面・ブラウザー", "操作中に保持する入力、選択、表示。永続設定は保存値で表示"],
  process: ["実行中", "実行中のランチャー、ワーカーまたは処理の段階"],
  derived: ["派生判定", "時刻、現在の実行状況、記録や条件から計算"],
  legacy: ["読込互換", "読み取り側の許容値。書き込み経路は実装根拠に従う"],
  external: ["外部側", "外部サービスの状態・外部で受領する成果"],
};

export const triggers = {
  user: "利用者操作", time: "時刻・経過", worker: "ワーカー", system: "アプリ・ブラウザー",
  external: "外部サービス", recovery: "中断・復旧", blocked: "拒否・競合・失敗",
};

export const operationNotes = {
  "home-summary": "対象日と日次データからホームの数値を描画する。",
  "home-navigation": "ホームや共通ナビゲーションの入口から登録画面を開く。",
  "user-guide": "ガイドを表示し、利用者が探している項目を参照する。",
  "google-guide": "ガイドの選択中の項目に対応する説明を表示する。",
  "integrity-export": "検査結果の表から選んだCSVを生成して取得する。",
  "daily-consultation-readback": "対象日の反映済み日次メモを読み出して表示する。",
};

export const overview = [
  { title: "記録と復習", subtitle: "入力や操作が別の記録・予定に及ぼす変化", relations: [
    ["タイマーの保存候補", "有効なタスクへの記録を確定すると、未着手のタスクを進行中に進める。", "study-timer-commit", "日別タスク", "study-day-task-mutate"],
    ["日別タスク", "繰り越しを確定すると、移動先の日に別IDの未着手タスクを作る。", "study-day-plan-carry", "繰越先のタスク", "study-day-task-mutate"],
    ["ノートとカードの作成", "カードを起点に復習系列を登録できる。既存の有効系列が重複操作を止める。", "note-linked-create", "カードと復習系列", "flashcard-practice-link"],
    ["日記の保存", "運動同期を選んだ場合、同日の同期由来の運動行を追加・更新・除去する。", "diary-edit-sync", "運動ログ", "exercise-write"],
  ]},
  { title: "処理・成果物・外部送信", subtitle: "実行状態と、利用できる成果物の成立を追う", relations: [
    ["PC長時間録音", "確定した断片を回収して録音メモに取り込む。", "long-recording-capture", "断片回収・メモ", "long-recording-import"],
    ["文字起こしジョブ", "結果をメモへ同期する。本文の保存とTXT生成は別の成否を持つ。", "memo-transcription", "本文・TXT", "memo-edit-text"],
    ["記事音声の生成", "確認済みのPC音声を使い、指定先コピーだけ再実行できる。", "article-generate-audio", "コピー修復", "article-copy-repair"],
    ["Sheets・Docsの送信", "どちらかの未完了が残るとGoogle接続解除を抑止する。", "sheets-publish", "Google接続", "google-connection-setup"],
    ["相談提案の採用", "日次メモを反映先に選んで確定すると、対象日の表示から読める。", "proposal-apply", "日次の相談メモ", "daily-consultation-readback"],
  ]},
  { title: "保存・競合・復旧", subtitle: "操作が確定できる条件と復旧の入口", relations: [
    ["編集中の版", "編集時点の版が古くなれば確認や再読込へ進み、保存を見合わせる。", "study-session-edit", "共通保存", "json-commit"],
    ["未完了の保存台帳", "未完了の操作が共通保存を抑止する。共通サイドバーから復旧を実行する。", "json-commit", "保存操作の復旧", "recover-operation"],
  ]},
];
