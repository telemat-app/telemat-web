/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React from "react";

import Modal from "../Modal";
import QuestionDialog from "../components/views/dialogs/QuestionDialog";
import { setTelematSetting } from "./settings";

/**
 * Asks before texts of encrypted chats go to the server's language model, saying plainly that they leave end-to-end
 * encryption; turns it on when the user agrees.
 */
export async function askServerAssistant(): Promise<boolean> {
    const { finished } = Modal.createDialog(QuestionDialog, {
        title: "Translate and sum up on the server?",
        description: (
            <div>
                <p>
                    Telemat sends the messages you choose to its own server, where a language model works on them. There
                    they are <b>not end-to-end encrypted</b>.
                </p>
                <p>
                    Only what you ask for is sent: a message you translate, or the unread messages you want to catch up
                    on. The server doesn't keep them, and no other company gets them.
                </p>
                <p>You can turn this off any time in Settings → Preferences.</p>
            </div>
        ),
        button: "Turn on",
    });
    const [ok] = await finished;
    if (!ok) return false;
    await setTelematSetting("server_assistant", true);
    return true;
}
