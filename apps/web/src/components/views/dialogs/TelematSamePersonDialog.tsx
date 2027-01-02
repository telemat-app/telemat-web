/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useState } from "react";
import { type Room } from "matrix-js-sdk/src/matrix";
import { CheckboxInput } from "@vector-im/compound-web";

import Modal from "../../../Modal";
import { chatPlace } from "../../../telemat/accountProfiles";
import { chatOrigin } from "../../../telemat/origin";
import { people, personName } from "../../../telemat/people";
import { isNameFound } from "../../../telemat/personMatch";
import { snackbar } from "../../../telemat/snackbar";
import { bridgedDmPhone } from "../../../telemat/nativeChats";
import RoomAvatar from "../avatars/RoomAvatar";
import DialogButtons from "../elements/DialogButtons";
import Field from "../elements/Field";
import { NetworkIcon } from "../elements/TelematNetworkIcon";
import BaseDialog from "./BaseDialog";

interface Props {
    room: Room;
    onFinished: () => void;
}

/** More would only be scrolled past; the search finds the rest. */
const MAX_SHOWN = 60;

/** Asks which chats are with the same person, over whatever is open. */
export function showSamePersonPicker(room: Room): void {
    Modal.createDialog(TelematSamePersonDialog, { room }, undefined, false, true);
}

/**
 * All the chats with a person: those they have now, ticked, then the likely ones and the rest. Nothing changes or moves
 * until it's done, for all of them at once, which can be undone.
 */
export default function TelematSamePersonDialog({ room, onFinished }: Props): JSX.Element {
    const [own] = useState(() => people.chatsOf(room));
    const [{ likely, others }] = useState(() => people.candidatesFor(room));
    const [picked, setPicked] = useState<ReadonlySet<Room>>(() => new Set(own));
    const [search, setSearch] = useState("");

    const isFound = (chats: Room[]): boolean => !search.trim() || chats.some((chat) => isNameFound(chat.name, search));
    const groups = [
        { title: "Their chats", found: own.map((chat) => [chat]).filter(isFound) },
        { title: "Similar names", found: likely.filter(isFound) },
        { title: "Other chats", found: others.filter(isFound).slice(0, MAX_SHOWN) },
    ].filter(({ found }) => found.length > 0);

    const toggle = (chats: Room[]): void => {
        const now = new Set(picked);
        for (const chat of chats) if (!now.delete(chat)) now.add(chat);
        setPicked(now);
    };

    const isChanged = picked.size !== own.length || own.some((chat) => !picked.has(chat));
    const done = (): void => {
        onFinished();
        if (!isChanged) return;
        let undo: (() => Promise<void>) | undefined;
        const work = people.setChats(room, [...picked]).then((back) => (undo = back));
        const text = picked.size > 1 ? `${picked.size} chats in one row now` : "Each chat has its own row now";
        void snackbar.run(work, text, () => undo!());
    };

    return (
        <BaseDialog
            className="mx_TelematScheduledDialog mx_TelematSamePersonDialog"
            onFinished={onFinished}
            title={`Chats with ${personName(own)}`}
        >
            <div className="mx_Dialog_content mx_TelematScheduled">
                <p className="mx_TelematSamePersonDialog_hint">
                    Tick everyone who is the same person. They share one row, each messenger a tap away.
                </p>
                <Field
                    type="search"
                    label="Search people"
                    value={search}
                    autoComplete="off"
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)}
                />
                <div className="mx_TelematSamePersonDialog_people">
                    {groups.length === 0 && <div className="mx_TelematScheduledDialog_empty">No one found</div>}
                    {groups.map(({ title, found }) => (
                        <section key={title}>
                            <h3>{title}</h3>
                            <ul className="mx_TelematScheduled_list">
                                {found.map((chats) => (
                                    <li key={chats[0].roomId}>
                                        <Candidate
                                            chats={chats}
                                            isPicked={picked.has(chats[0])}
                                            // The chat it's asked about.
                                            isFixed={chats[0] === room}
                                            onToggle={() => toggle(chats)}
                                        />
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))}
                </div>
            </div>
            <DialogButtons
                primaryButton={
                    isChanged && picked.size > 1 ? `Put ${picked.size} together` : isChanged ? "Separate" : "Done"
                }
                onPrimaryButtonClick={done}
                onCancel={onFinished}
            />
        </BaseDialog>
    );
}

interface CandidateProps {
    chats: Room[];
    isPicked: boolean;
    isFixed: boolean;
    onToggle: () => void;
}

function Candidate({ chats, isPicked, isFixed, onToggle }: CandidateProps): JSX.Element {
    const place = chats.length === 1 && (chatPlace(chats[0]) ?? chatOrigin(chats[0]).label);
    const phones = chats.map((chat) =>
        bridgedDmPhone(chat.currentState.getStateEvents("m.room.topic", "")?.getContent().topic),
    );
    const details = [place, ...new Set(phones.map((phone) => phone && `+${phone}`))].filter(Boolean).join(" · ");
    return (
        <label className="mx_TelematScheduledDialog_message mx_TelematSamePersonDialog_person">
            <RoomAvatar size="36px" room={chats[0]} />
            <span className="mx_TelematScheduledDialog_text">
                <span className="mx_TelematScheduledDialog_chat">{personName(chats)}</span>
                <span className="mx_TelematSamePersonDialog_origin">
                    {chats.map((chat) => (
                        <NetworkIcon key={chat.roomId} room={chat} />
                    ))}
                    <span className="mx_TelematSamePersonDialog_details">{details}</span>
                </span>
            </span>
            <CheckboxInput checked={isPicked} disabled={isFixed} onChange={onToggle} />
        </label>
    );
}
