/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { beforeEach, describe, it, expect, vi } from "vitest";
import { type MatrixClient, MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";

import { assistant, translatableText } from "./assistant";
import { askServerAssistant } from "./assistantConsent";
import { authedFetch } from "./authedFetch";
import { isWorthCatchingUp } from "./catchUp";
import { getTelematSettings } from "./settings";

vi.mock("./authedFetch", () => ({ authedFetch: vi.fn() }));
vi.mock("./assistantConsent", () => ({ askServerAssistant: vi.fn() }));
vi.mock("./settings", () => ({ getTelematSettings: vi.fn() }));

const client = { getUserId: () => "@me:x", getHomeserverUrl: () => "https://x/" } as unknown as MatrixClient;
const json = (body: object): Response => new Response(JSON.stringify(body));
const message = (event_id: string, body: string, content: object = {}): MatrixEvent =>
    new MatrixEvent({
        event_id,
        sender: "@you:x",
        type: "m.room.message",
        content: { msgtype: "m.text", body, ...content },
    });

describe("assistant", () => {
    beforeEach(async () => {
        vi.mocked(getTelematSettings).mockReturnValue({});
        vi.mocked(authedFetch).mockResolvedValue(json({ languages: ["en", "uk"] }));
        assistant.start(client);
        await vi.waitFor(() => expect(assistant.isAvailable).toBe(true));
    });

    it("isn't offered when the server doesn't have it or it's turned off", async () => {
        vi.mocked(getTelematSettings).mockReturnValue({ server_assistant: false });
        expect(assistant.isOffered).toBe(false);
        expect(assistant.isAvailable).toBe(true);
        vi.mocked(getTelematSettings).mockReturnValue({});
        vi.mocked(authedFetch).mockResolvedValue(new Response("", { status: 404 }));
        assistant.start(client);
        await Promise.resolve();
        expect(assistant.isOffered).toBe(false);
    });

    it("translates only messages with words", () => {
        expect(assistant.canTranslate(message("$1", "Ahoj"))).toBe(true);
        expect(assistant.canTranslate(message("$1", "👍 12:30"))).toBe(false);
        expect(assistant.canTranslate(message("$1", "https://example.org/some/page"))).toBe(false);
        expect(translatableText(message("$1", "a.jpg", { msgtype: "m.image" }))).toBe("");
        expect(translatableText(message("$1", "Look", { msgtype: "m.image", filename: "a.jpg" }))).toBe("Look");
    });

    it("shows a translation until it's hidden", async () => {
        const event = message("$1", "Ahoj");
        vi.mocked(authedFetch).mockResolvedValue(json({ text: "Hi" }));
        await assistant.translate(event);
        expect(assistant.translationOf(event)).toMatchObject({ state: "done", text: "Hi" });
        assistant.hideTranslation(event);
        expect(assistant.translationOf(event)).toBeUndefined();
    });

    it("sends nothing of an encrypted chat without consent", async () => {
        const event = message("$2", "Ahoj");
        vi.spyOn(event, "isEncrypted").mockReturnValue(true);
        vi.mocked(askServerAssistant).mockResolvedValue(false);
        vi.mocked(authedFetch).mockClear();
        await assistant.translate(event);
        expect(authedFetch).not.toHaveBeenCalled();
        expect(assistant.translationOf(event)).toBeUndefined();
    });

    it("offers to catch up only when much is unread", () => {
        const events = Array.from({ length: 40 }, (_, i) => message(`$${i}`, "Hi"));
        const room = { getLiveTimeline: () => ({ getEvents: () => events }) } as unknown as Room;
        expect(isWorthCatchingUp(room, "$5")).toBe(true);
        expect(isWorthCatchingUp(room, "$20")).toBe(false);
        expect(isWorthCatchingUp(room, "$older")).toBe(true);
    });
});
