/*
Copyright 2026 Vsevolod Hulchuk.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

/**
 * Telemat: the same account in several tabs at once. The encryption state can't be shared by two running clients, so
 * each extra tab is a device of its own (signed in by a running tab, see TabHandover.ts), with storage of its own:
 * its localStorage keys under `ns:<id>:`, its databases under names ending in `:<id>`. The first tab keeps the
 * usual names, so nothing changes for a single tab.
 *
 * Imported first, before anything reads the storage: it puts the tab's own view in place of `window.localStorage`.
 */

/** The tab's storage, in sessionStorage: it stays the tab's across reloads. "" is the first tab's. */
const TAB_KEY = "telemat_tab";
const PREFIX = "ns:";
/** The extra tabs' devices, so the ones of closed tabs get signed out and their storage deleted. */
const TABS_KEY = PREFIX + "-tabs";
const NOTIFIED_PREFIX = PREFIX + "-notified:";

/** Session keys of an account: not copied to a new tab, which signs in as its own device. */
const SESSION_KEYS = [
    "mx_access_token",
    "mx_refresh_token",
    "mx_hs_url",
    "mx_is_url",
    "mx_user_id",
    "mx_device_id",
    "mx_is_guest",
    "mx_has_access_token",
    "mx_has_refresh_token",
    "mx_has_pickle_key",
    "mx_soft_logout",
    "mx_crypto_initialised",
    "mx_fresh_login",
    "mx_sso_hs_url",
    "mx_sso_is_url",
    "mx_sso_idp_id",
];
const SESSION_PREFIXES = ["mx_oidc", "react_sdk_session_lock", "mxjssdk_", "telemat_"];
// SessionLock.ts: a running tab pings within this, so a newer ping means the first tab's account is in use.
const LOCK_PING = "react_sdk_session_lock_ping";
const LOCK_EXPIRY_MS = 15000;

/** A device of an extra tab, as last seen. */
interface TabEntry {
    seen: number;
    /** When the tab was hidden for good, or reloaded: it's gone if it doesn't come back soon. */
    closing?: number;
    hsUrl?: string;
    accessToken?: string;
}

const realStorage: Storage = window.localStorage;
let tab = "";

/** The tab's storage: "" for the first tab, else the id of its own. */
export function tabNamespace(): string {
    return tab;
}

/** The name of a database for this tab. */
export function tabDatabaseName(name: string): string {
    return tab ? `${name}:${tab}` : name;
}

/** The prefix of the crypto databases for this tab, or undefined for the usual one. */
export function tabCryptoPrefix(): string | undefined {
    return tab ? `matrix-js-sdk:${tab}` : undefined;
}

/** Whether this tab is a new extra one, with no account of its own yet: a running tab is to sign it in. */
export function needsHandover(): boolean {
    return tab !== "" && !window.localStorage.getItem("mx_user_id");
}

/** Gives up on a device of its own, e.g. when no tab could sign this one in: it becomes a first tab again. */
export function leaveTabNamespace(): void {
    forget(tab);
    window.sessionStorage.setItem(TAB_KEY, "");
}

/** Lets a tab copied with its storage (Duplicate tab) start again as a new device: the storage stays the original's. */
export function leaveTabNamespaceForNewDevice(): void {
    window.sessionStorage.removeItem(TAB_KEY);
}

/** Keeps the tab's storage across `sessionStorage.clear()`. */
export function keepTabAcross(clear: () => void): void {
    const kept = window.sessionStorage.getItem(TAB_KEY);
    clear();
    if (kept !== null) window.sessionStorage.setItem(TAB_KEY, kept);
}

/** Notes the device of this extra tab once signed in, so it can be signed out after the tab is closed. */
export function rememberTabDevice(hsUrl: string, accessToken: string): void {
    if (!tab) return;
    update((tabs) => {
        tabs[tab] = { seen: Date.now(), hsUrl, accessToken };
    });
}

/**
 * Whether this tab is the one to show the notification of an event: every tab's device gets the event, and one
 * notification is enough.
 */
export function claimNotification(eventId: string | undefined): boolean {
    if (!eventId) return true;
    const key = NOTIFIED_PREFIX + eventId;
    if (realStorage.getItem(key)) return false;
    realStorage.setItem(key, String(Date.now()));
    return true;
}

