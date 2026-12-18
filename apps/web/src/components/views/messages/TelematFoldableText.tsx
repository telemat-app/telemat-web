/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { ChevronDownIcon, ChevronUpIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

/**
 * A text folded to two lines, like a transcription repeating its voice message: when there's more, a small "more"
 * under it unfolds it, and "less" folds it again. [actions] go on the same line, e.g. "Edit and send".
 */
export function TelematFoldableText({ text, actions }: { text: string; actions?: ReactNode }): JSX.Element {
    const ref = useRef<HTMLDivElement>(null);
    const [expanded, setExpanded] = useState(false);
    const [overflows, setOverflows] = useState(false);

    useLayoutEffect(() => {
        const el = ref.current;
        if (!el || expanded) return;
        const measure = (): void => setOverflows(el.scrollHeight > el.clientHeight + 1);
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, [text, expanded]);

    return (
        <div className="mx_TelematFoldable">
            <div
                ref={ref}
                className={"mx_TelematTranscript" + (expanded ? " mx_TelematTranscript_expanded" : "")}
                onClick={() => overflows && setExpanded(!expanded)}
            >
                {text}
            </div>
            {(overflows || actions) && (
                <div className="mx_TelematFoldable_actions">
                    {overflows && (
                        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                            {expanded ? "less" : "more"}
                            {expanded ? (
                                <ChevronUpIcon width="14px" height="14px" />
                            ) : (
                                <ChevronDownIcon width="14px" height="14px" />
                            )}
                        </button>
                    )}
                    {actions}
                </div>
            )}
        </div>
    );
}
