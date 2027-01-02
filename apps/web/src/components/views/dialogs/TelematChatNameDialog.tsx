/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type ChangeEvent, type FocusEvent, type JSX, useState } from "react";
import { type Room } from "matrix-js-sdk/src/matrix";

import Modal from "../../../Modal";
import { chatNames } from "../../../telemat/chatNames";
import { isOneToOne, people } from "../../../telemat/people";
import { snackbar } from "../../../telemat/snackbar";
import DialogButtons from "../elements/DialogButtons";
import Field from "../elements/Field";
import BaseDialog from "./BaseDialog";

/** Asks for the user's own name for a chat, over whatever is open. */
export function showChatName(room: Room): void {
    Modal.createDialog(TelematChatNameDialog, { room });
}

export default function TelematChatNameDialog({
    room,
    onFinished,
}: {
    room: Room;
    onFinished: () => void;
}): JSX.Element {
    const own = chatNames.of(room);
    const [realName] = useState(() => chatNames.realNameOf(room));
    const [name, setName] = useState(own ?? room.name);

    const save = (name: string): void => {
        onFinished();
        const wanted = name.trim() === realName ? "" : name.trim();
        if (wanted === (own ?? "")) return;
        let undo: (() => Promise<void>) | undefined;
        const work = chatNames.set(people.chatsOf(room), wanted).then((back) => (undo = back));
        void snackbar.run(work, wanted ? `It's “${wanted}” now` : `It's “${realName}” again`, () => undo!());
    };

    return (
        <BaseDialog className="mx_TelematChatNameDialog" title="Your own name" onFinished={onFinished}>
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    save(name);
                }}
            >
                <div className="mx_Dialog_content">
                    <p>
                        {isOneToOne(room) ? "For this person, in all your chats with them." : "For this chat."} On all
                        your devices; nobody else sees it.
                    </p>
                    <Field
                        label="Name"
                        value={name}
                        onChange={(event: ChangeEvent<HTMLInputElement>) => setName(event.target.value)}
                        onFocus={(event: FocusEvent<HTMLInputElement>) => event.target.select()}
                        placeholder={realName}
                        maxLength={100}
                        autoFocus
                    />
                </div>
                <DialogButtons
                    primaryButton="Save"
                    primaryIsSubmit
                    cancelButton={own ? `Use “${realName}”` : "Cancel"}
                    onCancel={() => (own ? save("") : onFinished())}
                />
            </form>
        </BaseDialog>
    );
}
