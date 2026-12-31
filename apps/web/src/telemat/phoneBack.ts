/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { useEffect, useRef } from "react";

import Modal, { ModalManagerEvent } from "../Modal";
import RightPanelStore from "../stores/right-panel/RightPanelStore";
import { UPDATE_EVENT } from "../stores/AsyncStore";
import { isPhone } from "./phone";

/** The browser's "close what's open" request, i.e. the back button or gesture on Android; not in Safari. */
interface CloseWatcher extends EventTarget {
    destroy(): void;
}

// What the back button closes, the topmost last.
const handlers: (() => void)[] = [];
let watcher: CloseWatcher | undefined;

function update(): void {
    const Watcher = (window as { CloseWatcher?: new () => CloseWatcher }).CloseWatcher;
    if (handlers.length > 0 && Watcher && isPhone()) {
        if (watcher) return;
        watcher = new Watcher();
        watcher.addEventListener("close", () => {
            watcher = undefined;
            handlers.at(-1)?.();
            update();
        });
    } else {
        watcher?.destroy();
        watcher = undefined;
    }
}

/** Has the phone's back button call onBack, rather than leave the screen, until the returned function is called. */
export function onPhoneBack(onBack: () => void): () => void {
    // A function of its own, as the same onBack may be there twice.
    const handler = (): void => onBack();
    handlers.push(handler);
    update();
    return () => {
        const index = handlers.indexOf(handler);
        if (index < 0) return;
        handlers.splice(index, 1);
        update();
    };
}

/** Has the phone's back button call onBack while active. */
export function usePhoneBack(active: boolean, onBack: () => void): void {
    const latest = useRef(onBack);
    useEffect(() => {
        latest.current = onBack;
    });
    useEffect(() => (active ? onPhoneBack(() => latest.current()) : undefined), [active]);
}

// The menus and sheets of Compound, which are put right into the body and close with Escape.
const MENU = '[data-state="open"]:is([role="menu"], [role="dialog"])';

function watchMenus(): () => void {
    let remove: (() => void) | undefined;
    const observer = new MutationObserver(() => {
        const open = [...document.body.children].some(
            (child) => child.id !== "matrixchat" && (child.matches(MENU) || child.querySelector(MENU)),
        );
        if (open && !remove) {
            remove = onPhoneBack(() =>
                document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
            );
        } else if (!open) {
            remove?.();
            remove = undefined;
        }
    });
    observer.observe(document.body, { childList: true });
    return () => {
        observer.disconnect();
        remove?.();
    };
}

/** Has the phone's back button close dialogs, menus and the panel over the chat, as in an app; returns the undo. */
export function closeWithPhoneBack(): () => void {
    const dialogs: (() => void)[] = [];
    const onOpened = (): void => {
        dialogs.push(onPhoneBack(() => Modal.closeCurrentModal("backgroundClick")));
    };
    const onClosed = (): void => {
        dialogs.pop()?.();
        // Closing some dialogs closes those above them too.
        if (!Modal.hasDialogs()) dialogs.splice(0).forEach((remove) => remove());
    };

    const panel = RightPanelStore.instance;
    let removePanel: (() => void) | undefined;
    const onPanel = (): void => {
        if (panel.isOpen && !removePanel) {
            removePanel = onPhoneBack(() => {
                if (panel.previousCard.phase) panel.popCard();
                else panel.hide(null);
            });
        } else if (!panel.isOpen) {
            removePanel?.();
            removePanel = undefined;
        }
    };

    Modal.on(ModalManagerEvent.Opened, onOpened);
    Modal.on(ModalManagerEvent.Closed, onClosed);
    panel.on(UPDATE_EVENT, onPanel);
    onPanel();
    const removeMenus = watchMenus();
    return () => {
        removeMenus();
        Modal.off(ModalManagerEvent.Opened, onOpened);
        Modal.off(ModalManagerEvent.Closed, onClosed);
        panel.off(UPDATE_EVENT, onPanel);
        dialogs.splice(0).forEach((remove) => remove());
        removePanel?.();
    };
}
