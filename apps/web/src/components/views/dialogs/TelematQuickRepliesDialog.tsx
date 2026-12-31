/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useState } from "react";
import { DeleteIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { type TimelineRenderingType } from "../../../contexts/RoomContext";
import { MatrixClientPeg } from "../../../MatrixClientPeg";
import { Action } from "../../../dispatcher/actions";
import dis from "../../../dispatcher/dispatcher";
import { type ComposerInsertPayload, ComposerType } from "../../../dispatcher/payloads/ComposerInsertPayload";
import { useAccountData } from "../../../hooks/useAccountData";
import Modal from "../../../Modal";
import { setTelematSetting, type TelematSettings } from "../../../telemat/settings";
import { snackbar } from "../../../telemat/snackbar";
import Field from "../elements/Field";
import BaseDialog from "./BaseDialog";

interface Props {
    /** Which message box they go to: the chat's or a thread's. */
    timelineRenderingType: TimelineRenderingType;
    onFinished: () => void;
}

/** Shows the texts sent often, to put one in the message box. */
export function showQuickReplies(timelineRenderingType: TimelineRenderingType): void {
    Modal.createDialog(TelematQuickRepliesDialog, { timelineRenderingType });
}

/**
 * The texts sent often: a tap puts one in the message box, to change or send. The one place to add and delete them
 * too. Typing "/" in the message box offers them as well.
 */
export default function TelematQuickRepliesDialog({ timelineRenderingType, onFinished }: Props): JSX.Element {
    const client = MatrixClientPeg.safeGet();
    const replies = useAccountData<TelematSettings>(client, "app.telemat.settings" as never).quick_replies ?? [];
    const [text, setText] = useState("");
    const added = text.trim();

    const insert = (reply: string): void => {
        onFinished();
        dis.dispatch<ComposerInsertPayload>({
            action: Action.ComposerInsert,
            text: reply,
            isApart: true,
            timelineRenderingType,
            composerType: ComposerType.Send,
        });
    };
    const add = (e: React.FormEvent): void => {
        e.preventDefault();
        if (!added) return;
        setText("");
        if (!replies.includes(added)) void setTelematSetting("quick_replies", [...replies, added]);
    };
    const remove = (reply: string): void => {
        const rest = replies.filter((other) => other !== reply);
        void snackbar.run(setTelematSetting("quick_replies", rest), "Quick reply deleted", () =>
            setTelematSetting("quick_replies", replies),
        );
    };

    return (
        <BaseDialog
            className="mx_TelematScheduleDialog mx_TelematQuickReplies"
            onFinished={onFinished}
            title="Quick replies"
        >
            <div className="mx_Dialog_content">
                {replies.length === 0 && (
                    <p>Save texts you send often. Picking one, here or by typing “/”, puts it in the message box.</p>
                )}
                <ul>
                    {replies.map((reply) => (
                        <li key={reply}>
                            <button type="button" className="mx_TelematQuickReplies_text" onClick={() => insert(reply)}>
                                {reply}
                            </button>
                            <button type="button" aria-label={`Delete “${reply}”`} onClick={() => remove(reply)}>
                                <DeleteIcon />
                            </button>
                        </li>
                    ))}
                </ul>
                <form onSubmit={add}>
                    <Field
                        type="text"
                        label="New quick reply"
                        value={text}
                        autoComplete="off"
                        autoFocus={replies.length === 0}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setText(e.target.value)}
                    />
                    <button type="submit" disabled={!added}>
                        Add
                    </button>
                </form>
            </div>
        </BaseDialog>
    );
}