function read(): Record<string, TabEntry> {
    try {
        return JSON.parse(realStorage.getItem(TABS_KEY) ?? "{}") ?? {};
    } catch {
        return {};
    }
}

function update(change: (tabs: Record<string, TabEntry>) => void): void {
    const tabs = read();
    change(tabs);
    realStorage.setItem(TABS_KEY, JSON.stringify(tabs));
}

function forget(id: string): void {
    update((tabs) => {
        delete tabs[id];
    });
}

function isSessionKey(key: string): boolean {
    return SESSION_KEYS.includes(key) || SESSION_PREFIXES.some((p) => key.startsWith(p));
}

/** Picks the tab's storage: its own on a reload; the first tab's when it's free; else a new one, to be signed in. */
function chooseNamespace(): string {
    const kept = window.sessionStorage.getItem(TAB_KEY);
    if (kept !== null && (kept === "" || read()[kept])) return kept;
    const ping = parseInt(realStorage.getItem(LOCK_PING) ?? "0");
    const firstTabInUse = !!realStorage.getItem("mx_user_id") && Date.now() - ping < LOCK_EXPIRY_MS;
    const id = firstTabInUse && "BroadcastChannel" in window ? window.crypto.randomUUID().slice(0, 8) : "";
    if (id) {
        // The new tab starts with the first tab's settings (theme, language...), not with its session.
        for (let i = 0; i < realStorage.length; i++) {
            const key = realStorage.key(i)!;
            if (!key.startsWith(PREFIX) && !isSessionKey(key)) {
                realStorage.setItem(`${PREFIX}${id}:${key}`, realStorage.getItem(key)!);
            }
        }
        update((tabs) => {
            tabs[id] = { seen: Date.now() };
        });
    }
    window.sessionStorage.setItem(TAB_KEY, id);
    return id;
}

/** The tab's view of localStorage: its own keys, without the prefix; for the first tab, all but the extra tabs'. */
class TabLocalStorage implements Storage {
    [name: string]: any;

    public constructor(private readonly prefix: string) {}

    public own(key: string): string | undefined {
        if (this.prefix) return key.startsWith(this.prefix) ? key.slice(this.prefix.length) : undefined;
        return key.startsWith(PREFIX) ? undefined : key;
    }

    public keys(): string[] {
        const keys: string[] = [];
        for (let i = 0; i < realStorage.length; i++) {
            const key = this.own(realStorage.key(i)!);
            if (key !== undefined) keys.push(key);
        }
        return keys;
    }

    public get length(): number {
        return this.keys().length;
    }

    public key(index: number): string | null {
        return this.keys()[index] ?? null;
    }

    public getItem(key: string): string | null {
        return realStorage.getItem(this.prefix + key);
    }

    public setItem(key: string, value: string): void {
        realStorage.setItem(this.prefix + key, String(value));
    }

    public removeItem(key: string): void {
        realStorage.removeItem(this.prefix + key);
    }

    public clear(): void {
        for (const key of this.keys()) realStorage.removeItem(this.prefix + key);
    }
}

const STORAGE_METHODS = new Set(["length", "key", "getItem", "setItem", "removeItem", "clear"]);

/** `localStorage.foo` and `Object.keys(localStorage)` work on the tab's keys too, as on a real Storage. */
function asStorage(view: TabLocalStorage): Storage {
    return new Proxy(view, {
        get: (target, name) => {
            if (typeof name !== "string" || STORAGE_METHODS.has(name)) {
                const value = Reflect.get(target, name, target);
                return typeof value === "function" ? value.bind(target) : value;
            }
            return target.getItem(name) ?? undefined;
        },
        set: (target, name, value) => {
            if (typeof name === "string") target.setItem(name, value);
            return true;
        },
        deleteProperty: (target, name) => {
            if (typeof name === "string") target.removeItem(name);
            return true;
        },
        has: (target, name) => typeof name === "string" && target.getItem(name) !== null,
        ownKeys: (target) => target.keys(),
        getOwnPropertyDescriptor: (target, name) => {
            const value = typeof name === "string" ? target.getItem(name) : null;
            return value === null ? undefined : { value, enumerable: true, configurable: true, writable: true };
        },
    }) as unknown as Storage;
}

