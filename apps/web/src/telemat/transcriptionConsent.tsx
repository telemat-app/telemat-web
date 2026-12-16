/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React from "react";

import Modal from "../Modal";
import QuestionDialog from "../components/views/dialogs/QuestionDialog";
import { setServerTranscription } from "./settings";

/**
 * Asks before turning on server transcription (Settings, a message's "Transcribe", a call), saying plainly that the
 * audio leaves end-to-end encryption; turns it on when the user agrees.
 */
export async function askServerTranscription(): Promise<boolean> {
    const { finished } = Modal.createDialog(QuestionDialog, {
        title: "Transcribe on the server?",
        description: (
            <div>
                <p>
                    To turn speech into text, Telemat sends the audio to its server, where Whisper transcribes it. There
                    the audio is <b>not end-to-end encrypted</b>.
                </p>
                <p>
                    This covers voice and video messages in encrypted chats, and your own voice while you're in a call.
                </p>
                <p>
                    The server doesn't keep the audio. The text goes back into the chat encrypted, so the others in it
                    can read it without sending the audio again.
                </p>
                <p>You can turn this off any time in Settings → Preferences.</p>
            </div>
        ),
        button: "Turn on",
    });
    const [ok] = await finished;
    if (!ok) return false;
    await setServerTranscription(true);
    return true;
}
