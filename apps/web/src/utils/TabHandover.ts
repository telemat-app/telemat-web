/*
Copyright 2026 Vsevolod Hulchuk.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { logger } from "matrix-js-sdk/src/logger";
import { Method, type MatrixClient } from "matrix-js-sdk/src/matrix";

import type { CryptoApi } from "matrix-js-sdk/src/crypto-api";
import { tabNamespace } from "./TabStorage";

/**
 * Telemat: a running tab signs a new tab in, as a device of its own (see TabStorage.ts), with no password: it asks
 * the server for a one-time login token, or, where the sign-in is MAS (which has none), for the new device itself
 * (telemat-server's tab_login module). It hands it over with the account's secrets (cross-signing and backup keys),
 * so the new device is verified and reads the history right away. Tabs talk over a BroadcastChannel, which only
 * tabs of the same site can use.
 */

const CHANNEL = "telemat-tabs";

type SecretsBundle = Awaited<ReturnType<NonNullable<CryptoApi["exportSecretsBundle"]>>>;

/** What a running tab gives a new one. */
export interface Handover {
    hsUrl: string;
    isUrl?: string;
    userId: string;
    /** A one-time login token, for the new tab to sign in with... */
    loginToken?: string;
    /** ...or the new tab's device, signed in already. */
    device?: { deviceId: string; accessToken: string };
    secrets?: SecretsBundle;
}

/** The device telemat-server's tab_login module signs in. */
interface TabLogin {
    user_id: string;
    device_id: string;
    access_token: string;
}

type Message =
    | { type: "need-session"; from: string; userId?: string }
    | ({ type: "session"; to: string } & Handover)
    | { type: "logged-out"; userId: string }
    | { type: "need-room-keys"; from: string; userId: string }
    | { type: "room-keys"; to: string; keys: string };

let channel: BroadcastChannel | undefined;
function getChannel(): BroadcastChannel | undefined {
    if (!channel && "BroadcastChannel" in window) channel = new BroadcastChannel(CHANNEL);
    return channel;
}

/**
 * Answers the new tabs' requests with the account of this one, and signs out with the other tabs.
 *
 * @param getClient the running client, if any
 * @param logout signs this tab out, when the account was signed out in another
 */
export function serveTabs(getClient: () => MatrixClient | null, logout: () => void): void {
    const ch = getChannel();
    if (!ch) return;
    // Requests another tab already answers: a new tab needs one token, not one from every tab.
    const answered = new Set<string>();
    ch.addEventListener("message", (event: MessageEvent<Message>) => {
        const message = event.data;
        if (message?.type === "session") {
            answered.add(message.to);
        } else if (message?.type === "logged-out") {
            if (getClient()?.getUserId() === message.userId) logout();
        } else if (message?.type === "need-room-keys") {
            // The history's keys, for servers or accounts without key backup: a new device has none.
            if (answered.has("keys:" + message.from) || getClient()?.getUserId() !== message.userId) return;
            answered.add("keys:" + message.from);
            void getClient()
                ?.getCrypto()
                ?.exportRoomKeysAsJson()
                .then((keys) => ch.postMessage({ type: "room-keys", to: message.from, keys }))
                .catch((e) => logger.warn("Telemat: couldn't export the room keys for a new tab", e));
        } else if (message?.type === "room-keys") {
            answered.add("keys:" + message.to);
        } else if (message?.type === "need-session") {
            const client = getClient();
            if (!client || client.isGuest() || !client.getUserId()) return;
            // Several accounts run in the tabs: the new tab's is the one to answer for.
            if (message.userId && client.getUserId() !== message.userId) return;
            // The first tab answers at once, the others only if it doesn't.
            const delay = tabNamespace() ? 300 + Math.random() * 300 : 0;
            window.setTimeout(() => {
                if (answered.has(message.from)) return;
                answered.add(message.from);
                void handOver(client).then(
                    (handover) => ch.postMessage({ type: "session", to: message.from, ...handover }),
                    (e) => logger.warn("Telemat: couldn't sign in a new tab", e),
                );
            }, delay);
        }
    });
}

async function handOver(client: MatrixClient): Promise<Handover> {
    let loginToken: string | undefined;
    let device: Handover["device"];
    try {
        ({ login_token: loginToken } = await client.requestLoginToken());
    } catch (e) {
        // E.g. the server's sign-in is MAS: the device comes from the server's tab_login.
        const login = await client.http.authedRequest<TabLogin>(
            Method.Post,
            "/tab_login",
            undefined,
            {},
            {
                prefix: "/_synapse/client/telemat",
            },
        );
        device = { deviceId: login.device_id, accessToken: login.access_token };
    }
    let secrets: SecretsBundle | undefined;
    try {
        secrets = await client.getCrypto()?.exportSecretsBundle?.();
    } catch (e) {
        // E.g. this device has no cross-signing keys: the new one is then verified the usual way.
        logger.info("Telemat: no secrets to hand over to a new tab", e);
    }
    return {
        hsUrl: client.getHomeserverUrl(),
        isUrl: client.getIdentityServerUrl(),
        userId: client.getSafeUserId(),
        loginToken,
        device,
        secrets,
    };
}

/**
 * Asks the running tabs of an account to sign this new tab in; undefined if none could, e.g. when the server doesn't
 * allow it.
 *
 * @param userId the account, or "" for any
 */
export function requestSession(userId: string, timeoutMs = 8000): Promise<Handover | undefined> {
    const ch = getChannel();
    if (!ch) return Promise.resolve(undefined);
    const from = tabNamespace();
    return new Promise((resolve) => {
        const onMessage = (event: MessageEvent<Message>): void => {
            const message = event.data;
            if (message?.type !== "session" || message.to !== from) return;
            done(message);
        };
        const timer = window.setTimeout(() => done(undefined), timeoutMs);
        const done = (message: Handover | undefined): void => {
            window.clearTimeout(timer);
            ch.removeEventListener("message", onMessage);
            resolve(message && { ...message });
        };
        ch.addEventListener("message", onMessage);
        ch.postMessage({ type: "need-session", from, userId });
    });
}

/** Gets the history's keys from a running tab of the account into this new one, in the background. */
export function requestRoomKeys(client: MatrixClient, timeoutMs = 60000): void {
    const ch = getChannel();
    if (!ch) return;
    const from = tabNamespace();
    const onMessage = (event: MessageEvent<Message>): void => {
        const message = event.data;
        if (message?.type !== "room-keys" || message.to !== from) return;
        ch.removeEventListener("message", onMessage);
        client
            .getCrypto()
            ?.importRoomKeysAsJson(message.keys)
            .catch((e) => logger.warn("Telemat: couldn't import the room keys of the other tab", e));
    };
    ch.addEventListener("message", onMessage);
    window.setTimeout(() => ch.removeEventListener("message", onMessage), timeoutMs);
    ch.postMessage({ type: "need-room-keys", from, userId: client.getSafeUserId() });
}

/** Signs the account out in the other tabs too: each is a device of it. */
export function announceLogout(userId: string): void {
    getChannel()?.postMessage({ type: "logged-out", userId });
}
