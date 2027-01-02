/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { MatrixClientPeg } from "../MatrixClientPeg";
import { authedFetch } from "./authedFetch";

/**
 * The bridges' login API (bridgev2 provisioning v3), reached through the homeserver's bridge_login module
 * (telemat-server), for connecting accounts without a chat with each bridge's bot.
 */

/** The messengers Telemat bridges, by the name the homeserver knows each bridge by. */
export const NETWORKS: { bridge: string; name: string }[] = [
    { bridge: "telegram", name: "Telegram" },
    { bridge: "whatsapp", name: "WhatsApp" },
    { bridge: "instagram", name: "Instagram" },
    { bridge: "messenger", name: "FB Messenger" },
    { bridge: "signal", name: "Signal" },
];

/** How the homeserver knows the user's own bridge to a messenger, on a device of theirs (own_bridges.py). */
export const ownBridge = (network: string): string => `own-${network}`;
export const isOwnBridge = (bridge: string): boolean => bridge.startsWith("own-");

/** The messengers the user has connected on a device of theirs, and those the server lets them. */
export async function getOwnBridges(): Promise<{ registered: string[]; possible: string[] }> {
    const client = MatrixClientPeg.safeGet();
    const url = new URL(`${client.getHomeserverUrl().replace(/\/$/, "")}/_synapse/client/telemat/own_bridges`);
    const response = await authedFetch(client, url, {}).catch(() => undefined);
    const result = response?.ok ? await response.json().catch(() => ({})) : {};
    return {
        registered: (result.bridges ?? []).map((bridge: { network: string }) => bridge.network),
        possible: result.networks ?? [],
    };
}

/** The server's bridges, and the user's own. */
export async function getBridges(): Promise<{ bridge: string; name: string }[]> {
    const { registered } = await getOwnBridges();
    return NETWORKS.flatMap((network) => [
        network,
        ...(registered.includes(network.bridge) ? [{ ...network, bridge: ownBridge(network.bridge) }] : []),
    ]);
}

/** A text of the API: a plain string, or a localisable message with its text. */
export type Text = string | { text?: string; message?: string } | undefined;

export function text(value: Text): string {
    if (typeof value === "string") return value;
    return value?.text ?? value?.message ?? "";
}

export interface LoginFlow {
    id: string;
    name: Text;
    description: Text;
}

export interface BridgeLogin {
    id: string;
    name: string;
    /** The account's personal space, which holds its chats. */
    space_room?: string;
    profile?: { username?: string; phone?: string; name?: string; avatar?: string };
    state?: { state_event?: string; error?: string; message?: string };
}

export interface InputField {
    type: string;
    id: string;
    name: Text;
    description?: Text;
    default_value?: string;
    placeholder?: Text;
    optional?: boolean;
    /** The choices of a select field: each with its value and label, or a bare string. */
    options?: ({ value: string; label: Text } | string)[];
}

export interface CookieField {
    id: string;
    required: boolean;
    sources: { type: string; name: string; cookie_domain?: string }[];
}

export interface LoginStep {
    login_id: string;
    type: "user_input" | "cookies" | "display_and_wait" | "complete" | string;
    step_id: string;
    instructions?: Text;
    user_input?: { fields: InputField[] };
    cookies?: { url: string; fields: CookieField[] };
    display_and_wait?: {
        type: "qr" | "emoji" | "code" | "nothing";
        data?: string;
        image_url?: string;
    };
    complete?: { user_login_id: string };
}

