from __future__ import annotations

from web_demo.runtime import fragment as demo_fragment

from copy import deepcopy
from datetime import date, datetime, timedelta
from app_core.app_clock import app_today
from pathlib import Path
from typing import Any

import pandas as pd
import streamlit as st

import prolog_ui.components as ab
from app_core.countdown_service import get_countdown
from app_core.daily_task_service import save_task_edit
from app_core.form_snapshot import advance_form_snapshots_after_own_patch, discard_form_snapshot, form_snapshot
from app_core.ids import new_daily_task_id
from app_core.json_store import observed_json_revision, resolved_json_path
from app_core.settings_service import should_show_task_metrics
from app_core.master_snapshot import MasterSnapshot
from master_ui import render_master_quick_add
from data_utils import (
    daily_plan_path,
    load_all_flashcards,
    load_all_daily_plans,
    load_all_notes,
    load_all_study_sessions,
    load_daily_plan,
    save_daily_plan,
)


from config import get_data_root

ROOT = get_data_root()
MASTER_SNAPSHOT = MasterSnapshot.load(ROOT)
STATUS_LABELS = {
    "not_started": "未着手",
    "in_progress": "進行中",
    "done": "完了",
    "pending": "保留",
}
LABEL_TO_STATUS = {label: key for key, label in STATUS_LABELS.items()}


def split_csv(value: str) -> list[str]:
    return [item.strip() for item in value.replace("\n", ",").split(",") if item.strip()]


def sec_to_hms(seconds: int | float) -> str:
    total = max(int(seconds or 0), 0)
    h, rem = divmod(total, 3600)
    m, s = divmod(rem, 60)
    return f"{h:02d}:{m:02d}:{s:02d}"


def yen(value: int | float) -> str:
    return f"{int(value or 0):,}円"


