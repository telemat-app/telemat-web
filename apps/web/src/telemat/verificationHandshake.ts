/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { ClientEvent, type MatrixClient, type ReceivedToDeviceMessage } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import ToastStore from "../stores/ToastStore";
import { allChatsLoaded } from "./quickStart";

/**
 * Lets the user's devices know whether a request to verify one of them is really displayed on another, Telemat for
 * Android and the web alike. With other apps nothing is ever answered, and a verification goes on as without it.
 *
 * Shared with Android (DefaultVerificationHandshake):
 * `{"action": "check" | "shown" | "missing", "transaction_id": ..., "device_id": ..., "device_name": ...}`, with the
 * device which sends it.
 */
const HANDSHAKE_TYPE = "org.interferolog.verification";

type Action = "check" | "shown" | "missing";

// When the other devices are asked, after the request was sent. More than once, for an app which is restarted in between.
const CHECK_TIMES_MS = [0, 15, 35, 75, 150, 300].map((s) => s * 1000);
// How long an open app has to display a request, before it says that it doesn't have it.
const DISPLAY_DELAY_MS = 5000;
// After how long without an answer the user is told.
const NO_ANSWER_DELAY_MS = 20_000;

/** What is known about a request sent to the user's other devices. */
export interface HandshakeStatus {
    /** The names of the devices which display it. */
    shownOn: string[];
    /** Whether no device has displayed it for a while. */
    noAnswer: boolean;
}

interface Watch {
    onShown: (deviceName: string) => void;
    onMissing: (deviceName: string) => void;
}

/** Calls back once the page is visible; returns how to give up. */
function whenVisible(callback: () => void): () => void {
    if (!document.hidden) {
        callback();
        return () => {};
    }
    const onChange = (): void => {
        if (document.hidden) return;
        document.removeEventListener("visibilitychange", onChange);
        callback();
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
}

class VerificationHandshake {
    private client?: MatrixClient;
    /** The requests which are, or were, displayed here. */
    private readonly shown = new Set<string>();
    /** The answer being prepared for each device: only the last request of a device counts. */
    private readonly checks = new Map<string, () => void>();
    /** The requests sent from here, waiting for an answer. */
    private readonly watched = new Map<string, Watch>();

    /** Starts answering the checks of the other devices, for the client's life. */
    public start(client: MatrixClient): void {
        this.client?.off(ClientEvent.ReceivedToDeviceMessage, this.onToDevice);
        this.client = client;
        client.on(ClientEvent.ReceivedToDeviceMessage, this.onToDevice);
    }

    /** The incoming request is displayed: said once the page is really in front of the user. */
    public onShown(transactionId: string): void {
        whenVisible(() => {
            if (this.shown.has(transactionId)) return;
            this.shown.add(transactionId);
            logger.info(`Verification request ${transactionId} is displayed`);
            void this.send("shown", transactionId);
        });
    }

    /**
     * Follows a request sent from here: the other devices are asked whether they display it.
     *
     * @param deviceId - the device it was sent to, all of the user's when undefined.
     * @param onMissing - an open device doesn't have it, so a new one is needed.
     * @returns how to stop.
     */
    public watch(
        transactionId: string,
        deviceId: string | undefined,
        onStatus: (status: HandshakeStatus) => void,
        onMissing: () => void,
    ): () => void {
        const shownOn = new Set<string>();
        const timers = CHECK_TIMES_MS.map((ms) =>
            window.setTimeout(() => void this.send("check", transactionId, deviceId), ms),
        );
        let stopped = false;
        // The answers come with the syncs, so none can be expected before the first one is complete.
        void allChatsLoaded().then(() => {
            if (stopped) return;
            timers.push(window.setTimeout(() => onStatus({ shownOn: [], noAnswer: true }), NO_ANSWER_DELAY_MS));
        });
        const stopTimers = (): void => {
            stopped = true;
            timers.forEach((timer) => clearTimeout(timer));
        };
        this.watched.set(transactionId, {
            onShown: (deviceName) => {
                stopTimers();
                shownOn.add(deviceName);
                onStatus({ shownOn: [...shownOn], noAnswer: false });
            },
            onMissing: (deviceName) => {
                if (shownOn.size > 0) return;
                logger.warn(`Verification request ${transactionId} is missing on ${deviceName}`);
                onMissing();
            },
        });
        return () => {
            stopTimers();
            this.watched.delete(transactionId);
        };
    }

    private onToDevice = ({ message, encryptionInfo }: ReceivedToDeviceMessage): void => {
        // Only what the user's own devices sent encrypted.
        if (message.type !== HANDSHAKE_TYPE || !encryptionInfo || encryptionInfo.sender !== this.client?.getUserId())
            return;
        const {
            action,
            transaction_id: transactionId,
            device_id: deviceId,
            device_name: deviceName,
        } = message.content as Record<string, unknown>;
        if (typeof transactionId !== "string" || typeof deviceId !== "string") return;
        if (deviceId === this.client.getDeviceId()) return;
        const name = typeof deviceName === "string" && deviceName ? deviceName : deviceId;
        if (action === "check") this.onCheck(transactionId, deviceId);
        else if (action === "shown") this.watched.get(transactionId)?.onShown(name);
        else if (action === "missing") this.watched.get(transactionId)?.onMissing(name);
    };

    private onCheck(transactionId: string, deviceId: string): void {
        this.checks.get(deviceId)?.();
        this.checks.delete(deviceId);
        if (this.shown.has(transactionId)) {
            void this.send("shown", transactionId, deviceId);
            return;
        }
        // Not missing yet when the page is hidden: it's displayed once the user is back.
        let timer: number | undefined;
        const stopWaiting = whenVisible(() => {
            timer = window.setTimeout(() => {
                this.checks.delete(deviceId);
                const isShown = this.shown.has(transactionId);
                // Behind another toast: said once it's displayed, a new request would only wait there too.
                if (!isShown && ToastStore.sharedInstance().hasToast(`verifreq_${transactionId}`)) return;
                if (!isShown)
                    logger.warn(`Verification request ${transactionId} isn't displayed, asking for a new one`);
                void this.send(isShown ? "shown" : "missing", transactionId, deviceId);
            }, DISPLAY_DELAY_MS);
        });
        this.checks.set(deviceId, () => {
            stopWaiting();
            clearTimeout(timer);
        });
    }

    private async send(action: Action, transactionId: string, toDeviceId?: string): Promise<void> {
        const client = this.client;
        const crypto = client?.getCrypto();
        if (!client || !crypto) return;
        try {
            const userId = client.getSafeUserId();
            const ownDeviceId = client.getDeviceId()!;
            const known = (await crypto.getUserDeviceInfo([userId])).get(userId);
            const devices = [...(known?.keys() ?? [])]
                .filter((deviceId) => deviceId !== ownDeviceId && (!toDeviceId || deviceId === toDeviceId))
                .map((deviceId) => ({ userId, deviceId }));
            if (devices.length === 0) return;
            const content: Record<string, string> = {
                action,
                transaction_id: transactionId,
                device_id: ownDeviceId,
            };
            if (action !== "check") content.device_name = known?.get(ownDeviceId)?.displayName ?? ownDeviceId;
            const batch = await crypto.encryptToDeviceMessages(HANDSHAKE_TYPE, devices, content);
            await client.queueToDevice(batch);
        } catch (e) {
            logger.warn(`Couldn't send a verification ${action}`, e);
        }
    }
}

export const verificationHandshake = new VerificationHandshake();
