/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { createContext, type JSX, type ReactNode, useContext } from "react";

/** What {@link ListHeader} renders: Virtuoso needs the component itself to stay the same. */
export const ListHeaderContext = createContext<ReactNode>(null);

/** Marks the header's element, for its height. */
export const LIST_HEADER_ATTRIBUTE = "data-list-header";

/** Telemat: content above the first row of a virtualized list, which scrolls away with it. */
export function ListHeader(): JSX.Element {
    const header = useContext(ListHeaderContext);
    return (
        // The list takes the focus for its rows: not from what's in the header.
        <div {...{ [LIST_HEADER_ATTRIBUTE]: "" }} style={{ display: "flow-root" }} onFocus={(e) => e.stopPropagation()}>
            {header}
        </div>
    );
}
