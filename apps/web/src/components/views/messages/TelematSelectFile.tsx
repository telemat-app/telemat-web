/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type MouseEvent } from "react";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";
import { CheckIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { useEventEmitterState } from "../../../hooks/useEventEmitter";
import { MatrixClientPeg } from "../../../MatrixClientPeg";
import {
    fileNameOf,
    isSelectableFile,
    selectedFiles,
    SELECTED_FILES_UPDATE_EVENT,
} from "../../../telemat/selectedFiles";

// Where Shift+click starts from.
let lastClicked: string | undefined;

/** The files between the one clicked before and this one, as they are on the screen. */
function filesUpTo(button: HTMLElement): MatrixEvent[] {
    const shown = [...document.querySelectorAll<HTMLElement>(".mx_TelematSelectFile")];
    const from = shown.findIndex((element) => element.dataset.fileEventId === lastClicked);
    const to = shown.indexOf(button);
    if (from < 0) return [];
    const room = MatrixClientPeg.get()?.getRoom(selectedFiles.roomId);
    return shown
        .slice(Math.min(from, to), Math.max(from, to) + 1)
        .flatMap((element) => room?.findEventById(element.dataset.fileEventId!) ?? []);
}

/** Over a photo or a file while files are being chosen: a tap anywhere on it chooses it instead of opening it. */
export function TelematSelectFile({ mxEvent }: { mxEvent: MatrixEvent }): JSX.Element | null {
    const [active, selected] = useEventEmitterState(selectedFiles, SELECTED_FILES_UPDATE_EVENT, () => [
        selectedFiles.roomId === mxEvent.getRoomId(),
        selectedFiles.has(mxEvent),
    ]);
    if (!active || !isSelectableFile(mxEvent)) return null;

    const onClick = (ev: MouseEvent<HTMLButtonElement>): void => {
        ev.preventDefault();
        ev.stopPropagation();
        const between = ev.shiftKey ? filesUpTo(ev.currentTarget) : [];
        if (between.length > 0) selectedFiles.add(between);
        else selectedFiles.toggle(mxEvent);
        lastClicked = mxEvent.getId();
    };

    return (
        <button
            type="button"
            role="checkbox"
            aria-checked={selected}
            aria-label={fileNameOf(mxEvent)}
            className="mx_TelematSelectFile"
            data-file-event-id={mxEvent.getId()}
            onClick={onClick}
        >
            <span className="mx_TelematSelectFile_tick">{selected && <CheckIcon width="18px" height="18px" />}</span>
        </button>
    );
}
