/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, type Room, TypedEventEmitter } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { mediaFromMxc } from "../customisations/Media";
import { SDKContextClass } from "../contexts/SDKContextClass.ts";
import { accountGroups, BRIDGE_BY_NETWORK } from "./accounts";
import { getLogins, loginHandle } from "./bridgeLogin";
import { networkName } from "./origin";

export const ACCOUNT_PROFILES_UPDATE_EVENT = "telemat.account_profiles_update";
const KEY = "telemat_account_profiles";

interface Profile {
    handle?: string;
    avatar?: string;
}

/** One of several accounts the user has on a messenger. */
export interface Account extends Profile {
    /** Its number among them, from 1. */
    number: number;
}

type ProfilesEventHandlerMap = { [ACCOUNT_PROFILES_UPDATE_EVENT]: () => void };

/**
 * Who the user is on each of several accounts of a messenger, by the account's space: the @handle and the photo, which
 * tell the accounts' chats apart. The bridges know them; the last answer is kept for the next opening.
 */
class AccountProfiles extends TypedEventEmitter<typeof ACCOUNT_PROFILES_UPDATE_EVENT, ProfilesEventHandlerMap> {
    private profiles: Record<string, Profile> = {};
    /** Goes up with every change. */
    public version = 0;

    private client?: MatrixClient;
    /** The bridges asked already. */
    private asked = new Set<string>();

    public start(client: MatrixClient): void {
        this.client = client;
        this.asked = new Set();
        try {
            this.set(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
        } catch {
            this.set({});
        }
    }

    /** Asks the bridges of the messengers with several accounts, each once. */
    private async ask(): Promise<void> {
        const bridges = [...accountGroups(this.client).keys()]
            .map((network) => BRIDGE_BY_NETWORK[network])
            .filter((bridge) => bridge && !this.asked.has(bridge));
        for (const bridge of bridges) this.asked.add(bridge);
        for (const bridge of bridges) {
            try {
                const found: Record<string, Profile> = {};
                for (const login of await getLogins(bridge)) {
                    if (!login.space_room) continue;
                    found[login.space_room] = { handle: loginHandle(login), avatar: login.profile?.avatar };
                }
                this.set({ ...this.profiles, ...found });
                localStorage.setItem(KEY, JSON.stringify(this.profiles));
            } catch (e) {
                logger.warn(`Telemat: couldn't get the accounts on ${bridge}`, e);
            }
        }
    }

    private set(profiles: Record<string, Profile>): void {
        this.profiles = profiles;
        this.version++;
        this.emit(ACCOUNT_PROFILES_UPDATE_EVENT);
    }

    /** By the space of an account, and its number among those of its messenger. */
    public of(space: string, number: number): Account {
        if (this.asked.size === 0) void this.ask();
        return { ...this.profiles[space], number };
    }

    /** The account a chat is on, when its messenger has several. */
    public ofChat(roomId: string): Account | undefined {
        const spaces = SDKContextClass.instance.spaceStore.telematAccountSpaces(roomId);
        return spaces && this.of(spaces.space, spaces.number);
    }
}

export const accountProfiles = new AccountProfiles();

/** The address of an account's photo, for a small badge. */
export const accountPhoto = ({ avatar }: Account): string | undefined =>
    (avatar && mediaFromMxc(avatar).getSquareThumbnailHttp(48)) || undefined;

/** Where a bridged chat is: "WhatsApp", or "Instagram as @anna" with several accounts there; nothing for Matrix. */
export function chatPlace(room: Room): string | undefined {
    const network = networkName(room);
    const account = network && accountProfiles.ofChat(room.roomId);
    return account ? `${network} as ${accountLabel(account)}` : network;
}

/** What an account is called: its handle, or its number. */
export const accountLabel = ({ handle, number }: Account): string => handle ?? `Account ${number}`;
