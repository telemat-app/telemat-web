/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { TypedEventEmitter } from "matrix-js-sdk/src/matrix";

import { type BridgeLogin, getBridges, getLogins } from "./bridgeLogin";

export const CONNECTIONS_UPDATE_EVENT = "telemat.connections_update";

const CHECK_MS = 2 * 60 * 1000;
/** Bridges reconnect by themselves: only trouble that lasts is worth a word. */
const LASTING_MS = 10 * 60 * 1000;

export interface Disconnected {
    bridge: string;
    /** The messenger, with the account where there are several of it. */
    name: string;
    /** It was signed out, and the user has to sign in again; else it can't be reached, and the bridge keeps trying. */
    isSignedOut: boolean;
}

/** Whether the messengers' accounts are connected, looked at while the app is open and in sight. */
class Connections extends TypedEventEmitter<
    typeof CONNECTIONS_UPDATE_EVENT,
    { [CONNECTIONS_UPDATE_EVENT]: () => void }
> {
    public disconnected: Disconnected[] = [];
    private troubleSince = new Map<string, number>();
    private watchers = 0;
    private timer?: ReturnType<typeof setInterval>;

    /** Keeps looking until the returned function is called. */
    public watch(): () => void {
        if (this.watchers++ === 0) {
            this.timer = setInterval(this.checkIfVisible, CHECK_MS);
            document.addEventListener("visibilitychange", this.checkIfVisible);
            this.checkIfVisible();
        }
        return () => {
            if (--this.watchers > 0) return;
            clearInterval(this.timer);
            document.removeEventListener("visibilitychange", this.checkIfVisible);
        };
    }

    private checkIfVisible = (): void => {
        if (document.visibilityState === "visible") void this.check();
    };

    public async check(): Promise<void> {
        const found = await Promise.all(
            (await getBridges()).map(async ({ bridge, name }) => {
                // A bridge that can't be asked says nothing about its accounts.
                const logins = await getLogins(bridge).catch((): BridgeLogin[] => []);
                return logins.flatMap((login) => {
                    const state = this.stateOf(`${bridge} ${login.id}`, login.state?.state_event);
                    if (!state) return [];
                    const account = logins.length > 1 ? ` (${login.name || login.id})` : "";
                    return [{ bridge, name: name + account, isSignedOut: state === "signed out" }];
                });
            }),
        );
        this.disconnected = found.flat();
        this.emit(CONNECTIONS_UPDATE_EVENT);
    }

    private stateOf(key: string, state: string | undefined): "signed out" | "trouble" | undefined {
        if (state === "BAD_CREDENTIALS" || state === "LOGGED_OUT") return "signed out";
        if (state !== "TRANSIENT_DISCONNECT" && state !== "UNKNOWN_ERROR") {
            this.troubleSince.delete(key);
            return undefined;
        }
        const since = this.troubleSince.get(key) ?? Date.now();
        this.troubleSince.set(key, since);
        return Date.now() - since >= LASTING_MS ? "trouble" : undefined;
    }
}

export const connections = new Connections();