/** Storage events reach the listeners with the tab's keys, and only for the tab's own. */
function translateStorageEvents(view: TabLocalStorage, storage: Storage): void {
    const add = window.addEventListener.bind(window);
    const remove = window.removeEventListener.bind(window);
    const wrapped = new WeakMap<object, EventListener>();
    const wrap = (listener: EventListenerOrEventListenerObject): EventListener => {
        let w = wrapped.get(listener);
        if (!w) {
            w = (event: Event): void => {
                const e = event as StorageEvent;
                let translated: Event = e;
                if (e.storageArea === realStorage) {
                    // key null: the whole storage was cleared.
                    const key = e.key === null ? null : view.own(e.key);
                    if (key === undefined) return;
                    translated = new StorageEvent("storage", {
                        key,
                        oldValue: e.oldValue,
                        newValue: e.newValue,
                        url: e.url,
                        storageArea: storage,
                    });
                }
                if (typeof listener === "function") listener.call(window, translated);
                else listener.handleEvent(translated);
            };
            wrapped.set(listener, w);
        }
        return w;
    };
    window.addEventListener = function (type: string, listener: any, options?: any): void {
        add(type, type === "storage" && listener ? wrap(listener) : listener, options);
    } as typeof window.addEventListener;
    window.removeEventListener = function (type: string, listener: any, options?: any): void {
        remove(type, type === "storage" && listener ? (wrapped.get(listener) ?? listener) : listener, options);
    } as typeof window.removeEventListener;
}

/** Signs out the devices of the extra tabs that were closed, and deletes their storage. */
function collectClosedTabs(): void {
    const now = Date.now();
    const tabs = read();
    for (const [id, entry] of Object.entries(tabs)) {
        if (id === tab) continue;
        const closed = entry.closing ? now - entry.closing > 20000 : now - entry.seen > 15 * 60000;
        if (!closed) continue;
        if (entry.hsUrl && entry.accessToken) {
            void fetch(`${entry.hsUrl.replace(/\/$/, "")}/_matrix/client/v3/logout`, {
                method: "POST",
                headers: { Authorization: `Bearer ${entry.accessToken}` },
                keepalive: true,
            }).catch(() => {});
        }
        const prefix = `${PREFIX}${id}:`;
        const keys: string[] = [];
        for (let i = 0; i < realStorage.length; i++) {
            const key = realStorage.key(i)!;
            if (key.startsWith(prefix)) keys.push(key);
        }
        keys.forEach((key) => realStorage.removeItem(key));
        for (const name of [
            `matrix-react-sdk:${id}`,
            `matrix-js-sdk:riot-web-sync:${id}`,
            `matrix-js-sdk:${id}::matrix-sdk-crypto`,
            `matrix-js-sdk:${id}::matrix-sdk-crypto-meta`,
        ]) {
            window.indexedDB?.deleteDatabase(name);
        }
        forget(id);
    }
    // Notifications already shown, after an hour.
    for (let i = realStorage.length - 1; i >= 0; i--) {
        const key = realStorage.key(i);
        if (key?.startsWith(NOTIFIED_PREFIX) && now - parseInt(realStorage.getItem(key) ?? "0") > 3600000) {
            realStorage.removeItem(key);
        }
    }
}

/** An extra tab's device stays while the tab is there: a closed tab's is signed out by the next tab to look. */
function keepTabAlive(): void {
    const beat = (): void => {
        if (!tab) return;
        if (!read()[tab]) {
            // Taken for closed (e.g. the browser froze the tab for long): start again as a new device.
            window.sessionStorage.removeItem(TAB_KEY);
            window.location.reload();
            return;
        }
        update((tabs) => {
            tabs[tab] = { ...tabs[tab], seen: Date.now(), closing: undefined };
        });
    };
    beat();
    window.setInterval(() => {
        beat();
        collectClosedTabs();
    }, 30000);
    window.addEventListener("pagehide", () => {
        if (!tab || !read()[tab]) return;
        update((tabs) => {
            tabs[tab] = { ...tabs[tab], closing: Date.now() };
        });
    });
}

try {
    tab = chooseNamespace();
    const view = new TabLocalStorage(tab ? `${PREFIX}${tab}:` : "");
    const storage = asStorage(view);
    Object.defineProperty(window, "localStorage", { configurable: true, get: () => storage });
    translateStorageEvents(view, storage);
    collectClosedTabs();
    keepTabAlive();
} catch (e) {
    // Without sessionStorage or the like: one tab at a time, as before.
    console.warn("Telemat: tabs' own storage unavailable", e);
    tab = "";
}
