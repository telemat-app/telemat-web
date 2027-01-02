/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useCallback, useEffect, useState } from "react";
import { Button } from "@vector-im/compound-web";

import SettingsTab from "../SettingsTab";
import { SettingsSubsectionText } from "../../shared/SettingsSubsection";
import { SettingsSection } from "../../shared/SettingsSection";
import QRCode from "../../../elements/QRCode";
import Spinner from "../../../elements/Spinner";
import {
    type BridgeLogin,
    cancelLogin,
    cookiesFromPaste,
    getFlows,
    getLogins,
    type LoginFlow,
    type LoginStep,
    logout,
    NETWORKS,
    startLogin,
    submitStep,
    text,
} from "../../../../../telemat/bridgeLogin";

/**
 * Telemat's Messengers: the messengers connected to the user's Matrix account through the bridges, connected and
 * disconnected here instead of in a chat with each bridge's bot.
 */
export default function AccountsUserSettingsTab(): JSX.Element {
    return (
        <SettingsTab>
            <SettingsSection>
                <SettingsSubsectionText>
                    Your chats on other messengers, here with the others. Each messenger&apos;s own app keeps working.
                </SettingsSubsectionText>
                {NETWORKS.map((network) => (
                    <NetworkRow key={network.bridge} bridge={network.bridge} name={network.name} />
                ))}
            </SettingsSection>
        </SettingsTab>
    );
}

function NetworkRow({ bridge, name }: { bridge: string; name: string }): JSX.Element {
    const [logins, setLogins] = useState<BridgeLogin[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [connecting, setConnecting] = useState(false);

    const refresh = useCallback(() => {
        getLogins(bridge)
            .then((l) => {
                setLogins(l);
                setError(null);
            })
            .catch((e) => setError(e.message));
    }, [bridge]);
    useEffect(refresh, [refresh]);

    return (
        <div className="mx_TelematAccount">
            <div className="mx_TelematAccount_header">
                <span className="mx_TelematAccount_name">{name}</span>
                {!connecting && (
                    <Button kind="secondary" size="md" onClick={() => setConnecting(true)}>
                        {logins?.length ? "Connect another" : "Connect"}
                    </Button>
                )}
            </div>
            {error && <div className="mx_TelematAccount_error">{error}</div>}
            {logins === null && !error && <Spinner size={16} />}
            {logins?.map((login) => (
                <div key={login.id} className="mx_TelematAccount_login">
                    <span>
                        {login.name || login.id}
                        <span className="mx_TelematAccount_state"> · {stateText(login)}</span>
                    </span>
                    <Button
                        kind="tertiary"
                        size="md"
                        destructive
                        onClick={() => {
                            if (!confirm(`Disconnect ${login.name || login.id} from Telemat? Its chats stay.`)) return;
                            logout(bridge, login.id).then(refresh, (e) => setError(e.message));
                        }}
                    >
                        Disconnect
                    </Button>
                </div>
            ))}
            {connecting && (
                <LoginFlowView
                    bridge={bridge}
                    name={name}
                    onDone={() => {
                        setConnecting(false);
                        refresh();
                    }}
                />
            )}
        </div>
    );
}

function stateText(login: BridgeLogin): string {
    switch (login.state?.state_event) {
        case "CONNECTED":
            return "connected";
        case "CONNECTING":
        case "BACKFILLING":
            return "connecting";
        case "BAD_CREDENTIALS":
            return "signed out, connect again";
        case "TRANSIENT_DISCONNECT":
        case "UNKNOWN_ERROR":
            return "having trouble";
        case undefined:
            return "connected";
        default:
            return (login.state?.state_event ?? "").toLowerCase().replace(/_/g, " ");
    }
}

/** Walks through a bridge's login: the way to sign in, then each step the bridge asks for, until it's connected. */
export function LoginFlowView({
    bridge,
    name,
    onDone,
}: {
    bridge: string;
    name: string;
    onDone: () => void;
}): JSX.Element {
    const [flows, setFlows] = useState<LoginFlow[] | null>(null);
    const [step, setStep] = useState<LoginStep | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        getFlows(bridge).then(setFlows, (e) => setError(e.message));
    }, [bridge]);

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
                <p>{name} is connected. Your chats are coming in.</p>
                <Button kind="primary" size="md" onClick={onDone}>
                    Done
                </Button>
            </>
        );
    } else if (step) {
        body = (
            <StepView
                key={step.step_id}
                step={step}
                busy={busy}
                onSubmit={(fields) => run(submitStep(bridge, step, fields))}
            />
        );
    } else if (!flows) {
        body = <Spinner size={20} />;
    } else {
        body = (
            <div className="mx_TelematAccount_flows">
                <p>How do you want to sign in to {name}?</p>
                {flows.map((flow) => (
                    <button
                        key={flow.id}
                        className="mx_TelematAccount_flow"
                        disabled={busy}
                        onClick={() => run(startLogin(bridge, flow.id))}
                    >
                        <strong>{text(flow.name)}</strong>
                        <span>{text(flow.description)}</span>
                    </button>
                ))}
            </div>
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
    step,
    busy,
    onSubmit,
}: {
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
                {instructions && <p>{instructions}</p>}
                {display?.type === "qr" && display.data && <QRCode data={display.data} width={220} />}
                {(display?.type === "code" || display?.type === "emoji") && (
                    <div className="mx_TelematAccount_code">{display.data}</div>
                )}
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
