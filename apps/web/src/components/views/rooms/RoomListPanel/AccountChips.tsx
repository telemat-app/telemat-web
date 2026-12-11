/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useContext, useEffect, useState } from "react";

import { SDKContext } from "../../../../contexts/SDKContext.ts";
import { useEventEmitterState } from "../../../../hooks/useEventEmitter";
import { UPDATE_SELECTED_SPACE } from "../../../../stores/spaces";
import { BRIDGE_BY_NETWORK } from "../../../../telemat/accounts";
import { getLogins, loginHandle } from "../../../../telemat/bridgeLogin";

/**
 * The accounts of the selected messenger when it has several, e.g. two Instagram profiles, above the room list like
 * in Telemat for Android: all of them, or one, each with its number, the one on its chats' badges.
 */
export function AccountChips(): JSX.Element | null {
    const spaceStore = useContext(SDKContext).spaceStore;
    const activeSpace = useEventEmitterState(spaceStore, UPDATE_SELECTED_SPACE, () => spaceStore.activeSpace);
    const group = spaceStore.telematGroupOf(activeSpace);
    const network = group
        ? [...spaceStore.telematAccountGroups.entries()].find(([, spaces]) => spaces === group)?.[0]
        : undefined;
    const [handles, setHandles] = useState<Record<string, string>>({});

    useEffect(() => {
        const bridge = network && BRIDGE_BY_NETWORK[network];
        if (!bridge) return;
        getLogins(bridge).then(
            (logins) => {
                const result: Record<string, string> = {};
                for (const login of logins) {
                    const handle = loginHandle(login);
                    if (login.space_room && handle) result[login.space_room] = handle;
                }
                setHandles(result);
            },
            () => setHandles({}),
        );
    }, [network]);

    if (!group) return null;
    const leader = group[0];
    // The leader's space is "All" when it's the one picked from the space bar, and its own account from the row.
    const allSelected = activeSpace === leader && !spaceStore.telematShowsOwnAccount;
    return (
        <div className="mx_TelematAccountChips" role="tablist">
            <button
                role="tab"
                aria-selected={allSelected}
                className={"mx_TelematAccountChips_chip" + (allSelected ? " mx_TelematAccountChips_chip_selected" : "")}
                onClick={() => spaceStore.telematPickAccount(leader, false)}
            >
                All
            </button>
            {group.map((space, index) => {
                const selected = activeSpace === space && (space !== leader || spaceStore.telematShowsOwnAccount);
                return (
                    <button
                        key={space}
                        role="tab"
                        aria-selected={selected}
                        className={"mx_TelematAccountChips_chip" + (selected ? " mx_TelematAccountChips_chip_selected" : "")}
                        onClick={() => spaceStore.telematPickAccount(space, space === leader)}
                    >
                        <span className="mx_TelematAccountChips_number">{index + 1}</span>
                        {handles[space] ?? `Account ${index + 1}`}
                    </button>
                );
            })}
        </div>
    );
}
