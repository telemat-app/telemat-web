/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { beforeEach, describe, expect, it, vi } from "vitest";

const BASE = "https://telemat.test/";
const page = (bundle: string): string =>
    `<script src="telemat-last-screen.js?${bundle}"></script><script src="bundles/${bundle}/bundle.js"></script>`;

class FakeCache {
    public readonly kept = new Map<string, Response>();
    public match = async (key: string): Promise<Response | undefined> => this.kept.get(key)?.clone();
    public put = async (key: string, response: Response): Promise<void> => void this.kept.set(key, response);
    public keys = async (): Promise<{ url: string }[]> => [...this.kept.keys()].map((url) => ({ url }));
    public delete = async (request: { url: string }): Promise<boolean> => this.kept.delete(request.url);
}

describe("appShell", () => {
    let server: Record<string, string>;
    let stores: Record<string, FakeCache>;
    let waiting: Promise<unknown>[];
    let shell: typeof import("./appShell");
    const fetched: string[] = [];

    const open = (path = "", init: { mode?: string; cache?: string } = {}): Promise<Response> | undefined =>
        shell.handleAppRequest({
            request: {
                method: "GET",
                url: BASE + path,
                headers: new Headers(),
                mode: "cors",
                cache: "default",
                ...init,
            },
            waitUntil: (promise: Promise<unknown>) => waiting.push(promise),
        } as unknown as FetchEvent);
    const openPage = async (init = {}): Promise<string> => {
        const text = await (await open("", { mode: "navigate", ...init }))!.text();
        await Promise.all(waiting);
        return text;
    };

    beforeEach(async () => {
        server = {};
        stores = {};
        waiting = [];
        fetched.length = 0;
        const release = (bundle: string): void => {
            server["index.html"] = server[""] = page(bundle);
            server[`telemat-last-screen.js?${bundle}`] = server[`bundles/${bundle}/bundle.js`] = bundle;
        };
        release("one");
        vi.stubGlobal("self", { registration: { scope: BASE } });
        vi.stubGlobal("caches", { open: async (name: string) => (stores[name] ??= new FakeCache()) });
        vi.stubGlobal("fetch", async (request: string | { url: string }) => {
            const path = (typeof request === "string" ? request : request.url).slice(BASE.length);
            fetched.push(path);
            if (server.offline) throw new Error("offline");
            const response = new Response(server[path] ?? "", { status: path in server ? 200 : 404 });
            Object.defineProperty(response, "type", { value: "basic" });
            response.clone = ((clone) => () => {
                const copy = clone.call(response);
                Object.defineProperty(copy, "type", { value: "basic" });
                return copy;
            })(response.clone);
            return response;
        });
        vi.resetModules();
        shell = await import("./appShell");
        (server as any).release = release;
    });

    it("opens from the copy, also offline", async () => {
        expect(await openPage()).toBe(page("one"));
        server.offline = "yes";
        expect(await openPage()).toBe(page("one"));
        expect(await (await open("bundles/one/bundle.js"))!.text()).toBe("one");
    });

    it("gets a new version ready for the opening after", async () => {
        await openPage();
        (server as any).release("two");
        expect(await openPage()).toBe(page("one"));
        server.offline = "yes";
        expect(await openPage()).toBe(page("two"));
        expect(await (await open("bundles/two/bundle.js"))!.text()).toBe("two");
    });

    it("stays at the version it has when the new one can't be had whole", async () => {
        await openPage();
        (server as any).release("two");
        delete server["bundles/two/bundle.js"];
        await openPage();
        expect(await openPage()).toBe(page("one"));
    });

    it("asks the server first on a reload", async () => {
        await openPage();
        (server as any).release("two");
        expect(await openPage({ cache: "no-cache" })).toBe(page("two"));
    });

    it("leaves everything else alone", () => {
        expect(open("version")).toBeUndefined();
        expect(open("_matrix/client/versions")).toBeUndefined();
        expect(open("bundle.js")).toBeUndefined();
    });
});