def session_rows(
    session_ids: list[str], sessions_by_id: dict[str, dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    wanted = list(dict.fromkeys(session_id for session_id in session_ids if session_id))
    rows = []
    if not wanted:
        return rows
    sessions = sessions_by_id if sessions_by_id is not None else {
        session.get("session_id"): session for session in load_all_study_sessions(ROOT)
    }
    for session_id in wanted:
        session = sessions.get(session_id)
        if not session:
            rows.append(
                {
                    "日付": "",
                    "開始": "",
                    "終了": "",
                    "学習時間": "",
                    "内容": "不明なセッション",
                    "換算金額": "",
                    "_sort_started_at": pd.NaT,
                }
            )
            continue
        start_at = pd.to_datetime(session.get("start_at"), errors="coerce")
        end_at = pd.to_datetime(session.get("end_at"), errors="coerce")
        rows.append(
            {
                "日付": "" if pd.isna(start_at) else start_at.date().isoformat(),
                "開始": "" if pd.isna(start_at) else start_at.strftime("%H:%M:%S"),
                "終了": "" if pd.isna(end_at) else end_at.strftime("%H:%M:%S"),
                "学習時間": sec_to_hms(session.get("duration_sec", 0)),
                "内容": session.get("memo", ""),
                "換算金額": yen(session.get("money", 0)),
                "_sort_started_at": start_at,
            }
        )
    return (
        pd.DataFrame(rows)
        .sort_values("_sort_started_at", ascending=False, kind="stable", na_position="last")
        .drop(columns="_sort_started_at")
        .to_dict(orient="records")
    )


def note_title_map(notes: list[dict[str, Any]] | None = None) -> dict[str, str]:
    return {note["note_id"]: note["title"] for note in (load_all_notes(ROOT) if notes is None else notes)}


def card_title(value: list[str], empty: str = "未設定") -> str:
    return " / ".join(value) if value else empty


def task_actual_seconds(task: dict[str, Any], sessions_by_id: dict[str, dict[str, Any]]) -> int:
    total = 0
    for session_id in task.get("linked_session_ids", []):
        session = sessions_by_id.get(session_id)
        if session:
            total += int(float(session.get("duration_sec", 0) or 0))
    return total


def format_minutes(seconds: int | float) -> str:
    return f"{round(float(seconds or 0) / 60, 1)}分"


def note_titles(note_ids: list[str], notes_by_id: dict[str, str]) -> list[str]:
    return [notes_by_id.get(note_id, "不明なノート") for note_id in note_ids]


def plan_task_ids(plan: dict[str, Any]) -> set[str]:
    return {task.get("task_id", "") for task in plan.get("tasks", []) if task.get("task_id")}


def save_plan_and_advance_tasks(plan: dict[str, Any]) -> str | None:
    path = daily_plan_path(ROOT, plan["date"])
    before = observed_json_revision(path)
    if any(task.get("roadmap_allocation_id") for task in plan.get("tasks", [])):
        from app_core.roadmap_service import save_linked_daily_plan
        save_linked_daily_plan(ROOT, plan, expected_revision=before)
    else:
        save_daily_plan(ROOT, plan)
    advance_form_snapshots_after_own_patch(st.session_state, path, before_revision=before,
                                         after_revision=observed_json_revision(path), updates={})
    return observed_json_revision(path)


def task_form_baseline(target: date, task: dict[str, Any], revision: str | None) -> tuple[str, dict[str, Any]]:
    key = f"daily_task:{target.isoformat()}:{task['task_id']}"
    path = resolved_json_path(daily_plan_path(ROOT, target))
    if key not in st.session_state:
        # Bind to the read that supplied task, not a later incidental reread.
        st.session_state[key] = {path: revision}
    return key, form_snapshot(st.session_state, key, [path], task)


def visible_task_drafts(target: date, plan: dict[str, Any]) -> list[dict[str, Any]]:
    tasks = list(plan.get("tasks", []))
    known = plan_task_ids(plan)
    prefix = f"form_baseline:daily_task:{target.isoformat()}:"
    for key in list(st.session_state):
        if str(key).startswith(prefix):
            draft = st.session_state[key]["data"]
            if draft["task_id"] not in known:
                tasks.append(draft)
                known.add(draft["task_id"])
    return tasks


def master_options(items: list[dict[str, Any]], id_key: str) -> dict[str, str]:
    options = {"未設定": ""}
    for item in items:
        options[f"{item.get('name', '名称未設定')} [{item.get(id_key, '')}]"] = item.get(id_key, "")
    return options


def selected_label(options: dict[str, str], value: str | None) -> str:
    for label, item_id in options.items():
        if item_id == (value or ""):
            return label
    return next(iter(options))


def master_selects(prefix: str, record: dict[str, Any]) -> dict[str, str]:
    def retain_saved(options: dict[str, str], key: str) -> dict[str, str]:
        value = record.get(key) or ""
        if value and value not in options.values():
            options[f"保存済み（非表示・未登録） [{value}]"] = value
        return options

    project_options = retain_saved(master_options(MASTER_SNAPSHOT.active("projects"), "project_id"), "project_id")
    project_label = st.selectbox("プロジェクト", list(project_options.keys()), index=list(project_options.keys()).index(selected_label(project_options, record.get("project_id"))), key=f"{prefix}_project")
    project_id = project_options[project_label]
    subject_options = retain_saved(master_options(MASTER_SNAPSHOT.active("subjects", project_id=project_id), "subject_id"), "subject_id")
    subject_label = st.selectbox("科目", list(subject_options.keys()), index=list(subject_options.keys()).index(selected_label(subject_options, record.get("subject_id"))), key=f"{prefix}_subject")
    subject_id = subject_options[subject_label]
    material_options = retain_saved(master_options(MASTER_SNAPSHOT.active("materials", project_id=project_id, subject_id=subject_id), "material_id"), "material_id")
    material_label = st.selectbox("教材", list(material_options.keys()), index=list(material_options.keys()).index(selected_label(material_options, record.get("material_id"))), key=f"{prefix}_material")
    material_id = material_options[material_label]
    unit_options = retain_saved(master_options(MASTER_SNAPSHOT.active("units", project_id=project_id, subject_id=subject_id, material_id=material_id), "unit_id"), "unit_id")
    unit_label = st.selectbox("単元", list(unit_options.keys()), index=list(unit_options.keys()).index(selected_label(unit_options, record.get("unit_id"))), key=f"{prefix}_unit")
    return {"project_id": project_id, "subject_id": subject_id, "material_id": material_id, "unit_id": unit_options[unit_label]}


def render_countdown(settings: dict[str, Any], today: date) -> None:
    countdown = get_countdown(settings, today)
    if countdown is not None:
        ab.metric_block(
            countdown["title"],
            countdown["value"],
            f"目標日 {countdown['target_date']} / ユーザー設定で変更できます",
        )


@demo_fragment
def render_daily_inputs(target_date: date, initial_context: dict[str, Any],
                        session_display_rows: dict[str, dict[str, Any]]) -> None:
    global MASTER_SNAPSHOT
    if app_today() != target_date:
        st.rerun()
    context = initial_context.pop("context", None)
    if context is None:
        current_plan = load_daily_plan(ROOT, target_date)
        context = {"plan": current_plan,
                   "plan_revision": observed_json_revision(daily_plan_path(ROOT, target_date)),
                   "notes": load_all_notes(ROOT), "cards": load_all_flashcards(ROOT),
                   "master": MasterSnapshot.load(ROOT)}
    plan, plan_revision = context["plan"], context["plan_revision"]
    MASTER_SNAPSHOT = context["master"]
    notes, flashcards = context["notes"], context["cards"]
    notes_by_id = note_title_map(notes)
    note_options = {f"{note['title']} [{note['note_id']}]": note["note_id"] for note in notes}
    note_label_by_id = {value: label for label, value in note_options.items()}
    card_options = {f"{card.get('front', '無題のカード')} [{card.get('flashcard_id', '')}]": card.get("flashcard_id", "")
                    for card in flashcards if card.get("flashcard_id")}
    card_label_by_id = {value: label for label, value in card_options.items()}
    target_minutes = int(plan.get("target_total_minutes", 0) or 0)
    plan_action_rerun = False

    if st.checkbox("次はここから（教材の引き継ぎを表示）", key="daily_show_learning_resume"):
        from app_core.learning_context_ui import render_resume_cards

        render_resume_cards(ROOT, max_items=5, key_prefix="daily_learning_resume")
        st.caption("更新の新しい5件を表示しています。編集はマスタ管理またはデータエクスポートの『資料リンク・引き継ぎ』から行えます。")

    if plan.get("consultation_memos"):
        from app_core.consultation_proposal_ui import render_daily_consultation_memos

        with st.expander("採用した相談提案（計画メモ）", expanded=True):
            render_daily_consultation_memos(ROOT, target_date)

    if st.checkbox("相談提案箱を開く", key="daily_open_proposal_inbox"):
        from app_core.consultation_proposal_ui import render_proposal_inbox

        render_proposal_inbox(ROOT, key_prefix="daily_proposal_inbox")

    with st.expander("基本計画", expanded=True):
        with st.form("plan_base_form"):
            target_total_minutes = st.number_input("今日の目標時間（分）", min_value=0, value=target_minutes, step=30)
            focus_subjects_text = st.text_input("今日の重点科目（カンマ区切り）", value=", ".join(plan.get("focus_subjects", [])))
            materials_text = st.text_input("今日使う教材（カンマ区切り）", value=", ".join(plan.get("materials", [])))
            review_note_labels = st.multiselect(
                "今日復習すべきノート",
                options=list(note_options.keys()),
                default=[note_label_by_id[note_id] for note_id in plan.get("review_note_ids", []) if note_id in note_label_by_id],
            )
            review_card_labels = st.multiselect(
                "今日復習すべきカード",
                options=list(card_options.keys()),
                default=[card_label_by_id[card_id] for card_id in plan.get("review_card_ids", []) if card_id in card_label_by_id],
            )
            if st.form_submit_button("基本計画を保存", type="primary"):
                plan_before_action = deepcopy(plan)
                plan["target_total_minutes"] = int(target_total_minutes)
                plan["focus_subjects"] = split_csv(focus_subjects_text)
                plan["materials"] = split_csv(materials_text)
                plan["review_note_ids"] = [note_options[label] for label in review_note_labels]
                plan["review_card_ids"] = [card_options[label] for label in review_card_labels]
                try:
                    plan_revision = save_plan_and_advance_tasks(plan)
                except (ValueError, OSError) as exc:
                    plan = plan_before_action
                    ab.show_action_error(f"基本計画を保存できませんでした。入力は保持しています。{exc}")
                else:
                    ab.queue_success("基本計画を保存しました。")
                    plan_action_rerun = True

    previous_plan = load_daily_plan(ROOT, target_date - timedelta(days=1), write_back=False)
    carryover_candidates = [
        task
        for task in previous_plan.get("tasks", [])
        if task.get("status") in ("not_started", "in_progress", "pending")
    ]
    already_carried = {task.get("carried_from_task_id") for task in plan.get("tasks", []) if task.get("carried_from_task_id")}
    new_carryover_candidates = [task for task in carryover_candidates if task.get("task_id") not in already_carried]
    with st.expander("未完了タスクの繰越", expanded=False):
        if not new_carryover_candidates:
            st.info("繰り越し対象の未完了タスクはありません。")
        else:
            st.write(f"{len(new_carryover_candidates)}件の未完了タスクを前日から繰り越せます。")
            for task in new_carryover_candidates:
                st.caption(f"{task.get('title', '無題のタスク')} / {STATUS_LABELS.get(task.get('status'), '未着手')}")
            if st.button("未完了タスクを今日に繰り越す", type="primary"):
                plan_before_action = deepcopy(plan)
                for task in new_carryover_candidates:
                    plan.setdefault("tasks", []).append(
                        {
                            "task_id": new_daily_task_id(target_date),
                            "title": task.get("title", "無題のタスク"),
                            "subject": task.get("subject", ""),
                            "material": task.get("material", ""),
                            "planned_minutes": int(task.get("planned_minutes", 0) or 0),
                            "status": "not_started",
                            "linked_note_ids": list(task.get("linked_note_ids", [])),
                            "linked_session_ids": [],
                            "carried_from_task_id": task.get("task_id", ""),
                            **{key: task[key] for key in ("roadmap_item_id", "roadmap_allocation_id") if key in task},
                            "project_id": task.get("project_id", ""),
                            "subject_id": task.get("subject_id", ""),
                            "material_id": task.get("material_id", ""),
                            "unit_id": task.get("unit_id", ""),
                        }
                    )
                try:
                    plan_revision = save_plan_and_advance_tasks(plan)
                except (ValueError, OSError) as exc:
                    plan = plan_before_action
                    ab.show_action_error(f"タスクを繰り越せませんでした。入力は保持しています。{exc}")
                else:
                    ab.queue_success("未完了タスクを今日に繰り越しました。")
                    plan_action_rerun = True

    summary_cols = st.columns(2)
    with summary_cols[0]:
        ab.card("今日の重点科目", card_title(plan.get("focus_subjects", [])))
    with summary_cols[1]:
        ab.card("今日使う教材", card_title(plan.get("materials", [])))

    st.subheader("計画と実績")
    st.caption("関連セッションの実績は最後の全体表示時点の内容です。保存後は自動更新されます。")
    if st.button("関連記録を更新", key="p09_refresh_related_records"):
        plan_action_rerun = True
    if plan.get("tasks"):
        comparison_rows = []
        for task in plan.get("tasks", []):
            planned_minutes = int(task.get("planned_minutes", 0) or 0)
            display = session_display_rows.get(task.get("task_id", ""), {})
            actual_sec = display.get("actual_seconds", 0) if tuple(task.get("linked_session_ids", [])) == display.get("session_ids", ()) else None
            actual_minutes = round(actual_sec / 60, 1) if actual_sec is not None else None
            names = MASTER_SNAPSHOT.names(task)
            comparison_rows.append(
                {
                    **{
                        "タスク名": task.get("title", "無題のタスク"),
                        "プロジェクト": names["project_name"],
                        "科目": names["subject_name"],
                        "教材": names["material_name"],
                        "単元": names["unit_name"],
                    },
                    **{
                        "予定時間": f"{planned_minutes}分",
                        "実績時間": f"{actual_minutes}分" if actual_minutes is not None else "関連記録の更新が必要",
                        "差分": f"{round(actual_minutes - planned_minutes, 1)}分" if actual_minutes is not None else "—",
                        "ステータス": STATUS_LABELS.get(task.get("status"), "未着手"),
                        "関連セッション数": len(task.get("linked_session_ids", [])),
                    },
                }
            )
        st.dataframe(pd.DataFrame(comparison_rows), width="stretch", hide_index=True)
    else:
        st.info("比較対象のタスクはまだありません。")

    st.subheader("タスク追加")
    plan_action_rerun = render_master_quick_add(ROOT, "daily_plan_master",
                                              snapshot=MASTER_SNAPSHOT, defer_rerun=True) or plan_action_rerun
    with st.form("new_task_form"):
        c1, c2, c3, c4 = st.columns([2, 1.2, 1.2, 1])
        title = c1.text_input("タスク名")
        subject = c2.text_input("科目")
        material = c3.text_input("教材")
        planned_minutes = c4.number_input("予定時間（分）", min_value=0, value=60, step=15)
        new_master_values = master_selects("new_task", {})
        selected_note_labels = st.multiselect("関連ノート", options=list(note_options.keys()), key="new_task_notes")
        if st.form_submit_button("タスクを追加", type="primary"):
            plan_before_action = deepcopy(plan)
            plan.setdefault("tasks", []).append(
                {
                    "task_id": new_daily_task_id(target_date),
                    "title": title.strip() or "無題のタスク",
                    "subject": subject.strip(),
                    "material": material.strip(),
                    "planned_minutes": int(planned_minutes),
                    "status": "not_started",
                    "linked_note_ids": [note_options[label] for label in selected_note_labels],
                    "linked_session_ids": [],
                    **new_master_values,
                }
            )
            try:
                plan_revision = save_plan_and_advance_tasks(plan)
            except (ValueError, OSError) as exc:
                plan = plan_before_action
                ab.show_action_error(f"タスクを追加できませんでした。入力は保持しています。{exc}")
            else:
                ab.queue_success("タスクを追加しました。")
                plan_action_rerun = True

    st.subheader("今日のタスク一覧")
    task_drafts = visible_task_drafts(target_date, plan)
    task_list_rerun = False
    if not task_drafts:
        st.info("今日のタスクはまだ登録されていません。")
    else:
        for index, live_task in enumerate(task_drafts, start=1):
            task_edit_key, task_edit = task_form_baseline(target_date, live_task, plan_revision)
            task = task_edit["data"]
            task_widget_key = f"{target_date.isoformat()}_{task['task_id']}_{task_edit['version']}"
            with st.expander(f"{index}. {task.get('title', '無題のタスク')} / {STATUS_LABELS.get(task.get('status'), '未着手')}", expanded=index == 1):
                if task["task_id"] not in plan_task_ids(plan):
                    st.warning("このタスクは別画面で削除されています。編集中の入力は残していますが、保存して復活させることはできません。")
                if st.button("このタスクの入力を破棄して最新データを再読込", key=f"reload_{task_edit_key}"):
                    discard_form_snapshot(st.session_state, task_edit_key)
                    task_list_rerun = True
                if task.get("linked_session_ids"):
                    st.warning("このタスクには関連する勉強セッションがあります。削除しても過去の勉強ログは保持され、勉強ログ側では削除済みタスクとして扱われます。")
                with st.form(f"task_form_{task_widget_key}"):
                    c1, c2, c3, c4 = st.columns([2, 1.2, 1.2, 1])
                    task_title = c1.text_input("タスク名", value=task.get("title", ""), key=f"title_{task_widget_key}")
                    task_subject = c2.text_input("科目", value=task.get("subject", ""), key=f"subject_{task_widget_key}")
                    task_material = c3.text_input("教材", value=task.get("material", ""), key=f"material_{task_widget_key}")
                    task_minutes = c4.number_input("予定時間（分）", min_value=0, value=int(task.get("planned_minutes", 0) or 0), step=15, key=f"minutes_{task_widget_key}")
                    status_label = st.radio(
                        "ステータス",
                        list(STATUS_LABELS.values()),
                        index=list(STATUS_LABELS.keys()).index(task.get("status", "not_started")),
                        horizontal=True,
                        key=f"status_{task_widget_key}",
                    )
                    current_note_labels = [note_label_by_id[note_id] for note_id in task.get("linked_note_ids", []) if note_id in note_label_by_id]
                    task_master_values = master_selects(f"task_{task_widget_key}", task)
                    task_note_labels = st.multiselect("関連ノート", options=list(note_options.keys()), default=current_note_labels, key=f"notes_{task_widget_key}")
                    delete_confirmed = True
                    if task.get("linked_session_ids"):
                        delete_confirmed = st.checkbox("関連セッションがあることを確認して削除する", key=f"delete_confirm_{task_widget_key}")
                    save_col, delete_col = st.columns([1, 1])
                    save_task = save_col.form_submit_button("タスクを保存", type="primary")
                    delete_task = delete_col.form_submit_button("タスクを削除")
                    if save_task:
                        updates = {"title": task_title.strip() or "無題のタスク", "subject": task_subject.strip(),
                                   "material": task_material.strip(), "planned_minutes": int(task_minutes),
                                   "status": LABEL_TO_STATUS[status_label],
                                   "linked_note_ids": [note_options[label] for label in task_note_labels]
                                       + [identifier for identifier in task.get("linked_note_ids", []) if identifier not in note_label_by_id],
                                   **task_master_values}
                        try:
                            newly_saved = save_task_edit(ROOT, target_date, task["task_id"], updates,
                                           expected_revisions=task_edit["revisions"], operation_id=task_edit["operation_id"])
                        except (ValueError, OSError) as exc:
                            ab.show_action_error(f"保存できませんでした。入力は保持しています。{exc}")
                        else:
                            path = resolved_json_path(daily_plan_path(ROOT, target_date))
                            if newly_saved:
                                advance_form_snapshots_after_own_patch(st.session_state, path,
                                    before_revision=task_edit["revisions"][path], after_revision=observed_json_revision(path), updates={})
                            discard_form_snapshot(st.session_state, task_edit_key)
                            ab.queue_success("タスクを保存しました。")
                            task_list_rerun = True
                    if delete_task:
                        if not delete_confirmed:
                            ab.show_action_message("関連セッションがあるタスクを削除する場合は、確認チェックを入れてください。", kind="warning")
                        else:
                            try:
                                newly_saved = save_task_edit(ROOT, target_date, task["task_id"], None,
                                               expected_revisions=task_edit["revisions"], operation_id=task_edit["operation_id"])
                            except (ValueError, OSError) as exc:
                                ab.show_action_error(f"削除できませんでした。入力は保持しています。{exc}")
                            else:
                                path = resolved_json_path(daily_plan_path(ROOT, target_date))
                                if newly_saved:
                                    advance_form_snapshots_after_own_patch(st.session_state, path,
                                        before_revision=task_edit["revisions"][path], after_revision=observed_json_revision(path), updates={})
                                discard_form_snapshot(st.session_state, task_edit_key)
                                ab.queue_success("タスクを削除しました。")
                                task_list_rerun = True

                linked_note_titles = note_titles(task.get("linked_note_ids", []), notes_by_id)
                st.caption(f"関連ノート: {' / '.join(linked_note_titles) if linked_note_titles else '未設定'}")
                display = session_display_rows.get(task.get("task_id", ""), {})
                same_references = (tuple(task.get("linked_session_ids", [])) == display.get("session_ids", ())
                                   and tuple(live_task.get("linked_session_ids", [])) == display.get("session_ids", ()))
                rows = display.get("rows", []) if same_references else []
                if not same_references:
                    st.warning("関連セッションの参照が変更されています。入力を保持して「関連記録を更新」から表示を更新できます。")
                if rows:
                    st.dataframe(pd.DataFrame(rows), width="stretch", hide_index=True)
                else:
                    st.info("関連する勉強セッションはまだありません。")

    st.subheader("今日復習すべきカード")
    if plan.get("review_card_ids"):
        card_titles = [card_label_by_id.get(card_id, card_id) for card_id in plan["review_card_ids"]]
        st.write(" / ".join(card_titles))
    else:
        st.info("今日復習すべきカードはまだ設定されていません。")

    with st.expander("保存情報", expanded=False):
        st.write({"plan_id": plan.get("plan_id")})
        st.caption("変更は、このブラウザの体験用データに保存されます。")

    if task_list_rerun or plan_action_rerun:
        # Render every sibling form, including quick log and master tabs, before
        # requesting the full refresh that updates summaries and related records.
        st.session_state.pop("_p09_integrity_result", None)
        st.rerun()


def check_daily_integrity(plan: dict[str, Any], notes_by_id: dict[str, str],
                          all_sessions: list[dict[str, Any]],
                          sessions_by_id: dict[str, dict[str, Any]]) -> dict[str, Any]:
    current_task_ids = plan_task_ids(plan)
    all_task_ids = {
        task.get("task_id", "")
        for item in load_all_daily_plans(ROOT)
        for task in item.get("tasks", [])
        if task.get("task_id")
    }
    session_ids_in_plan = [
        session_id
        for task in plan.get("tasks", [])
        for session_id in task.get("linked_session_ids", [])
        if session_id
    ]
    note_ids_in_plan = [
        note_id
        for task in plan.get("tasks", [])
        for note_id in task.get("linked_note_ids", [])
        if note_id
    ] + [note_id for note_id in plan.get("review_note_ids", []) if note_id]
    known_note_ids = set(notes_by_id)
    missing_session_count = sum(1 for session_id in session_ids_in_plan if session_id not in sessions_by_id)
    missing_note_count = sum(1 for note_id in note_ids_in_plan if note_id not in known_note_ids)
    unknown_task_ref_count = sum(
        1
        for session in all_sessions
        if session.get("linked_task_id") and session.get("linked_task_id") not in all_task_ids
    )
    linked_session_count = len(session_ids_in_plan)
    check_rows = [
        {"確認項目": "今日の plan_id", "値": plan.get("plan_id", "")},
        {"確認項目": "タスク数", "値": len(plan.get("tasks", []))},
        {"確認項目": "linked_session_ids の件数", "値": linked_session_count},
        {"確認項目": "存在しない session_id の件数", "値": missing_session_count},
        {"確認項目": "存在しない note_id の件数", "値": missing_note_count},
        {"確認項目": "存在しない task_id を参照している勉強ログ件数", "値": unknown_task_ref_count},
    ]
    check_df = pd.DataFrame(check_rows)
    check_df["値"] = check_df["値"].map(lambda value: "" if value is None else str(value))
    return {"rows": check_df, "ok": missing_session_count == 0 and missing_note_count == 0 and unknown_task_ref_count == 0}


st.set_page_config(page_title="今日の記録・計画", layout="wide")
user_settings = ab.sidemenu("今日の計画、タスク、復習対象を管理します。")
ab.inject_css(settings=user_settings)

target_date = app_today()
plan = load_daily_plan(ROOT, target_date)
plan_revision = observed_json_revision(daily_plan_path(ROOT, target_date))
plan_action_rerun = False
notes = load_all_notes(ROOT)
flashcards = load_all_flashcards(ROOT)
all_sessions = load_all_study_sessions(ROOT)
sessions_by_id = {session.get("session_id"): session for session in all_sessions if session.get("session_id")}
show_task_metrics = should_show_task_metrics(user_settings)
notes_by_id = note_title_map(notes)
note_options = {f"{note['title']} [{note['note_id']}]": note["note_id"] for note in notes}
note_label_by_id = {value: label for label, value in note_options.items()}
card_options = {
    f"{card.get('front', '無題のカード')} [{card.get('flashcard_id', '')}]": card.get("flashcard_id", "")
    for card in flashcards
    if card.get("flashcard_id")
}
card_label_by_id = {value: label for label, value in card_options.items()}

ab.topbar("今日の記録・計画", "今日の学習計画とタスクを管理し、学習の実績を確認できます。")
render_countdown(user_settings, target_date)

total_planned = sum(int(task.get("planned_minutes", 0) or 0) for task in plan.get("tasks", []))
target_minutes = int(plan.get("target_total_minutes", 0) or 0)
target_date_text = target_date.isoformat()
actual_seconds = sum(
    int(float(session.get("duration_sec", 0) or 0))
    for session in all_sessions
    if str(session.get("start_at") or "")[:10] == target_date_text
)
time_achievement = actual_seconds / (target_minutes * 60) if target_minutes else 0
task_count = len(plan.get("tasks", []))
done_task_count = sum(1 for task in plan.get("tasks", []) if task.get("status") == "done")
task_achievement = done_task_count / task_count if task_count else 0

cols = st.columns(4 if show_task_metrics else 2)
with cols[0]:
    ab.metric_block("今日の目標時間", f"{target_minutes}分", "計画全体の目標")
with cols[2 if show_task_metrics else 1]:
    time_value = f"{time_achievement * 100:.1f}%" if target_minutes else "—"
    time_caption = f"実績 {format_minutes(actual_seconds)}" if target_minutes else f"目標時間未設定 / 実績 {format_minutes(actual_seconds)}"
    ab.metric_block("時間ベース達成率", time_value, time_caption)
if show_task_metrics:
    with cols[1]:
        ab.metric_block("予定タスク時間", f"{total_planned}分", "タスク予定時間の合計")
    with cols[3]:
        task_value = f"{task_achievement * 100:.1f}%" if task_count else "—"
        task_caption = f"{done_task_count}/{task_count}件完了" if task_count else "タスク未記録"
        ab.metric_block("タスクベース達成率", task_value, task_caption)
if target_minutes:
    st.progress(min(time_achievement, 1.0))
else:
    st.caption("目標時間を設定すると、当日の総勉強時間を基準に達成率を表示します。")

session_display_rows = {
    task.get("task_id", ""): {"session_ids": tuple(task.get("linked_session_ids", [])),
                              "rows": session_rows(task.get("linked_session_ids", []), sessions_by_id),
                              "actual_seconds": task_actual_seconds(task, sessions_by_id)}
    for task in visible_task_drafts(target_date, plan)
}
render_daily_inputs(target_date, {"context": {"plan": plan, "plan_revision": plan_revision,
                    "notes": notes, "cards": flashcards, "master": MASTER_SNAPSHOT}}, session_display_rows)

with st.expander("データ整合性チェック", expanded=False):
    st.caption("保存済み記録の参照を確認します。確認ボタンを押した時だけ全計画を読み込みます。")
    if st.button("整合性を確認", key="p09_check_integrity"):
        checked = check_daily_integrity(plan, notes_by_id, all_sessions, sessions_by_id)
        st.session_state["_p09_integrity_result"] = {
            "root": str(ROOT), "date": target_date.isoformat(), "plan_revision": plan_revision,
            "checked_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"), **checked,
        }
    checked = st.session_state.get("_p09_integrity_result")
    if checked is not None and checked["root"] == str(ROOT) and checked["date"] == target_date.isoformat():
        if checked["plan_revision"] != plan_revision:
            st.info("計画が変更されたため、前回の確認結果は表示していません。もう一度確認してください。")
        else:
            st.caption(f"確認日時: {checked['checked_at']} / この時点の結果です。")
            st.dataframe(checked["rows"], width="stretch", hide_index=True)
            if checked["ok"]:
                st.success("整合性チェックに問題はありません。")
            else:
                st.warning("参照切れがあります。対象データは不明な項目として表示されます。")
