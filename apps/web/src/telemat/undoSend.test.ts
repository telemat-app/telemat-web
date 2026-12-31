/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { EventStatus, type MatrixClient, MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";

import * as settings from "./settings";
import { joinParts, undoSend } from "./undoSend";

const text = (body: string): any => ({ type: "plain", text: body });

let count = 0;

describe("undoSend", () => {
    let client: MatrixClient;
    let sent: string[];
    const room = {
        roomId: "!a",
        get client() {
            return client;
        },
        updatePendingEvent: (event: MatrixEvent, status: EventStatus) => event.setStatus(status),
    } as unknown as Room;

    const send = (id: string, type = "m.room.message", draft = true): MatrixEvent => {
        const event = new MatrixEvent({ type, content: { body: id } });
        event.setStatus(EventStatus.SENDING);
        const [txnId] = draft ? undoSend.prepare(room, "draft_!a", { parts: [text(id)] }) : [];
        event.setTxnId(txnId ?? id);
        void (client as any).encryptAndSendEvent(room, event);
        return event;
    };

    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(settings, "getTelematSettings").mockReturnValue({ undo_send: "all" });
        localStorage.clear();
        sent = [];
        client = {
            encryptAndSendEvent: async (_room: Room, event: MatrixEvent) => sent.push(event.getContent().body),
            cancelPendingEvent: vi.fn(),
            makeTxnId: () => `txn${++count}`,
        } as unknown as MatrixClient;
        undoSend.start(client);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("sends after a while", async () => {
        const event = send("1");
        expect(undoSend.isHeld(event)).toBe(true);
        await vi.advanceTimersByTimeAsync(4900);
        expect(sent).toEqual([]);
        await vi.advanceTimersByTimeAsync(200);
        expect(sent).toEqual(["1"]);
        expect(undoSend.isHeld(event)).toBe(false);
    });

    it("puts an undone message back into the draft before what was written since", async () => {
        localStorage.setItem("draft_!a", JSON.stringify({ parts: [text("later")] }));
        const event = send("1");
        undoSend.undo(event);
        await vi.advanceTimersByTimeAsync(6000);
        expect(sent).toEqual([]);
        expect(client.cancelPendingEvent).toHaveBeenCalledWith(event);
        const { parts } = JSON.parse(localStorage.getItem("draft_!a")!);
        expect(parts.map((part: any) => part.text)).toEqual(["1", "\n", "later"]);
    });

    it("lets a held message go before the next one", async () => {
        send("1");
        send("photo", "m.room.message", false);
        await vi.advanceTimersByTimeAsync(0);
        expect(sent).toEqual(["1", "photo"]);
    });

    it("isn't held up by reactions, nor holds them", async () => {
        const event = send("1");
        send("reaction", "m.reaction", false);
        await vi.advanceTimersByTimeAsync(0);
        expect(sent).toEqual(["reaction"]);
        expect(undoSend.isHeld(event)).toBe(true);
    });

    it("joins only what there is", () => {
        expect(joinParts([text("a")], [])).toEqual([text("a")]);
    });
});
