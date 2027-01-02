/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useCallback, useEffect, useRef, useState } from "react";
import { InlineSpinner } from "@vector-im/compound-web";
import { ClientEvent, type MatrixEvent } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { MatrixClientPeg } from "../../../MatrixClientPeg";
import Modal from "../../../Modal";
import { snackbar } from "../../../telemat/snackbar";
import {
    canShowCode,
    createCode,
    enterCode,
    formatCode,
    normalizeCode,
    CODE_LENGTH,
    VERIFY_CODE_TYPE,
    VerifyCodeError,
    withdrawCode,
} from "../../../telemat/verifyCode";
import { selectText } from "../../../utils/strings";
import DialogButtons from "../elements/DialogButtons";
import Field from "../elements/Field";
import BaseDialog from "./BaseDialog";

interface Props {
    onFinished: (verified?: boolean) => void;
}

/**
 * Verifies with a code, which works even if no request gets to the other device: a verified device shows one, any other
 * asks for it.
 *
 * @returns whether this device was verified.
 */
export async function verifyWithCode(): Promise<boolean> {
    const isVerified = await canShowCode(MatrixClientPeg.safeGet());
    const dialog = isVerified ? TelematShowCodeDialog : TelematEnterCodeDialog;
    const [verified] = await Modal.createDialog(dialog, {}, undefined, false, true).finished;
    return verified === true;
}

/** The code to type on a new device. Closed, it doesn't work any more. */
export function TelematShowCodeDialog({ onFinished }: Props): JSX.Element {
    const client = MatrixClientPeg.safeGet();
    const [shown, setShown] = useState<{ code: string; expiresAt: number }>();
    const [failed, setFailed] = useState(false);
    const [state, setState] = useState<"waiting" | "used" | "expired">("waiting");
    const [copied, setCopied] = useState(false);
    const isActive = useRef(false);
    const codeRef = useRef<HTMLDivElement>(null);

    const create = useCallback((): void => {
        setShown(undefined);
        setFailed(false);
        setCopied(false);
        setState("waiting");
        createCode(client).then(
            (created) => {
                isActive.current = true;
                setShown(created);
            },
            (e) => {
                logger.error("Couldn't create a verification code", e);
                setFailed(true);
            },
        );
    }, [client]);

    useEffect(() => {
        create();
        return () => {
            if (isActive.current) void withdrawCode(client).catch((e) => logger.warn("Couldn't withdraw the code", e));
        };
    }, [client, create]);

    useEffect(() => {
        if (!shown) return;
        const onAccountData = (event: MatrixEvent): void => {
            // The other device takes it away once it's verified.
            if (event.getType() !== VERIFY_CODE_TYPE || event.getContent().ciphertext || !isActive.current) return;
            isActive.current = false;
            setState("used");
        };
        client.on(ClientEvent.AccountData, onAccountData);
        const timer = setTimeout(() => setState("expired"), shown.expiresAt - Date.now());
        return () => {
            client.off(ClientEvent.AccountData, onAccountData);
            clearTimeout(timer);
        };
    }, [client, shown]);

    const copy = async (): Promise<void> => {
        if (!shown) return;
        try {
            await navigator.clipboard.writeText(formatCode(shown.code));
            setCopied(true);
        } catch {
            if (!codeRef.current) return;
            selectText(codeRef.current);
            setCopied(document.execCommand("copy"));
        }
    };

    let body: JSX.Element;
    if (state === "used") {
        body = (
            <>
                <p>The other device is verified.</p>
                <DialogButtons primaryButton="Done" hasCancel={false} onPrimaryButtonClick={() => onFinished()} />
            </>
        );
    } else if (failed || state === "expired") {
        body = (
            <>
                <p>
                    {failed
                        ? "Couldn't make a code. Check your connection and try again."
                        : "This code has expired. Get a new one if you still need it."}
                </p>
                <DialogButtons
                    primaryButton={failed ? "Try again" : "New code"}
                    onPrimaryButtonClick={create}
                    onCancel={() => onFinished()}
                />
            </>
        );
    } else {
        body = (
            <>
                <ol>
                    <li>Open Telemat on the device you want to verify.</li>
                    <li>Where it asks to unlock your encrypted chats, choose “Enter a code”.</li>
                    <li>Type or paste this code:</li>
                </ol>
                <div ref={codeRef} className="mx_TelematVerifyCode_code" aria-live="polite">
                    {shown ? formatCode(shown.code) : <InlineSpinner />}
                </div>
                <p className="mx_TelematVerifyCode_note">
                    It works once, for 10 minutes, while this is open. Whoever has it can read your messages: only enter
                    it on your own device, never send it to anyone.
                </p>
                <DialogButtons
                    primaryButton={copied ? "Copied" : "Copy"}
                    primaryDisabled={!shown}
                    onPrimaryButtonClick={() => void copy()}
                    cancelButton="Close"
                    onCancel={() => onFinished()}
                />
            </>
        );
    }
    return (
        <BaseDialog className="mx_TelematVerifyCode" onFinished={() => onFinished()} title="Verify another device">
            <div className="mx_Dialog_content">{body}</div>
        </BaseDialog>
    );
}

/** Asks for the code a verified device shows, to verify this one. */
export function TelematEnterCodeDialog({ onFinished }: Props): JSX.Element {
    const client = MatrixClientPeg.safeGet();
    const [text, setText] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string>();
    const isComplete = normalizeCode(text).length === CODE_LENGTH;

    const submit = async (): Promise<void> => {
        if (!isComplete || busy) return;
        setBusy(true);
        setError(undefined);
        try {
            await enterCode(client, text);
            snackbar.show({ text: "This device is verified" });
            onFinished(true);
        } catch (e) {
            logger.error("Couldn't verify with a code", e);
            setError(
                e instanceof VerifyCodeError
                    ? e.message
                    : `It didn't work: ${e instanceof Error ? e.message : e}. Check your connection and try again.`,
            );
            setBusy(false);
        }
    };

    return (
        <BaseDialog className="mx_TelematVerifyCode" onFinished={() => onFinished()} title="Enter a code">
            <div className="mx_Dialog_content">
                <p>On a device where you already read your messages, open Telemat and then:</p>
                <ul>
                    <li>in the Android app: Settings → Verify another device</li>
                    <li>in a browser: Settings → Devices → Verify another device</li>
                </ul>
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        void submit();
                    }}
                >
                    <Field
                        type="text"
                        label="Code from the other device"
                        placeholder="XXXX-XXXX-XXXX-XXXX"
                        value={text}
                        autoFocus
                        autoComplete="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                        disabled={busy}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                            setError(undefined);
                            setText(formatCode(normalizeCode(e.target.value).slice(0, CODE_LENGTH)));
                        }}
                    />
                </form>
                {error && (
                    <p className="mx_TelematVerifyCode_error" role="alert">
                        {error}
                    </p>
                )}
            </div>
            <DialogButtons
                primaryButton={busy ? "Verifying…" : "Verify this device"}
                primaryDisabled={!isComplete || busy}
                onPrimaryButtonClick={() => void submit()}
                onCancel={() => onFinished()}
            />
        </BaseDialog>
    );
}
