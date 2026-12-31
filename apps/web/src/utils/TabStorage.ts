/*
Copyright 2026 Vsevolod Hulchuk.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

/**
 * Telemat: several accounts, and the same account in several tabs at once, all at one address. The encryption state
 * can't be shared by two running clients, so each account, and each extra tab of an account, has storage of its own:
 * its localStorage keys under `ns:<id>:`, its databases under names ending in `:<id>`. The first account keeps the
 * usual names, so nothing changes for a single tab of a single account.
 *
 * An extra tab of an account is a device of its own, signed in by a running tab (see TabHandover.ts) and signed out
 * when the tab is closed. An account's own storage stays, so switching back to it is quick: it starts from its cache.
 *
 * Imported first, before anything reads the storage: it puts the tab's own view in place of `window.localStorage`.
 */

/** The tab's storage, in sessionStorage: it stays the tab's across reloads. "" is the first tab's. */
const TAB_KEY = "telemat_tab";
const PREFIX = "ns:";
/** The extra tabs' devices, so the ones of closed tabs get signed out and their storage deleted. */
const TABS_KEY = PREFIX + "-tabs";
const NOTIFIED_PREFIX = PREFIX + "-notified:";
/** The accounts' own storages: "" for the first account's. */
const ACCOUNTS_KEY = PREFIX + "-accounts";
/** The account last looked at: a new tab opens with it. */
const CURRENT_KEY = PREFIX + "-current";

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
    /** The account it's a device of. */
    userId?: string;
}

/** An account's own storage. */
interface AccountEntry {
    /** Unset while it's being signed in to. */
    userId?: string;
    displayName?: string;
    added: number;
}

/** A Matrix account of this browser, other than the one of the tab. */
export interface TelematAccount {
    userId: string;
    displayName: string;
}

// The service worker, which reads the tabs' databases (StorageAccess), has no window: there's no tab to set up then.
const realStorage: Storage = globalThis.window?.localStorage;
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

/** The account a new extra tab is to be signed in to by a running tab, if it's one; it has no session yet. */
export function needsHandover(): string | undefined {
    if (tab === "" || window.localStorage.getItem("mx_user_id")) return undefined;
    const entry = read()[tab];
    return entry ? (entry.userId ?? "") : undefined;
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
        tabs[tab] = { ...tabs[tab], seen: Date.now(), hsUrl, accessToken };
    });
}

/** Notes the account of this tab, so the other tabs can switch to it, and so new tabs open with it. */
export function rememberAccount(userId: string, displayName: string): void {
    realStorage.setItem(CURRENT_KEY, userId);
    const accounts = readAccounts();
    const home = read()[tab] ? undefined : tab;
    if (home !== undefined) {
        const entry = accounts[home];
        if (entry?.userId === userId && entry.displayName === displayName) return;
        accounts[home] = { added: entry?.added ?? Date.now(), userId, displayName };
    } else {
        // An extra tab of the account: its name, for the account's own storage.
        for (const entry of Object.values(accounts)) if (entry.userId === userId) entry.displayName = displayName;
    }
    writeAccounts(accounts);
}

/** Forgets the account of this tab when it's signed out; the account to go on with, if another is signed in. */
export function forgetAccount(): string | undefined {
    const accounts = readAccounts();
    const userId = window.localStorage.getItem("mx_user_id");
    for (const [id, entry] of Object.entries(accounts)) if (entry.userId === userId) delete accounts[id];
    writeAccounts(accounts);
    if (realStorage.getItem(CURRENT_KEY) === userId) realStorage.removeItem(CURRENT_KEY);
    return Object.values(accounts).find((entry) => entry.userId)?.userId;
}

/** The other accounts signed in in this browser. */
export function otherAccounts(): TelematAccount[] {
    const userId = window.localStorage.getItem("mx_user_id");
    const seen = new Set<string>([userId ?? ""]);
    const others: TelematAccount[] = [];
    for (const entry of Object.values(readAccounts())) {
        if (!entry.userId || seen.has(entry.userId)) continue;
        seen.add(entry.userId);
        others.push({ userId: entry.userId, displayName: entry.displayName || entry.userId });
    }
    return others;
}

/** Shows another account in this tab: its own storage when no other tab runs it, else a new device of it. */
export function switchToAccount(userId: string): void {
    realStorage.setItem(CURRENT_KEY, userId);
    moveTo(pickNamespace(userId));
}

/** Opens the sign-in to one more account in this tab, in a storage of its own. */
export function addAccount(): void {
    const id = newNamespace();
    const accounts = readAccounts();
    accounts[id] = { added: Date.now() };
    writeAccounts(accounts);
    moveTo(id, "#/login");
}

