/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useCallback, useEffect, useState } from "react";
import { copyPlainTextToClipboard } from "@element-hq/element-web-shared-utils";
import { Button } from "@vector-im/compound-web";
import {
    ChatIcon,
    LinkIcon,
    LockIcon,
    MobileIcon,
    VisibilityOnIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";

import Modal from "../../../Modal";
import BaseDialog from "../dialogs/BaseDialog";
import QRCode from "../elements/QRCode";
import Spinner from "../elements/Spinner";
import {
    cancelLogin,
    cookiesFromPaste,
    getFlows,
    getLogins,
    getOwnBridges,
    getServerInfo,
    type LoginFlow,
    type LoginStep,
    NETWORKS,
    ownBridge,
    type ServerInfo,
    startLogin,
    submitStep,
    text,
} from "../../../telemat/bridgeLogin";
import { connectFacts, connectFactsOnPhone, connectWays, scanHelp } from "../../../telemat/connectWays";
import { MessengerIcon } from "../../../telemat/MessengerIcon";
import { isPhone } from "../../../telemat/phone";

const ANDROID_APP = "https://github.com/telemat-app/telemat-android/releases/latest";

/** Where a messenger gets connected: with a bridge on the user's phone, already there or to come, or on the server. */
type Place = "phone" | "phone to come" | "server";

/** On the phone unless the server doesn't let it, or the user has an account of the messenger on the server already. */
async function findPlace(network: string): Promise<{ place: Place; onPhone?: Place }> {
    const { registered, possible } = await getOwnBridges();
    if (!possible.includes(network)) return { place: "server" };
    const onPhone = registered.includes(network) ? "phone" : "phone to come";
    const logins = await getLogins(network).catch(() => []);
    return { place: logins.length > 0 ? "server" : onPhone, onPhone };
}

/** Walks through a bridge's login: the way to sign in, then each step the bridge asks for, until it's connected. */
export function LoginFlowView({
    bridge: network,
    name,
    onDone,
}: {
    bridge: string;
    name: string;
    onDone: () => void;
}): JSX.Element {
    const [{ place, onPhone }, setPlace] = useState<{ place?: Place; onPhone?: Place }>({});
    const bridge = place === "phone" ? ownBridge(network) : network;
    const [flows, setFlows] = useState<LoginFlow[] | null>(null);
    const [step, setStep] = useState<LoginStep | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [showOther, setShowOther] = useState(false);

    useEffect(() => {
        findPlace(network).then(setPlace, () => setPlace({ place: "server" }));
    }, [network]);

    useEffect(() => {
        if (!place || place === "phone to come") return;
        let current = true;
        setFlows(null);
        setError(null);
        getFlows(bridge).then(
            (f) => current && setFlows(f),
            (e) => current && setError(e.message),
        );
        return () => {
            current = false;
        };
    }, [place, bridge]);

    const otherPlace = onPhone && (
        <Button
            kind="tertiary"
            size="md"
            disabled={busy}
            onClick={() => setPlace({ place: place === "server" ? onPhone : "server", onPhone })}
        >
            {place === "server"
                ? "Connect it on your phone instead"
                : "Connect it on the server instead, without a phone"}
        </Button>
    );

    const run = useCallback((next: Promise<LoginStep>) => {
        setBusy(true);
        setError(null);
        next.then(
            (s) => {
                setBusy(false);
                setStep(s);
            },
            (e) => {
                setBusy(false);
                setError(e.message);
            },
        );
    }, []);

    // A step shown on screen (a QR code, a code to type on the phone) waits on the bridge until the phone acts.
    useEffect(() => {
        if (step?.type === "display_and_wait") run(submitStep(bridge, step));
    }, [bridge, step, run]);

    const cancel = (): void => {
        if (step && step.type !== "complete") void cancelLogin(bridge, step).catch(() => {});
        onDone();
    };

    let body: JSX.Element;
    if (step?.type === "complete") {
        body = (
            <>
                <p>
                    <strong>{name} is connected.</strong> Your chats are coming in, the newest first. You can close this
                    meanwhile.
                </p>
                <Button kind="primary" size="md" onClick={onDone}>
                    Done
                </Button>
            </>
        );
    } else if (step) {
        body = (
            <StepView
                key={step.step_id}
                bridge={bridge}
                step={step}
                busy={busy}
                onSubmit={(fields) => run(submitStep(bridge, step, fields))}
            />
        );
    } else if (place === "phone to come") {
        body = (
            <>
                <ConnectFacts bridge={network} name={name} onPhone={true} />
                <p>
                    Get{" "}
                    <a href={ANDROID_APP} target="_blank" rel="noreferrer noopener">
                        Telemat for Android
                    </a>
                    , sign in, and connect {name} there, in Settings → Messengers. Your chats then show up here too.
                </p>
                {otherPlace}
            </>
        );
    } else if (!flows) {
        body = (
            <>
                {!error && <Spinner size={20} />}
                {otherPlace}
            </>
        );
    } else {
        const { main, other } = connectWays(network, flows, isPhone());
        body = (
            <>
                <ConnectFacts bridge={network} name={name} onPhone={place === "phone"} />
                <div className="mx_TelematAccount_flows">
                    {[...main, ...(showOther ? other : [])].map((way) => (
                        <button
                            key={way.id}
                            type="button"
                            className="mx_TelematAccount_flow"
                            disabled={busy}
                            onClick={() => run(startLogin(bridge, way.id))}
                        >
                            <strong>{way.title}</strong>
                            <span>{way.detail}</span>
                        </button>
                    ))}
                    {other.length > 0 && !showOther && (
                        <Button kind="tertiary" size="md" onClick={() => setShowOther(true)}>
                            Other ways
                        </Button>
                    )}
                    {otherPlace}
                </div>
            </>
        );
    }

    return (
        <div className="mx_TelematAccount_flow_panel">
            {body}
            {error && <div className="mx_TelematAccount_error">{error}</div>}
            {step?.type !== "complete" && (
                <Button kind="tertiary" size="md" onClick={cancel}>
                    Cancel
                </Button>
            )}
        </div>
    );
}

function StepView({
    bridge,
    step,
    busy,
    onSubmit,
}: {
    bridge: string;
    step: LoginStep;
    busy: boolean;
    onSubmit: (fields: Record<string, string>) => void;
}): JSX.Element {
    const [values, setValues] = useState<Record<string, string>>({});
    const [pasted, setPasted] = useState("");
    const instructions = text(step.instructions);

    if (step.type === "display_and_wait") {
        const display = step.display_and_wait;
        return (
            <div className="mx_TelematAccount_display">
                <p>{(display?.type === "qr" && scanHelp(bridge.replace("own-", ""))) || instructions}</p>
                {isPhone() && display?.data?.startsWith("sgnl://linkdevice") && (
                    <a href={display.data}>Open Signal on this phone to link it</a>
                )}
                {display?.type === "qr" && display.data && <QRCode data={display.data} width={220} />}
                {(display?.type === "code" || display?.type === "emoji") && (
                    <div className="mx_TelematAccount_code">{display.data}</div>
                )}
                {display?.type === "code" && display.data && <CopyCode code={display.data} />}
                <Spinner size={16} />
            </div>
        );
    }

    if (step.type === "cookies" && step.cookies) {
        const fields = step.cookies.fields;
        const cookies = cookiesFromPaste(pasted, fields);
        const missing = fields.filter((f) => f.required && !cookies[f.id]);
        return (
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    if (missing.length === 0) onSubmit(cookies);
                }}
            >
                <p>
                    Sign in at{" "}
                    <a href={step.cookies.url} target="_blank" rel="noreferrer noopener">
                        {new URL(step.cookies.url).host}
                    </a>
                    , then copy a request to it from the browser's developer tools (Network, right click, Copy as cURL)
                    and paste it here. The Android app does this for you.
                </p>
                <textarea
                    className="mx_TelematAccount_paste"
                    value={pasted}
                    onChange={(e) => setPasted(e.target.value)}
                    placeholder="curl 'https://…' -H 'cookie: …'"
                    rows={5}
                />
                {pasted && missing.length > 0 && (
                    <div className="mx_TelematAccount_error">
                        Missing: {missing.map((f) => f.sources[0]?.name ?? f.id).join(", ")}
                    </div>
                )}
                <Button kind="primary" size="md" disabled={busy || missing.length > 0} type="submit">
                    Continue
                </Button>
            </form>
        );
    }

    const fields = step.user_input?.fields ?? [];
    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                onSubmit(values);
            }}
        >
            {instructions && <p>{instructions}</p>}
            {isPhone() && step.step_id.includes("telegram.login.code") && (
                // The chat Telegram sends its codes in.
                <a href="tg://openmessage?user_id=777000">Open Telegram to copy the code</a>
            )}
            {fields.map((field) => (
                <label key={field.id} className="mx_TelematAccount_field">
                    <span>{text(field.name)}</span>
                    {field.type === "select" && field.options ? (
                        <select
                            value={values[field.id] ?? field.default_value ?? ""}
                            onChange={(e) => setValues({ ...values, [field.id]: e.target.value })}
                        >
                            <option value="" disabled>
                                Choose…
                            </option>
                            {field.options.map((o) => {
                                const value = typeof o === "string" ? o : o.value;
                                const label = typeof o === "string" ? o : text(o.label) || o.value;
                                return (
                                    <option key={value} value={value}>
                                        {label}
                                    </option>
                                );
                            })}
                        </select>
                    ) : (
                        <input
                            type={inputType(field.type)}
                            value={values[field.id] ?? field.default_value ?? ""}
                            placeholder={text(field.placeholder)}
                            required={!field.optional}
                            autoComplete={field.type === "password" ? "current-password" : undefined}
                            onChange={(e) => setValues({ ...values, [field.id]: e.target.value })}
                        />
                    )}
                    {field.description && <small>{text(field.description)}</small>}
                </label>
            ))}
            <Button kind="primary" size="md" disabled={busy} type="submit">
                {busy ? "…" : "Continue"}
            </Button>
        </form>
    );
}

