export default [
  {
    "id": "note-edit",
    "domain": "knowledge-life",
    "title": "ノート本文の編集・外部変更",
    "summary": "本文の入力にはノート文書の版が付き、外部削除が起きても未保存の入力を別のノートへ誤保存しない。",
    "owner": "Streamlit session_state.note_editor_snapshots / note_editor_drafts、notes_data/notebooks.json",
    "screens": [
      "04"
    ],
    "ops": [
      "note-edit-export",
      "json-commit"
    ],
    "er": [
      "note-file",
      "note",
      "form-baseline",
      "operation"
    ],
    "refs": [
      "pages/04_ノート・知識ベース.py:296",
      "pages/04_ノート・知識ベース.py:317",
      "pages/04_ノート・知識ベース.py:522",
      "app_core/note_editor.py:75",
      "app_core/note_editor.py:114"
    ],
    "states": [
      ["open","閲覧中","session","対象のノートIDと表示中の内容が決まっている。"],
      ["editing","編集基準と入力を保持","session","文書版・ページ位置を snapshot に保持し、ノート別に入力を保全。"],
      ["stale","保存版が変化","session","同じページはあるが編集開始後に文書版が変わり、現在の入力の保存が拒否される。"],
      ["missing","編集中のノートが無い","session","外部削除を検知。保存済みコピーと未保存入力を残した退避画面。"],
      ["saved","内容を保存済み","stored","ノート本文と更新時刻が保存され、フォーム基準が新しい snapshot へ進む。"]
    ],
    "transitions": [
      ["open","editing","編集対象を表示","対象 note_id が一意かつ存在","版・位置・元内容を捕捉","user","app_core/note_editor.py:75","note-edit-export"],
      ["editing","editing","別ノートへ切り替える","対象ノートがまだ存在","前の入力を当該IDの draft に退避し対象を開く","user","pages/04_ノート・知識ベース.py:302"],
      ["editing","stale","保存版変化を検知","snapshot.revision と最新の版が異なる","最新を参照できる。旧版に基づく保存を通さない","system","pages/04_ノート・知識ベース.py:526"],
      ["editing","missing","ノート消失を検知","既存 snapshot があるが同じ note_id が現存しない","保持した入力の表示に切替","system","pages/04_ノート・知識ベース.py:317"],
      ["stale","missing","消失を検知","外部操作で対象が削除された","未保存の入力を保持","system","pages/04_ノート・知識ベース.py:317"],
      ["stale","editing","変更を破棄して再読込","明示的な再読込ボタン","対象の新しい版で編集基準を作り直す","user","pages/04_ノート・知識ベース.py:531"],
      ["missing","missing","退避JSONを保存","退避ボタンを選ぶ","旧ノートと draft の JSON を出力。正本には書き込まない","user","pages/04_ノート・知識ベース.py:332","note-edit-export"],
      ["missing","open","入力を破棄して移動","明示的な破棄ボタン","入力と古い snapshot を外す","user","pages/04_ノート・知識ベース.py:334"],
      ["editing","saved","保存","期待版が現在と一致し編集可能項目だけ","note_edit 操作で本文・タグ・分類を差し替え","user","app_core/note_editor.py:114","json-commit"],
      ["editing","editing","Markdownを出力","Markdown出力をクリック","本文からファイル内容を生成。ノートは同じ状態","user","pages/04_ノート・知識ベース.py:569","note-edit-export"],
      ["saved","editing","保存内容から続行","保存した snapshot が返った","新しい版と保存内容から編集を継続","system","pages/04_ノート・知識ベース.py:555"]
    ]
  },
  {
    "id": "note-trash",
    "domain": "knowledge-life",
    "title": "ノートのごみ箱・復元",
    "summary": "削除と復元はともに事前案と確認を通り、リンクの現況を照合してから多文書に反映する。",
    "owner": "notes_data/notebooks.json、backups/note_trash.json.restored_at、session_state.note_delete_plan / note_restore_plan",
    "screens": [
      "04"
    ],
    "ops": [
      "note-trash-plan",
      "note-trash-restore",
      "json-commit"
    ],
    "er": [
      "note",
      "section",
      "note-trash",
      "note-trash-reference",
      "operation"
    ],
    "refs": [
      "pages/04_ノート・知識ベース.py:353",
      "pages/04_ノート・知識ベース.py:560",
      "pages/04_ノート・知識ベース.py:741",
      "app_core/note_editor.py:250",
      "app_core/note_editor.py:324",
      "app_core/note_editor.py:374"
    ],
    "states": [
      ["live","現存するページ","stored","元のノート階層に本文が存在する。"],
      ["delete-preview","削除案を表示","session","対象・関連解除・影響範囲を列挙し、文書の版を保存。"],
      ["delete-approved","削除の確認済み","session","チェック済みで確定ボタンを押せる。まだ未書込み。"],
      ["trash","ごみ箱に保管","stored","trash_id、本文、元位置、参照を保持。正本から対象を除去。"],
      ["restore-preview","復元案を表示","session","戻せる参照と戻さない参照を区別した候補を保持。"],
      ["restore-approved","復元の確認済み","session","チェック済み。現在の文書の版で確定を待つ。"],
      ["restored","復元済み","stored","ページが戻り、ごみ箱項目に restored_at を記録。"]
    ],
    "transitions": [
      ["live","delete-preview","削除を選ぶ","最終ページ・重複IDでなく読込が成功","対象文書・参照と削除案を提示","user","app_core/note_editor.py:250","note-trash-plan"],
      ["live","live","削除を拒否","セクション最後のページ／ノートID衝突","現存状態を保持。必要な条件を通知","blocked","app_core/note_editor.py:253","note-trash-plan"],
      ["delete-preview","delete-approved","変更内容を確認","確認チェックを入れた","確定が有効","user","pages/04_ノート・知識ベース.py:367"],
      ["delete-approved","delete-preview","確認を外す","未確定","案は保持し確定を無効化","user","pages/04_ノート・知識ベース.py:367"],
      ["delete-preview","live","キャンセル","案が未確定","削除案だけを破棄","user","pages/04_ノート・知識ベース.py:389"],
      ["delete-approved","trash","ごみ箱へ移動を確定","版・対象文書集合が案と一致","正本の参照解除とごみ箱記録を同操作に保存","user","app_core/note_editor.py:374","note-trash-plan"],
      ["delete-approved","delete-approved","確定が失敗","版が変化または書込エラー","確定せず案と元記録を保持","blocked","pages/04_ノート・知識ベース.py:371","note-trash-plan"],
      ["trash","restore-preview","復元内容を確認","未復元、同じIDが現存せず元の親が一意","安全に戻せる参照のみを候補とし、不一致は警告","user","app_core/note_editor.py:324","note-trash-restore"],
      ["trash","trash","復元先を特定できない","同じIDが生存、元の階層欠落、既復元等","正本に再追加しない","blocked","app_core/note_editor.py:327","note-trash-restore"],
      ["restore-preview","restore-approved","変更内容を確認","確認チェックを入れた","確定が有効","user","pages/04_ノート・知識ベース.py:367"],
      ["restore-approved","restore-preview","確認を外す","未確定","案を保持し確定を無効化","user","pages/04_ノート・知識ベース.py:367"],
      ["restore-preview","trash","キャンセル","案が未確定","候補だけを破棄","user","pages/04_ノート・知識ベース.py:389"],
      ["restore-approved","restored","復元を確定","文書版・対象集合が一致","元位置へ戻し安全な参照のみ復元、復元日時を保存","user","app_core/note_editor.py:367","note-trash-restore"],
      ["restore-approved","restore-approved","復元の保存失敗","案の版に競合など","新たな復元を確定しない","blocked","pages/04_ノート・知識ベース.py:371","note-trash-restore"],
      ["restored","live","一覧に再表示","復元済みのページを再読込","現在の階層から閲覧・編集できる","system","pages/04_ノート・知識ベース.py:376","note-trash-restore"]
    ]
  },
  {
    "id": "note-create",
    "domain": "knowledge-life",
    "title": "ノート系の新規作成・再実行",
    "summary": "階層を増やす操作と、カード・復習予定を作ってノートへリンクする操作を、文書版と操作IDで制御する。",
    "owner": "app_core.note_editor.save_note_workspace / create_note_linked_record、ノートのフォーム別 operation_id",
    "screens": [
      "04"
    ],
    "ops": [
      "note-structure",
      "note-linked-create",
      "json-commit"
    ],
    "er": [
      "notebook",
      "section",
      "note",
      "card",
      "reminder",
      "operation"
    ],
    "refs": [
      "pages/04_ノート・知識ベース.py:420",
      "pages/04_ノート・知識ベース.py:450",
      "pages/04_ノート・知識ベース.py:631",
      "app_core/note_editor.py:132",
      "app_core/note_editor.py:391"
    ],
    "states": [
      ["base","対象と版の確定","session","ノート階層または元ノートと期待版を保持する。"],
      ["built","追加候補","process","ノートIDは既存・予約済みを避け、関連作成のIDは種別＋操作IDから決まる。"],
      ["failed","保存エラー","session","候補の入力は保持される。期待版の再確認が必要な場合がある。"],
      ["written","追加を保存済み","stored","階層、または新規記録と逆参照を確定した。"]
    ],
    "transitions": [
      ["base","built","階層の追加","名前・追加先を入力","ノートブックと初期階層、セクションと初期ページ、またはページを用意","user","pages/04_ノート・知識ベース.py:631","note-structure"],
      ["base","built","カード・復習の保存を選ぶ","元ノートの snapshot と入力あり","同じフォーム操作IDで記録の種類と新規IDを決める","user","app_core/note_editor.py:391","note-linked-create"],
      ["built","written","保存を確定","期待版に一致","書き換え範囲を限定し、階層または新規行とノート逆参照を同一の操作で確定","system","app_core/note_editor.py:401","json-commit"],
      ["built","failed","保存を拒否","保存版不一致やI/O失敗","フォームにエラー。候補を保存前のまま保持","blocked","pages/04_ノート・知識ベース.py:427","note-linked-create"],
      ["failed","built","再試行","選択を維持しフォームを再送","関連作成は次の成功まで同じ操作IDを使える","user","pages/04_ノート・知識ベース.py:427","note-linked-create"],
      ["built","written","同じ操作IDで再到達","既にコミット済み","保存済みIDを返し、行・逆参照を二重追加しない","recovery","app_core/note_editor.py:403","note-linked-create"],
      ["written","base","再描画","成功通知後","最新の版を使って次の作成・編集を選べる","system","pages/04_ノート・知識ベース.py:433"]
    ]
  },
  {
    "id": "flashcard-practice",
    "domain": "knowledge-life",
    "title": "カード出題と適応型復習への登録",
    "summary": "カード選択・解答開示は一時状態で、予定へ登録を確定したときだけ復習リマインダーに書く。",
    "owner": "session_state.p07_current_card / p07_show_answer、flashcards.json、reminders.json",
    "screens": [
      "07"
    ],
    "ops": [
      "flashcard-practice-link"
    ],
    "er": [
      "card",
      "reminder",
      "review-schedule",
      "operation"
    ],
    "refs": [
      "pages/07_記憶フラッシュ.py:158",
      "pages/07_記憶フラッシュ.py:189",
      "pages/07_記憶フラッシュ.py:221",
      "pages/07_記憶フラッシュ.py:229"
    ],
    "states": [
      ["empty","候補が無い","derived","条件で絞ったカードが0件。"],
      ["question","問題を表示","session","選んだ card_id と重複ID内の出現位置を保持、解答は閉じている。"],
      ["answer","解答を表示","session","現在のカードを維持したまま解答を表示。"],
      ["existing","有効な復習予定がある","derived","選択中カードの予定が active かつ完了していない。"],
      ["scheduled","新規の適応型復習","stored","予定を新規保存し SM-2 の反復系列を設定した。"]
    ],
    "transitions": [
      ["empty","question","候補が得られる","条件に一致するカードがある","要復習カードを重く抽選し選択、解答を閉じる","system","pages/07_記憶フラッシュ.py:168"],
      ["question","answer","解答表示に切替","表示テストの対象カードがある","解答を開く","user","pages/07_記憶フラッシュ.py:198","flashcard-practice-link"],
      ["answer","question","閉じる・次へ進む","現在のカードまたは次の候補がある","解答を閉じる。次へでは可能なら別カードを選ぶ","user","pages/07_記憶フラッシュ.py:193"],
      ["answer","question","現在のカードが条件外になる","条件を変え候補に旧カードが残らない","新しい候補を選び解答を閉じる","system","pages/07_記憶フラッシュ.py:168"],
      ["question","empty","候補が無くなる","条件に一致するカードが0件","登録・解答の表示を出さない","system","pages/07_記憶フラッシュ.py:189"],
      ["answer","existing","既存予定を検出","同じカードからの未完了 active の予定あり","登録ボタンの代わりに既存の関連情報を出す","system","pages/07_記憶フラッシュ.py:221","flashcard-practice-link"],
      ["answer","scheduled","適応型復習に登録","同じカードの有効な既存予定なし、登録を選択","source_card_id と元ノートを持つ予定・系列を保存","user","pages/07_記憶フラッシュ.py:229","flashcard-practice-link"],
      ["answer","answer","登録の保存失敗","入力値または書込みに失敗","失敗を表示、予定を再描画へ進めない","blocked","pages/07_記憶フラッシュ.py:254","flashcard-practice-link"],
      ["scheduled","existing","関連予定を再取得","確定後に再描画","新規予定を有効な既存予定として表示","system","pages/07_記憶フラッシュ.py:257"]
    ]
  },
  {
    "id": "flashcard-registration",
    "domain": "knowledge-life",
    "title": "記憶カードの直接登録",
    "summary": "カードと関連ノートを同じ保存操作にし、保存失敗時に入力を保持する。",
    "owner": "pages/07 の登録フォーム、flashcards.json、notes_data/notebooks.json",
    "screens": [
      "07"
    ],
    "ops": [
      "flashcard-direct-add",
      "json-commit"
    ],
    "er": [
      "card-file",
      "card",
      "note",
      "operation"
    ],
    "refs": [
      "pages/07_記憶フラッシュ.py:297",
      "pages/07_記憶フラッシュ.py:306",
      "pages/07_記憶フラッシュ.py:326"
    ],
    "states": [
      ["form","カードを編集中","session","問題・解答・分類・関連ノートを入力。"],
      ["invalid","入力の検証で停止","session","必須項目の条件を満たさない。"],
      ["save","カード登録操作を開始","process","card_id に互換IDを併記しカード・ノートを更新予定。"],
      ["written","カード登録済み","stored","カード配列と指定ノートの逆参照を保存済み。"],
      ["error","入力を保持した失敗","session","保存エラーを示し、入力を捨てずに残す。"]
    ],
    "transitions": [
      ["form","invalid","追加を送信","必須入力を満たさない","フォームの警告","blocked","pages/07_記憶フラッシュ.py:297","flashcard-direct-add"],
      ["invalid","form","不足を修正","同じフォーム","入力を再送できる","user","pages/07_記憶フラッシュ.py:297"],
      ["form","save","追加を確定","問題と解答が有効","元ノート・関連ノートとカードIDを確定","user","pages/07_記憶フラッシュ.py:306","flashcard-direct-add"],
      ["save","written","カードと逆参照を保存","flashcard_add が成功","配列に新規カード、指定ノートに linked_flashcard_ids","system","pages/07_記憶フラッシュ.py:326","json-commit"],
      ["save","error","書込みが失敗","OSError / ValueError","入力保持メッセージ","blocked","pages/07_記憶フラッシュ.py:329","flashcard-direct-add"],
      ["error","form","確認して再入力","フォーム再操作","現在の入力を使ってやり直せる","user","pages/07_記憶フラッシュ.py:330"]
    ]
  },
  {
    "id": "reminder-schedule",
    "domain": "knowledge-life",
    "title": "復習予定・反復系列の状態",
    "summary": "完了状態と反復系列の稼働状態を区別し、延期・停止・再開・取消・最終回を表す。",
    "owner": "reminders.json の status / schedule_status / scheduled_date / next_review_date / current_step",
    "screens": [
      "08"
    ],
    "ops": [
      "reminder-direct-add",
      "reminder-complete-skip",
      "reminder-reschedule-state",
      "json-commit"
    ],
    "er": [
      "reminder",
      "review-schedule",
      "review-history",
      "operation"
    ],
    "refs": [
      "pages/08_忘却曲線リマインダー.py:230",
      "pages/08_忘却曲線リマインダー.py:436",
      "pages/08_忘却曲線リマインダー.py:579",
      "app_core/reminder_service.py:111",
      "app_core/reminder_service.py:297",
      "app_core/reminder_service.py:396"
    ],
    "states": [
      ["register","復習予定の入力","session","単発または反復形式と先頭の予定日を選ぶ。"],
      ["active","対応待ち・有効","stored","status=pending、schedule_status=active（未格納時も active 扱い）。"],
      ["due","今日の対応対象","derived","有効・未完了で scheduled_date が当日以前。これは一覧用の判定。"],
      ["paused","系列一時停止","stored","schedule_status=paused。status は一時停止だけでは変わらない。"],
      ["cancelled","取消","stored","schedule_status=cancelled、status=done。"],
      ["single-done","単発の終了","stored","status=done と completed_at。固定間隔の完了状態とは区別する。"],
      ["completed","固定間隔の最終回を終了","stored","status=done、schedule_status=completed、next_review_date を空にする。"]
    ],
    "transitions": [
      ["register","active","予定を登録","タイトルと間隔の入力が成立","reminder_id を発行、反復のときだけ schedule_id を発行","user","pages/08_忘却曲線リマインダー.py:446","reminder-direct-add"],
      ["register","register","登録条件に届かない","空タイトルまたは不正なカスタム間隔","保存せず警告","blocked","pages/08_忘却曲線リマインダー.py:438","reminder-direct-add"],
      ["active","due","対象日へ到達","予定日<=アプリ基準日かつ未完了・有効","今日の対応リストへ入る。保存値は同じ","time","app_core/reminder_service.py:179"],
      ["due","active","延期を選択","IDが一意、操作可能","旧予定日+日数へ移す。履歴を増やさない","user","app_core/reminder_service.py:396","reminder-reschedule-state"],
      ["due","paused","一時停止","IDが一意、操作可能","予定日と履歴を保ち、状態を paused にする","user","app_core/reminder_service.py:406","reminder-reschedule-state"],
      ["active","paused","系列の一時停止","一覧にある反復系列でID一意","予定日と履歴を維持","user","pages/08_忘却曲線リマインダー.py:582","reminder-reschedule-state"],
      ["paused","active","系列を再開","一覧で系列の再開を選択","active+pending に戻す。履歴・間隔は維持","user","pages/08_忘却曲線リマインダー.py:579","reminder-reschedule-state"],
      ["active","cancelled","系列を取消","系列一覧から取消","cancelled+done を保存","user","pages/08_忘却曲線リマインダー.py:585","reminder-reschedule-state"],
      ["due","cancelled","今回の予定を取消","対応一覧から取消","cancelled+done を保存。実施履歴を増やさない","user","pages/08_忘却曲線リマインダー.py:320","reminder-reschedule-state"],
      ["cancelled","active","系列を再開","単発でなく、系列一覧にありID一意","完了・取消を解除するが、履歴・段階は初期化しない","user","pages/08_忘却曲線リマインダー.py:579","reminder-reschedule-state"],
      ["paused","cancelled","停止中の系列を取消","一覧の取消を選択","cancelled+done を保存","user","pages/08_忘却曲線リマインダー.py:585","reminder-reschedule-state"],
      ["due","single-done","実施、またはスキップ","単発で表示した回に一致","今回の履歴を足し、単発を完了","user","app_core/reminder_service.py:300","reminder-complete-skip"],
      ["due","completed","固定間隔の最終回を処理","固定の段階が間隔数に到達","履歴を足し終了、次回日を空にする","user","app_core/reminder_service.py:317","reminder-complete-skip"],
      ["due","active","次回のある反復を処理","固定に残りがある、またはSM-2","状態を対応待ちのまま維持して、新しい日付と履歴を保存","user","app_core/reminder_service.py:303","reminder-complete-skip"],
      ["completed","active","完了系列を再開","反復系列でID一意、再開を選ぶ","active+pending に戻す。段階を巻き戻す処理は無い","user","pages/08_忘却曲線リマインダー.py:579","reminder-reschedule-state"],
      ["due","due","状態の変更が無効","IDが重複・欠損、または表示時の回が古い","入力や既存記録を保持した上で警告","blocked","pages/08_忘却曲線リマインダー.py:230"]
    ]
  },
  {
    "id": "review-occurrence",
    "domain": "knowledge-life",
    "title": "1回の復習を表示して確定する",
    "summary": "評価あり・スキップ・古い画面の再送を、保存直前の予定回の照合で分ける。",
    "owner": "session_state.p08_displayed_review と reminder_page_state の下書き、reminders.json[].review_history",
    "screens": [
      "08"
    ],
    "ops": [
      "reminder-complete-skip",
      "reminder-reschedule-state"
    ],
    "er": [
      "reminder",
      "review-schedule",
      "review-cycle",
      "review-history"
    ],
    "refs": [
      "pages/08_忘却曲線リマインダー.py:243",
      "pages/08_忘却曲線リマインダー.py:267",
      "pages/08_忘却曲線リマインダー.py:293",
      "app_core/reminder_service.py:200",
      "app_core/reminder_service.py:210",
      "app_core/reminder_service.py:340"
    ],
    "states": [
      ["shown","表示回を固定","session","reminder_id と系列ID・予定日・履歴件数の組を保持。"],
      ["draft","メモ・時間を保持中","session","書かれたメモと分数をフォーム外で落とさないよう保持。"],
      ["guard","保存直前の照合","process","最新の予定回、対象日の適格性、IDの一意性を比較。"],
      ["rejected","古い回または保存失敗","session","旧い操作を確定せず、画面の入力を保持。"],
      ["recorded","実施の履歴あり","stored","result と quality、予定日・実施日・時間等の履歴行。"],
      ["skipped","スキップの履歴あり","stored","result=skipped、quality=null、時間0、メモ空欄。"]
    ],
    "transitions": [
      ["shown","draft","メモ・時間を入力","当該の復習回を表示中","reminder_id ごとにドラフトを更新","user","pages/08_忘却曲線リマインダー.py:278"],
      ["shown","guard","評価またはスキップを送信","表示中の復習行を選択","手元の expected_cycle を渡す","user","pages/08_忘却曲線リマインダー.py:293","reminder-complete-skip"],
      ["draft","guard","入力付きで評価を送信","内容を指定して送信","expectation とメモ・時間を渡す","user","pages/08_忘却曲線リマインダー.py:295","reminder-complete-skip"],
      ["draft","guard","今回をスキップ","利用者がスキップを選ぶ","期待回を渡し、評価やメモの値は履歴に使わない","user","pages/08_忘却曲線リマインダー.py:312","reminder-complete-skip"],
      ["guard","rejected","回の変更を検知","値が違う・期日対象でない・ID一意でない","StaleReviewError。既存履歴は変化させない","blocked","app_core/reminder_service.py:210","reminder-complete-skip"],
      ["guard","rejected","書込みが失敗","保存が成立しない","ドラフトを残したままエラー表示","blocked","pages/08_忘却曲線リマインダー.py:243"],
      ["guard","recorded","評価を記録","期待回の照合に成功","選んだ評価と時間を履歴へ追記。SM-2は評価から間隔を計算","system","app_core/reminder_service.py:281","reminder-complete-skip"],
      ["guard","skipped","スキップを記録","期待回の照合に成功","履歴を追記。SM-2は実施日+1日、固定は段階判定","system","app_core/reminder_service.py:352","reminder-complete-skip"],
      ["recorded","shown","次の回を表示する","同じ系列の次回が対象になった","成功でドラフトを破棄、次の表示回を採番せず再計算","time","pages/08_忘却曲線リマインダー.py:300"],
      ["skipped","shown","次の回を表示する","新しい予定日が対象になった","古い表示回と違う履歴件数で扱う","time","pages/08_忘却曲線リマインダー.py:316"],
      ["rejected","shown","現況の予定を確認","画面を再表示して対象を選直す","新しい期待回を取り込み、保存を未実施のまま再案内","user","pages/08_忘却曲線リマインダー.py:267"]
    ]
  },
  {
    "id": "knowledge-city-read",
    "domain": "knowledge-life",
    "title": "知識都市の集計と表示・出力",
    "summary": "期間・分類・最低時間で表示対象を変えるが、ノートや学習記録の状態は変更しない。",
    "owner": "pages/15 の build_city_rows と表示用 rows、保存状態なし",
    "screens": [
      "15"
    ],
    "ops": [
      "knowledge-city"
    ],
    "er": [
      "knowledge-view",
      "session",
      "rough-row",
      "note",
      "card",
      "reminder"
    ],
    "refs": [
      "pages/15_知識都市ビュー.py:116",
      "pages/15_知識都市ビュー.py:150",
      "pages/15_知識都市ビュー.py:607",
      "pages/15_知識都市ビュー.py:658"
    ],
    "states": [
      ["query","対象条件を指定","session","日時、分類、最低時間などを選ぶ。"],
      ["grouped","分類別集計ができる","derived","学習・知識資産を分類の組に足し合わせる。"],
      ["visible","都市・明細を表示","derived","時間条件を満たす、または知識資産がある組を表示。"],
      ["none","対象の組が無い","derived","期間・条件に合う表示行が無い。"]
    ],
    "transitions": [
      ["query","grouped","表示条件を適用","対象期間と分類を読込","通常と時間付き概算、知識記録の状況を集計","system","pages/15_知識都市ビュー.py:607","knowledge-city"],
      ["grouped","visible","表示する行を選ぶ","最低時間以上または知識資産あり","都市・件数・対象明細へ反映","system","pages/15_知識都市ビュー.py:611","knowledge-city"],
      ["grouped","none","表示する行が無い","集約後に該当行が0件","空の案内・概要。元の記録を変えない","system","pages/15_知識都市ビュー.py:611"],
      ["visible","visible","CSVを出力","現在の対象表がある","現在の CSV をダウンロードへ渡す","user","pages/15_知識都市ビュー.py:658","knowledge-city"],
      ["visible","query","範囲や分類を変更","利用者の選択","次の対象を計算し直す","user","pages/15_知識都市ビュー.py:583"],
      ["none","query","条件を変更","利用者の選択","記録を追加せず対象条件を変更","user","pages/15_知識都市ビュー.py:583"]
    ]
  },
  {
    "id": "life-dated-forms",
    "domain": "knowledge-life",
    "title": "日記と今日の主要記録の編集基準",
    "summary": "別画面から同じ日の文書を更新できるため、画面に表示した版と送信時点を照合する。",
    "owner": "Streamlit form_baseline:{key}・form_version:{key} と対象文書それぞれの expected_revisions",
    "screens": [
      "06",
      "09"
    ],
    "ops": [
      "diary-edit-sync",
      "daily-hub-living-save",
      "json-commit"
    ],
    "er": [
      "form-baseline",
      "operation",
      "diary",
      "health-log",
      "exercise-log"
    ],
    "refs": [
      "pages/06_日記.py:143",
      "pages/06_日記.py:233",
      "pages/09_今日の学習プラン.py:288",
      "pages/09_今日の学習プラン.py:467",
      "app_core/form_snapshot.py:15",
      "app_core/daily_save_service.py:18"
    ],
    "states": [
      ["open","対象日の入力を表示","session","既存値または未記録時の入力用既定値を表示。操作IDと文書版を固定。"],
      ["draft","入力中","session","未保存の文章、費用、健康・運動などを画面に保持。"],
      ["validate","送信・版の照合","process","対象日と期待版を使って書き込む文書を確定。"],
      ["held","入力を保持したエラー","session","最新と版が違うか保存失敗。古い入力を上書きしない。"],
      ["saved","同日の更新を確定","stored","当該操作で指定した文書のみを変更。"]
    ],
    "transitions": [
      ["open","draft","入力を始める","対象日が決定","現在のフォーム基準で入力","user","app_core/form_snapshot.py:15"],
      ["draft","validate","日記を保存","06 の日記フォームを送信","同期の選択によって日記と運動の期待版を渡す","user","pages/06_日記.py:233","diary-edit-sync"],
      ["draft","validate","今日の主要記録を保存","09 の主要記録フォームを送信","日記・健康・運動の期待版を渡す","user","pages/09_今日の学習プラン.py:467","daily-hub-living-save"],
      ["validate","saved","更新が確定","版が一致し、操作をコミット","指定した日付別の記録を保存","system","app_core/daily_save_service.py:31","json-commit"],
      ["validate","saved","同じ操作を再送","既コミットの operation_id","操作済みとして返し、再度書き込まない","recovery","app_core/daily_save_service.py:35","json-commit"],
      ["validate","held","競合・保存失敗","期待版または書込み条件が成立しない","入力を保持してエラーを表示","blocked","pages/09_今日の学習プラン.py:471"],
      ["held","open","入力を破棄して再読込","利用者が明示ボタンを選択","旧基準を外し、次の版で読み直す","user","pages/09_今日の学習プラン.py:292"],
      ["draft","open","入力を破棄して再読込","利用者が明示ボタンを選択","既存記録に書くことなく新しい入力を開始","user","pages/06_日記.py:150"],
      ["saved","open","保存後に再描画","保存完了","旧基準を捨て、フォーム版を加算","system","pages/06_日記.py:241"]
    ]
  },
  {
    "id": "life-exercise-sources",
    "domain": "knowledge-life",
    "title": "日記同期と今日の運動の独立した行",
    "summary": "対象日と入力元ごとの決定的な運動IDを使い、他の系列・手動記録を保持する。",
    "owner": "exercise_logs/YYYY/MM/YYYYMMDD.json の exercise_<日付>_diary_running / _daily_hub と source",
    "screens": [
      "06",
      "09",
      "13"
    ],
    "ops": [
      "diary-edit-sync",
      "daily-hub-living-save",
      "exercise-write"
    ],
    "er": [
      "diary",
      "exercise-log",
      "exercise",
      "operation"
    ],
    "refs": [
      "pages/06_日記.py:196",
      "pages/09_今日の学習プラン.py:467",
      "app_core/daily_save_service.py:40",
      "app_core/exercise_service.py:180",
      "app_core/exercise_service.py:226",
      "app_core/exercise_service.py:274"
    ],
    "states": [
      ["absent","同一系列の行なし","derived","対象日の対象 source / 決定的IDが文書内にいない。"],
      ["present","同一系列の行あり","stored","対象日の決定的IDを持つ明細が保存されている。"]
    ],
    "transitions": [
      ["absent","present","日記ランニングを同期","同期する、距離または時間が正","diary_running 行を作成","user","app_core/exercise_service.py:180","diary-edit-sync"],
      ["present","present","日記ランニングを再同期","同期する、距離または時間が正","同じIDの1行だけ置換。元の作成時刻を保つ","user","app_core/exercise_service.py:191","diary-edit-sync"],
      ["present","absent","0で日記同期","同期する、距離・時間とも0","diary_running 行を取り除く","user","app_core/exercise_service.py:194","diary-edit-sync"],
      ["present","present","日記だけを保存","同期しない設定","運動側の既存行に触れない","user","pages/06_日記.py:236","diary-edit-sync"],
      ["absent","present","今日の運動を保存","09 で運動記録を選ぶ","日次ハブ専用IDの行を挿入","user","app_core/exercise_service.py:226","daily-hub-living-save"],
      ["present","present","今日の運動を上書き","09 で選択済み、専用行が既存","daily_hub 行を入れ替え","user","app_core/exercise_service.py:234","daily-hub-living-save"],
      ["present","absent","今日の運動の選択を外して保存","09 の運動記録が未選択","daily_hub 行のみを削除。手動・日記の運動は保持","user","app_core/exercise_service.py:274","daily-hub-living-save"],
      ["present","absent","運動一覧で対象を削除","13 の対象日＋exercise_id が一致","運動記録から行を除く。06 の入力本文は無変更","user","app_core/exercise_service.py:167","exercise-write"]
    ]
  },
  {
    "id": "health-edit",
    "domain": "knowledge-life",
    "title": "睡眠・体調の入力と日別保存",
    "summary": "存在しない日の初期入力と観測済みの日を分け、専用フォームに無い既存属性を保つ。",
    "owner": "health_logs/YYYY/MM/YYYYMMDD.json の date, sleep, condition。12の送信と09の日別保存",
    "screens": [
      "12",
      "09"
    ],
    "ops": [
      "health-form-save",
      "daily-hub-living-save"
    ],
    "er": [
      "health-log",
      "health-sleep",
      "health-condition",
      "user-settings"
    ],
    "refs": [
      "pages/12_睡眠・体調ログ.py:239",
      "pages/12_睡眠・体調ログ.py:306",
      "pages/12_睡眠・体調ログ.py:329",
      "app_core/health_service.py:118",
      "app_core/health_service.py:124"
    ],
    "states": [
      ["missing","選択日が未記録","derived","日付別のファイルなし。入力用に既定値を表示できる。"],
      ["known","選択日を記録済み","stored","sleep と condition を持つ日別文書。"],
      ["editing","睡眠・体調を入力","session","就寝・起床・起床後の状態などを編集中。"],
      ["error","保存が成立しない","session","エラーを出し記録を更新しない。"]
    ],
    "transitions": [
      ["missing","editing","対象日を選ぶ","ファイルが無い","既定値で入力を開始。読むだけでは観測済みとしない","user","app_core/health_service.py:118"],
      ["known","editing","対象日を選ぶ","ファイルが存在","既存値を読み表示する","user","pages/12_睡眠・体調ログ.py:240"],
      ["editing","known","専用フォームを保存","入力が成立し保存サービスが更新できる","前日飲酒を明示していないため既存値を保持","user","app_core/health_service.py:124","health-form-save"],
      ["editing","known","今日の主要記録として保存","対象の文書版が一致","入力した前日飲酒を含む主要記録を反映。空選択も適用","user","pages/09_今日の学習プラン.py:444","daily-hub-living-save"],
      ["editing","error","書込みに失敗","読込み・版・ファイル書込みで失敗","エラー案内。12の保存では画面開始の期待版を別に固定しない","blocked","pages/12_睡眠・体調ログ.py:329","health-form-save"],
      ["error","editing","条件を直し再入力","ユーザーの操作","日付と既存値を確認し再試行","user","pages/12_睡眠・体調ログ.py:306"]
    ]
  },
  {
    "id": "exercise-record",
    "domain": "knowledge-life",
    "title": "運動の登録・対象IDでの明細削除",
    "summary": "日別の運動文書を読み込み、対象のexercise_idだけを追加・削除する。",
    "owner": "exercise_logs/YYYY/MM/YYYYMMDD.json.records、13 の対象日と行ごとの削除ボタン",
    "screens": [
      "13"
    ],
    "ops": [
      "exercise-write"
    ],
    "er": [
      "exercise-log",
      "exercise"
    ],
    "refs": [
      "pages/13_運動ログ.py:238",
      "pages/13_運動ログ.py:293",
      "pages/13_運動ログ.py:342",
      "app_core/exercise_service.py:156",
      "app_core/exercise_service.py:167"
    ],
    "states": [
      ["form","種目・日時・量の入力","session","まだ新規の明細はない。"],
      ["present","明細あり","stored","exercise_id の明細が対象日の records に存在。"],
      ["removed","明細の削除確定","stored","同じ日の records から対象行を除いた。"],
      ["error","登録・削除の失敗","session","変更を確定せずエラーを表示する。"]
    ],
    "transitions": [
      ["form","present","運動を登録","選択日・種目等を入力し保存可","同日のIDを割り当て、ペース等を整形して記録","user","app_core/exercise_service.py:156","exercise-write"],
      ["present","removed","行ごとの削除を実行","対象日で exercise_id が一致","対象行だけを除去し同日の他行は維持","user","app_core/exercise_service.py:167","exercise-write"],
      ["present","present","削除対象が消えている","他操作ですでに除去","同日のファイルを再保存しない","blocked","app_core/exercise_service.py:171","exercise-write"],
      ["form","error","登録に失敗","検証または書込エラー","画面で結果を示す","blocked","pages/13_運動ログ.py:293","exercise-write"],
      ["present","error","削除に失敗","ストアへの書込みが失敗","UIで例外の結果を知らせる","blocked","pages/13_運動ログ.py:344","exercise-write"],
      ["error","form","対象日と入力を再確認","再操作","フォームや既存行を読み直して進める","user","pages/13_運動ログ.py:238"]
    ]
  },
  {
    "id": "life-report",
    "domain": "knowledge-life",
    "title": "生活・健康・運動レポートの読み取り状態",
    "summary": "健康や運動の有無を保持した日別の結合結果から、表・図・CSVを表示する。",
    "owner": "12〜14の表示 DataFrame / 健康の has_health_log 等。保存先への書込みなし",
    "screens": [
      "12",
      "13",
      "14"
    ],
    "ops": [
      "health-study-report",
      "exercise-study-report",
      "life-health-dashboard"
    ],
    "er": [
      "health-log",
      "exercise-log",
      "exercise",
      "day-plan",
      "session",
      "rough-row",
      "life-day-summary"
    ],
    "refs": [
      "pages/12_睡眠・体調ログ.py:239",
      "pages/13_運動ログ.py:239",
      "pages/14_生活・健康ダッシュボード.py:582",
      "app_core/life_health_service.py:77"
    ],
    "states": [
      ["range","期間・表示条件を選ぶ","session","対象日の範囲、表示する指標等を選択する。"],
      ["observed","日別値あり","derived","観測済みの日や対応する学習・計画を日付で結び付ける。"],
      ["missing","未観測／対象なし","derived","保存されていない健康や運動をゼロの実績と混同しない。"],
      ["export","表示範囲を出力","process","表示用の日別表のコピーをCSVへ変換。"]
    ],
    "transitions": [
      ["range","observed","日付で照合する","対象範囲に観測値がある","健康・学習の値や運動・計画を表示","system","pages/12_睡眠・体調ログ.py:239","health-study-report"],
      ["range","missing","対象の記録を検出できない","対象日や期間の保存値が無い","情報案内を表示、日別ライフログに新規記録を作らない","system","pages/12_睡眠・体調ログ.py:259","health-study-report"],
      ["range","observed","運動と学習の各日をまとめる","13 の期間の明細を取り込む","種目量と同日の学習時間の日別表","system","pages/13_運動ログ.py:242","exercise-study-report"],
      ["range","observed","生活・健康の集計を更新","14 の期間に有効な日次行","健康・運動・計画・学習を同じ日で照合","system","pages/14_生活・健康ダッシュボード.py:582","life-health-dashboard"],
      ["observed","export","表示表のCSVを選択","ダウンロード可能","選択中の日別表を出力する","user","pages/14_生活・健康ダッシュボード.py:643","life-health-dashboard"],
      ["observed","export","運動集計のCSVを選択","13 のダウンロード操作","運動と学習の集計表を出力","user","pages/13_運動ログ.py:255","exercise-study-report"],
      ["observed","export","健康集計のCSVを選択","12 のダウンロード操作","対象の列をそろえた日別表を出力","user","pages/12_睡眠・体調ログ.py:261","health-study-report"],
      ["observed","range","条件を変える","利用者が期間を切り替える","次の表示値を集計し直す","user","pages/14_生活・健康ダッシュボード.py:582"],
      ["missing","range","対象期間を変更","選び直した期間","対象の記録を再検索","user","pages/13_運動ログ.py:239"]
    ]
  },
  {
    "id": "substance-life-cycle",
    "domain": "knowledge-life",
    "title": "成分の有効化・アーカイブと版",
    "summary": "成分はIDを保ったまま表示可否を変え、過去の摂取が保持するモデル値と設定の新しい版を区別する。",
    "owner": "settings/substance_profiles.json の is_active と model_revision、摂取行の model_snapshot",
    "screens": [
      "98",
      "18",
      "16"
    ],
    "ops": [
      "substance-profile-edit",
      "substance-intake-entry",
      "substance-residual-view"
    ],
    "er": [
      "substance-profile-file",
      "substance-profile",
      "substance-intake",
      "substance-model-snapshot"
    ],
    "refs": [
      "pages/98_ユーザー設定.py:308",
      "pages/98_ユーザー設定.py:324",
      "app_core/substance_service.py:235",
      "app_core/substance_service.py:265",
      "app_core/substance_service.py:337",
      "pages/18_カフェイン記録.py:255"
    ],
    "states": [
      ["new","成分を新規入力","session","まだ保存された成分IDが無い。"],
      ["active","追加できる成分","stored","is_active=true。入力の候補に載る。"],
      ["archived","アーカイブ","stored","is_active=false。既存の履歴の修正・削除はできる。"],
      ["error","設定保存のエラー","session","名前・係数・文書版の検証が成立せず入力が残る。"]
    ],
    "transitions": [
      ["new","active","成分を追加","名称とモデル条件が妥当","custom_ のIDを付け保存、モデル版1","user","app_core/substance_service.py:305","substance-profile-edit"],
      ["active","archived","設定で非表示にする","対象のIDで版・入力値が妥当","固定IDと既存履歴を保持し、追加受付を止める","user","pages/98_ユーザー設定.py:324","substance-profile-edit"],
      ["archived","active","設定で再表示","対象IDと保存版が妥当","同じ成分IDで再び新規追加を有効にする","user","pages/98_ユーザー設定.py:308","substance-profile-edit"],
      ["active","active","設定を変更","同じIDの設定保存が成立","モデル係数変更時だけ model_revision を加算","user","app_core/substance_service.py:253","substance-profile-edit"],
      ["archived","archived","新規摂取を拒否","is_active=false","現存する履歴を編集・削除できるが新規IDを付けられない","blocked","app_core/substance_service.py:496","substance-intake-entry"],
      ["active","error","設定の確定を拒否","競合・名称重複・モデル値不成立","既存設定と摂取時のモデルを維持","blocked","app_core/substance_service.py:222","substance-profile-edit"],
      ["new","error","初回の保存が失敗","名称や値に不備","新規の成分は保存されない","blocked","pages/98_ユーザー設定.py:378","substance-profile-edit"]
    ]
  },
  {
    "id": "substance-entry",
    "domain": "knowledge-life",
    "title": "摂取の追加・履歴の確定と競合",
    "summary": "時刻付きの新規記録と既存履歴の置換を別経路にし、対象日の版と元のID集合を守る。",
    "owner": "pages/18 の quick/edit バージョンと form-baseline、diary_entries/.../YYYYMMDD.json の substance_records",
    "screens": [
      "18"
    ],
    "ops": [
      "substance-intake-entry"
    ],
    "er": [
      "form-baseline",
      "diary",
      "substance-intake",
      "substance-model-snapshot",
      "caffeine-intake-compat"
    ],
    "refs": [
      "pages/18_カフェイン記録.py:159",
      "pages/18_カフェイン記録.py:229",
      "pages/18_カフェイン記録.py:255",
      "pages/18_カフェイン記録.py:344",
      "app_core/substance_service.py:496",
      "app_core/substance_service.py:552"
    ],
    "states": [
      ["fresh","有効成分と履歴を表示","session","対象日・成分・日記版・既存IDを取得。"],
      ["archived","編集可能な過去履歴のみ","session","アーカイブ中は履歴があれば編集・削除のみ。"],
      ["no-log","当日の編集対象なし","derived","アーカイブ中で編集可能な過去履歴が無い。"],
      ["staging","確定直前の入力","process","追加または置換の入力。置換ではID集合を検証。"],
      ["conflict","入力を保持した失敗","session","外部の変更や入力検証などで停止。"],
      ["written","対象日の摂取を保存","stored","選択成分の摂取明細を正本に保存。"]
    ],
    "transitions": [
      ["fresh","archived","成分がアーカイブされている","保存済み履歴がある","既存行の編集と削除へ限定","system","pages/18_カフェイン記録.py:272"],
      ["fresh","no-log","成分がアーカイブされ履歴なし","編集可能な当日の履歴が無い","編集フォームを表示しない","system","pages/18_カフェイン記録.py:275"],
      ["fresh","staging","時刻付き摂取を追加","有効成分、量が正","時刻・量・現在のモデル条件を渡す","user","pages/18_カフェイン記録.py:229","substance-intake-entry"],
      ["fresh","staging","履歴の編集を保存","対象日・成分を選択し確定","期待版と元の substance_record_id 集合を照合","user","pages/18_カフェイン記録.py:344","substance-intake-entry"],
      ["archived","staging","既存行を編集・削除","元のID集合に無い行を追加しない","変更対象の既存行だけ渡す","user","app_core/substance_service.py:581","substance-intake-entry"],
      ["staging","conflict","文書版／ID集合／値が不成立","別操作で追加や削除、重複ID・新規禁止等","変更を確定せず、入力を保持","blocked","app_core/substance_service.py:572","substance-intake-entry"],
      ["staging","written","値を保存","選択成分と対象日で検証を通過","他成分・日記本文を保持して摂取を更新","system","app_core/substance_service.py:594","substance-intake-entry"],
      ["written","fresh","保存後に再描画","追加または履歴編集が成功","旧 snapshot を破棄し、版付きで再読込","system","pages/18_カフェイン記録.py:359"],
      ["conflict","fresh","入力を破棄し再読込","利用者が明示操作","版と摂取の集合を最新化する","user","pages/18_カフェイン記録.py:163"]
    ]
  },
  {
    "id": "substance-analysis-observation",
    "domain": "knowledge-life",
    "title": "成分リズム比較の観測・未観測・欠測",
    "summary": "同じ0mg表示でも、実際の記録と未記録の設定上の補完を区別し、未来は補完しない。",
    "owner": "pages/16 DataFrame.caffeine_recorded / caffeine_imputed_zero / running_status_recorded。日記等へ書込みなし",
    "screens": [
      "16",
      "17"
    ],
    "ops": [
      "substance-rhythm-analysis",
      "performance-condition-analysis"
    ],
    "er": [
      "diary",
      "substance-intake",
      "exercise-log",
      "condition-day-features",
      "user-settings"
    ],
    "refs": [
      "pages/16_カフェイン・運動分析.py:303",
      "pages/16_カフェイン・運動分析.py:365",
      "pages/17_学習パフォーマンス・条件分析.py:434",
      "app_core/caffeine_timing_service.py:129",
      "app_core/performance_analysis_service.py:294"
    ],
    "states": [
      ["candidate","分析対象日","derived","前後の抽出範囲と基準日を決める。"],
      ["future","未来・未観測","derived","未来日は observed=false。補完ルールの対象外。"],
      ["missing","日記なし／成分未明示","derived","当日の該当欄が存在しないか有効値が無い。"],
      ["imputed","未記録を0mgに補完","derived","設定が許す観測対象日だけ。未記録フラグは保持。"],
      ["known","観測済みの値","derived","元の日記が存在し成分欄から0または正の値が得られる。"],
      ["time-unavailable","時刻付き履歴が無い","derived","日別集計へ使う時刻不明の記録のみ等。"]
    ],
    "transitions": [
      ["candidate","future","基準日と照合","当日の対象日が基準日より後","未来日を補完・観測済みにしない","system","app_core/caffeine_timing_service.py:135"],
      ["candidate","missing","観測した日の欄を確認","日記無しか有効なカフェイン欄無し","日記記録なし／カフェイン未明示とする","system","app_core/performance_analysis_service.py:301","performance-condition-analysis"],
      ["candidate","known","日別値を読み取る","対象日で有効な測定値あり","保存済み0か量帯へ分類","system","app_core/performance_analysis_service.py:310"],
      ["missing","imputed","欠測を0mg扱い","基準日内かつ設定有効","比較用のデータフレームだけ0にし、caffeine_recorded とは区別","system","app_core/caffeine_timing_service.py:137","substance-rhythm-analysis"],
      ["imputed","missing","欠測を比較から除外","設定変更後の再計算","元記録が無い扱いに戻す","user","pages/17_学習パフォーマンス・条件分析.py:434","performance-condition-analysis"],
      ["known","time-unavailable","時刻付き履歴を表示","明示時刻の摂取行が無い","日次合計は維持し時刻付き履歴は空表示","system","pages/16_カフェイン・運動分析.py:1344","substance-rhythm-analysis"],
      ["known","candidate","期間や基準日時が変わる","指定範囲を変更または日付更新","対象の観測状態を作り直す","system","pages/16_カフェイン・運動分析.py:333"]
    ]
  },
  {
    "id": "substance-residual-chart",
    "domain": "knowledge-life",
    "title": "成分の推定残存量の表示",
    "summary": "表示する成分と時刻付きの摂取データから曲線を作り、過去のモデル値を優先する。",
    "owner": "ページ16の fragment、selected_ids / 参照時刻 / 表示窓。曲線は保存しない",
    "screens": [
      "16"
    ],
    "ops": [
      "substance-residual-view"
    ],
    "er": [
      "substance-profile",
      "substance-intake",
      "substance-model-snapshot"
    ],
    "refs": [
      "pages/16_カフェイン・運動分析.py:429",
      "pages/16_カフェイン・運動分析.py:441",
      "pages/16_カフェイン・運動分析.py:471",
      "pages/16_カフェイン・運動分析.py:475",
      "app_core/substance_residual_service.py:52",
      "app_core/substance_residual_service.py:99"
    ],
    "states": [
      ["select","成分と時間窓の条件","session","表示対象成分・比較軸・範囲を選択。"],
      ["empty","選択成分なし","derived","selected_ids が空で案内だけ出す。"],
      ["resolved","摂取とモデルを選出中","process","各摂取の時刻と model_snapshot を使い、必要な日数を遡る。"],
      ["shown","比較曲線を表示","derived","日付・表示窓に応じた時系列。時刻なし合計は曲線と別扱い。"]
    ],
    "transitions": [
      ["select","empty","選択を空にする","選んだ成分が0件","推定計算に進まず表示条件を案内","user","pages/16_カフェイン・運動分析.py:471","substance-residual-view"],
      ["empty","select","成分を選ぶ","1つ以上にした","指定した成分・窓に更新","user","pages/16_カフェイン・運動分析.py:441"],
      ["select","resolved","表示の読み直し","対象成分・時間幅が決まる","候補日を遡り、時刻のある摂取だけ集める","system","pages/16_カフェイン・運動分析.py:475","substance-residual-view"],
      ["resolved","shown","残存量を描画","時刻とモデル係数を処理できた","摂取時モデルを優先し現在設定は補完・色・塗りに利用","system","app_core/substance_residual_service.py:52","substance-residual-view"],
      ["shown","select","軸・成分・表示窓を変更","利用者の切替","推定する基準と範囲を再計算","user","pages/16_カフェイン・運動分析.py:453"],
      ["shown","select","表示中に日付が変わる","reference_time.date が分析日と不一致","全体を再描画し対象日を更新","time","pages/16_カフェイン・運動分析.py:429"]
    ]
  },
  {
    "id": "performance-evidence",
    "domain": "knowledge-life",
    "title": "学習条件比較の証拠表示とキャッシュ",
    "summary": "比較の演算と表示の最低日数は独立し、対象やデータが変わるとキャッシュを破棄する。",
    "owner": "pages/17 Evidence 表の eligible と classify_evidence_level、session_state 所有キャッシュ",
    "screens": [
      "17"
    ],
    "ops": [
      "performance-condition-analysis"
    ],
    "er": [
      "condition-day-features",
      "condition-frame",
      "user-settings"
    ],
    "refs": [
      "pages/17_学習パフォーマンス・条件分析.py:434",
      "pages/17_学習パフォーマンス・条件分析.py:532",
      "pages/17_学習パフォーマンス・条件分析.py:555",
      "app_core/analysis_statistics.py:94",
      "app_core/performance_result_cache.py:73"
    ],
    "states": [
      ["query","指定条件の分析","session","期間・指標・対象・翌日指標などを選ぶ。"],
      ["derive","分析結果の取得・計算","process","フレームなどの署名を確認し既存結果を再利用か再計算する。"],
      ["none","結論表示なし","derived","比較の有効件数が8未満。別途の表示日数制限も適用する。"],
      ["explore","探索的","derived","有効件数8以上15未満。"],
      ["provisional","暫定的","derived","有効件数15以上30未満。"],
      ["comparable","比較可能","derived","有効件数30以上。"],
      ["table","表示と出力を構成","derived","比較と翌日指標、日別明細の表示用データ。"]
    ],
    "transitions": [
      ["query","derive","分析を確定","対象期間のフレームあり","署名が変わると古い結果の集合を外す","system","app_core/performance_result_cache.py:73","performance-condition-analysis"],
      ["derive","none","有効件数で分類","有効件数 < 8","表示上の分類を結論表示なしとする","system","app_core/analysis_statistics.py:94"],
      ["derive","explore","有効件数で分類","8 ≤ 有効件数 < 15","探索的の表示","system","app_core/analysis_statistics.py:100"],
      ["derive","provisional","有効件数で分類","15 ≤ 有効件数 < 30","暫定的の表示","system","app_core/analysis_statistics.py:102"],
      ["derive","comparable","有効件数で分類","30 ≤ 有効件数","比較可能の表示","system","app_core/analysis_statistics.py:104"],
      ["none","table","適格性を判定して表示","現在の最低日数と比較結果を確認","有効な明細を表示、最低日数で推定値を変えない","system","pages/17_学習パフォーマンス・条件分析.py:555"],
      ["explore","table","適格性を判定して表示","現在の最低日数で選別","見せる比較項目を絞り込む","system","pages/17_学習パフォーマンス・条件分析.py:555"],
      ["provisional","table","適格性を判定して表示","現在の最低日数で選別","見せる比較項目を絞り込む","system","pages/17_学習パフォーマンス・条件分析.py:555"],
      ["comparable","table","適格性を判定して表示","現在の最低日数で選別","見せる比較項目を絞り込む","system","pages/17_学習パフォーマンス・条件分析.py:555"],
      ["table","table","CSVを取得","対象の表の出力を選ぶ","日別明細または根拠表。日記・勉強等は更新しない","user","pages/17_学習パフォーマンス・条件分析.py:702","performance-condition-analysis"],
      ["table","query","範囲・指標・最低日数を変更","画面操作で条件を更新","対象を選び直し必要な計算のみ更新","user","pages/17_学習パフォーマンス・条件分析.py:532"]
    ]
  },
  {
    "id": "settings-form-patch",
    "domain": "knowledge-life",
    "title": "一般設定と兄弟フォームの版",
    "summary": "一般・サイドバー・目標日のフォームを別々に編集し、成功済みの自分の更新でだけ兄弟フォームの期待版を進める。",
    "owner": "settings/user_settings.json と Streamlit form_baseline / 期待版 / version",
    "screens": [
      "98"
    ],
    "ops": [
      "user-preferences"
    ],
    "er": [
      "user-settings",
      "form-baseline",
      "countdown-settings"
    ],
    "refs": [
      "pages/98_ユーザー設定.py:65",
      "pages/98_ユーザー設定.py:154",
      "pages/98_ユーザー設定.py:206",
      "app_core/settings_edit_service.py:12",
      "app_core/form_snapshot.py:37"
    ],
    "states": [
      ["baseline","現在の版でフォームを表示","session","元データと設定JSONの版を保持。"],
      ["draft","編集中の値を保持","session","一般・目標日・サイドバー各フォームの変更を別に保持。"],
      ["conflict","競合・入力不可","session","書込の期待版に一致しないか入力上の条件が未成立。"],
      ["written","設定パッチの保存済み","stored","送信した項目だけ反映し、他の設定を保持。"],
      ["reset","既定値を保存","stored","設定を初期値に戻し、対象のフォーム基準も破棄する。"]
    ],
    "transitions": [
      ["baseline","draft","設定を編集","対象のフォームが表示中","変更はそれぞれのフォームの入力に留まる","user","pages/98_ユーザー設定.py:65"],
      ["draft","written","設定パッチを送信","期待版が一致し入力条件を満たす","送信したキーだけを更新。画面の兄弟フォームを同時編集可能","user","app_core/settings_edit_service.py:12","user-preferences"],
      ["draft","conflict","設定の保存を拒否","期待版不一致または検証エラー","未保存の入力・別フォームの編集を保持","blocked","pages/98_ユーザー設定.py:50","user-preferences"],
      ["written","draft","兄弟フォーム基準を進める","兄弟の期待版が保存前の版に一致","同じ版から見ていたフォームだけ更新後の版を適用し入力を保つ","system","app_core/form_snapshot.py:37","user-preferences"],
      ["written","conflict","古い兄弟フォームの検知","保存前の版より外部変更が入り古い","画面を強制置換せず古いまま維持","system","app_core/form_snapshot.py:61"],
      ["conflict","baseline","入力を破棄して最新を再読込","明示ボタンを選ぶ","対象フォームの版を加算し新規初期化","user","pages/98_ユーザー設定.py:67"],
      ["baseline","reset","設定を初期値に戻す","初期化ボタンを選び保存が成立","一般設定の既定値を書き、一般・目標日・サイドバー基準を外す","user","pages/98_ユーザー設定.py:206","user-preferences"],
      ["reset","baseline","再描画","保存とフォーム破棄が成功","既定値を読み込みフォームを表示","system","pages/98_ユーザー設定.py:212"]
    ]
  },
  {
    "id": "settings-countdown",
    "domain": "knowledge-life",
    "title": "目標日表示の有効・日付差",
    "summary": "有効な目標日と日次画面で選んだ日付の差により、非表示・残り・当日・経過を表示する。",
    "owner": "settings/user_settings.json.countdown と pages/09 の target_date、残日数は派生値",
    "screens": [
      "09",
      "98"
    ],
    "ops": [
      "daily-countdown",
      "user-preferences"
    ],
    "er": [
      "user-settings",
      "countdown-settings",
      "countdown-display",
      "day"
    ],
    "refs": [
      "pages/09_今日の学習プラン.py:247",
      "pages/09_今日の学習プラン.py:852",
      "app_core/personalization_ui.py:37",
      "app_core/countdown_service.py:13"
    ],
    "states": [
      ["disabled","カウントダウン非表示","derived","無効、目標日なしまたは厳密なISO日付でない。"],
      ["pending","目標日を設定済み","stored","有効と目標日・表示名が正本にある。"],
      ["ahead","目標日まであと何日","derived","target_date－画面の選択日が正。"],
      ["equal","今日が目標日","derived","画面の選択日が目標日と同日。"],
      ["passed","目標日から何日","derived","画面の選択日が目標日より後。"]
    ],
    "transitions": [
      ["disabled","disabled","有効化の保存を拒否","目標日を選択していない","有効へ書き換えず入力を促す","blocked","app_core/personalization_ui.py:45","user-preferences"],
      ["disabled","pending","有効・目標日を保存","期待版に一致し日付入力あり","enabled=true とISO目標日を保存","user","app_core/personalization_ui.py:50","user-preferences"],
      ["pending","ahead","選択日の差を計算","目標日 > 画面の選択日","残り日数値を表示","system","app_core/countdown_service.py:30","daily-countdown"],
      ["pending","equal","選択日の差を計算","目標日 = 画面の選択日","当日表示に切り替える","system","app_core/countdown_service.py:33","daily-countdown"],
      ["pending","passed","選択日の差を計算","目標日 < 画面の選択日","経過日数値を表示","system","app_core/countdown_service.py:35","daily-countdown"],
      ["ahead","pending","日次画面の対象日を変更","利用者の対象日選択","同じ設定で差を再計算","user","pages/09_今日の学習プラン.py:852","daily-countdown"],
      ["equal","pending","日次画面の対象日を変更","利用者の対象日選択","同じ設定で差を再計算","user","pages/09_今日の学習プラン.py:852"],
      ["passed","pending","日次画面の対象日を変更","利用者の対象日選択","同じ設定で差を再計算","user","pages/09_今日の学習プラン.py:852"],
      ["pending","disabled","表示を無効化","設定で無効にし保存","値を表示せず、日次文書へは変更なし","user","app_core/personalization_ui.py:50","user-preferences"]
    ]
  },
  {
    "id": "home-navigability",
    "domain": "knowledge-life",
    "title": "ポータルとサイドバーのページ表示",
    "summary": "サイドバーで隠す状態と、ポータルからリンクできるかどうかを分けて示す。",
    "owner": "main.py の機能カード・ファイル存在判定、settings/user_settings.json.display.hidden_sidebar_pages と app_core.navigation",
    "screens": [
      "home",
      "sidebar",
      "98"
    ],
    "ops": [
      "home-navigation",
      "user-preferences"
    ],
    "er": [
      "user-settings"
    ],
    "refs": [
      "main.py:69",
      "main.py:258",
      "app_core/navigation.py:73",
      "app_core/personalization_ui.py:60"
    ],
    "states": [
      ["open","登録済み・表示対象","derived","サイドバーに載る。ポータル側は別に実ファイルを確認。"],
      ["hidden","サイドバーのみ非表示","stored","hidden_sidebar_pages に対象相対パスが入る。実体・記録・ポータルは保持。"],
      ["fixed","表示固定の入口","derived","ユーザー設定への入口は常に表示。ポータルは別の入口。"],
      ["preparing","ポータルの準備中表示","derived","ポータルの機能カードに対応する相対パスが無いか対象ファイルを確認できない。"]
    ],
    "transitions": [
      ["open","hidden","チェックを外して設定を保存","非表示にできる登録済みページ","相対パスを非表示配列へ。機能のアクセス権変更・記録削除はしない","user","app_core/personalization_ui.py:75","user-preferences"],
      ["hidden","open","設定で再表示","対象のチェックを入れて保存","対象の相対パスを非表示配列から外す","user","app_core/personalization_ui.py:82","user-preferences"],
      ["fixed","fixed","非表示指定を無効にする","ユーザー設定は表示固定の対象","無効な非表示指定はフィルタされる","blocked","app_core/navigation.py:80","home-navigation"],
      ["open","preparing","機能カードのリンクを判定","相対パスが空か対象ファイルが存在しない","カードの説明に「準備中」を付けてリンクを置かない","system","main.py:69","home-navigation"],
      ["preparing","open","再描画でリンクが揃う","相対パスと対象ファイルが存在","ポータルのカードが該当ページへ直接つなぐ","system","main.py:72","home-navigation"]
    ]
  },
  {
    "id": "home-summary-state",
    "domain": "knowledge-life",
    "title": "ホームの日次サマリーの表示状態",
    "summary": "基準日の日記と学習を集計し、概算学習記録だけ読めない場合もほかの集計は表示する。",
    "owner": "main.py の app_today / today / summary、オプション settings/demo_mode.json。表示用集計は保存しない",
    "screens": [
      "home"
    ],
    "ops": [
      "home-summary"
    ],
    "er": [
      "day",
      "session",
      "rough-row",
      "diary",
      "diary-cost",
      "demo-clock-settings"
    ],
    "refs": [
      "main.py:44",
      "main.py:49",
      "main.py:265",
      "app_core/app_clock.py:19"
    ],
    "states": [
      ["day","アプリの基準日を決める","derived","通常はローカル日付。デモで有効な固定日があれば固定日。"],
      ["read","対象日の正本を読む","process","当日の通常学習と日記、読み取り可能な概算学習記録。"],
      ["shown","その日のサマリー","derived","学習時間・換算金額・気分・天気・自己投資額を表示。"],
      ["partial","概算記録なしのサマリー","derived","概算側のエラーを表示し、通常学習と日記の集計を残す。"]
    ],
    "transitions": [
      ["day","read","ホームを開く","対象日が得られた","固定日モードなら基準日案内を表示し、当日の集計を開始","system","main.py:265","home-summary"],
      ["read","shown","集計が成立","概算が読める、または対象行無し","該当日の時間付き概算を通常学習時間に加える。換算金額は通常分","system","main.py:53","home-summary"],
      ["read","partial","概算学習の読込エラー","概算の OSError または ValueError","警告と通常学習・日記のサマリーを表示","blocked","main.py:49","home-summary"],
      ["shown","day","ホームを再描画","基準日や保存値が変化し再描画","同日の表示値を作り直す","system","main.py:269"],
      ["partial","day","修正後に再描画","読込みをやり直す","概算の取込を再試行","user","main.py:269"]
    ]
  },
  {
    "id": "clock-runtime",
    "domain": "knowledge-life",
    "title": "時計の描画、バックグラウンドと全画面",
    "summary": "時計はブラウザーの時刻を読み、表示裏に回ると更新を止め、全画面に失敗した場合は画面内拡大に切り替える。",
    "owner": "prolog_ui/clock/clock.js の timer / doc.hidden / fullscreenPending / .is-expanded。ブラウザー実行時のみ",
    "screens": [
      "24"
    ],
    "ops": [
      "clock-view"
    ],
    "er": [
      "clock-reading",
      "clock-pref"
    ],
    "refs": [
      "prolog_ui/clock/clock.js:130",
      "prolog_ui/clock/clock.js:144",
      "prolog_ui/clock/clock.js:160",
      "prolog_ui/clock/clock.js:225",
      "prolog_ui/clock/clock.js:244"
    ],
    "states": [
      ["normal","通常表示・更新中","session","ブラウザー時刻から秒境界の描画を予約する。"],
      ["hidden","非表示中・更新停止","session","doc.hidden により一時タイマーを解除、更新を保留。"],
      ["pending","全画面要求中","process","fullscreenPending=true。追加の操作を受付けない。"],
      ["full","ブラウザーの全画面","session","fullscreenElement が時計枠。"],
      ["expanded","画面内の拡大","session","全画面 API を使えない場合の is-expanded。"],
      ["ended","コンポーネント終了","session","タイマーとイベント購読を外す。"]
    ],
    "transitions": [
      ["normal","normal","秒境界で再描画","ページ可視","現在のブラウザー時刻で針・数字を更新","time","prolog_ui/clock/clock.js:130","clock-view"],
      ["normal","hidden","タブが非表示になる","doc.hidden","タイマーを解除して描画を行わない","system","prolog_ui/clock/clock.js:131","clock-view"],
      ["hidden","normal","可視化・復帰","visibilitychange / focus / pageshow で可視","古いタイマーを再開せず現在時刻から予約し直す","system","prolog_ui/clock/clock.js:241","clock-view"],
      ["normal","pending","全画面を選ぶ","重複要求無し","要求中のフラグを設定、テーマパネルは閉じる","user","prolog_ui/clock/clock.js:160","clock-view"],
      ["pending","full","全画面要求が成立","APIが使えコンポーネントが存続","ネイティブ全画面状態へ","system","prolog_ui/clock/clock.js:173","clock-view"],
      ["pending","expanded","全画面にできない","API無しまたは要求拒否","画面内の拡大クラスを付ける","system","prolog_ui/clock/clock.js:176","clock-view"],
      ["pending","pending","続けてクリック","fullscreenPending=true","現在の要求だけを処理","blocked","prolog_ui/clock/clock.js:161"],
      ["full","normal","全画面を終了","ブラウザーで終了または同じボタン","表示とARIAを戻す","user","prolog_ui/clock/clock.js:167"],
      ["expanded","normal","拡大を解除","同じ操作またはパネルが閉じているときEscape","is-expandedを外して表示を戻す","user","prolog_ui/clock/clock.js:225"],
      ["normal","ended","ページから離れる","コンポーネントを除去","予約・購読を解除","system","prolog_ui/clock/clock.js:248"]
    ]
  },
  {
    "id": "clock-browser-preferences",
    "domain": "knowledge-life",
    "title": "時計のパネル・表示とブラウザー保存",
    "summary": "テーマや秒表示はブラウザーの保存対象で、設定パネルの開閉と全画面は実行時の状態に留まる。",
    "owner": "ブラウザー localStorage `proloag-clock-preferences-v1` と clock.js の preferences / drawer.hidden",
    "screens": [
      "24"
    ],
    "ops": [
      "clock-preferences",
      "clock-view"
    ],
    "er": [
      "clock-pref",
      "clock-reading"
    ],
    "refs": [
      "prolog_ui/clock/clock.js:8",
      "prolog_ui/clock/clock.js:24",
      "prolog_ui/clock/clock.js:106",
      "prolog_ui/clock/clock.js:145",
      "prolog_ui/clock/clock.js:195",
      "prolog_ui/clock/clock.js:220"
    ],
    "states": [
      ["loaded","既定値または復元値","session","読込に失敗・値が不正なら既定の外観。"],
      ["closed","テーマパネル閉","session","現在の preferences を画面へ反映。"],
      ["open","テーマパネル開","session","テーマに応じ背景や色を選ぶ。"],
      ["simple","シンプル表示のアナログ／デジタル","derived","simple で display=digital のときだけデジタルの実効表示。"],
      ["styled","ロンドン・部屋の時計","derived","背景や色を切り替える。simpleのデジタル設定は保存されても効果なし。"],
      ["stored","ブラウザーに見た目を保存","stored","テーマ・背景・部屋色・表示方式・秒の選択のみ。"],
      ["volatile","画面内の値のみ保持","session","localStorage保存が使えない場合も今の外観は適用。"]
    ],
    "transitions": [
      ["loaded","closed","初期化を終える","保存値または既定値が読み込めた","パネルは初期状態で閉じ、値を描画へ反映","system","prolog_ui/clock/clock.js:237","clock-preferences"],
      ["closed","open","テーマ設定を開く","クリック","現テーマのボタンへフォーカスする","user","prolog_ui/clock/clock.js:195"],
      ["open","closed","閉じる／Escape／外側を押す","設定パネルが開いている","閉開状態はブラウザー保存値に入れない","user","prolog_ui/clock/clock.js:187"],
      ["open","simple","simple を選択","有効なテーマ選択","simple の現在の表示方式で描画する","user","prolog_ui/clock/clock.js:106","clock-preferences"],
      ["open","styled","london または room を選択","有効なテーマ・背景・配色","テーマ固有の選択肢を有効にする","user","prolog_ui/clock/clock.js:117","clock-preferences"],
      ["simple","stored","表示方式・秒を切り替える","ブラウザーの保存が書込可","設定値を保存して現在時刻で再描画","user","prolog_ui/clock/clock.js:207","clock-preferences"],
      ["styled","stored","テーマ・背景・色を選ぶ","ブラウザーの保存が書込可","設定値を保存して現在時刻で再描画","user","prolog_ui/clock/clock.js:211","clock-preferences"],
      ["simple","volatile","保存失敗","localStorageの利用ができない","画面内で設定を反映する","blocked","prolog_ui/clock/clock.js:24","clock-preferences"],
      ["styled","volatile","保存失敗","localStorageの利用ができない","画面内で設定を反映する","blocked","prolog_ui/clock/clock.js:24","clock-preferences"],
      ["stored","loaded","時計のページを開き直す","保存値が読める","有効な値だけを復元する","user","prolog_ui/clock/clock.js:8","clock-preferences"]
    ]
  }
];
