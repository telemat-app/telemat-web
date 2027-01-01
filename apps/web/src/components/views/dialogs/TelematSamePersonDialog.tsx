/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useState } from "react";
import { type Room } from "matrix-js-sdk/src/matrix";

import Modal from "../../../Modal";
import { chatOrigin } from "../../../telemat/origin";
import { people, personName } from "../../../telemat/people";
import { snackbar } from "../../../telemat/snackbar";
import RoomAvatar from "../avatars/RoomAvatar";
import { NetworkIcon } from "../elements/TelematNetworkIcon";
import Field from "../elements/Field";
import BaseDialog from "./BaseDialog";

interface Props {
    room: Room;
    onFinished: () => void;
}

/** More would only be scrolled past; the search finds the rest. */
const MAX_SHOWN = 60;

/** Asks which other chat is with the same person, over whatever is open. */
export function showSamePersonPicker(room: Room): void {
    Modal.createDialog(TelematSamePersonDialog, { room }, undefined, false, true);
}

/** Puts a chat together with another one with the same person. One tap does it, and it can be undone. */
export default function TelematSamePersonDialog({ room, onFinished }: Props): JSX.Element {
    const [{ likely, others }] = useState(() => people.candidatesFor(room));
    const [search, setSearch] = useState("");
    const isFound = (chats: Room[]): boolean =>
        chats.some((chat) => chat.name.toLowerCase().includes(search.trim().toLowerCase()));
    const groups = [
        { title: "Same name", found: likely.filter(isFound) },
        { title: likely.length > 0 ? "Other chats" : undefined, found: others.filter(isFound).slice(0, MAX_SHOWN) },
    ].filter(({ found }) => found.length > 0);

    const join = (chat: Room): void => {
        onFinished();
        let undo: (() => Promise<void>) | undefined;
        const work = people.join(room, chat).then((back) => (undo = back));
        void snackbar.run(work, "Together in one row now", () => undo!());
    };

    return (
        <BaseDialog
            className="mx_TelematScheduledDialog mx_TelematSamePersonDialog"
            onFinished={onFinished}
            title={`Same person as ${room.name}`}
        >
            <div className="mx_Dialog_content mx_TelematScheduled">
                <p className="mx_TelematSamePersonDialog_hint">
                    Their chats share one row, with a line for each messenger that opens the chat there. The chats
                    themselves stay apart.
                </p>
                <Field
                    type="search"
                    label="Search people"
                    value={search}
                    autoComplete="off"
                    autoFocus
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)}
                />
                {groups.length === 0 && <div className="mx_TelematScheduledDialog_empty">No one found</div>}
                {groups.map(({ title, found }) => (
                    <section key={title ?? ""}>
                        {title && <h3>{title}</h3>}
                        <ul className="mx_TelematScheduled_list">
                            {found.map((chats) => (
                                <li key={chats[0].roomId}>
                                    <button
                                        type="button"
                                        className="mx_TelematScheduledDialog_message"
                                        onClick={() => join(chats[0])}
                                    >
                                        <RoomAvatar size="36px" room={chats[0]} />
                                        <span className="mx_TelematScheduledDialog_text">
                                            <span className="mx_TelematScheduledDialog_chat">{personName(chats)}</span>
                                            <span className="mx_TelematSamePersonDialog_origin">
                                                {chats.map((chat) => (
                                                    <NetworkIcon key={chat.roomId} room={chat} />
                                                ))}
                                                {[...new Set(chats.map((chat) => chatOrigin(chat).label))].join(", ")}
                                            </span>
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}
            </div>
        </BaseDialog>
    );
}