function CopyCode({ code }: { code: string }): JSX.Element {
    const [isCopied, setIsCopied] = useState(false);
    return (
        <Button kind="secondary" size="md" onClick={() => void copyPlainTextToClipboard(code).then(setIsCopied)}>
            {isCopied ? "Copied" : "Copy the code"}
        </Button>
    );
}

function inputType(type: string): string {
    switch (type) {
        case "password":
            return "password";
        case "email":
            return "email";
        case "phone_number":
            return "tel";
        default:
            return "text";
    }
}

/**
 * What connecting a messenger means for the user's chats, said before they do it: where they're kept, who could read
 * them, and how to undo it. The same words are in Telemat for Android, and in full in the privacy policy.
 */
function ConnectFacts({ bridge, name, onPhone }: { bridge: string; name: string; onPhone: boolean }): JSX.Element {
    const [server, setServer] = useState<ServerInfo>({});
    useEffect(() => {
        getServerInfo().then(setServer, () => {});
    }, []);
    const facts = onPhone ? connectFactsOnPhone(name, server.owner) : connectFacts(bridge, name, server.owner);
    const icons = onPhone
        ? [<MobileIcon key="0" />, <LockIcon key="1" />, <LinkIcon key="2" />]
        : [<ChatIcon key="0" />, <VisibilityOnIcon key="1" />, <LinkIcon key="2" />];
    return (
        <ul className="mx_TelematConnectFacts">
            {facts.map(({ title, detail }, i) => (
                <li key={title}>
                    {icons[i]}
                    <span>
                        <strong>{title}</strong>
                        <span>{detail}</span>
                        {i === facts.length - 1 && server.privacy && (
                            <a href={server.privacy} target="_blank" rel="noreferrer noopener">
                                More about your data
                            </a>
                        )}
                    </span>
                </li>
            ))}
        </ul>
    );
}

/** The messengers to connect, each a button, for someone who has none yet. */
export function ConnectMessengers(): JSX.Element {
    return (
        <div className="mx_TelematConnect">
            {NETWORKS.map(({ bridge, name }) => (
                <button
                    key={bridge}
                    type="button"
                    onClick={() => Modal.createDialog(TelematConnectDialog, { bridge, name })}
                >
                    <MessengerIcon network={name} />
                    {name}
                </button>
            ))}
        </div>
    );
}

/** Connects one messenger, over whatever is open. */
export function TelematConnectDialog({
    bridge,
    name,
    onFinished,
}: {
    bridge: string;
    name: string;
    onFinished: () => void;
}): JSX.Element {
    return (
        <BaseDialog className="mx_TelematConnectDialog" title={`Connect ${name}`} onFinished={onFinished}>
            <div className="mx_Dialog_content">
                <LoginFlowView bridge={bridge} name={name} onDone={onFinished} />
            </div>
        </BaseDialog>
    );
}
