/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useCallback, useContext, useEffect, useState } from "react";
import { type Room } from "matrix-js-sdk/src/matrix";

import { SDKContext } from "../../../../contexts/SDKContext.ts";
import { LISTS_UPDATE_EVENT } from "../../../../stores/room-list-v3/RoomListStoreV3";
import { DefaultTagID } from "../../../../stores/room-list-v3/skip-list/tag";
import { RoomNotificationStateStore, UPDATE_STATUS_INDICATOR } from "../../../../stores/notifications/RoomNotificationStateStore";
import { ALL_INBOX, getSelectedInbox, INBOXES_UPDATE_EVENT, MATRIX_INBOX } from "../../../../telemat/inboxes";
import { networkColor, networkInitial } from "../../../../telemat/networks";

interface InboxTabsProps {
    /** Shows the rooms of an inbox. */
    onSelectInbox: (inbox: string) => void;
    /** Whether the archived chats are shown. */
    showArchived: boolean;
    onShowArchived: (show: boolean) => void;
}

interface Counts {
    byInbox: Map<string, number>;
    archived: number;
    archivedUnread: number;
}

/**
 * Telemat's inbox tabs, above the room list: every room, the Matrix rooms, and one tab per bridged messenger, each
 * with how many chats have unread messages; and the "Archived chats" row, like Telegram's and WhatsApp's.
 */
export function InboxTabs({ onSelectInbox, showArchived, onShowArchived }: InboxTabsProps): JSX.Element | null {
    const sdkContext = useContext(SDKContext);
    const roomListStore = sdkContext.roomListStore;
    const inboxes = roomListStore.inboxes;
    const [selected, setSelected] = useState(getSelectedInbox());
    const [networks, setNetworks] = useState(inboxes.networks);
    const [counts, setCounts] = useState<Counts>({ byInbox: new Map(), archived: 0, archivedUnread: 0 });

    const recount = useCallback(() => {
        const client = sdkContext.client;
        if (!client) return;
        const byInbox = new Map<string, number>();
        let archived = 0;
        let archivedUnread = 0;
        const notifications = RoomNotificationStateStore.instance;
        for (const room of client.getVisibleRooms()) {
            if (room.isSpaceRoom()) continue;
            const unread = isUnread(room, notifications);
            if (room.tags[DefaultTagID.LowPriority]) {
                archived++;
                if (unread) archivedUnread++;
                continue;
            }
            if (!unread) continue;
            const inbox = inboxes.inboxOf(room.roomId);
            byInbox.set(inbox, (byInbox.get(inbox) ?? 0) + 1);
            byInbox.set(ALL_INBOX, (byInbox.get(ALL_INBOX) ?? 0) + 1);
        }
        setCounts({ byInbox, archived, archivedUnread });
    }, [sdkContext.client, inboxes]);

    useEffect(() => {
        const onInboxes = (): void => {
            setNetworks(inboxes.networks);
            recount();
        };
        inboxes.on(INBOXES_UPDATE_EVENT, onInboxes);
        roomListStore.on(LISTS_UPDATE_EVENT, recount);
        RoomNotificationStateStore.instance.on(UPDATE_STATUS_INDICATOR, recount);
        onInboxes();
        return () => {
            inboxes.off(INBOXES_UPDATE_EVENT, onInboxes);
            roomListStore.off(LISTS_UPDATE_EVENT, recount);
            RoomNotificationStateStore.instance.off(UPDATE_STATUS_INDICATOR, recount);
        };
    }, [inboxes, roomListStore, recount]);

    // The selected network's bridge went away: back to every room.
    useEffect(() => {
        if (selected !== ALL_INBOX && selected !== MATRIX_INBOX && !networks.includes(selected) && networks.length > 0) {
            setSelected(ALL_INBOX);
            onSelectInbox(ALL_INBOX);
        }
    }, [networks, selected, onSelectInbox]);

    const select = (inbox: string): void => {
        setSelected(inbox);
        onSelectInbox(inbox);
    };

    const tabs = networks.length === 0 ? [] : [ALL_INBOX, MATRIX_INBOX, ...networks];
    return (
        <div className="mx_TelematInboxes">
            {tabs.length > 0 && (
                <div className="mx_TelematInboxes_tabs" role="tablist" aria-label="Inboxes">
                    {tabs.map((inbox) => (
                        <button
                            key={inbox}
                            role="tab"
                            aria-selected={inbox === selected}
                            className={"mx_TelematInboxes_tab" + (inbox === selected ? " mx_TelematInboxes_tab_selected" : "")}
                            title={inboxTitle(inbox)}
                            onClick={() => select(inbox)}
                        >
                            <InboxIcon inbox={inbox} />
                            <span className="mx_TelematInboxes_label">{inboxTitle(inbox)}</span>
                            {(counts.byInbox.get(inbox) ?? 0) > 0 && (
                                <span className="mx_TelematInboxes_count">{counts.byInbox.get(inbox)}</span>
                            )}
                        </button>
                    ))}
                </div>
            )}
            {(counts.archived > 0 || showArchived) && (
                <button className="mx_TelematInboxes_archived" onClick={() => onShowArchived(!showArchived)}>
                    <span className="mx_TelematInboxes_archivedIcon" aria-hidden>
                        {showArchived ? "←" : "🗄"}
                    </span>
                    <span className="mx_TelematInboxes_archivedTitle">
                        {showArchived ? "Back to chats" : "Archived chats"}
                    </span>
                    {!showArchived && counts.archivedUnread > 0 && (
                        <span className="mx_TelematInboxes_count mx_TelematInboxes_count_muted">
                            {counts.archivedUnread}
                        </span>
                    )}
                </button>
            )}
        </div>
    );
}

function isUnread(room: Room, notifications: RoomNotificationStateStore): boolean {
    const state = notifications.getRoomState(room);
    return state.hasUnreadCount || state.isUnread;
}

function inboxTitle(inbox: string): string {
    if (inbox === ALL_INBOX) return "All";
    if (inbox === MATRIX_INBOX) return "Matrix";
    return inbox;
}

function InboxIcon({ inbox }: { inbox: string }): JSX.Element | null {
    if (inbox === ALL_INBOX) return null;
    const network = inbox === MATRIX_INBOX ? "Matrix" : inbox;
    return (
        <span className="mx_TelematInboxes_icon" style={{ background: networkColor(network) }} aria-hidden>
            {networkInitial(network)}
        </span>
    );
}