function moveTo(id: string, hash = ""): void {
    // An extra tab's device isn't needed any more: it's signed out like a closed tab's.
    if (read()[tab]) {
        update((tabs) => {
            tabs[tab] = { ...tabs[tab], closing: Date.now() - 20000 };
        });
    }
    window.sessionStorage.setItem(TAB_KEY, id);
    if (hash) window.location.hash = hash;
    window.location.reload();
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

function readAccounts(): Record<string, AccountEntry> {
    try {
        return JSON.parse(realStorage.getItem(ACCOUNTS_KEY) ?? "{}") ?? {};
    } catch {
        return {};
    }
}

function writeAccounts(accounts: Record<string, AccountEntry>): void {
    realStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

function forget(id: string): void {
    update((tabs) => {
        delete tabs[id];
    });
}

function isSessionKey(key: string): boolean {
    return SESSION_KEYS.includes(key) || SESSION_PREFIXES.some((p) => key.startsWith(p));
}

function prefixOf(id: string): string {
    return id ? `${PREFIX}${id}:` : "";
}

/** Whether no tab runs the storage: a running tab pings its lock (SessionLock.ts). */
function isFree(id: string): boolean {
    const ping = parseInt(realStorage.getItem(prefixOf(id) + LOCK_PING) ?? "0");
    return Date.now() - ping >= LOCK_EXPIRY_MS;
}

/** A new storage, with the first account's settings (theme, language...), not with its session. */
function newNamespace(): string {
    const id = window.crypto.randomUUID().slice(0, 8);
    for (let i = 0; i < realStorage.length; i++) {
        const key = realStorage.key(i)!;
        if (!key.startsWith(PREFIX) && !isSessionKey(key))
            realStorage.setItem(prefixOf(id) + key, realStorage.getItem(key)!);
    }
    return id;
}

/** The storage to show an account in: its own when it's free, else a new device of it, signed in by a running tab. */
function pickNamespace(userId: string | undefined): string {
    // The first account's own storage, as before there were several.
    const rootUser = realStorage.getItem("mx_user_id");
    if (rootUser) {
        const accounts = readAccounts();
        if (accounts[""]?.userId !== rootUser) {
            accounts[""] = { added: Date.now(), userId: rootUser, displayName: accounts[""]?.displayName };
            writeAccounts(accounts);
        }
    }
    userId ??= rootUser ?? Object.values(readAccounts()).find((entry) => entry.userId)?.userId;
    const home = Object.entries(readAccounts()).find(([, entry]) => userId && entry.userId === userId)?.[0];
    if (home === undefined && !isFree("")) {
        // E.g. the sign-in page is open in another tab: this one takes it over.
        return "";
    }
    if (home === undefined) return "";
    if (isFree(home) || !("BroadcastChannel" in window)) return home;
    const id = newNamespace();
    update((tabs) => {
        tabs[id] = { seen: Date.now(), userId };
    });
    return id;
}

/** Picks the tab's storage: its own on a reload; else the one of the account last looked at. */
function chooseNamespace(): string {
    const kept = window.sessionStorage.getItem(TAB_KEY);
    if (kept !== null && (kept === "" || read()[kept] || readAccounts()[kept])) return kept;
    const id = pickNamespace(realStorage.getItem(CURRENT_KEY) ?? undefined);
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
                    });
                    // Not in the constructor: it only takes the browser's own storages, and this is a view of one.
                    Object.defineProperty(translated, "storageArea", { value: storage });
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
            // A device from a login token signs out the usual way; one the server made (where the sign-in is MAS)
            // through the server's tab_logout.
            for (const path of ["/_matrix/client/v3/logout", "/_synapse/client/telemat/tab_logout"]) {
                void fetch(entry.hsUrl.replace(/\/$/, "") + path, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${entry.accessToken}` },
                    keepalive: true,
                }).catch(() => {});
            }
        }
        deleteNamespace(id);
        forget(id);
    }
    // Sign-ins to one more account that were left, and the storages of accounts signed out.
    const accounts = readAccounts();
    for (const [id, entry] of Object.entries(accounts)) {
        if (id && id !== tab && !entry.userId && now - entry.added > 15 * 60000 && isFree(id)) {
            delete accounts[id];
            writeAccounts(accounts);
        }
    }
    const known = new Set([...Object.keys(read()), ...Object.keys(accounts), tab]);
    const orphans = new Set<string>();
    for (let i = 0; i < realStorage.length; i++) {
        const match = /^ns:([0-9a-f]{8}):/.exec(realStorage.key(i)!);
        if (match && !known.has(match[1]) && isFree(match[1])) orphans.add(match[1]);
    }
    orphans.forEach(deleteNamespace);
    // Notifications already shown, after an hour.
    for (let i = realStorage.length - 1; i >= 0; i--) {
        const key = realStorage.key(i);
        if (key?.startsWith(NOTIFIED_PREFIX) && now - parseInt(realStorage.getItem(key) ?? "0") > 3600000) {
            realStorage.removeItem(key);
        }
    }
}

function deleteNamespace(id: string): void {
    const prefix = prefixOf(id);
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
}

/** An extra tab's device stays while the tab is there: a closed tab's is signed out by the next tab to look. */
function keepTabAlive(): void {
    // The storage of an account of its own: no device to sign out.
    const isDevice = !!read()[tab];
    const beat = (): void => {
        if (!isDevice) return;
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
    // A new tab opens with the account last looked at.
    const looked = (): void => {
        const userId = realStorage.getItem(prefixOf(tab) + "mx_user_id");
        if (userId && document.visibilityState === "visible") realStorage.setItem(CURRENT_KEY, userId);
    };
    window.addEventListener("focus", looked);
    document.addEventListener("visibilitychange", looked);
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
