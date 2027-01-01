/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect } from "react";
import { CloseIcon, DownloadIcon, ShareIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { SDKContextClass } from "../../../contexts/SDKContextClass";
import { useEventEmitterState } from "../../../hooks/useEventEmitter";
import Modal from "../../../Modal";
import { UPDATE_EVENT } from "../../../stores/AsyncStore";
import { usePhoneBack } from "../../../telemat/phoneBack";
import { canShareFiles, selectedFiles, SELECTED_FILES_UPDATE_EVENT } from "../../../telemat/selectedFiles";
import TelematFilesDialog from "../dialogs/TelematFilesDialog";

/** While files are being chosen: how many, and what to do with them. */
export function TelematSelectedFilesBar(): JSX.Element | null {
    const [active, count] = useEventEmitterState(selectedFiles, SELECTED_FILES_UPDATE_EVENT, () => [
        !!selectedFiles.roomId,
        selectedFiles.count,
    ]);
    usePhoneBack(active, () => selectedFiles.end());

    useEffect(() => {
        if (!active) return;
        const onKeyDown = (ev: KeyboardEvent): void => {
            if (ev.key !== "Escape" || Modal.hasDialogs()) return;
            ev.stopPropagation();
            selectedFiles.end();
        };
        const { roomViewStore } = SDKContextClass.instance;
        const onRoom = (): void => {
            if (roomViewStore.getRoomId() !== selectedFiles.roomId) selectedFiles.end();
        };
        document.addEventListener("keydown", onKeyDown, true);
        roomViewStore.on(UPDATE_EVENT, onRoom);
        return () => {
            document.removeEventListener("keydown", onKeyDown, true);
            roomViewStore.off(UPDATE_EVENT, onRoom);
        };
    }, [active]);

    if (!active) return null;
    const open = (target: "share" | "download"): void => {
        Modal.createDialog(TelematFilesDialog, { events: selectedFiles.inOrder(), target });
    };
    return (
        <div className="mx_TelematSelectedFilesBar" role="toolbar" aria-label="Chosen files">
            <button type="button" aria-label="Cancel" onClick={() => selectedFiles.end()}>
                <CloseIcon width="20px" height="20px" />
            </button>
            <span className="mx_TelematSelectedFilesBar_count" aria-live="polite">
                {count === 0 ? "Tap the files to choose" : `${count} selected`}
            </span>
            <button type="button" disabled={count === 0} onClick={() => open("download")}>
                <DownloadIcon width="20px" height="20px" />
                Download
            </button>
            {canShareFiles() && (
                <button type="button" disabled={count === 0} onClick={() => open("share")}>
                    <ShareIcon width="20px" height="20px" />
                    Share
                </button>
            )}
        </div>
    );
}
