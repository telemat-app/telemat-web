/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { beforeEach, describe, it, expect, vi } from "vitest";
import { MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";

import DMRoomMap from "../utils/DMRoomMap";
import { reminders } from "./reminders";
import { isUnanswered } from "./unanswered";

const ME = "@me:x";
const event = (sender: string, type = "m.room.message", content: object = { msgtype: "m.text", body: "Hi" }) =>
    new MatrixEvent({ event_id: "$1", sender, type, content, origin_server_ts: Date.now() - 1000 });
const room = (...events: MatrixEvent[]): Room =>
    ({
        roomId: "!a",
        client: { getSafeUserId: () => ME },
        currentState: { getStateEvents: () => null },
        getLiveTimeline: () => ({ getEvents: () => events }),
    }) as unknown as Room;

/** Whom the chat is with, if it's a private one. */
const isWith = (partner: string | undefined): void =>
    void vi
        .spyOn(DMRoomMap, "shared")
        .mockReturnValue({ getUserIdForRoomId: () => partner } as unknown as ReturnType<typeof DMRoomMap.shared>);

describe("isUnanswered", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        isWith("@anna:x");
    });

    it("is when the other wrote last", () => {
        expect(isUnanswered(room(event(ME), event("@you:x")))).toBe(true);
        expect(isUnanswered(room(event("@you:x"), event(ME)))).toBe(false);
        expect(isUnanswered(room())).toBe(false);
    });

    it("isn't after one's own reaction, but the other's asks for nothing", () => {
        expect(isUnanswered(room(event("@you:x"), event(ME, "m.reaction", {})))).toBe(false);
        expect(isUnanswered(room(event(ME), event("@you:x", "m.reaction", {})))).toBe(false);
    });

    it("looks past notices", () => {
        const notice = event("@bot:x", "m.room.message", { msgtype: "m.notice", body: "x" });
        expect(isUnanswered(room(event("@you:x"), notice))).toBe(true);
    });

    it("isn't once the user said it needs no answer", () => {
        vi.spyOn(reminders, "noAnswerUntil").mockReturnValue(Date.now());
        expect(isUnanswered(room(event("@you:x")))).toBe(false);
    });

    it("is in a group only when marked", () => {
        isWith(undefined);
        expect(isUnanswered(room(event("@you:x")))).toBe(false);
        vi.spyOn(reminders, "hasToAnswer").mockReturnValue(true);
        expect(isUnanswered(room(event("@you:x")))).toBe(true);
    });
});
