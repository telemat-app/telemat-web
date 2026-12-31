/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useState } from "react";
import { type Room } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import Modal from "../../../Modal";
import { MatrixClientPeg } from "../../../MatrixClientPeg";
import { formatRelativeTime } from "../../../DateUtils";
import { assistant, mayUse } from "../../../telemat/assistant";
import { loadUnread } from "../../../telemat/catchUp";
import DialogButtons from "../elements/DialogButtons";
import Spinner from "../elements/Spinner";
import BaseDialog from "./BaseDialog";

interface Props {
    room: Room;
    readMarkerId: string | null;
    /** Goes to the first unread message. */
    onGoToFirst: () => void;
    onFinished: () => void;
}

/** Sums up what's unread in a chat, once the user agreed to it when it's encrypted. */
export async function showCatchUp(room: Room, readMarkerId: string | null, onGoToFirst: () => void): Promise<void> {
    if (!(await mayUse(room.hasEncryptionStateEvent()))) return;
    Modal.createDialog(TelematCatchUpDialog, { room, readMarkerId, onGoToFirst });
}

type Summary = { text: string; about: string } | { error: string };

function TelematCatchUpDialog({ room, readMarkerId, onGoToFirst, onFinished }: Props): JSX.Element {
    const [summary, setSummary] = useState<Summary>();
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        const abort = new AbortController();
        setSummary(undefined);
        sumUp(room, readMarkerId, abort.signal).then(
            (summary) => !abort.signal.aborted && setSummary(summary),
            (e) => {
                if (abort.signal.aborted) return;
                logger.warn("Telemat: couldn't sum up the unread messages", e);
                setSummary({ error: "The summary didn't work." });
            },
        );
        return () => abort.abort();
    }, [room, readMarkerId, attempt]);

    const failed = !!summary && "error" in summary;
    return (
        <BaseDialog className="mx_TelematCatchUp" onFinished={onFinished} title="Catch me up" fixedWidth={false}>
            <div className="mx_Dialog_content" aria-live="polite">
                {!summary && (
                    <div className="mx_TelematCatchUp_loading">
                        <Spinner size={20} />
                        Reading what you missed…
                    </div>
                )}
                {failed && <p>{summary.error}</p>}
                {summary && "text" in summary && (
                    <>
                        <p className="mx_TelematCatchUp_about">{summary.about}</p>
                        <div className="mx_TelematCatchUp_text" dir="auto">
                            {summary.text}
                        </div>
                        <p className="mx_TelematCatchUp_note">
                            Written by a language model on Telemat's server. It can be wrong.
                        </p>
                    </>
                )}
            </div>
            <DialogButtons
                primaryButton={failed ? "Try again" : "Go to the first unread"}
                onPrimaryButtonClick={() => {
                    if (failed) return setAttempt((n) => n + 1);
                    onFinished();
                    onGoToFirst();
                }}
                hasCancel={false}
            />
        </BaseDialog>
    );
}

async function sumUp(room: Room, readMarkerId: string | null, signal: AbortSignal): Promise<Summary> {
    const { lines, since, hasMore } = await loadUnread(MatrixClientPeg.safeGet(), room, readMarkerId);
    if (lines.length === 0) return { text: "There's no text in what you missed, only media.", about: "" };
    const { text, count } = await assistant.summarize(lines, signal);
    const about =
        hasMore || count < lines.length
            ? `The newest ${count} messages`
            : `${count === 1 ? "1 message" : `${count} messages`} since ${formatRelativeTime(new Date(since))}`;
    return { text, about };
}
