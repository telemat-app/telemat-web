/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

declare const self: ServiceWorkerGlobalScope;

/**
 * Telemat: the app opens from a copy on the device, with no wait for the network, and offline too. Each opening looks
 * for a newer version in the background; its files are all fetched before the page changes to it, so the next opening
 * is as quick. A reload always asks the server first.
 */
const PAGES = "telemat-app-page";
const FILES = "telemat-app-files";
/** A copy not checked against the server for longer isn't used without asking it. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** How long a reload waits for the server when there's a copy. */
const RELOAD_TIMEOUT_MS = 5000;
const CHECKED_HEADER = "x-telemat-checked";
/** Hashed files outside of the versions' folders, e.g. fonts. */
const MAX_OTHER_FILES = 400;

const BUNDLE = /^bundles\/([^/]+)\//;
/** Files whose content never changes under the same address: the versions' folders, and names with a hash. */
const HASHED = /^(bundles\/[^/]+\/.+|.+\.[0-9a-f]{7,}\.(js|css|woff2?|ttf|svg|png|gif|wasm|json))$/;

let updating: Promise<void> | undefined;

/** The path within the app's folder, or undefined if it's elsewhere. */
function pathOf(url: URL): string | undefined {
    const scope = new URL(self.registration.scope);
    if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return undefined;
    return url.pathname.slice(scope.pathname.length);
}

function pageUrl(): string {
    return new URL("index.html", self.registration.scope).href;
}

function canKeep(response: Response): boolean {
    return response.ok && response.status === 200 && !response.redirected && response.type === "basic";
}

/** Answers the requests for the app's own files; undefined for others. */
export function handleAppRequest(event: FetchEvent): Promise<Response> | undefined {
    const { request } = event;
    if (request.method !== "GET" || request.headers.has("range")) return undefined;
    const url = new URL(request.url);
    const path = pathOf(url);
    if (path === undefined) return undefined;

    if (request.mode === "navigate") {
        if (path !== "" && path !== "index.html") return undefined;
        const fresh = url.search !== "" || ["reload", "no-cache", "no-store"].includes(request.cache);
        return fresh ? freshPage(event) : keptPage(event);
    }
    if (HASHED.test(path) || (path === "telemat-last-screen.js" && url.search)) return keptFile(request);
    // The configuration changes seldom; it's asked for with the time in the address, so as not to come from a cache.
    if (/^config(\.[^/]+)?\.json$/.test(path) || path === "i18n/languages.json") {
        return keptWhileRefreshed(event, url.origin + url.pathname);
    }
    return undefined;
}

async function keptPage(event: FetchEvent): Promise<Response> {
    const page = await (await caches.open(PAGES)).match(pageUrl());
    const checked = Number(page?.headers.get(CHECKED_HEADER));
    if (!page || Date.now() - checked > MAX_AGE_MS) return freshPage(event);
    event.waitUntil(updateApp());
    return page;
}

async function freshPage(event: FetchEvent): Promise<Response> {
    const kept = await (await caches.open(PAGES)).match(pageUrl());
    const fetched = fetch(event.request).then((response) => {
        if (canKeep(response)) event.waitUntil(updateApp(response.clone()));
        return response;
    });
    if (!kept) return fetched;
    const timeout = new Promise<Response>((resolve) => setTimeout(() => resolve(kept), RELOAD_TIMEOUT_MS));
    return Promise.race([fetched.catch(() => kept), timeout]);
}

async function keptFile(request: Request): Promise<Response> {
    const files = await caches.open(FILES);
    const kept = await files.match(request.url);
    if (kept) return kept;
    const response = await fetch(request);
    if (canKeep(response)) await files.put(request.url, response.clone()).catch(() => {});
    return response;
}

/** The copy, if any, while a newer one is fetched for the next time; that there's none is kept as well. */
async function keptWhileRefreshed(event: FetchEvent, key: string): Promise<Response> {
    const pages = await caches.open(PAGES);
    const kept = await pages.match(key);
    const fetched = fetch(event.request).then(async (response) => {
        if (canKeep(response) || response.status === 404) await pages.put(key, response.clone()).catch(() => {});
        return response;
    });
    if (!kept) return fetched;
    event.waitUntil(fetched.catch(() => {}));
    return kept;
}

/** The files a page loads at once. */
function filesOf(html: string): string[] {
    return [...html.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)="([^"]+)"/g)]
        .map(([, file]) => file)
        .filter(
            (file) => !/^\w+:|^\/\//.test(file) && (HASHED.test(file) || file.startsWith("telemat-last-screen.js?")),
        );
}

function bundleOf(html: string): string | undefined {
    return filesOf(html)
        .map((file) => BUNDLE.exec(file)?.[1])
        .find(Boolean);
}

/** Gets the newest version ready, and only then changes the kept page to it. */
export function updateApp(response?: Response): Promise<void> {
    updating ??= doUpdate(response)
        .catch((e) => console.warn("Telemat: couldn't update the app's copy", e))
        .finally(() => (updating = undefined));
    return updating;
}

async function doUpdate(response?: Response): Promise<void> {
    response ??= await fetch(pageUrl(), { cache: "no-cache" });
    if (!canKeep(response)) return;
    const html = await response.text();
    const bundle = bundleOf(html);
    // Something else than the app, e.g. a network's sign-in page.
    if (!bundle) return;

    const pages = await caches.open(PAGES);
    const files = await caches.open(FILES);
    const oldHtml = await (await pages.match(pageUrl()))?.text();
    const oldBundle = oldHtml && bundleOf(oldHtml);

    const needed = new Map<string, boolean>();
    if (oldBundle && oldBundle !== bundle) {
        // What the last version has used so far, e.g. the encryption; the new one may not have the same files.
        for (const { url } of await files.keys()) {
            const path = pathOf(new URL(url));
            if (path?.startsWith(`bundles/${oldBundle}/`)) needed.set(path.replace(oldBundle, bundle), false);
        }
    }
    for (const file of filesOf(html)) needed.set(file, true);
    await Promise.all(
        [...needed].map(async ([file, required]) => {
            const url = new URL(file, self.registration.scope).href;
            if (await files.match(url)) return;
            const fetched = await fetch(url);
            if (canKeep(fetched)) await files.put(url, fetched);
            else if (required) throw new Error(`${file}: ${fetched.status}`);
        }),
    );

    const headers = new Headers(response.headers);
    // The kept text is no longer compressed.
    headers.delete("content-encoding");
    headers.delete("content-length");
    headers.set(CHECKED_HEADER, String(Date.now()));
    await pages.put(pageUrl(), new Response(html, { headers }));

    if (oldBundle === bundle) return;
    // The version before stays, for the tabs that still run it.
    const others: Request[] = [];
    for (const request of await files.keys()) {
        const version = BUNDLE.exec(pathOf(new URL(request.url)) ?? "")?.[1];
        if (!version) others.push(request);
        else if (version !== bundle && version !== oldBundle) await files.delete(request);
    }
    for (const request of others.slice(0, Math.max(0, others.length - MAX_OTHER_FILES))) await files.delete(request);
}
