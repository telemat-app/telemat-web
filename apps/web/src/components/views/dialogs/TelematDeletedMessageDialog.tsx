/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useState } from "react";
import { InlineSpinner } from "@vector-im/compound-web";
import { logger } from "matrix-js-sdk/src/logger";

import { MatrixClientPeg } from "../../../MatrixClientPeg";
import Modal from "../../../Modal";
import { deletedMessages, type KeptMessage } from "../../../telemat/deletedMessages";
import { formatSendAt } from "../../../telemat/scheduled";
import { snackbar } from "../../../telemat/snackbar";
import MessageEvent from "../messages/MessageEvent";
import BaseDialog from "./BaseDialog";

interface Props {
    roomId: string;
    eventId: string;
    onFinished: () => void;
}

/** Shows what a deleted message said, over whatever is open. */
export function showDeletedMessage(roomId: string, eventId: string): void {
    Modal.createDialog(TelematDeletedMessageDialog, { roomId, eventId }, undefined, false, true);
}

/** A deleted message as it was, which only the user sees, and can delete for good. */
export default function TelematDeletedMessageDialog({ roomId, eventId, onFinished }: Props): JSX.Element {
    const client = MatrixClientPeg.safeGet();
    const [kept, setKept] = useState<KeptMessage | null>();
    const [failed, setFailed] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const nameOf = (userId: string): string =>
        userId === client.getUserId() ? "you" : (client.getRoom(roomId)?.getMember(userId)?.name ?? userId);

    useEffect(() => {
        let isCurrent = true;
        deletedMessages.get(client, eventId).then(
            (message) => isCurrent && setKept(message),
            (e) => {
                logger.error("Couldn't load a deleted message", e);
                if (isCurrent) setFailed(true);
            },
        );
        return () => {
            isCurrent = false;
        };
    }, [client, eventId]);

    const erase = (): void => {
        onFinished();
        void snackbar.run(deletedMessages.erase(client, eventId), "Deleted for good");
    };

    let body: JSX.Element;
    if (failed) {
        body = <p>Couldn't load it. Check your connection and try again.</p>;
    } else if (kept === undefined) {
        body = <InlineSpinner />;
    } else if (kept === null) {
        body = (
            <p>
                There's no copy of this message. Copies are kept of messages deleted while “Keep deleted messages” is on
                in Settings → Preferences, but not of those that disappear by a chat's timer.
            </p>
        );
    } else {
        const { event, wasEdited, deletedBy, deletedAt } = kept;
        // A bridge deletes for the other messenger, which may not say who did it.
        const isBySender = deletedBy === event.getSender();
        body = (
            <>
                <div className="mx_TelematDeletedMessage_about">
                    <b>{event.sender?.name ?? nameOf(event.getSender()!)}</b>
                    <span>
                        Sent {formatSendAt(event.getTs())}
                        {wasEdited && ", edited later"}
                    </span>
                    <span>
                        Deleted {formatSendAt(deletedAt)}
                        {!isBySender && ` by ${nameOf(deletedBy)}`}
                    </span>
                </div>
                <div className="mx_TelematDeletedMessage_message">
                    {event.isDecryptionFailure() ? (
                        "It's encrypted, and this device doesn't have its key."
                    ) : (
                        <MessageEvent mxEvent={event} maxImageHeight={360} />
                    )}
                </div>
                <div className="mx_TelematDeletedMessage_actions">
                    <span>
                        {confirming ? "Delete your copy? This can't be undone." : "Only you can see this copy."}
                    </span>
                    {confirming ? (
                        <>
                            <button type="button" onClick={() => setConfirming(false)}>
                                Keep
                            </button>
                            <button type="button" className="mx_TelematDeletedMessage_erase" onClick={erase}>
                                Delete
                            </button>
                        </>
                    ) : (
                        <button
                            type="button"
                            className="mx_TelematDeletedMessage_erase"
                            onClick={() => setConfirming(true)}
                        >
                            Delete for good
                        </button>
                    )}
                </div>
            </>
        );
    }
    return (
        <BaseDialog className="mx_TelematDeletedMessage" onFinished={onFinished} title="Deleted message">
            <div className="mx_Dialog_content">{body}</div>
        </BaseDialog>
    );
}
