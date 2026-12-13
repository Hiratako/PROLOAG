export default [
  {
    "id": "mp3-source-work",
    "domain": "peripheral",
    "title": "MP3抽出の素材選択と一時領域",
    "summary": "確認済みの素材と画面の所有者を結び付け、変換条件の確定や一時領域の破棄を判断する。",
    "owner": "app_core/media_conversion.py の MediaManager._works[owner]／Source.id・identity・tracks と _preparing。プロセスメモリ＋OS一時ディレクトリ。",
    "screens": ["20"],
    "ops": ["mp3-conversion"],
    "er": ["media-conversion-source","media-conversion","media-conversion-output"],
    "refs": ["app_core/media_conversion.py:158","app_core/media_conversion.py:257","app_core/media_conversion.py:288","app_core/media_conversion.py:310","app_core/media_conversion.py:410","app_core/media_conversion.py:462","app_core/media_conversion.py:755"],
    "states": [
      ["empty","素材なし","session","ownerに対応する一時作業が無く、確認済みSourceがない。"],
      ["inspecting","素材を確認中","process","_preparingが素材の取得・調査を予約し、別処理を抑止する。"],
      ["checked","素材とトラック確認済み","session","_works[owner].sourceにsource.id・入力のidentity・トラック候補を保持する。"],
      ["released","一時作業を解放","derived","未使用の一時領域が置換・明示クリア・TTLで片づいた状態。利用者が取得した出力は別のファイル。"]
    ],
    "transitions": [
      ["empty","inspecting","ローカルファイルまたはアップロードを確認","素材を読み込めて該当画面の作業が空いている","選んだファイルのメディア情報を調べる。","user","app_core/media_conversion.py:374","mp3-conversion"],
      ["checked","inspecting","別の素材を確認","ownerの変換が実行中でない","新しい素材を検査し、確認できたら以前の一時作業を置き換える。","user","app_core/media_conversion.py:410"],
      ["inspecting","checked","検査が成功","素材とトラック情報を特定できる","現在のsource.idとidentityを固定する。","worker","app_core/media_conversion.py:424"],
      ["inspecting","empty","最初の素材の検査が失敗","以前の成功した一時作業がない","失敗した候補の一時ディレクトリを片づける。","worker","app_core/media_conversion.py:435"],
      ["checked","checked","変換開始直前の検査","source.idまたはファイルのidentityが不一致","変換を始めず素材の再確認を案内する。","blocked","app_core/media_conversion.py:475"],
      ["checked","released","一時作業のクリア","処理が実行中でない","一時フォルダーを取り除く。","user","app_core/media_conversion.py:755"],
      ["checked","released","一時作業の保持期限を超過","変換中ではなく、最後にアクセスしてから既定期限を過ぎた","一時作業と一時結果を解放する。","time","app_core/media_conversion.py:310"]
    ]
  },
  {
    "id": "mp3-conversion-job",
    "domain": "peripheral",
    "title": "MP3抽出ジョブの進行と中止",
    "summary": "確認したトラックを処理し、中止と検証済みMP3の確定を区別する。",
    "owner": "app_core/media_conversion.py の Job.status／Job.cancel。メモリで進行を管理し、変換結果はジョブの一時フォルダー。",
    "screens": ["20"],
    "ops": ["mp3-conversion"],
    "er": ["media-conversion","media-conversion-output"],
    "refs": ["app_core/media_conversion.py:22","app_core/media_conversion.py:178","app_core/media_conversion.py:462","app_core/media_conversion.py:538","app_core/media_conversion.py:612","app_core/media_conversion.py:684","app_core/media_conversion.py:719"],
    "states": [
      ["not-started","抽出ジョブなし","session","未確定の条件に対するJobは存在しない。"],
      ["starting","起動中","process","Job.status = starting。入力・トラック・ビットレート等を予約した。"],
      ["running","変換中","process","Job.status = running。FFmpegの進み具合を表示する。"],
      ["cancelling","中止処理中","process","Job.status = cancelling。cancelイベントをセットし子プロセスを止める。"],
      ["done","抽出成功","process","Job.status = done。確認済みの一時MP3を取得できる。"],
      ["cancelled","中止済み","process","Job.status = cancelled。未確定の変換出力を片づける。"],
      ["failed","失敗","process","Job.status = failed。起動失敗や入力・出力のエラーを表示する。"]
    ],
    "transitions": [
      ["not-started","starting","変換を開始","確認済み素材・音声トラック・ビットレートと操作IDが有効","条件と操作IDをJobに固定する。","user","app_core/media_conversion.py:462"],
      ["starting","starting","同じ操作を再送","同じoperation_idかつfingerprintが同じ","既存のジョブIDを返す。","system","app_core/media_conversion.py:478"],
      ["starting","running","FFmpegを起動","中止要求が届いていない","ジョブに子プロセスを対応付ける。","worker","app_core/media_conversion.py:561"],
      ["starting","failed","起動失敗","変換のワーカーを開始できない","失敗の結果を表示し、共有実行枠を解放する。","worker","app_core/media_conversion.py:533"],
      ["starting","cancelling","変換を中止","変換がACTIVE","cancelイベントをセットする。","user","app_core/media_conversion.py:684"],
      ["running","cancelling","変換を中止","変換がACTIVE","子プロセスの停止と一時出力の片づけへ進む。","user","app_core/media_conversion.py:684"],
      ["running","done","一時MP3を確定","変換成功、結果を調べて中止より先に確定できた","変換中のファイルを一時成果へ置き換える。","worker","app_core/media_conversion.py:612"],
      ["running","failed","変換または結果の確認失敗","子プロセス終了や成果の検査でエラー","エラーを保持し、未確定の結果を片づける。","worker","app_core/media_conversion.py:629"],
      ["cancelling","cancelled","停止して一時出力を整理","結果がまだ確定していない","未確定の出力を除く。完了確定済みの出力はdoneのまま。","worker","app_core/media_conversion.py:634"],
      ["failed","starting","条件を確認して再試行","確認済みの元素材が有効で、新しい開始操作を行う","新しいJobを作る。","user","app_core/media_conversion_ui.py:196"],
      ["cancelled","starting","もう一度変換","新しい開始操作が有効","次の変換Jobを作る。","user","app_core/media_conversion_ui.py:196"],
      ["done","done","MP3を取得（ダウンロード／指定先）","完了ジョブで、指定先への保存は同名ファイルが無い","成果を利用者へ渡す。宛先作成失敗時も、既存ファイルと一時成果を保持する。","user","app_core/media_conversion.py:694"]
    ]
  },
  {
    "id": "mp4-plan-status",
    "domain": "peripheral",
    "title": "MP4変換計画の確認と固定",
    "summary": "選択素材の検査から、保存先とトラックを固定した計画に対する同意までを追う。",
    "owner": "app_core/video_conversion.py の VideoManager._works[owner].source／plan.id・source_id・target・directory_identity、画面の確認済み操作。",
    "screens": ["20"],
    "ops": ["mp4-conversion"],
    "er": ["media-conversion-source","mp4-plan"],
    "refs": ["app_core/video_conversion.py:205","app_core/video_conversion.py:479","app_core/video_conversion.py:507","app_core/video_conversion.py:593","app_core/video_conversion.py:617","app_core/video_conversion_ui.py:190"],
    "states": [
      ["empty","確認済み素材なし","session","作業中のMKV素材がない。"],
      ["checked","MKVの情報を確認","session","作業領域が映像・音声・字幕トラックと入力版を持つ。"],
      ["planned","現在の出力計画あり","session","PlanにID・素材ID・出力先・トラック・条件・見込みを固定。"],
      ["confirmed","現在の計画で実行を確認","session","利用者が表示中の計画を確認し、開始操作IDを紐付ける。"],
      ["stale","素材・計画・宛先の再確認が必要","derived","startの照合で表示時の入力・計画・宛先や現在の用意状況が合わない。"]
    ],
    "transitions": [
      ["empty","checked","素材を確認","ローカルパスまたはアップロードを読み込める","トラックと入力の同一性を確定する。","user","app_core/video_conversion.py:479","mp4-conversion"],
      ["checked","planned","トラックと出力方法を選ぶ","使用する入力IDと設定が有効","新しいplan.idと保存先のidentity、見込みを表示する。","user","app_core/video_conversion.py:507"],
      ["planned","confirmed","表示した計画で変換を開始","現在の計画の確認欄が成立","同意した計画と操作IDを開始処理へ渡す。","user","app_core/video_conversion_ui.py:220"],
      ["confirmed","confirmed","同じ開始操作を再送","操作IDと計画IDが一致","同じジョブIDを返し、二重起動しない。","system","app_core/video_conversion.py:625"],
      ["confirmed","stale","開始前の再検査に失敗","計画ID、入力版、出力先、既存ファイル、空き容量等の条件が成立しない","当該計画では変換を開始せず、確認し直す。","blocked","app_core/video_conversion.py:630"],
      ["stale","checked","現行素材と宛先を確認し直す","入力を調べることができる","現在のトラックと版を使う次の計画を作成できる。","user","app_core/video_conversion.py:479"],
      ["planned","planned","別条件で計画を作り直す","トラック・出力条件・先のいずれかを変更","古い計画IDの承認では同じ操作を開始できない。","user","app_core/video_conversion.py:593"]
    ]
  },
  {
    "id": "mp4-conversion-job",
    "domain": "peripheral",
    "title": "MP4変換ジョブと完成先の確定",
    "summary": "一時出力を完成ファイルに切り替える時点と、中止後に実行枠を戻す時点を追う。",
    "owner": "app_core/video_conversion.py の Job.status／output_temp／output_path と共有変換枠。メモリのジョブ状態と独立した利用者指定のMP4。",
    "screens": ["20"],
    "ops": ["mp4-conversion"],
    "er": ["mp4-plan","media-conversion","media-conversion-output"],
    "refs": ["app_core/video_conversion.py:227","app_core/video_conversion.py:641","app_core/video_conversion.py:670","app_core/video_conversion.py:733","app_core/video_conversion.py:777","app_core/video_conversion.py:804","app_core/video_conversion.py:859"],
    "states": [
      ["starting","起動中","process","Job.status = starting。承認済み計画で共有枠を取得し、ジョブを作成。"],
      ["running","変換中","process","Job.status = running。一時出力へ書き込む。"],
      ["cancelling","中止・子プロセス待ち","process","Job.status = cancelling。終了しきっていない子プロセスの実行枠を保持する。"],
      ["done","指定先に完成","process","Job.status = done。検証済みMP4を指定先に確定した。"],
      ["failed","失敗","process","Job.status = failed。既存指定先を上書きせず、失敗情報を保持する。"],
      ["cancelled","中止済み","process","Job.status = cancelled。完成前に中止され一時出力を片づける。"]
    ],
    "transitions": [
      ["starting","running","FFmpegを起動","開始条件を満たし中止要求がない","一時出力と子プロセスをジョブに対応付ける。","worker","app_core/video_conversion.py:733"],
      ["starting","failed","ワーカー起動失敗","スレッドや実行準備の作成に失敗","開始操作の対応・実行枠と一時領域を整理する。","worker","app_core/video_conversion.py:653"],
      ["starting","cancelling","変換を中止","開始状態で中止の確認が入る","中止を予約する。","user","app_core/video_conversion.py:859"],
      ["running","cancelling","変換を中止","処理がACTIVE","中止が完了するまで実行枠を保持する。","user","app_core/video_conversion.py:859"],
      ["running","done","結果を検証して指定先に確定","一時出力と宛先が有効で、中止要求が先に成立していない","既存ファイルに上書きせず完成したMP4を確定する。","worker","app_core/video_conversion.py:777","mp4-conversion"],
      ["running","failed","処理・検査・最終確定で失敗","FFmpegや出力条件、競合検査等のエラー","失敗内容を記録し、一時出力を片づける。","worker","app_core/video_conversion.py:770"],
      ["cancelling","cancelling","子プロセスが停止処理後も生存","通常の直ちに終了できる条件を満たさない","実行枠を保ち、子プロセスを回収してから片づける。","system","app_core/video_conversion.py:807"],
      ["cancelling","cancelled","停止を確認し片づける","子プロセスが終了しており、完成出力はまだ確定していない","変換用の一時出力と共有枠を解放する。","worker","app_core/video_conversion.py:822"],
      ["failed","starting","計画を再確認して変換","素材・宛先を検査できて新しい開始操作を発行","新しいジョブを作る。","user","app_core/video_conversion.py:617"],
      ["cancelled","starting","新しい変換を開始","有効な計画と新操作を指定","新しいジョブを作る。","user","app_core/video_conversion.py:617"]
    ]
  },
  {
    "id": "transcription-job-status",
    "domain": "peripheral",
    "title": "文字起こしジョブの進行状態",
    "summary": "保存されたジョブ状態と、ロック・履歴照会で補われる中断表示を区別する。",
    "owner": "transcription_data/jobs/<job_id>/state.json の status。app_core/transcription.py の _state/history は中断・読取不能の表示を補う。",
    "screens": ["21","23"],
    "ops": ["transcription-run","memo-transcription"],
    "er": ["transcription-job","transcription-segment","transcription-checkpoint","audio-memo"],
    "refs": ["app_core/transcription.py:35","app_core/transcription.py:465","app_core/transcription.py:485","app_core/transcription.py:625","app_core/transcription_worker.py:295","app_core/transcription_worker.py:315","app_core/transcription_worker.py:405","app_core/transcription_worker.py:463","app_core/transcription_worker.py:562","app_core/transcription_worker.py:585"],
    "states": [
      ["starting","起動前後","stored","status = starting。ジョブの要求と状態を保存してワーカーを起動する。"],
      ["preparing","音声準備","stored","status = preparing。FFmpeg等で読み取りや聞き直し用の音声を準備する。"],
      ["loading","モデル準備","stored","status = loading。音声認識モデルを用意する。"],
      ["transcribing","文字起こし中","stored","status = transcribing。確定区間をsegments.jsonlへ追加する。"],
      ["cancelling","旧値の中止処理中","legacy","cancellingはACTIVEの受理値。現行中止ボタンはcancelマーカーを書き、ワーカーがcancelledを確定する。"],
      ["done","完了","stored","status = done。進捗1.0と認識区間数を保存。"],
      ["cancelled","中止済み","stored","status = cancelled。既に書き出した区間を利用できる。"],
      ["failed","処理失敗","stored","status = failed。エラー情報と、書き出し済みの結果が残る。"],
      ["interrupted","中断を検知","derived","起動から猶予時間を過ぎ、ワーカーロックがない作業の読取結果。履歴照会はstate.jsonを変更しない。"],
      ["unavailable","履歴を読めない","derived","履歴の読み込みに失敗して補う状態。新しい文字起こしの開始を止める。"]
    ],
    "transitions": [
      ["starting","preparing","ワーカーが入力準備を始める","ファイルの起動と開始要求が有効","準備中の状態を保存する。","worker","app_core/transcription_worker.py:315","transcription-run"],
      ["preparing","loading","音声準備が完了","入力と要求を照合でき、モデルが必要","モデルを準備する状態へ移る。","worker","app_core/transcription_worker.py:405"],
      ["loading","transcribing","モデルを読み込み終えた","モデル設定と実行環境が使える","認識処理を開始・再開する。","worker","app_core/transcription_worker.py:463"],
      ["transcribing","loading","GPUで処理を続行できない","対象のGPUエラーでCPUへ切り替えられる","同じモデルでCPU準備に戻り、完了区間と確定位置を保持する。","worker","app_core/transcription_worker.py:552"],
      ["transcribing","done","完了まで実行できた","中止マーカーを検査し、必要な区間が確定した","進捗1.0と認識区間数を記録する。","worker","app_core/transcription_worker.py:585"],
      ["starting","failed","認識準備で例外","ワーカーの初期処理に失敗","エラーの内容を保存する。","worker","app_core/transcription_worker.py:596"],
      ["preparing","failed","音声入力の準備で例外","素材移行・準備等が成立しない","失敗状態を保存する。","worker","app_core/transcription_worker.py:596"],
      ["loading","failed","モデル準備の例外","認識を開始できない","失敗状態を保存する。","worker","app_core/transcription_worker.py:596"],
      ["transcribing","failed","文字起こしの例外","認識を完了できない","エラーと既に書き出した有効区間を保持する。","worker","app_core/transcription_worker.py:596"],
      ["transcribing","cancelled","中止マーカーを検知","現行ジョブのcancel要求をワーカーが検知","途中までの確定区間を保持して終了する。","worker","app_core/transcription_worker.py:295"],
      ["preparing","cancelled","準備中の中止","cancelマーカーを検知","準備作業を終了させる。","worker","app_core/transcription_worker.py:295"],
      ["loading","cancelled","モデル準備中の中止","cancelマーカーを検知","ワーカーを中止する。","worker","app_core/transcription_worker.py:295"],
      ["cancelling","cancelled","旧表示の処理が停止","取消要求をワーカーが発見","中止済みの状態を保存する。","worker","app_core/transcription_worker.py:595"],
      ["starting","interrupted","ワーカー不在を検知","起動から猶予時間を過ぎ、ロックが解放されている","読取結果のみ中断にし、元の状態ファイルと確定済み部分を保持する。","system","app_core/transcription.py:465"],
      ["transcribing","interrupted","途中終了を検知","処理中の状態のままワーカーロックがない","ジョブを中断表示にして、途中結果を読めるようにする。","system","app_core/transcription.py:470"],
      ["interrupted","starting","入力を再指定して処理を開始","元ファイルを確認した上で新しい開始操作を行う","既存の履歴を保持し、次のジョブを作る。","user","app_core/transcription.py:509"],
      ["unavailable","unavailable","新しい認識を開始","既存履歴の処理状況を確定できない","開始しない。履歴を再読込するよう案内する。","blocked","app_core/transcription.py:494"],
      ["preparing","interrupted","ワーカーが終了したことを検知","状態がACTIVEで、ロックを取得でき起動猶予も過ぎた","画面の中断表示へ反映し、状態ファイルと確定済み結果を保持する。","system","app_core/transcription.py:465"],
      ["loading","interrupted","ワーカーが終了したことを検知","状態がACTIVEで、ロックを取得でき起動猶予も過ぎた","画面の中断表示へ反映し、状態ファイルと確定済み結果を保持する。","system","app_core/transcription.py:465"],
      ["cancelling","interrupted","ワーカーが終了したことを検知","状態がACTIVEで、ロックを取得でき起動猶予も過ぎた","画面の中断表示へ反映し、状態ファイルと確定済み結果を保持する。","system","app_core/transcription.py:465"],
      ["starting","cancelled","起動時に中止マーカーを発見","有効な中止要求がある","中止済みを記録し終了する。","worker","app_core/transcription_worker.py:309"]
    ]
  },
  {
    "id": "recognition-cancel-request",
    "domain": "peripheral",
    "title": "文字起こし・OCRの中止要求",
    "summary": "中止ボタンの要求ファイルと、ワーカーが終端状態を書き込むタイミングを追う。",
    "owner": "transcription_data/jobs/<job_id>/cancel と ocr_data/jobs/<job_id>/cancel の有無、対応する state.json.status。",
    "screens": ["21","22","23"],
    "ops": ["transcription-run","ocr-run","memo-transcription"],
    "er": ["transcription-job","ocr-job"],
    "refs": ["app_core/transcription.py:684","app_core/transcription_worker.py:295","app_core/ocr_service.py:484","app_core/ocr_worker.py:414","app_core/ocr_worker.py:486","app_core/audio_memo_service.py:779"],
    "states": [
      ["none","中止要求なし","derived","現行ジョブにcancelマーカーファイルが存在しない。"],
      ["marker","中止要求あり","stored","cancelマーカーを置いた。state.jsonの認識状態はワーカーの処理が追い付くまで保持される。"],
      ["acknowledged","中止を終端に記録","stored","ワーカーがstatus=cancelledを保存した。既に保存した有効な区間・ページは履歴で利用できる。"]
    ],
    "transitions": [
      ["none","marker","文字起こしを中止","認識ジョブがACTIVE","ジョブのcancelファイルを作成する。","user","app_core/transcription.py:684","transcription-run"],
      ["none","marker","OCRを中止","読み取りジョブがACTIVE","ジョブに中止要求を置く。","user","app_core/ocr_service.py:484","ocr-run"],
      ["none","marker","メモから認識を中止","メモが追跡しているジョブへ要求できる","対応する認識ジョブへ中止を伝える。","user","app_core/audio_memo_service.py:779","memo-transcription"],
      ["marker","acknowledged","認識ワーカーが停止","中止フラグを認識中の監視が見つける","中止を保存し、可能ならメモ状態を同期して終了する。","worker","app_core/transcription_worker.py:295"],
      ["marker","acknowledged","OCRワーカーが停止","確認処理または監視がキャンセルを検知","読み取り済み頁を保って中止済みを記録する。","worker","app_core/ocr_worker.py:486"],
      ["none","none","終端ジョブで中止を押す","当該状態がACTIVEではない","現ジョブの結果を維持する。","blocked","app_core/ocr_service.py:484"]
    ]
  },
  {
    "id": "transcription-checkpoint-status",
    "domain": "peripheral",
    "title": "文字起こしの確定区間とチェックポイント",
    "summary": "途中結果を見せる条件と、録音メモから別ジョブの再開に流用できる条件を分ける。",
    "owner": "transcription_data/jobs/<job_id>/{segments.jsonl,checkpoint.json}。再開時の新request.json.resume_fromとcheckpoint.copied_from。",
    "screens": ["21","23"],
    "ops": ["transcription-run","memo-transcription"],
    "er": ["transcription-job","transcription-segment","transcription-checkpoint","audio-memo"],
    "refs": ["app_core/transcription.py:60","app_core/transcription.py:93","app_core/transcription.py:117","app_core/transcription.py:153","app_core/transcription.py:636","app_core/transcription.py:688","app_core/transcription_worker.py:573","app_core/audio_memo_service.py:613"],
    "states": [
      ["empty","確定範囲なし","derived","チェックポイントの確定窓がまだない。"],
      ["committed","確定窓を記録","stored","checkpoint.jsonに元音声のハッシュ、認識条件署名、確定秒数と区間件数・バイト数・ハッシュを保存。"],
      ["partial","閲覧できる途中結果","derived","終端が失敗・中止・検出中断でも、読める確定区間は履歴に出せる。末尾の書込み途中の行は評価しない。"],
      ["eligible","再開元に使える","derived","録音メモの再試行に際し、旧ジョブの状態・条件と確定済み区間の署名を照合済み。"],
      ["copied","新ジョブに確定部分を引継ぎ","stored","新ジョブへ確定部分をコピーし、resume_fromとcopied_fromに旧ジョブIDを保存。"],
      ["rejected","再開に使えない","derived","元音声、設定、チェックポイントや確定範囲の内容が条件に合わない。"]
    ],
    "transitions": [
      ["empty","committed","認識窓を確定","完了分の所定の書き込みと同期が終わった","区間ファイルに合わせたチェックポイントを作る。","worker","app_core/transcription_worker.py:573","transcription-run"],
      ["committed","committed","次の窓を確定","後続の認識区間を書き出した","最新の確定位置と区間の情報を更新する。","worker","app_core/transcription_worker.py:573"],
      ["committed","partial","失敗・中止・中断として開く","処理は未完だが区間ファイルの有効な行がある","途中結果を表示できる。","system","app_core/transcription.py:688"],
      ["partial","eligible","メモから再試行","旧ジョブがfailed/cancelled/interrupted、同設定とチェックポイント照合が成立","新ジョブに引き継ぐ区間を確定する。","recovery","app_core/audio_memo_service.py:613","memo-transcription"],
      ["partial","rejected","確定範囲の検査に失敗","同じ素材・設定・保存済み区間を確認できない","その確定区間を流用せず、原本と履歴を保持する。","blocked","app_core/audio_memo_service.py:613"],
      ["eligible","copied","新ジョブを開始","新ジョブに利用できる有効な旧チェックポイントがある","保存済み区間の接頭部分と再開元IDを引き継ぐ。","recovery","app_core/transcription.py:153"],
      ["copied","committed","再開先で次の認識窓を確定","処理後の確定データを書き出せる","新ジョブの進捗として新しい確定窓を保存する。","worker","app_core/transcription_worker.py:573"]
    ]
  },
  {
    "id": "transcription-edit-revision",
    "domain": "peripheral",
    "title": "文字起こし原文の修正と字幕出力",
    "summary": "認識原文の確定、画面の下書き、修正ファイルの版と出力を分けて扱う。",
    "owner": "transcription_data/jobs/<job_id>/segments.jsonl・edits.json の texts/revision、画面 session_state.asr_drafts[job_id]。",
    "screens": ["21"],
    "ops": ["transcription-edit-export"],
    "er": ["transcription-segment","transcription-edits","transcription-export"],
    "refs": ["app_core/transcription.py:423","app_core/transcription.py:688","app_core/transcription.py:718","app_core/transcription_ui.py:219","app_core/transcription_ui.py:313","app_core/transcription_ui.py:337"],
    "states": [
      ["opened","原文と現在の修正を確認","derived","保存済み原文に既存修正を重ねた表示。"],
      ["draft","修正の下書きあり","session","ジョブと区間ID、開始時版を画面に紐付ける。"],
      ["blocked","版競合・有効条件不成立","derived","版が一致しない、処理中、対象の区間が不明等で修正を保存できない。"],
      ["saved","修正保存済み","stored","edits.json.textsへ書き込み、編集revisionを増やす。"],
      ["exported","出力を取得可能","derived","保存済み原文・修正をTXT・JSON・SRT・VTTに整形した結果。"]
    ],
    "transitions": [
      ["opened","draft","認識区間の本文を編集","編集する区間と現在の版が表示されている","下書きだけを更新する。","user","app_core/transcription_ui.py:219"],
      ["draft","saved","修正内容を保存","認識終了、同じ版かつ既知の区間ID","原文を維持して修正・編集版を更新する。","user","app_core/transcription.py:718"],
      ["draft","blocked","修正保存の条件に合わない","表示時と現在の編集版が異なる等","既存ファイルを保持し、下書きを持ったまま確認を求める。","blocked","app_core/transcription_ui.py:313"],
      ["blocked","opened","古い下書きを破棄して再確認","利用者が破棄を選んだ","保存されている最新版を読み直す。","user","app_core/transcription_ui.py:322"],
      ["opened","exported","結果を出力","保存済みの結果と形式を指定","現在の結果を選択形式でブラウザーから取得できる。","user","app_core/transcription_ui.py:337","transcription-edit-export"],
      ["saved","exported","修正後の結果を出力","新revisionで確定した本文を用いる","出力用テキスト・字幕に修正を反映する。","user","app_core/transcription.py:423"]
    ]
  },
  {
    "id": "ocr-job-status",
    "domain": "peripheral",
    "title": "OCRジョブと部分完了の判定",
    "summary": "入力・対象頁・読み取り方を固定して開始し、途中で止まっても確定した頁を利用できる。",
    "owner": "ocr_data/jobs/<job_id>/state.json の status。app_core/ocr_service.py の state はワーカー不在時の表示を補う。",
    "screens": ["22"],
    "ops": ["ocr-run","ocr-edit-export"],
    "er": ["ocr-job","ocr-page","ocr-block"],
    "refs": ["app_core/ocr_service.py:29","app_core/ocr_service.py:335","app_core/ocr_service.py:369","app_core/ocr_service.py:435","app_core/ocr_service.py:484","app_core/ocr_worker.py:423","app_core/ocr_worker.py:486","app_core/ocr_worker.py:515","app_core/ocr_worker.py:535"],
    "states": [
      ["starting","起動中","stored","status = starting。原本コピー、対象ページ、設定と起動操作を保存した。"],
      ["reading","ページを準備・読み取り中","stored","status = reading。文字層や画像認識を対象頁ごとに使う。"],
      ["loading","画像認識モデルの準備","stored","status = loading。OCRが必要になったときにモデルを読み、初回は調達する。全文字層だけなら不要。"],
      ["cancelling","旧値の中止処理中","legacy","cancellingはACTIVEの受理値。現行通常の中止はcancelマーカーを経てcancelledへ。"],
      ["done","全対象頁の読み取り完了","stored","status = done、進捗1.0。"],
      ["cancelled","中止済み","stored","status = cancelled。既に確定した頁を履歴から扱う。"],
      ["failed","処理失敗","stored","status = failed。エラーと既に保存した頁が残る。"],
      ["interrupted","中断を検知","derived","ワーカー不在を読取時に検査した結果。状態ファイルの原データは維持する。"]
    ],
    "transitions": [
      ["starting","reading","最初の対象頁へ進む","対象ファイル・指定頁・補正情報が有効","頁の準備・読み取りを開始する。","worker","app_core/ocr_worker.py:421","ocr-run"],
      ["reading","loading","画像認識が必要になる","文字層から読み取れない部分があり、モデル未準備","認識力を用意する。","worker","app_core/ocr_worker.py:515"],
      ["loading","reading","モデルが使える","モデル初期化に成功","該当ページや領域を読み取る。","worker","app_core/ocr_worker.py:435"],
      ["reading","reading","対象頁を一件確定","結果が作成されて頁ファイルへ保存できた","完了頁と進捗を更新し、次の頁を処理する。","worker","app_core/ocr_worker.py:453"],
      ["reading","done","全対象頁を処理","要求された頁のループを完了","完了をstate.jsonへ書く。","worker","app_core/ocr_worker.py:535"],
      ["reading","failed","処理で例外","原本・読み取り等に失敗","エラーと保存済みページを保持する。","worker","app_core/ocr_worker.py:542"],
      ["loading","failed","認識モデルの準備で例外","モデル初期化などが完了しない","失敗と理由を保存する。","worker","app_core/ocr_worker.py:542"],
      ["reading","cancelled","読み取り中に取消要求を発見","cancelマーカーや監視の停止条件が成立","確定済みの頁を残し、取消状態を記録する。","worker","app_core/ocr_worker.py:486"],
      ["loading","cancelled","準備中に取消要求を発見","cancelマーカーを監視が検知","モデル準備中の処理を停止する。","worker","app_core/ocr_worker.py:486"],
      ["cancelling","cancelled","中止要求を処理","ワーカーの取消処理が成立","中止済みを記録する。","worker","app_core/ocr_worker.py:538"],
      ["starting","interrupted","古い起動を照合","ワーカーのロックが無く、起動から猶予が経過","画面へ中断として表示し、元のファイルを保持する。","system","app_core/ocr_service.py:335"],
      ["reading","interrupted","読取中のプロセス消失","処理中の値のままワーカーのロックがない","完了頁を利用できる状態で中断と表示する。","system","app_core/ocr_service.py:340"],
      ["interrupted","starting","元ファイルを指定して再実行","確認済み入力で新しい操作を始める","新しいジョブを作る。旧の確定済み頁は履歴に残る。","user","app_core/ocr_service.py:369"],
      ["loading","interrupted","ワーカーが終了したことを検知","状態がACTIVEで、ロックを取得でき起動猶予も過ぎた","画面で中断を表示し、完了ページは保持する。","system","app_core/ocr_service.py:335"],
      ["cancelling","interrupted","ワーカーが終了したことを検知","状態がACTIVEで、ロックを取得でき起動猶予も過ぎた","画面で中断を表示し、完了ページは保持する。","system","app_core/ocr_service.py:335"],
      ["starting","cancelled","最初の頁より前に中止","中止要求を準備時点で検知","当該ジョブを中止済みにする。","worker","app_core/ocr_worker.py:486"]
    ]
  },
  {
    "id": "ocr-page-and-edits",
    "domain": "peripheral",
    "title": "OCRの頁確定・修正の版・出力",
    "summary": "確定済みの頁と利用者の編集を別に保存し、現在の版の文字列から結果を出力する。",
    "owner": "ocr_data/jobs/<job_id>/page-<number>.json/png・edits.json の revision/texts。session_state.ocr_drafts[job_id]。",
    "screens": ["22"],
    "ops": ["ocr-run","ocr-edit-export"],
    "er": ["ocr-page","ocr-block","ocr-edits","ocr-export"],
    "refs": ["app_core/ocr_worker.py:423","app_core/ocr_worker.py:453","app_core/ocr_service.py:488","app_core/ocr_service.py:529","app_core/ocr_service.py:574","app_core/ocr_ui.py:311","app_core/ocr_ui.py:414","app_core/ocr_ui.py:447"],
    "states": [
      ["pending","対象頁・未確定","derived","request.json.pagesにあるが、対応するページJSONをまだ保存していない。"],
      ["recognized","原文頁を保存済み","stored","page-<number>.jsonに原文、位置、手法等があり、確認画像とともに履歴から読める。"],
      ["draft","ブロック修正の下書き","session","ブロックIDと取得時の編集revisionに対応した下書き。"],
      ["conflict","修正の版が競合","derived","表示時の版が現行edits.jsonと一致しない。"],
      ["edited","修正保存済み","stored","edits.jsonのtextsに対象ブロックの修正、revisionの増分を保存。"],
      ["exportable","出力を取得できる","derived","認識原文と保存済み修正をTXT・Markdown・JSONへ整形する。"]
    ],
    "transitions": [
      ["pending","recognized","ページJSONを確定","認識処理が完了し、キャンセルを検査した","ページ画像、原文ブロック、番号と座標を保存する。","worker","app_core/ocr_worker.py:453","ocr-run"],
      ["pending","pending","頁の確定前に処理を中止","ページJSONをまだ保存していない","未処理頁は結果に含めず、別の完了頁を保持する。","worker","app_core/ocr_service.py:488"],
      ["recognized","draft","ブロック本文を編集","対象頁の認識原文を表示できる","ジョブと取得時revisionに紐づく下書きへ書く。","user","app_core/ocr_ui.py:311","ocr-edit-export"],
      ["draft","edited","修正文を保存","ジョブ非実行中、最新と版が一致し、ブロックIDが有効","原文頁を保持したまま修正文と編集版を保存する。","user","app_core/ocr_service.py:529"],
      ["draft","conflict","別の操作が修正済み","編集revisionが一致しない","保存済みの修正と元の頁を保持する。","blocked","app_core/ocr_service.py:535"],
      ["conflict","recognized","下書きを破棄して開き直す","利用者が破棄を選ぶ","画面を保存済みの結果に戻す。認識原文と現行修正を表示する。","user","app_core/ocr_ui.py:423"],
      ["recognized","exportable","保存結果からファイルを作成","処理済み頁と出力形式を選べる","保存された内容を選んだ形式へ整形する。","user","app_core/ocr_service.py:574"],
      ["edited","exportable","修正済み本文を出力","保存結果と現在の修正が取得できる","表示用の修正を選択した形式へ反映する。","user","app_core/ocr_ui.py:447"]
    ]
  },
  {
    "id": "recognition-history-cleanup",
    "domain": "peripheral",
    "title": "認識履歴を保持する条件と削除",
    "summary": "ジョブの履歴読取と、実行中・別の正本に出典として使われる記録の削除可否を分ける。",
    "owner": "transcription_data/jobs/<job_id>/、ocr_data/jobs/<job_id>/。ASRの場合は transcription_data/memos/<memo_id>/memo.json の存在も参照。",
    "screens": ["21","22"],
    "ops": ["transcription-history-delete","ocr-history-delete"],
    "er": ["transcription-job","ocr-job","audio-memo"],
    "refs": ["app_core/transcription.py:485","app_core/transcription.py:795","app_core/ocr_service.py:354","app_core/ocr_service.py:560"],
    "states": [
      ["active","実行中の履歴","derived","ジョブを参照でき、statusがACTIVE。"],
      ["closed","停止済み・終端の履歴","derived","成功・失敗・中止等の終端で、もうワーカーが処理していない。"],
      ["protected","録音メモが参照する履歴","derived","ASRのaudio_memo_idに対応する録音メモが存続する。"],
      ["unavailable","履歴の読取不能","derived","ASRは読めない項目をブロック表示、OCRは通常の不正行を除外し権限エラーは伝える。"],
      ["deleted","ジョブディレクトリを削除","derived","削除が許された当該ジョブと付属データが履歴から消えた。"]
    ],
    "transitions": [
      ["active","active","処理中の履歴を削除","状態がACTIVE","履歴を維持し、中止を促す。","blocked","app_core/ocr_service.py:560"],
      ["active","closed","ワーカーが終端へ進む","完了または停止の状態を確認","認識済み結果を履歴として見られる。","worker","app_core/transcription_worker.py:585"],
      ["closed","protected","文字起こし履歴を削除しようとする","メモに対応するmemo.jsonがある","録音メモとの対応を守り、履歴を残す。","blocked","app_core/transcription.py:803"],
      ["closed","deleted","文字起こし履歴を削除","ジョブがACTIVEでなく、存在する録音メモから保護されていない","確認したジョブディレクトリを除く。","user","app_core/transcription.py:795","transcription-history-delete"],
      ["closed","deleted","画像・PDFの履歴を削除","OCRジョブがACTIVEでない","対象ジョブフォルダーを除く。","user","app_core/ocr_service.py:560","ocr-history-delete"],
      ["unavailable","unavailable","読めない状態で再実行を要求","ASRの履歴が処理中か確かめられない","新規起動を抑止し、履歴の再確認を案内する。","blocked","app_core/transcription.py:494"],
      ["unavailable","closed","保存済み履歴を再読込","再び状態ファイルを読め、すでに終端","最新の状態で表示を組み直す。","recovery","app_core/transcription.py:485"],
      ["protected","closed","録音メモとジョブの対応を確認し直す","世代間の照合で関連する録音メモがもう存在しない","認識ジョブ側の削除可否を再判断できる。","system","app_core/transcription.py:803"]
    ]
  },
  {
    "id": "browser-memo-capture",
    "domain": "peripheral",
    "title": "ブラウザー録音の保存と再送",
    "summary": "同じブラウザー録音に同じcapture IDを使い、保存確認・エラー・再試行を扱う。",
    "owner": "app_core/audio_memo_ui.py の session_state.audio_memo_captures、transcription_data/memos/<memo_id>/memo.json と audio.wav。",
    "screens": ["23"],
    "ops": ["browser-recording"],
    "er": ["audio-memo","audio-memo-wav","audio-memo-deleted"],
    "refs": ["app_core/audio_memo_ui.py:82","app_core/audio_memo_ui.py:96","app_core/audio_memo_ui.py:112","app_core/audio_memo_service.py:305","app_core/audio_memo_service.py:312","app_core/audio_memo_service.py:337"],
    "states": [
      ["empty","ブラウザー録音待ち","session","audio_inputから保存対象のWAVがまだ届いていない。"],
      ["captured","録音とcapture IDがある","session","受け取った録音の同一性に対応するcapture_idを保持する。"],
      ["recorded","原音とメモを保存済み","stored","audio.wavとmemo.jsonが存在し、認識前のmemo.status=recordedを記録した。"],
      ["error","録音の保存エラー","session","同一録音のエラーを画面に覚え、WAV取得と同じ操作の再試行を案内する。"],
      ["deleted","以前のメモの削除済み印","stored","同じmemo_idに.deleted/<memo_id>.jsonがある。元の録音入力から同じメモを再作成できない。"]
    ],
    "transitions": [
      ["empty","captured","ブラウザー録音が届く","対象録音のWAVを取得できる","録音の同一性に対応するcapture IDを予約する。","external","app_core/audio_memo_ui.py:96","browser-recording"],
      ["captured","recorded","録音を保存","音声形式・長さを検査し、同一データであることを確認できる","原音と録音メモを保存し、メモIDを表示する。","system","app_core/audio_memo_service.py:305"],
      ["captured","error","保存できない","識別子、元WAV、書込環境等の検査に失敗","画面のWAVを保持し保存失敗を表示する。","system","app_core/audio_memo_ui.py:103"],
      ["error","captured","同じ録音を再試行","利用者が再試行を選び、ブラウザー録音が保持されている","同じcapture IDで保存を再開する。","user","app_core/audio_memo_ui.py:129"],
      ["recorded","recorded","同じ録音データを再送","同じcapture IDと音声ハッシュ、原音の内容が同じ","既存メモを返す。","system","app_core/audio_memo_service.py:321"],
      ["deleted","deleted","削除済みの同じ音声を保存","capture IDに対応する削除印がある","同じメモを復活させず、新しい録音を案内する。","blocked","app_core/audio_memo_service.py:316"]
    ]
  },
  {
    "id": "long-recording-status",
    "domain": "peripheral",
    "title": "Windows録音ワーカーの開始から停止",
    "summary": "録音台帳の状態と、停止要求中または読取不能を知らせる画面表示を区別する。",
    "owner": "transcription_data/recordings/<recording_id>/recording.json の status。long_recording.py の _view/history はコピー側の状態を補う。",
    "screens": ["23"],
    "ops": ["long-recording-capture","long-recording-import"],
    "er": ["recording","recording-control","recording-chunk","audio-memo"],
    "refs": ["app_core/long_recording.py:30","app_core/long_recording.py:214","app_core/long_recording.py:246","app_core/long_recording.py:299","app_core/long_recording.py:324","app_core/long_recording.py:351","app_core/recording_worker.py:367","app_core/recording_worker.py:420","app_core/recording_worker.py:465"],
    "states": [
      ["starting","ワーカーを起動中","stored","status = starting。入力設定と所有者、空の区間台帳を保存した。"],
      ["recording","マイクから録音中","stored","status = recording。PCMを受け取り、WAV断片を確定する。"],
      ["paused","録音を一時停止","stored","status = paused。区間を保持し、再開要求を待つ。"],
      ["stopping","停止要求を処理中","derived","画面側がstop受付直後にstoppingを返す。台帳のACTIVE分類にも受理値がある。"],
      ["stopped","利用者が停止","stored","status = stopped。取り込める確定断片を保存した。"],
      ["done","設定した上限まで録音完了","stored","status = done。上限到達で終端情報を保存する。"],
      ["failed","開始できない","stored","status = failed。起動や準備で録音を開始できなかった。"],
      ["interrupted","記録が中断","stored","ワーカーや復旧処理が書くstatus = interrupted。初期の死活判定で同じ語を暫定表示する場合もある。"],
      ["unavailable","録音状態を読めない","derived","履歴読み出しの失敗を補った表示。録音が進行中か判断できず新規開始を抑止する。"]
    ],
    "transitions": [
      ["starting","recording","録音入力を開く","アプリ本体・録音設定が有効で、異なる制御要求が無い","ワーカーとマイクの進行状態を記録する。","worker","app_core/recording_worker.py:378","long-recording-capture"],
      ["starting","paused","開始時点で一時停止の要求","当該録音の最新版のdesiredがpaused","待機可能な状態として台帳に書く。","worker","app_core/recording_worker.py:381"],
      ["recording","paused","一時停止を適用","制御ファイルの最新要求がpaused","確定済みの区間と一時停止イベントを保持する。","worker","app_core/recording_worker.py:420"],
      ["paused","recording","録音を再開","要求がrecordingで有効な音声入力が開ける","新しい受取りを始め、再開イベントを記録する。","worker","app_core/recording_worker.py:433"],
      ["recording","stopping","停止を要求","現行録音が終端でない","制御要求を書き換え、停止中の表示を返す。","user","app_core/long_recording.py:324"],
      ["paused","stopping","一時停止中に停止を要求","現行録音が終端でない","停止要求を予約する。","user","app_core/long_recording.py:324"],
      ["stopping","stopped","要求により停止・最終保存","所定の停止要求をワーカーが確認","入力を閉じて確定できる区間を台帳へ書き、メモ取り込みを試す。","worker","app_core/recording_worker.py:465"],
      ["starting","stopped","開始前に停止要求を確認","既にdesiredがstopped","録音を開始せず停止として整理する。","worker","app_core/recording_worker.py:381"],
      ["recording","done","録音上限に達する","予定した録音フレーム数等が上限に達した","最終状態を保存してメモへ取り込む。","worker","app_core/recording_worker.py:438"],
      ["starting","failed","ワーカー起動または録音開始に失敗","入力の読み取りを開始できない","保存可能なエラー情報を保持する。","worker","app_core/long_recording.py:319"],
      ["recording","interrupted","入力途絶・容量・処理障害","続行できる録音条件を失う","途中の原音と確定済み区間を残す。","worker","app_core/recording_worker.py:405"],
      ["paused","interrupted","録音ワーカーが停止","状態がACTIVEのまま、実プロセスを確認できない","中断表示と復旧案内を出せる。復旧を明示すると台帳を確定する。","system","app_core/long_recording.py:214"],
      ["interrupted","interrupted","保存済み音声を復旧","ワーカー不在を確認し、区間を再検査できる","復元可能な断片を取り込み、録音台帳を更新する。","recovery","app_core/long_recording.py:351","long-recording-import"],
      ["unavailable","unavailable","新しいPC録音を開始","既存台帳の読取不能により同時実行を判断できない","新規録音開始を抑止する。","blocked","app_core/long_recording.py:282"]
    ]
  },
  {
    "id": "long-recording-control",
    "domain": "peripheral",
    "title": "Windows録音の制御要求",
    "summary": "希望する操作だけを制御ファイルで進め、実際に録音が切り替わったかは録音台帳で分かる。",
    "owner": "transcription_data/recordings/<recording_id>/control.json の desired と revision。recording.json の status と別。",
    "screens": ["23"],
    "ops": ["long-recording-capture"],
    "er": ["recording","recording-control"],
    "refs": ["app_core/long_recording.py:311","app_core/long_recording.py:324","app_core/recording_worker.py:367","app_core/recording_worker.py:420","app_core/recording_worker.py:433"],
    "states": [
      ["record","録音する要求","stored","desired = recording。登録直後の要求はrevision=0。"],
      ["pause","一時停止する要求","stored","desired = paused。前と異なる要求を書いたときにrevisionが増える。"],
      ["stop","停止する要求","stored","desired = stopped。同じ録音を再びrecordingへ戻す要求は許されない。"]
    ],
    "transitions": [
      ["record","pause","一時停止を選ぶ","録音が終端に達しておらず、停止要求も未登録","最新の希望状態と変更日時を保存する。","user","app_core/long_recording.py:324"],
      ["pause","record","再開を選ぶ","同じ録音で停止要求を出していない","新しい要求、revision、日時を保存する。","user","app_core/long_recording.py:336"],
      ["pause","stop","停止を選ぶ","録音が終端でない","停止要求と増やしたrevisionを保存する。","user","app_core/long_recording.py:348"],
      ["record","stop","停止を選ぶ","録音が終端でない","最新の希望をstoppedにする。","user","app_core/long_recording.py:348"],
      ["stop","stop","同じ録音に一時停止・再開を送る","既存のdesiredがstopped","値を保持し、停止を取り消さない。","blocked","app_core/long_recording.py:333"],
      ["record","record","同じ要求を再送","最新のdesiredと送った値が同じ","revisionを増やさない。","system","app_core/long_recording.py:335"]
    ]
  },
  {
    "id": "long-recording-chunks",
    "domain": "peripheral",
    "title": "録音断片の確定・復旧とメモへの取り込み",
    "summary": "原音の断片、台帳で確認できる確定状態、取り込み済みメモを分けて扱う。",
    "owner": "transcription_data/recordings/<recording_id>/chunks と recording.json の segments・memo_id・import_error。取り込み先は同IDのtranscription_data/memos。",
    "screens": ["23"],
    "ops": ["long-recording-capture","long-recording-import"],
    "er": ["recording","recording-chunk","audio-memo","audio-memo-wav"],
    "refs": ["app_core/recording_worker.py:90","app_core/recording_worker.py:110","app_core/recording_worker.py:150","app_core/recording_worker.py:160","app_core/recording_worker.py:299","app_core/audio_memo_service.py:401","app_core/audio_memo_service.py:415"],
    "states": [
      ["writing","保存途中の音声","process","受け取った音声を一時PCMへ書いている。"],
      ["manifested","WAV断片と台帳を確定","stored","対象のWAV、フレームとSHA-256等が台帳に登録されている。"],
      ["unconfirmed","未登録のWAV・中断断片を検出","derived","原音ファイルと台帳の確定地点が異なり、復旧に向けた照合が必要。"],
      ["imported","録音メモへ取り込み済み","stored","断片からまとめた原音と同じIDの録音メモを作り、台帳にmemo_idを保持。"],
      ["import-error","原音保存済み・メモ取込失敗","stored","録音の状態と断片を保持し、録音台帳にimport_errorを記録。"]
    ],
    "transitions": [
      ["writing","manifested","断片の保存を確定","保存可能なフレームがあり、入力と整合する","WAVを確定し、台帳に順序・フレーム・ハッシュを追記する。","worker","app_core/recording_worker.py:110"],
      ["manifested","writing","次の録音区間を受ける","録音を続ける条件がある","次の断片へ音声を蓄積する。","worker","app_core/recording_worker.py:438"],
      ["writing","unconfirmed","書き込みの途中で中断","記録した範囲と現物がそろっていない","現物の断片を保持し、復旧へつなぐ。","system","app_core/recording_worker.py:160"],
      ["unconfirmed","manifested","保存できた断片を復旧","復旧処理でフレーム・ハッシュと断片を照合できる","確認できた範囲を台帳へ反映する。","recovery","app_core/recording_worker.py:160","long-recording-import"],
      ["manifested","imported","確定した音声をメモへ取り込む","対象録音の断片・台帳が一致し、同じメモIDに取り込める","原音WAVを結合し、メモIDを台帳へ書く。","worker","app_core/recording_worker.py:299"],
      ["manifested","import-error","取り込み処理が失敗","結合・版・書き込みなどに不整合がある","原音と台帳を残し、取込エラーを示す。","worker","app_core/recording_worker.py:299"],
      ["import-error","imported","履歴から復旧・再取り込み","断片と保存先を検証して取り込める","同じ録音IDのメモへ反映する。","recovery","app_core/long_recording.py:351"],
      ["imported","imported","同じ録音を取り込み直す","メモIDと原音・該当録音の署名が一致","同じメモを返し、二重に作らない。","system","app_core/audio_memo_service.py:415"]
    ]
  },
  {
    "id": "memo-status",
    "domain": "peripheral",
    "title": "録音メモの認識ジョブと再試行",
    "summary": "保存済み原音、認識開始の予約、既存ジョブとの照合、終端の取り込みを一つずつ追う。",
    "owner": "transcription_data/memos/<memo_id>/memo.json の status／start_operation_id／start_settings／job_id。ジョブの現在情報は _view が重ねる。",
    "screens": ["23","21"],
    "ops": ["browser-recording","long-recording-import","memo-transcription"],
    "er": ["audio-memo","audio-memo-wav","transcription-job","transcription-checkpoint","audio-memo-original"],
    "refs": ["app_core/audio_memo_service.py:201","app_core/audio_memo_service.py:266","app_core/audio_memo_service.py:580","app_core/audio_memo_service.py:598","app_core/audio_memo_service.py:645","app_core/audio_memo_service.py:716","app_core/audio_memo_service.py:729","app_core/audio_memo_service.py:757","app_core/audio_memo_service.py:779"],
    "states": [
      ["recorded","原音を保存済み","stored","status = recorded。認識ジョブIDはまだ無い。"],
      ["reserved","認識開始を予約","stored","status = starting、start_operation_idと設定を保存、job_idは一時的にnull。"],
      ["linked","認識ジョブに紐付く","stored","job_idで同じ要求へ照会できる。preparing/loading/transcribing等を認識ジョブから同期する。"],
      ["settled","認識の終端を同期済み","stored","done/failed/cancelled/interruptedを対応ジョブから記録済み。部分結果を含む原文履歴があり得る。"],
      ["start-failed","認識を起動できない","stored","status = start_failed。既に作成済みの同一操作も発見できなかった。"],
      ["interrupted","予約結果を確定できない","stored","status = interrupted。予約を確認してもジョブ未発見、又は開始確認を利用者が止めた。"],
      ["unavailable","リンクした認識状態を読めない","derived","_viewがunavailableを返して状態の確認を促す。処理中に準じて扱う。"]
    ],
    "transitions": [
      ["recorded","reserved","原音で認識を開始","認識設定の種類が有効で、開始するメモの版と状態を取得できる","開始操作IDと同じ設定を保存する。","user","app_core/audio_memo_service.py:645","memo-transcription"],
      ["reserved","linked","開始済みジョブの確認・関連づけ","操作IDとメモIDが一致するジョブがあるか、原音ハッシュの検査と新規起動に成功","ジョブIDをメモへ保存する。","system","app_core/audio_memo_service.py:598"],
      ["reserved","reserved","開始要求をもう一度受ける","同じ操作IDかつ同じ設定で結果確認中","既存の予約を再利用し、重複起動を防ぐ。","system","app_core/audio_memo_service.py:672"],
      ["reserved","start-failed","認識の開始に失敗","該当する操作IDのジョブも見付からない","起動失敗の内容と原音・メモを保持する。","worker","app_core/audio_memo_service.py:709"],
      ["reserved","interrupted","予約を照合しても起動を確認できない","45秒を過ぎ、開始プロセスが予約中でなく同じ操作IDのジョブも無い","中断と確認結果を保存し、同設定の再試行を案内する。","time","app_core/audio_memo_service.py:757"],
      ["reserved","interrupted","開始の確認を中止","実際のジョブIDが無いことをロック下で再確認できた","開始操作IDと設定を外し、原音を残す。","user","app_core/audio_memo_service.py:779"],
      ["linked","linked","認識の進行状況を照会","別の操作に切り替わっておらずジョブがACTIVE","同じジョブの状態を更新する。","worker","app_core/audio_memo_service.py:729"],
      ["linked","settled","終了した認識を反映","同じジョブから終端結果を読み出せる","ジョブID別の原文履歴を取り込み、編集済み本文を保持する。","worker","app_core/audio_memo_service.py:738"],
      ["linked","unavailable","関連を検証できない","状態や対応要求を読めず認識結果を確定できない","原音とメモを維持し、確認が必要と表示する。","system","app_core/audio_memo_service.py:266"],
      ["start-failed","reserved","開始を再試行","原音の状態と最新条件を検査できる","同じ正当な操作を照合するか新しい操作IDを作る。","recovery","app_core/audio_memo_service.py:645"],
      ["interrupted","reserved","原音から認識をやり直す","開始要求の取り止め有無と設定を確認できる","操作の再確認または新規開始を行う。","recovery","app_core/audio_memo_service.py:645"],
      ["settled","reserved","認識を再試行","認識が終端で、新しい開始操作を選んだ","失敗・中止・中断で有効な旧チェックポイントがあれば引き継ぐ。","recovery","app_core/audio_memo_service.py:656"]
    ]
  },
  {
    "id": "memo-original-and-text",
    "domain": "peripheral",
    "title": "録音メモの認識原文を採用する条件",
    "summary": "終端ごとの結果を履歴に足し、完了原文と非空の部分原文を条件に応じて採用する。",
    "owner": "transcription_data/memos/<memo_id>/memo.json の original_versions／original_status／original_job_id／original_text。",
    "screens": ["23"],
    "ops": ["memo-transcription","memo-edit-text"],
    "er": ["audio-memo","audio-memo-original","audio-memo-text","transcription-job","transcription-segment"],
    "refs": ["app_core/audio_memo_service.py:337","app_core/audio_memo_service.py:472","app_core/audio_memo_service.py:514","app_core/audio_memo_service.py:546","app_core/audio_memo_service.py:729"],
    "states": [
      ["no-original","原文の採用なし","derived","まだ認識を終えていないか、採用できる非空の原文が無い。"],
      ["partial-original","部分原文を採用","stored","非空の失敗・中止・中断結果を保つ。original_statusにジョブの実際の終端を記録。"],
      ["done-original","完了原文を採用","stored","original_status=doneで、原文と元ジョブを記録する。"]
    ],
    "transitions": [
      ["no-original","no-original","終了ジョブの結果が空","結果が非重複でも認識本文が空","ジョブ別履歴とlatest_result_emptyを更新する。","worker","app_core/audio_memo_service.py:740"],
      ["no-original","partial-original","非空の途中結果を取得","これより前に完了原文が採用されていない","原文・元ジョブ・終端状態を控え、本文が未編集なら反映する。","worker","app_core/audio_memo_service.py:745"],
      ["no-original","done-original","正常に終えた認識の原文を取得","非空の完了結果で、同ジョブの履歴が未登録","完了した原文を採用し、条件が合えば本文を更新する。","worker","app_core/audio_memo_service.py:740"],
      ["partial-original","done-original","再試行から完了原文を取得","非空の終了結果がdone","完了結果を原文として採用する。","worker","app_core/audio_memo_service.py:745"],
      ["done-original","done-original","後のジョブから失敗・中止等の結果","成功原文を既に採用している","履歴を追記し、採用済み完了原文を維持する。","worker","app_core/audio_memo_service.py:745"],
      ["done-original","done-original","別の認識から完了した原文を得る","同じメモの別ジョブで非空のdone結果が届いた","終了の履歴を追記し、今回の原文とジョブIDを採用する。","worker","app_core/audio_memo_service.py:745"]
    ]
  },
  {
    "id": "memo-text-origin",
    "domain": "peripheral",
    "title": "録音メモ本文の由来と編集済みフラグ",
    "summary": "原文の認識結果を採用する条件と独立して、本文を自動で差し替えられる時点を示す。",
    "owner": "transcription_data/memos/<memo_id>/memo.json の text_edited／text／revision。認識原文の掲載元は別の original_job_id。",
    "screens": ["23"],
    "ops": ["memo-transcription","memo-edit-text"],
    "er": ["audio-memo","audio-memo-original","audio-memo-text"],
    "refs": ["app_core/audio_memo_service.py:337","app_core/audio_memo_service.py:472","app_core/audio_memo_service.py:546","app_core/audio_memo_service.py:740"],
    "states": [
      ["unmodified","本文は未編集","stored","text_edited=false。録音時は空の本文。採用された認識原文を本文にも反映できる。"],
      ["manual","本文を編集済み","stored","text_edited=true。タイトルだけを変えた場合と区別し、次に原文を採用しても今の本文を保持する。"]
    ],
    "transitions": [
      ["unmodified","unmodified","採用原文を本文へ反映","新しい有効な原文を採用でき、利用者が本文を変えていない","本文を更新してrevisionを増やし、TXTの反映へ進む。","worker","app_core/audio_memo_service.py:745","memo-transcription"],
      ["unmodified","unmodified","タイトルだけを編集","確認した版でタイトルだけ確定し本文は同じ","タイトルは変わり、本文の変更フラグはfalseのまま。","user","app_core/audio_memo_service.py:561"],
      ["unmodified","manual","本文を変更して保存","内容が有効で、編集版の照合に通る","手で編集した本文と版を保存し、text_edited=trueにする。","user","app_core/audio_memo_service.py:561","memo-edit-text"],
      ["manual","manual","新しい認識原文を採用","メモが同じジョブ操作を照合でき、原文の採用条件を満たす","原文または原文履歴を更新し、利用者の本文を保持する。","worker","app_core/audio_memo_service.py:745"],
      ["manual","manual","本文をさらに編集","同じメモの現在版と照合でき、変更内容が有効","新しい本文とrevisionを保存し、編集済みフラグを維持する。","user","app_core/audio_memo_service.py:546"]
    ]
  },
  {
    "id": "memo-edit-and-txt",
    "domain": "peripheral",
    "title": "録音メモ本文とTXTを更新する操作",
    "summary": "保存した本文を正本として維持し、TXT出力の遅れと編集の版競合を別々に扱う。",
    "owner": "memo.json の text／revision／txt_synced／txt_revision／txt_error、transcript.txt、画面のメモ別下書き。",
    "screens": ["23"],
    "ops": ["browser-recording","memo-edit-text"],
    "er": ["audio-memo","audio-memo-text"],
    "refs": ["app_core/audio_memo_ui.py:32","app_core/audio_memo_ui.py:65","app_core/audio_memo_ui.py:240","app_core/audio_memo_service.py:246","app_core/audio_memo_service.py:254","app_core/audio_memo_service.py:546","app_core/audio_memo_service.py:567"],
    "states": [
      ["opened","現在本文を開いた","derived","メモ本文と現在の編集revisionを読んだ。"],
      ["draft","変更中の下書き","session","編集内容を画面に保持する。"],
      ["conflict","編集版が競合","derived","別画面の編集または認識本文の更新で期待したrevisionと一致しない。"],
      ["pending","本文保存済み・TXT未反映","stored","memo.jsonを先に保存し、txt_synced=falseを記録した。失敗時はtxt_errorを保持。"],
      ["synced","保存済み本文とTXTが同期","stored","txt_synced=true、txt_revisionが現在のrevision。"]
    ],
    "transitions": [
      ["opened","draft","タイトルまたは本文を編集","対象メモと版が確定している","編集値を画面に保持する。","user","app_core/audio_memo_ui.py:240"],
      ["draft","pending","現在版で変更を保存","期待版と現在版が同じで、内容が有効","本文と更新revisionをJSONへ保存する。","user","app_core/audio_memo_service.py:546","memo-edit-text"],
      ["draft","conflict","別箇所の編集と競合","期待とは異なる版・異なる内容","保存済み本文を保ち、確認し直すよう案内する。","blocked","app_core/audio_memo_service.py:555"],
      ["conflict","opened","最新内容を読み直す","利用者が現在内容を選ぶ","当該メモの保存済み版で表示を更新する。","user","app_core/audio_memo_ui.py:65"],
      ["pending","synced","保存した本文でTXTを生成","最新本文を同じrevisionで反映できる","TXTと同期した版を保存する。","system","app_core/audio_memo_service.py:252"],
      ["pending","pending","TXTの書き込み失敗","出力ファイルへの反映を完了できない","原音と本文を保持してTXTの再生成を案内する。","system","app_core/audio_memo_service.py:258"],
      ["pending","synced","TXTだけを再生成","利用者が選んだrevisionと現在版が同じで書込可能","本文を変えずTXTを再生成する。","recovery","app_core/audio_memo_service.py:567"],
      ["synced","synced","保存結果を受け取れず同じ編集を再送","古いrevisionでも同じ確定タイトル・本文と判断できる","保存済み結果を返し、版を増加させない。","system","app_core/audio_memo_service.py:555"],
      ["synced","synced","TXTをダウンロード","保存済みTXTを読める","同じ本文のコピーを取得する。","user","app_core/audio_memo_ui.py:296"]
    ]
  },
  {
    "id": "memo-delete-and-protect",
    "domain": "peripheral",
    "title": "録音メモの削除を保護するサービス",
    "summary": "編集版と認識の終了を確認してから削除印を残し、同じ原音IDの再作成を抑止する。",
    "owner": "app_core/audio_memo_service.py の AudioMemoStore.delete。transcription_data/memos/.deleted/<memo_id>.json と専用メモフォルダー。",
    "screens": ["23"],
    "ops": [],
    "er": ["audio-memo","audio-memo-deleted","transcription-job"],
    "refs": ["app_core/audio_memo_service.py:305","app_core/audio_memo_service.py:415","app_core/audio_memo_service.py:796","app_core/transcription.py:795"],
    "states": [
      ["present","メモと原音がある","stored","対象メモの原音・本文と関連ジョブが確認対象。"],
      ["protected","実行中または同時編集の保護","derived","revisionがずれる、認識が進行中、認識開始結果の確認中等で削除を拒否する。"],
      ["tombstone","削除済み印を書いた","stored","同じ録音IDの再取込を防ぐため.deletedにIDと日時を保存した。"],
      ["removed","専用フォルダーを除いた","derived","対象メモのディレクトリを取り除いた。ジョブ履歴の削除は別操作。"]
    ],
    "transitions": [
      ["present","protected","削除サービスへの要求","期待したrevisionが一致しないか、認識が進行・確認中","メモと原音を残す。","blocked","app_core/audio_memo_service.py:800"],
      ["protected","present","現在のメモと処理結果を確認","最新の版で処理が終端になっている","今あるメモを再選択できる。","system","app_core/audio_memo_service.py:804"],
      ["present","tombstone","対象メモの削除を確定","編集版、認識終端、専用フォルダー内の対象を確認した","IDと削除時刻を記録する。","user","app_core/audio_memo_service.py:809"],
      ["tombstone","removed","対象メモの専用フォルダーを除く","削除印を保存できた","当該フォルダーを除く。","system","app_core/audio_memo_service.py:819"],
      ["removed","removed","同じ録音素材の取込","同じIDの削除印がある","削除済みのメモを再作成しない。","blocked","app_core/audio_memo_service.py:316"]
    ]
  },
  {
    "id": "article-plan-resources-view",
    "domain": "peripheral",
    "title": "読書計画のテンプレート・指示書を取得する",
    "summary": "設定タブで2つのMarkdownを取得し、計画ファイルを指定する操作と区別して扱う。",
    "owner": "Streamlitの article_english_tab／2つの download_button（on_click=ignore）。計画のパスは設定フォームの保存で更新する。",
    "screens": [
      "25"
    ],
    "ops": [
      "article-plan-resources"
    ],
    "er": [
      "article-plan-downloads",
      "reading-plan",
      "article-settings"
    ],
    "refs": [
      "app_core/article_english_templates.py:4",
      "app_core/article_english_templates.py:20",
      "app_core/article_english_ui.py:120",
      "app_core/article_english_ui.py:126",
      "app_core/article_english_ui.py:131",
      "app_core/article_english_ui.py:136",
      "app_core/article_english_ui.py:454"
    ],
    "states": [
      [
        "other-tab",
        "別のタブを表示中",
        "session",
        "読む・聴く、または保存済み音声を表示する。"
      ],
      [
        "settings",
        "作成用ファイルを取得可能",
        "session",
        "「接続と保存先」を表示中。計画の設定有無にかかわらず取得できる。"
      ]
    ],
    "transitions": [
      [
        "other-tab",
        "settings",
        "接続と保存先を開く",
        "設定タブを選択する",
        "2種類のMarkdownとパス指定欄を表示する。",
        "user",
        "app_core/article_english_ui.py:454",
        "article-plan-resources"
      ],
      [
        "settings",
        "settings",
        "テンプレートを取得する",
        "対応するボタンを押す",
        "見本の.mdをブラウザーに渡す。設定タブと入力はそのまま使う。",
        "user",
        "app_core/article_english_ui.py:126",
        "article-plan-resources"
      ],
      [
        "settings",
        "settings",
        "AI向け作成指示書を取得する",
        "対応するボタンを押す",
        "書式を説明する.mdをブラウザーに渡す。計画の指定はフォームを使う。",
        "user",
        "app_core/article_english_ui.py:131",
        "article-plan-resources"
      ],
      [
        "settings",
        "other-tab",
        "別のタブを開く",
        "読む・聴く、または保存済み音声を選択",
        "選択したタブを描画する。",
        "user",
        "app_core/article_english_ui.py:454",
        "article-plan-resources"
      ]
    ]
  },
  {
    "id": "article-plan-reading",
    "domain": "peripheral",
    "title": "読書計画の読み取りとPC上の控え",
    "summary": "現在のMarkdown、有効な一部予定、最後の完全な控え、保存済み音声のそれぞれが使える条件を追う。",
    "owner": "settings/article_english.json の plan/output、ArticleLibrary.load_plan の PlanResult(articles,warnings,using_cached) と PC側ArticleEnglish/<project-root hash>/plan/<plan_key>.json。",
    "screens": ["25"],
    "ops": ["article-plan-load"],
    "er": ["article-settings","reading-plan","reading-plan-entry","reading-plan-cache","article-audio-file"],
    "refs": ["app_core/article_english.py:130","app_core/article_english.py:209","app_core/article_english.py:253","app_core/article_english.py:330","app_core/article_english_ui.py:192","app_core/article_english_ui.py:422"],
    "states": [
      ["unconfigured","読書計画の設定なし","stored","planが未指定。保存済み音声を探す機能は別入口。"],
      ["complete","現在の計画を正常に表示","derived","全体を解析してArticleの配列を使う。正常時は同じパスの控えも作成できる。"],
      ["warnings","有効な一部予定と警告を表示","derived","検証に失敗した行があるか、控えの書込みに失敗したが表示可能な予定がある。"],
      ["cached","PCの前回控えを表示","derived","今のMarkdownから有効な予定を得られず、同じパスの正常な控えが検証できた。using_cached=true。"],
      ["unavailable","予定を表示できない","derived","有効な予定と利用可能な控えが揃わず、設定・入力の確認を求める。"]
    ],
    "transitions": [
      ["unconfigured","complete","使用するMarkdownを設定して読み込む","絶対パスを選び、正常な記事予定を解析できる","読書計画と出力先の設定を保存し、予定を表示する。","user","app_core/article_english.py:253","article-plan-load"],
      ["complete","complete","更新された計画を読み込む","正常な予定が得られて内容が前回と異なる","控えを現在の予定で置き換える。","system","app_core/article_english.py:227"],
      ["complete","warnings","再読込で予定行に警告","同じ予定日の重複や記事IDの異なる再利用など、一部に警告がある","有効な記事を表示し、完全に読めた前回の控えは維持する。","system","app_core/article_english.py:219"],
      ["complete","cached","元の計画を開けなくなった","同じ正規化パスの控えを読み出して検査できる","現在の候補としてPCにある最後の完全な予定を使用する。","system","app_core/article_english.py:237"],
      ["complete","unavailable","元ファイルも控えも使えない","有効な予定がなく控えの構造も検証できない","予定を表示できないことを案内する。保存済み音声の索引は別に照会できる。","system","app_core/article_english.py:238"],
      ["cached","complete","元の計画を読み直す","元ファイルから警告のない有効な予定を取得できた","現在の予定へ戻す。","recovery","app_core/article_english.py:227"],
      ["warnings","complete","Markdownを直して読み直す","有効な予定がすべて検証に通る","警告付きの読込から現在の完全な予定へ更新する。","user","app_core/article_english.py:134"]
    ]
  },
  {
    "id": "article-worker-stage",
    "domain": "peripheral",
    "title": "記事で英語のPCワーカージョブ",
    "summary": "接続・本文確認・音声生成・コピー・手動取り込みを処理する現在のワーカー記録を追う。",
    "owner": "PC側ArticleEnglish/<project-root hash>/job.json の id・action・stage、worker.lock。各形式のstageは版state.json側。",
    "screens": ["25"],
    "ops": ["article-connect","article-source-preview","article-generate-audio","article-copy-repair","article-audio-import"],
    "er": ["article-worker-job","article-revision","article-mode"],
    "refs": ["app_core/article_english.py:42","app_core/article_english.py:186","app_core/article_english.py:412","app_core/article_english.py:428","app_core/article_english.py:494","app_core/article_english_worker.py:74","app_core/article_english_worker.py:432","app_core/article_english_worker.py:594"],
    "states": [
      ["starting","ローカルジョブを予約","stored","stage=starting。新ジョブIDとaction、必要時には記事版・形式を保存する。"],
      ["working","要求を処理","stored","stage=working。現在のactionの処理を実行する。"],
      ["installing","連携部品を準備","stored","stage=installing。接続用ライブラリをまだ持たない場合の処理。"],
      ["signing-in","ブラウザーのログイン待ち","stored","stage=signing_in。ブラウザーのNotebookLMログインを待つ。"],
      ["done","要求した処理が完了","stored","stage=done。actionに対応する要求を確定した。"],
      ["partial","一部の処理が未完","stored","stage=partial。複数形式・指定先コピー・一覧など未完項目を知らせる。保存済み音声は利用できる。"],
      ["error","処理失敗","stored","stage=error。作業の失敗内容を記録する。"],
      ["interrupted","ワーカーが終了している","derived","ロック照合で現物のワーカーがいないと判断し、job_statusの戻り値をinterruptedにする。"]
    ],
    "transitions": [
      ["starting","working","ワーカーが現在ジョブを開始","起動引数のIDとjob.jsonのID、stage=startingが一致","現在のactionを判別して処理する。","worker","app_core/article_english_worker.py:594"],
      ["starting","error","バックグラウンドの起動失敗","ワーカーを起動できない","ジョブの失敗内容を保存する。","worker","app_core/article_english.py:469"],
      ["working","installing","接続部品を準備","接続処理で対応ライブラリが存在しない","PC側の作業領域に連携部品を導入する。","worker","app_core/article_english_worker.py:74","article-connect"],
      ["working","signing-in","ブラウザーで接続を始める","接続処理で依存部品は準備済み","ログイン待ちの状態を保存する。","worker","app_core/article_english_worker.py:90"],
      ["installing","signing-in","接続用ライブラリの準備完了","必要な部品を配置できた","選択したブラウザーで接続を開始する。","worker","app_core/article_english_worker.py:87"],
      ["signing-in","working","ログイン後の接続を検査","ブラウザーが許可したログインの情報を保存できた","NotebookLMへの接続確認へ進む。","worker","app_core/article_english_worker.py:128"],
      ["working","done","要求された処理を完了","接続確認・プレビュー・選んだ音声や一覧等が完了","表示用の結果をジョブへ保存する。","worker","app_core/article_english_worker.py:432"],
      ["working","partial","未完項目が残る","形式別エラー、保存先または一覧の更新失敗が残る","完了しているPC音声等を保ち、未完箇所を表示する。","worker","app_core/article_english_worker.py:432"],
      ["installing","error","連携部品の準備が失敗","インストールや書き込み等が完了しない","エラーと接続結果の情報を保存する。","worker","app_core/article_english_worker.py:88"],
      ["signing-in","error","ログインが失敗","ブラウザー操作またはローカルログイン保存を完了できない","接続失敗を知らせる。","worker","app_core/article_english_worker.py:102"],
      ["working","error","アクションで例外","対象版、外部連携または保存処理の条件に合わない","エラー内容を保存し、関係する既存データを保持する。","worker","app_core/article_english_worker.py:621"],
      ["working","interrupted","古い進行状態を検知","job.stageがACTIVEでもワーカーロックを取れ、開始直後の猶予を過ぎている","画面側で中断扱いにし、保存済みの版・音声やタスクIDを保持する。","system","app_core/article_english.py:412"],
      ["interrupted","starting","要求を再試行","他のワーカーが実行中でなく、選んだ操作が有効","新ジョブを予約して保存済み成果・外部タスクの照合を続ける。","recovery","app_core/article_english.py:428"],
      ["partial","starting","未完の形式やコピーをやり直す","利用者が再開・コピー・修復を選び、他ジョブが実行中でない","新しいジョブIDで対象処理へ進む。","recovery","app_core/article_english_ui.py:274","article-copy-repair"],
      ["starting","interrupted","稼働を確認できない","保存された状態はACTIVEで、ワーカーロックがなく起動直後の猶予も過ぎた","中断表示を返し、既存の保存データは保持する。","system","app_core/article_english.py:412"],
      ["installing","interrupted","稼働を確認できない","保存された状態はACTIVEで、ワーカーロックがなく起動直後の猶予も過ぎた","中断表示を返し、既存の保存データは保持する。","system","app_core/article_english.py:412"],
      ["signing-in","interrupted","稼働を確認できない","保存された状態はACTIVEで、ワーカーロックがなく起動直後の猶予も過ぎた","中断表示を返し、既存の保存データは保持する。","system","app_core/article_english.py:412"],
      ["done","starting","次の処理を選択","ほかのワーカーに占有されていない","新しいジョブIDで選んだ操作を予約する。","user","app_core/article_english.py:428"],
      ["error","starting","次の処理を選択","ほかのワーカーに占有されていない","新しいジョブIDで選んだ操作を予約する。","user","app_core/article_english.py:428"]
    ]
  },
  {
    "id": "article-connection-status",
    "domain": "peripheral",
    "title": "NotebookLMへの接続可否と検査結果",
    "summary": "PCの接続準備を示す条件と、外部へ問い合わせた接続の検査結果を分ける。",
    "owner": "ArticleLibrary.connected() の部品とログイン状態の有無、PC側ArticleEnglish/<project-root hash>/connection.json の stage=ok/error。",
    "screens": ["25"],
    "ops": ["article-connect"],
    "er": ["article-worker-job","notebooklm-notebook"],
    "refs": ["app_core/article_english.py:186","app_core/article_english.py:197","app_core/article_english_ui.py:80","app_core/article_english_ui.py:88","app_core/article_english_worker.py:74","app_core/article_english_worker.py:123","app_core/article_english_worker.py:127"],
    "states": [
      ["unprepared","PC側の接続準備が未完","derived","必要なログイン状態または連携部品がPCに揃っていない。"],
      ["local-ready","PC側の接続データあり","derived","ライブラリとログインデータの存在をconnected()で確認できる。"],
      ["checked","外部接続を確認済み","stored","connection.json.stage=ok。検査時の状態を控えた。"],
      ["error","外部接続を確認できない","stored","connection.json.stage=error。認証や接続の検査で再確認が必要。"]
    ],
    "transitions": [
      ["unprepared","local-ready","ブラウザーでログインを完了","依存部品とログイン情報をPCに保存できた","接続状態を確認する処理に進める。","external","app_core/article_english_worker.py:74","article-connect"],
      ["local-ready","checked","NotebookLMの接続確認を実行","外部サービスへ接続して確認できる","connection.jsonへokと結果を記録する。","external","app_core/article_english_worker.py:127"],
      ["local-ready","error","接続確認が失敗","認証またはサービスとの接続を完了できない","connection.jsonへerrorと再確認の内容を記録する。","external","app_core/article_english_worker.py:140"],
      ["checked","error","後の操作で認証等が失敗","外部で認証できない等の結果が返る","接続に関する表示を更新する。保存済みの音声は保持する。","external","app_core/article_english_worker.py:621"],
      ["error","local-ready","ブラウザーで再接続","新しいログイン状態を保存できる","連携サービスをもう一度確認できる。","recovery","app_core/article_english_ui.py:88"]
    ]
  },
  {
    "id": "article-source-version",
    "domain": "peripheral",
    "title": "記事の版とNotebookLMソース",
    "summary": "URL・読む範囲・抜粋から現在の版を決め、同じ版の外部ソースを確認して本文を取得する。",
    "owner": "Article.key/revision(excerpt)、PC側excerpts/<article.key>.json、audio/article-<article_id>/<revision>/state.json の notebook_id/source_id。",
    "screens": ["25"],
    "ops": ["article-plan-load","article-source-preview","article-generate-audio"],
    "er": ["article","article-excerpt","article-revision","notebooklm-source","notebooklm-notebook"],
    "refs": ["app_core/article_english.py:55","app_core/article_english.py:65","app_core/article_english.py:267","app_core/article_english.py:277","app_core/article_english_worker.py:147","app_core/article_english_worker.py:189","app_core/article_english_worker.py:236","app_core/article_english_worker.py:245"],
    "states": [
      ["current","現在の記事版が決まる","derived","記事ID・URL・読む範囲のハッシュと、現在の抜粋からrevisionを求める。"],
      ["queued","同じ版の要求を固定","stored","job.jsonが該当するarticleとrevisionを保持する。"],
      ["changed","固定した版と現行抜粋が異なる","derived","要求したrevisionが現在の抜粋を使う計算結果と違い、操作を停止する。"],
      ["bound","版に外部資料を紐付け","stored","対象版のstate.jsonがnotebook_idとsource_idを持つ。"],
      ["previewed","取り込んだ本文を確認可能","stored","job.previewに読めた文の長さと先頭の抜粋を保持。"],
      ["source-error","資料または本文を確認できない","derived","資料の登録・照合や本文の取得に失敗したことを示す。"]
    ],
    "transitions": [
      ["current","current","抜粋本文を保存","選んだ記事キーに対し有効な本文を保存する","現在の版を再計算する。以前の版の音声はそれぞれの保存先に残る。","user","app_core/article_english.py:267","article-source-preview"],
      ["current","queued","本文確認／音声作成を要求","記事・対象の抜粋を画面から確定した","同じ記事とrevisionをジョブへ保存する。","user","app_core/article_english.py:440"],
      ["queued","changed","開始前に現在の抜粋と照合","選択時から記事の抜粋が変わった","別内容を古い版へ結び付けず、記事を確認し直す。","blocked","app_core/article_english_worker.py:236"],
      ["changed","current","記事と版を選び直す","現在の本文・範囲を画面で確認","現在の版に対する次の要求を用意できる。","user","app_core/article_english_ui.py:207"],
      ["queued","bound","既存資料の利用または外部登録","同じ版に利用できる資料があるか、URLまたは抜粋から登録できる","外部のノートブックと資料IDを版へ控える。","external","app_core/article_english_worker.py:147"],
      ["bound","previewed","外部の取り込み本文を読む","選択した資料から非空の本文を読み取れる","表示する文字数と検査用抜粋をジョブへ記録する。","external","app_core/article_english_worker.py:245"],
      ["bound","source-error","NotebookLMが本文を読み取れない","読めた本文の先頭を取得できない","本文確認をエラーにして、利用者自身が抜粋を指定するよう案内する。","external","app_core/article_english_worker.py:256"],
      ["source-error","current","確認用に抜粋を指定","利用者が本文を選び保存した","新しい版として再確認できる。","recovery","app_core/article_english_ui.py:211"]
    ]
  },
  {
    "id": "article-remote-task",
    "domain": "peripheral",
    "title": "NotebookLMの形式別タスク照合",
    "summary": "応答が途切れた生成依頼を照合し、既存タスクの失敗と未確認の新規依頼を分ける。",
    "owner": "audio/article-<article_id>/<revision>/state.json.modes[mode] の before_submit／task_id／notebook_id／failed／missing_remote／missing_notebook。",
    "screens": ["25"],
    "ops": ["article-generate-audio","article-audio-import"],
    "er": ["article-revision","article-mode","notebooklm-source","notebooklm-task"],
    "refs": ["app_core/article_english_worker.py:282","app_core/article_english_worker.py:321","app_core/article_english_worker.py:347","app_core/article_english_worker.py:367","app_core/article_english_worker.py:383","app_core/article_english_ui.py:306"],
    "states": [
      ["none","対象形式のタスク未確定","derived","task_idもbefore_submitも無い。PCや指定先の既存音声があれば利用できる。"],
      ["submitting","依頼前のID一覧を保存","stored","before_submitとnotebook_idを保存してから生成を依頼する。"],
      ["uncertain","受付の結果が不明","derived","生成応答のtask_idが得られず、before_submitが残る。Studioと次回照合の対象。"],
      ["accepted","外部で受付済み","stored","task_idと生成場所のnotebook_idを持ち、before_submitは解消されている。"],
      ["failed","外部側タスクが失敗","stored","対象形式のfailed=true。確認済みの同一タスクで再試行できる。"],
      ["missing","外部タスク／ノートブックが見つからない","stored","missing_remote=true。必要時missing_notebookも控えて、利用者に確認を促す。"],
      ["ready","外部で音声が完成","external","対象タスクから完成した結果を返せる。PCへ取り込めたかは形式別の保存状態で判断する。"]
    ],
    "transitions": [
      ["none","submitting","選択した形式の生成を依頼","対象のNotebookLM資料が用意され、同一形式の有効な生成タスクがまだない","提出直前に存在した外部IDを控え、対応する資料1件・言語en・形式を依頼する。","user","app_core/article_english_worker.py:347","article-generate-audio"],
      ["submitting","accepted","外部からタスクIDが返る","応答で同一生成依頼のタスクIDを確認できる","task_idを記録して提出前一覧を外す。","external","app_core/article_english_worker.py:362"],
      ["submitting","uncertain","依頼の受付を特定できない","ネットワーク等で外部の応答を確定できず、提出前一覧が残る","前の依頼を直ちに再提出せず、照合情報を保持する。","external","app_core/article_english_worker.py:350"],
      ["uncertain","accepted","受付前後のタスク差分を照合","提出前一覧との差分で同じ版・形式の埋込参照に一致するものがちょうど1件","該当IDを採用し、再提出せず処理を続ける。","recovery","app_core/article_english_worker.py:321"],
      ["uncertain","uncertain","候補が複数、または再依頼未確認","生成IDを一意に照合できない","Studioで確認し、未確定のまま保つ。","blocked","app_core/article_english_worker.py:341"],
      ["uncertain","submitting","Studioを確認してこの形式を再依頼","一致候補が0件で利用者から再依頼の確認がある","控え直した提出前一覧から同じ形式の要求を開始する。","recovery","app_core/article_english_ui.py:306"],
      ["accepted","failed","外部の生成結果を確認","サービスが当該タスクの失敗を返した","タスクIDとfailed=trueを保つ。","external","app_core/article_english_worker.py:372"],
      ["failed","accepted","失敗した外部タスクを再試行","登録済みtask_idと所属ノートブックを確認できる","同じタスクに再試行を指示し失敗フラグを外す。","recovery","app_core/article_english_worker.py:367"],
      ["accepted","missing","外部側で当該結果を確認できない","タスクやノートブックが削除・不明","どの外部対応が確認できないかを保存する。","external","app_core/article_english_worker.py:282"],
      ["missing","none","外部側で見つからないことを確認して再依頼","利用者が対象形式の不在を確認しreset_missingを指定","不要になった旧タスク等の対応を解消し、対象形式を準備し直す。","recovery","app_core/article_english_worker.py:309"],
      ["accepted","ready","タスクの生成完了を確認","同じタスクのis_completeが成立","そのタスクから音声取得へ進む。","external","app_core/article_english_worker.py:372"],
      ["accepted","accepted","待機の結果が未完","処理時間上限または外部側で生成を続けている","タスクIDを保持し、同じ処理を再開・確認できる。","time","app_core/article_english_worker.py:378"]
    ]
  },
  {
    "id": "article-mode-stage",
    "domain": "peripheral",
    "title": "記事の版×形式で管理する処理状態",
    "summary": "概要・詳細・議論の各形式で、処理中・保存結果・指定先コピー待ち・失敗を保持する。",
    "owner": "PC側audio/article-<article_id>/<revision>/state.json.modes[mode].stage（brief/deep_dive/debate）。後続の改名待ちは別フラグ。",
    "screens": ["25"],
    "ops": ["article-generate-audio","article-copy-repair","article-audio-import"],
    "er": ["article-revision","article-mode","article-audio-file","notebooklm-task"],
    "refs": ["app_core/article_english.py:27","app_core/article_english.py:280","app_core/article_english_worker.py:396","app_core/article_english_worker.py:416","app_core/article_english_worker.py:450","app_core/article_english_worker.py:467","app_core/article_english_worker.py:509","app_core/article_english_worker.py:530"],
    "states": [
      ["uncreated","形式に処理記録がない","derived","modes[mode]が未作成。対象版・形式の音声ファイルの実在は別に確認する。"],
      ["working","形式の音声を準備中","stored","stage = working。必要な外部ソース、外部タスクの状態、取得済み音声などを照合する。"],
      ["ready","指定保存先へのコピー確認済み","stored","stage = ready。生成または手動取込の音声を保存先へ反映できた。"],
      ["drive-pending","PC側音声あり・指定先コピー待ち","stored","stage = drive_pending。PC側音声を保持し、保存先へコピー・修復を再試行できる。"],
      ["error","当該形式の処理に失敗","stored","stage = error。messageと、必要に応じ既発行タスクIDや受付・不在の情報を維持。"]
    ],
    "transitions": [
      ["uncreated","working","現在の版で対象形式を選ぶ","同版・形式の検証済み音声を取得できず、実行できる","選んだ形式のstageをworkingとして照合・依頼へ進む。","user","app_core/article_english_worker.py:530","article-generate-audio"],
      ["working","ready","検証したPC音声を指定先へ反映","当該形式の音声を取得し、保存先へのコピーと索引更新が成功","stageをreadyにする。外部の改名待ちは別に残り得る。","worker","app_core/article_english_worker.py:416"],
      ["working","drive-pending","指定先への反映に失敗","PC側音声は検証でき、指定先でのコピー・索引の更新に失敗","PC側音声を保ち、当該形式だけ再試行できる。","worker","app_core/article_english_worker.py:422"],
      ["working","error","形式の生成または照合が失敗","外部タスク・資料の検査または音声の取得条件に合わない","当該形式のエラーと、既に取れた外部ID等を保持する。","external","app_core/article_english_worker.py:548"],
      ["error","working","形式の生成・受け付け確認を再試行","利用者が対象形式を選び、必要なStudio確認が済んでいる","既存タスクや依頼前控えを優先して照合する。","recovery","app_core/article_english_ui.py:280"],
      ["drive-pending","ready","指定先へのコピーを修復","既存のPC音声が検証でき、指定先へ反映できる","外部生成を繰り返さず、コピーの完了を記録する。","recovery","app_core/article_english_worker.py:450","article-copy-repair"],
      ["drive-pending","drive-pending","コピー修復が再び失敗","指定保存先へ反映できない","PC側の音声を維持し、コピーエラーを更新する。","recovery","app_core/article_english_worker.py:422"],
      ["uncreated","ready","手動音声を取り込んで指定先へ反映","該当形式に既存の音声が無く、対象版とアップロード音声が有効、コピーも成功","imported=true、stage=ready。","user","app_core/article_english_worker.py:467","article-audio-import"],
      ["uncreated","drive-pending","手動音声のPC保存のみ成功","音声は検証できるが保存先へのコピーが失敗","imported=trueとPC側音声を保持する。","worker","app_core/article_english_worker.py:486"],
      ["ready","ready","Studioの音声名を更新","rename_pendingがあり外部側が改名を受理した","改名待ちのフラグだけを解消し、現在の音声を保つ。","external","app_core/article_english_worker.py:396"]
    ]
  },
  {
    "id": "article-audio-copy-availability",
    "domain": "peripheral",
    "title": "PC側音声・指定先コピー・手動取り込み",
    "summary": "形式の処理結果に加え、実ファイルを検査して再生・修復・取り込みの可否を判断する。",
    "owner": "PC側ArticleEnglish/audioと指定出力先にある記事版・形式の音声ファイルと .proloag-audio.json。手動取込一時ファイルはArticleEnglish/uploads。",
    "screens": ["25"],
    "ops": ["article-plan-load","article-generate-audio","article-copy-repair","article-audio-import"],
    "er": ["article-audio-file","article-mode","article-output-index","article-worker-job"],
    "refs": ["app_core/article_english.py:293","app_core/article_english.py:317","app_core/article_english.py:330","app_core/article_english.py:498","app_core/article_english.py:509","app_core/article_english_worker.py:383","app_core/article_english_worker.py:450","app_core/article_english_worker.py:467"],
    "states": [
      ["missing","当該版・形式の有効な音声なし","derived","PC側と指定先のどちらにも検証を通った音声が無い。"],
      ["spooled","手動取込の一時音声を受付","process","現在のジョブIDに対応するuploads配下のファイルを検査する。"],
      ["pc-only","PC側で再生できる","derived","PC側で検証済みの音声を読み取れ、指定先を利用できないか未保存。"],
      ["published","指定先にも音声が存在","derived","指定先の対応する版・形式の実ファイルを検証できる。PC側は独立に可否を判断する。"]
    ],
    "transitions": [
      ["missing","pc-only","外部から完成音声を取り込む","生成済みタスクの音声が取得でき、実形式・内容を検証できる","PCへ保存し索引を作る。","external","app_core/article_english_worker.py:383"],
      ["missing","spooled","手動で音声ファイルを選ぶ","当該版・形式に検証できる音声がなく、入力を受理できる","現在のジョブに対応する一時音声を控える。","user","app_core/article_english_ui.py:326"],
      ["spooled","pc-only","一時音声を検証してPCへ保存","一時ファイルの場所・記事版・形式・内容が一致","PC側の音声と索引に入れ、取込一時音声を片づける。","worker","app_core/article_english_worker.py:467"],
      ["spooled","missing","取り込みに失敗","対象版が変わった、または検証した結果、実形式・入力が適合しない","許可された一時ファイルはfinallyで片づけ、別版の音声に影響させない。","worker","app_core/article_english_worker.py:478"],
      ["pc-only","published","指定先にコピーして一覧を更新","保存先へ検証済みPC側音声を複写できる","指定先の索引・一覧に反映する。","recovery","app_core/article_english.py:498","article-copy-repair"],
      ["pc-only","pc-only","指定先にコピーできない","アクセス・保存先等に問題がある","PC側音声を保持し、再生や修復ができる。","worker","app_core/article_english_worker.py:422"],
      ["published","published","同形式の手動上書きを試す","すでに有効な音声がPC側か指定先にある","同じ版の音声を保持し、取り込む形式を確認してもらう。","blocked","app_core/article_english_worker.py:484"],
      ["published","pc-only","指定先が利用できなくなった","指定先を検証できないが、PC側の音声は残る","PC再生とコピー修復を案内する。","system","app_core/article_english_ui.py:257"]
    ]
  }
];
