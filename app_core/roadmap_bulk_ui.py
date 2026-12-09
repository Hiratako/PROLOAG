"""Controls for reviewing and applying a bulk roadmap change."""
from __future__ import annotations

from collections import Counter

import pandas as pd
import streamlit as st

import prolog_ui.components as ab
from app_core.roadmap_bulk import apply_bulk_preview, build_bulk_preview


_ALL_DATES = "登録済みの対象をすべて選ぶ"
_CHOOSE_DATES = "日程を選ぶ"


def _render_preview(root, pending, pending_key, scope):
    preview = pending["preview"]
    delete = preview["action"] == "delete"
    title = "日程の削除を確認" if delete else "日程の非反映を確認"
    st.subheader(title)
    st.dataframe(
        pd.DataFrame(
            [
                {
                    "区分": row["kind"], "日程": row["title"], "開始・日付": row["start"],
                    "終了": row["end"], "状態": "非反映" if row["archived"] else "反映中",
                    "日程ID": row["id"],
                }
                for row in preview["targets"]
            ]
        ),
        hide_index=True,
        width="stretch",
    )
    if delete:
        removed_refs = sum(len(row["parents"]) for row in preview["dependencies"])
        st.warning(
            f"上記の日程{len(preview['targets'])}件を削除します。"
            f"日別の割当{preview['allocation_count']}件と工程の前提関係{removed_refs}件を外します。"
            "日別タスクと勉強ログは残ります。"
        )
        if preview["dependencies"]:
            with st.expander("前提関係を外す工程"):
                st.dataframe(
                    [{"工程": row["title"], "外す前提": "、".join(row["parents"])}
                     for row in preview["dependencies"]],
                    hide_index=True,
                )
        if preview["tasks"]:
            with st.expander(f"工程との関連付けを外す日別タスク（{len(preview['tasks'])}件）"):
                st.dataframe(
                    [
                        {
                            "日付": row["date"], "日別タスク": row["title"] or "無題のタスク",
                            "タスクID": row["task_id"],
                        }
                        for row in preview["tasks"]
                    ],
                    hide_index=True,
                )
        confirmed = st.checkbox(
            "確認した日程を削除する",
            key=scope + "bulk_delete_confirm_" + preview["operation_id"],
        )
    else:
        st.caption("選択した日程を通常表示と今後の配分対象から外します。各日程の編集画面で反映を戻せます。")
        confirmed = True
    action, cancel = st.columns(2)
    key = scope + "bulk_commit_" + preview["operation_id"]
    if action.button(
        "確認した日程を削除" if delete else "確認した日程を非反映にする",
        disabled=not confirmed,
        key=key,
        type="primary",
    ):
        try:
            applied = apply_bulk_preview(root, preview)
        except (ValueError, OSError) as exc:
            ab.show_action_error(f"日程を変更できませんでした。{exc}")
        else:
            st.session_state.pop(pending_key, None)
            st.session_state.pop(scope + "workload_cache", None)
            st.session_state.pop(scope + "load_context", None)
            if applied:
                result = "削除" if delete else "非反映に"
                ab.queue_success(f"日程{len(preview['targets'])}件を{result}しました。")
            st.rerun()
    if cancel.button("確認を取り消す", key=key + "_cancel"):
        st.session_state.pop(pending_key, None)
        st.session_state[scope + "bulk_action"] = preview["action"]
        st.session_state[scope + "bulk_scope"] = pending["scope"]
        if pending["scope"] == _CHOOSE_DATES:
            st.session_state[scope + "bulk_items_" + preview["action"]] = preview["ids"]
        st.rerun()


def render_bulk_schedule(root, data, scope):
    pending_key = scope + "bulk_schedule_pending"
    pending = st.session_state.get(pending_key)
    if pending:
        _render_preview(root, pending, pending_key, scope)
        return

    st.subheader("日程の一括管理")
    action = st.radio(
        "操作",
        ("archive", "delete"),
        format_func=lambda value: {"archive": "非反映にする", "delete": "削除する"}[value],
        horizontal=True,
        key=scope + "bulk_action",
    )
    entries = {
        row["id"]: (
            f"{kind} / {row['title']} / {row.get('start_date', row.get('date'))}"
            + ("（非反映）" if row["is_archived"] else "")
        )
        for collection, kind in (("items", "工程"), ("milestones", "試験・節目"))
        for row in data[collection]
        if action == "delete" or not row["is_archived"]
    }
    if not entries:
        st.info("対象の日程がありません。")
        return
    same_label = Counter(entries.values())
    selected_scope = st.radio(
        "対象",
        (_ALL_DATES, _CHOOSE_DATES),
        horizontal=True,
        key=scope + "bulk_scope",
    )
    if selected_scope == _ALL_DATES:
        ids = list(entries)
        st.caption(f"対象は工程・試験・節目の計{len(ids)}件です。")
    else:
        key = scope + "bulk_items_" + action
        previous = st.session_state.get(key, [])
        valid = [identifier for identifier in previous if identifier in entries]
        if valid != previous:
            st.session_state[key] = valid
        ids = st.multiselect(
            "操作する工程・試験・節目",
            list(entries),
            format_func=lambda identifier: (
                entries[identifier] if same_label[entries[identifier]] == 1
                else f"{entries[identifier]} / {identifier}"
            ),
            key=key,
        )
    if st.button("対象を確認する", disabled=not ids, key=scope + "bulk_review"):
        try:
            preview = build_bulk_preview(root, ids, action)
            st.session_state[pending_key] = {"preview": preview, "scope": selected_scope}
        except (ValueError, OSError) as exc:
            ab.show_action_error(f"確認内容を作成できませんでした。{exc}")
        else:
            st.rerun()
