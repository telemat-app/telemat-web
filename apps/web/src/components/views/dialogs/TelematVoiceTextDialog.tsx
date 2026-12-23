/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useState } from "react";
import {
    type IContent,
    type IEventRelation,
    type MatrixClient,
    type Room,
    THREAD_RELATION_TYPE,
} from "matrix-js-sdk/src/matrix";

import BaseDialog from "./BaseDialog";
import DialogButtons from "../elements/DialogButtons";
import Field from "../elements/Field";
import Modal from "../../../Modal";
import { getTelematSettings } from "../../../telemat/settings";
import { transcribe } from "../../../telemat/transcripts";

interface Props {
    client: MatrixClient;
    roomId: string;
    audio: Blob;
    /** The thread the voice message went to, for the text to follow it there. */
    threadRootId?: string;
    onFinished: () => void;
}

/**
 * The text of a voice message just sent ("Send voice messages with text"), to change, send after it or not send. It's
 * marked so the other side, e.g. on WhatsApp, knows it's machine-made; Telemat apps read it from
 * `app.telemat.transcript_of` (telemat-server docs/FORMAT.md).
 */
export function TelematVoiceTextDialog({ client, roomId, audio, threadRootId, onFinished }: Props): JSX.Element {
    const [text, setText] = useState<string | undefined>(undefined);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        transcribe(client, audio).then(
            (t) => (t ? setText(t) : setError("No speech in this message")),
            (e) => setError(e.message),
        );
    }, [client, audio]);

    const send = (): void => {
        const body = text!.trim();
        const content: IContent = {
            "msgtype": "m.text",
            "body": `Auto-transcription: ${body}`,
            "app.telemat.transcript_of": { text: body },
        };
        if (threadRootId) {
            content["m.relates_to"] = {
                "rel_type": "m.thread",
                "event_id": threadRootId,
                "is_falling_back": true,
                "m.in_reply_to": { event_id: threadRootId },
            };
        }
        void client.sendEvent(roomId, "m.room.message" as never, content as never);
        onFinished();
    };

    return (
        <BaseDialog className="mx_TelematFeedbackDialog" onFinished={onFinished} title="Send its text too?">
            <div className="mx_Dialog_content">
                {error ? (
                    <p className="mx_TelematHome_error">Couldn't transcribe it: {error}</p>
                ) : text === undefined ? (
                    <p>Transcribing your voice message…</p>
                ) : (
                    <>
                        <p>
                            Sent after the voice message as "Auto-transcription: …", so people on other messengers can
                            read it. Fix it if needed.
                        </p>
                        <Field
                            element="textarea"
                            label="Text"
                            rows={5}
                            autoFocus
                            value={text}
                            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value)}
                        />
                    </>
                )}
            </div>
            <DialogButtons
                primaryButton="Send"
                primaryDisabled={!text?.trim()}
                onPrimaryButtonClick={send}
                cancelButton="Don't send"
                onCancel={onFinished}
            />
        </BaseDialog>
    );
}

/**
 * "Send voice messages with text": the text of the voice or video message just sent, for the user to check before it's
 * sent after it. In an encrypted room the recording only goes to the server's speech-to-text with the user's leave.
 */
export function offerToSendText(room: Room, audio: Blob, relation?: IEventRelation): void {
    const settings = getTelematSettings();
    if (!settings.send_voice_transcript) return;
    if (room.hasEncryptionStateEvent() && !settings.server_transcription) return;
    Modal.createDialog(TelematVoiceTextDialog, {
        client: room.client,
        roomId: room.roomId,
        audio,
        threadRootId: relation?.rel_type === THREAD_RELATION_TYPE.name ? relation.event_id : undefined,
    });
}
