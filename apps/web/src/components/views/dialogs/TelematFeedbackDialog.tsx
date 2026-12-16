/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useState } from "react";

import BaseDialog from "./BaseDialog";
import DialogButtons from "../elements/DialogButtons";
import Field from "../elements/Field";
import { type FeedbackKind, sendFeedback } from "../../../telemat/feedback";

interface Props {
    onFinished: () => void;
}

const KINDS: { kind: FeedbackKind; label: string; placeholder: string }[] = [
    { kind: "bug", label: "Report a bug", placeholder: "What happened, and what did you expect?" },
    { kind: "idea", label: "Suggest a feature", placeholder: "What would you like Telemat to do?" },
];

/** A bug report or an idea, sent to the people who run Telemat. */
export default function TelematFeedbackDialog({ onFinished }: Props): JSX.Element {
    const [kind, setKind] = useState<FeedbackKind>("bug");
    const [text, setText] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [sent, setSent] = useState(false);

    const send = (): void => {
        setBusy(true);
        setError(null);
        sendFeedback(kind, text.trim()).then(
            () => {
                setBusy(false);
                setSent(true);
            },
            (e) => {
                setBusy(false);
                setError(e.message);
            },
        );
    };

    if (sent) {
        return (
            <BaseDialog className="mx_TelematFeedbackDialog" onFinished={onFinished} title="Thank you!">
                <div className="mx_Dialog_content">
                    <p>It was sent to the people who run Telemat.</p>
                </div>
                <DialogButtons primaryButton="Done" onPrimaryButtonClick={onFinished} hasCancel={false} />
            </BaseDialog>
        );
    }

    const current = KINDS.find((k) => k.kind === kind)!;
    return (
        <BaseDialog className="mx_TelematFeedbackDialog" onFinished={onFinished} title="Feedback">
            <div className="mx_Dialog_content">
                <div className="mx_TelematHome_networks" role="radiogroup" aria-label="Kind of feedback">
                    {KINDS.map(({ kind: k, label }) => (
                        <button
                            type="button"
                            key={k}
                            role="radio"
                            aria-checked={k === kind}
                            className={
                                "mx_TelematHome_network" + (k === kind ? " mx_TelematHome_network_selected" : "")
                            }
                            onClick={() => setKind(k)}
                        >
                            {label}
                        </button>
                    ))}
                </div>
                <Field
                    element="textarea"
                    label={current.label}
                    placeholder={current.placeholder}
                    rows={6}
                    autoFocus
                    value={text}
                    disabled={busy}
                    onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value)}
                />
                {error && <p className="mx_TelematHome_error">{error}</p>}
            </div>
            <DialogButtons
                primaryButton={busy ? "Sending…" : "Send"}
                primaryDisabled={busy || !text.trim()}
                onPrimaryButtonClick={send}
                onCancel={onFinished}
            />
        </BaseDialog>
    );
}
