/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import { useEventEmitterState } from "../../../hooks/useEventEmitter";
import { assistant, TRANSLATIONS_UPDATE_EVENT } from "../../../telemat/assistant";

/** A message's translation, under it, once asked for in its menu. */
export function TelematTranslation({ mxEvent }: { mxEvent: MatrixEvent }): JSX.Element | null {
    const translation = useEventEmitterState(assistant, TRANSLATIONS_UPDATE_EVENT, () =>
        assistant.translationOf(mxEvent),
    );
    if (!translation) return null;
    const { state, text } = translation;
    return (
        <div className="mx_TelematTranslation" aria-live="polite">
            <div className="mx_TelematTranslation_text" dir="auto">
                {state === "loading" ? "Translating…" : state === "error" ? "The translation didn't work." : text}
            </div>
            <div className="mx_TelematFoldable_actions">
                {state === "error" && (
                    <button type="button" onClick={() => void assistant.translate(mxEvent)}>
                        Try again
                    </button>
                )}
                {state !== "loading" && (
                    <button type="button" onClick={() => assistant.hideTranslation(mxEvent)}>
                        Hide translation
                    </button>
                )}
            </div>
        </div>
    );
}
