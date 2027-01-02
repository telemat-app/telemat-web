/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useContext, useEffect, useRef, useState } from "react";
import ChevronUpIcon from "@vector-im/compound-design-tokens/assets/web/icons/chevron-up";

import { SDKContext } from "../../../../contexts/SDKContext.ts";
import { UPDATE_SELECTED_SPACE } from "../../../../stores/spaces";

const SCROLLER = "[data-virtuoso-scroller]";

/** Scrolls the chat list to its top. */
export function scrollListToTop(panel: ParentNode | null = document.querySelector(".mx_RoomListPanel")): void {
    const list = panel?.querySelector(SCROLLER);
    if (!list) return;
    // From far down, only the last screen is animated.
    if (list.scrollTop > list.clientHeight) list.scrollTop = list.clientHeight;
    list.scrollTo({ top: 0, behavior: "smooth" });
}

/** Telemat's button over the chat list to go back to its top, once it's scrolled by more than a screen. */
export function ScrollToTop(): JSX.Element {
    const { spaceStore } = useContext(SDKContext);
    const anchor = useRef<HTMLDivElement>(null);
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        const panel = anchor.current?.parentElement;
        if (!panel) return;
        const update = (): void => {
            const list = panel.querySelector(SCROLLER);
            setVisible(!!list && list.scrollTop > list.clientHeight);
        };
        // Another tab's list may be a new one, which doesn't tell that it's at its top.
        let frame = 0;
        const onTab = (): void => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(update);
        };
        // Scrolling doesn't bubble.
        panel.addEventListener("scroll", update, { capture: true, passive: true });
        spaceStore.on(UPDATE_SELECTED_SPACE, onTab);
        return () => {
            cancelAnimationFrame(frame);
            panel.removeEventListener("scroll", update, { capture: true });
            spaceStore.off(UPDATE_SELECTED_SPACE, onTab);
        };
    }, [spaceStore]);

    return (
        <div className="mx_TelematScrollToTop" ref={anchor}>
            {visible && (
                <button
                    type="button"
                    aria-label="Scroll to the top"
                    title="Scroll to the top"
                    onClick={() => scrollListToTop(anchor.current?.parentElement)}
                >
                    <ChevronUpIcon />
                </button>
            )}
        </div>
    );
}