async function call<T>(bridge: string, path: string, body?: object): Promise<T> {
    const client = MatrixClientPeg.safeGet();
    const url = new URL(`${client.getHomeserverUrl().replace(/\/$/, "")}/_synapse/client/telemat/bridge`);
    url.searchParams.set("bridge", bridge);
    url.searchParams.set("path", path);
    const response = await authedFetch(client, url, {
        method: body ? "POST" : "GET",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `The bridge answered ${response.status}`);
    return result as T;
}

/** Who runs the server the bridges are on, and could read what goes through them, as the server says it. */
export interface ServerInfo {
    owner?: string;
    /** The address of the privacy policy. */
    privacy?: string;
}

export async function getServerInfo(): Promise<ServerInfo> {
    const client = MatrixClientPeg.safeGet();
    const url = new URL(`${client.getHomeserverUrl().replace(/\/$/, "")}/_synapse/client/telemat/bridges`);
    const response = await authedFetch(client, url, {});
    const { server } = await response.json();
    // It becomes a link: only to a page.
    return { owner: server?.owner, privacy: /^https:/.test(server?.privacy) ? server.privacy : undefined };
}

export async function getLogins(bridge: string): Promise<BridgeLogin[]> {
    const whoami = await call<{ logins?: BridgeLogin[] }>(bridge, "/v3/whoami");
    return whoami.logins ?? [];
}

export async function getFlows(bridge: string): Promise<LoginFlow[]> {
    const result = await call<{ flows?: LoginFlow[] }>(bridge, "/v3/login/flows");
    return result.flows ?? [];
}

export function startLogin(bridge: string, flowId: string): Promise<LoginStep> {
    return call(bridge, `/v3/login/start/${encodeURIComponent(flowId)}`, {});
}

/** Answers a step: the fields of a form or the cookies, or nothing to wait for a step shown on screen. */
export function submitStep(bridge: string, step: LoginStep, fields: Record<string, string> = {}): Promise<LoginStep> {
    const path = `/v3/login/step/${encodeURIComponent(step.login_id)}/${encodeURIComponent(step.step_id)}/${step.type}`;
    return call(bridge, path, fields);
}

export function cancelLogin(bridge: string, step: LoginStep): Promise<unknown> {
    return call(bridge, `/v3/login/cancel/${encodeURIComponent(step.login_id)}`, {});
}

export function logout(bridge: string, loginId: string): Promise<unknown> {
    return call(bridge, `/v3/logout/${encodeURIComponent(loginId)}`, {});
}

/**
 * The cookies a step asks for, from what the user pasted: a cURL command or a request's headers copied from the
 * browser's devtools, a Cookie header, or a JSON object of cookies.
 */
export function cookiesFromPaste(pasted: string, fields: CookieField[]): Record<string, string> {
    const jar: Record<string, string> = {};
    const trimmed = pasted.trim();
    if (trimmed.startsWith("{")) {
        try {
            Object.assign(jar, JSON.parse(trimmed));
        } catch {
            // Not JSON after all: read it as headers.
        }
    }
    const header = /(?:^|['"\s-])(?:-b\s+|cookie:\s*)['"]?([^'"\n]+)/gi;
    for (const match of trimmed.matchAll(header)) {
        for (const pair of match[1].split(";")) {
            const eq = pair.indexOf("=");
            if (eq > 0) jar[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
        }
    }
    const result: Record<string, string> = {};
    for (const field of fields) {
        const source = field.sources.find((s) => s.type === "cookie" && jar[s.name] !== undefined);
        if (source) result[field.id] = jar[source.name];
    }
    return result;
}

/** Starts a chat on a messenger with someone, by phone number or username: the room of the chat. */
export async function createDm(bridge: string, identifier: string): Promise<string | undefined> {
    const result = await call<{ dm_room_mxid?: string }>(
        bridge,
        `/v3/create_dm/${encodeURIComponent(identifier.trim())}`,
        {},
    );
    return result.dm_room_mxid;
}

/** Someone on a messenger the user can chat with, as the bridge knows them. */
export interface Contact {
    id: string;
    name?: string;
    avatar_url?: string;
    identifiers?: string[];
    /** The chat with them, when there is one already. */
    dm_room_mxid?: string;
}

/** The user's contacts on a messenger, for those the bridge can list. */
export async function getContacts(bridge: string): Promise<Contact[]> {
    const result = await call<{ contacts?: Contact[] }>(bridge, "/v3/contacts");
    return result.contacts ?? [];
}

/** People on a messenger matching a name or username, for those the bridge can search. */
export async function searchUsers(bridge: string, query: string): Promise<Contact[]> {
    const result = await call<{ results?: Contact[] }>(bridge, "/v3/search_users", { query });
    return result.results ?? [];
}

/** What a messenger asks of a new group: whether it takes a name, and how many people it needs besides the user. */
export interface GroupType {
    type_description?: string;
    name?: { allowed: boolean; required?: boolean; max_length?: number };
    participants?: {
        allowed: boolean;
        required?: boolean;
        min_length?: number;
        max_length?: number;
    };
}

/** The kinds of group a messenger can create, by their type, e.g. {"group": ...}; none for a bridge that can't. */
export async function getGroupTypes(bridge: string): Promise<Record<string, GroupType>> {
    const result = await call<{ group_creation?: Record<string, GroupType> }>(bridge, "/v3/capabilities");
    return result.group_creation ?? {};
}

/**
 * Creates a group on a messenger with these people, by their IDs on it or their Matrix users of the bridge: the room
 * of the group, and the people the messenger couldn't add.
 */
export async function createGroup(
    bridge: string,
    type: string,
    participants: string[],
    name?: string,
): Promise<{ mxid: string; failed_participants?: Record<string, unknown> }> {
    return call(bridge, `/v3/create_group/${encodeURIComponent(type)}`, {
        participants,
        ...(name ? { name: { name } } : {}),
    });
}

/** How an account is told apart from another one on the same messenger: its @username, else its phone. */
export function loginHandle(login: BridgeLogin): string | undefined {
    if (login.profile?.username) return `@${login.profile.username}`;
    return login.profile?.phone || undefined;
}

/** The bridge of each messenger, by the protocol its rooms' m.bridge state names. */
const BRIDGE_BY_PROTOCOL: Record<string, string> = {
    telegram: "telegram",
    whatsapp: "whatsapp",
    instagramgo: "instagram",
    facebookgo: "messenger",
    signal: "signal",
};

/**
 * The bridge and messenger name of a bridged room, from its m.bridge state.
 *
 * @param bot - the bridge's own user, which tells the user's own bridge from the server's
 */
export function roomBridge(
    protocol: { id?: string; displayname?: string } | undefined,
    bot?: string,
): { bridge: string; name: string } | undefined {
    const bridge = protocol?.id ? BRIDGE_BY_PROTOCOL[protocol.id] : undefined;
    return bridge
        ? {
              bridge: bot?.startsWith("@own") ? ownBridge(bridge) : bridge,
              name: (protocol?.displayname ?? bridge).replace(/^Facebook /, ""),
          }
        : undefined;
}

/**
 * Asks the bridge for an older part of a chat's history, put before what's there: "more" when it brought some, "done"
 * when there's nothing older to bring (the whole chat is there), "unsupported" for a bridge that can't.
 */
export async function loadOlderHistory(bridge: string, roomId: string): Promise<"more" | "done" | "unsupported"> {
    const client = MatrixClientPeg.safeGet();
    const url = new URL(`${client.getHomeserverUrl().replace(/\/$/, "")}/_synapse/client/telemat/bridge`);
    url.searchParams.set("bridge", bridge);
    url.searchParams.set("path", `/v3/backfill/${roomId}`);
    const response = await authedFetch(client, url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
    });
    if (response.status === 204) return "done";
    if (response.ok) return "more";
    const result = await response.json().catch(() => ({}));
    if (result.errcode === "M_UNRECOGNIZED") return "unsupported";
    throw new Error(result.error || `The bridge answered ${response.status}`);
}
