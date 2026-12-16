/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useState } from "react";

import BaseDialog from "./BaseDialog";
import { NewChat } from "../../structures/TelematNewChat";

interface Props {
    initialText?: string;
    onFinished: () => void;
}

/** "Start chat" from the room list: a new chat or group on any messenger, as on Telemat's home. */
export default function TelematNewChatDialog({ initialText, onFinished }: Props): JSX.Element {
    const [group, setGroup] = useState(false);
    return (
        <BaseDialog
            className="mx_TelematNewChatDialog"
            onFinished={onFinished}
            aria-label={group ? "New group" : "New chat"}
        >
            <NewChat
                group={group}
                onGroupChange={setGroup}
                initialText={initialText}
                groupButton
                onOpened={onFinished}
            />
        </BaseDialog>
    );
}
