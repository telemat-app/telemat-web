/*
Copyright 2026 Vsevolod Hulchuk.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

/**
 * Telemat: several Matrix accounts on the web. A browser keeps one account per site (its keys, its sync), so each
 * account gets its own address: telemat.app, 2.telemat.app, 3.telemat.app... and they all run at once, each in its
 * own tab. Which account is at which address is kept in a cookie of telemat.app, shared by all of them; it holds only
 * the user IDs and names, never a token.
 */

const DOMAIN = "telemat.app";
const HOSTS = [DOMAIN, ...[2, 3, 4, 5, 6].map((n) => `${n}.${DOMAIN}`)];
const COOKIE = "telemat_accounts";

export interface TelematAccount {
    userId: string;
    displayName: string;
    /** Where the account runs, e.g. https://2.telemat.app/ */
    url: string;
}

type Registry = Record<string, { userId: string; displayName: string }>;

/** Whether this address is one of the accounts' addresses: elsewhere (a local build, telemat.sevahul.com) there's one. */
export function hasMultipleAccounts(): boolean {
    return HOSTS.includes(window.location.hostname);
}

function read(): Registry {
    const cookie = document.cookie.split("; ").find((c) => c.startsWith(COOKIE + "="));
    if (!cookie) return {};
    try {
        return JSON.parse(decodeURIComponent(cookie.slice(COOKIE.length + 1))) ?? {};
    } catch {
        return {};
    }
}

function write(registry: Registry): void {
    const value = encodeURIComponent(JSON.stringify(registry));
    document.cookie = `${COOKIE}=${value}; Domain=${DOMAIN}; Path=/; Max-Age=31536000; Secure; SameSite=Lax`;
}

/** Notes the account running at this address, so the other addresses can switch to it. */
export function rememberAccount(userId: string, displayName: string): void {
    if (!hasMultipleAccounts()) return;
    const registry = read();
    const host = window.location.hostname;
    if (registry[host]?.userId === userId && registry[host]?.displayName === displayName) return;
    // An account lives at one address: signed in again elsewhere, it moves there.
    for (const [h, account] of Object.entries(registry)) if (account.userId === userId) delete registry[h];
    registry[host] = { userId, displayName };
    write(registry);
}

/** Forgets the account of this address, when it signs out. */
export function forgetAccount(): void {
    if (!hasMultipleAccounts()) return;
    const registry = read();
    delete registry[window.location.hostname];
    write(registry);
}

/** The accounts at the other addresses. */
export function otherAccounts(): TelematAccount[] {
    if (!hasMultipleAccounts()) return [];
    return Object.entries(read())
        .filter(([host]) => host !== window.location.hostname && HOSTS.includes(host))
        .map(([host, account]) => ({ ...account, url: `https://${host}/` }));
}

/** Where to sign in to one more account: the first free address, or none when all are taken. */
export function addAccountUrl(): string | undefined {
    if (!hasMultipleAccounts()) return undefined;
    const registry = read();
    const host = HOSTS.find((h) => h !== window.location.hostname && !registry[h]);
    return host ? `https://${host}/#/login` : undefined;
}

/** Opens an account in its own tab, or brings up the tab it's already open in. */
export function openAccount(url: string): void {
    window.open(url, "telemat:" + new URL(url).hostname);
}
