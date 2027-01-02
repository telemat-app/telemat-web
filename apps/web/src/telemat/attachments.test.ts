/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { type MatrixClient, MsgType, RelationType } from "matrix-js-sdk/src/matrix";
import { afterEach, beforeEach, describe, expect, it, type MockedObject, vi } from "vitest";
import { mkEvent, stubClient } from "test-utils";

import { attachmentsKey, composerAttachments, sendAttached } from "./attachments";
import ContentMessages from "../ContentMessages";
import Modal from "../Modal";
import { scheduledMessages } from "./scheduled";

const ROOM = "!room:example.org";
const file = (name: string): File => new File([name], name, { type: "application/pdf" });
const names = (): string[] => composerAttachments.get(ROOM).map((a) => a.file.name);

describe("attachments", () => {
    let client: MockedObject<MatrixClient>;
    let sent: any[];

    beforeEach(() => {
        client = stubClient() as MockedObject<MatrixClient>;
        sent = [];
        client.sendMessage.mockImplementation((async (_room: string, threadId: string | null, content: any) => {
            sent.push({ threadId, ...content });
            return { event_id: "$sent" };
        }) as any);
        client.uploadContent.mockResolvedValue({ content_uri: "mxc://example.org/1" });
        vi.spyOn(Modal, "createDialog").mockReturnValue({ finished: Promise.resolve([]) } as any);
    });
    afterEach(() => {
        composerAttachments.take(ROOM);
        vi.restoreAllMocks();
    });

    it("piles up files per chat and thread", () => {
        composerAttachments.add(ROOM, [file("1")]);
        const [second] = composerAttachments.add(ROOM, [file("2"), file("3")]);
        expect(names()).toEqual(["1", "2", "3"]);
        composerAttachments.remove(ROOM, second.id);
        expect(names()).toEqual(["1", "3"]);
        const thread = attachmentsKey(ROOM, { rel_type: RelationType.Thread, event_id: "$root" });
        expect(composerAttachments.get(thread)).toEqual([]);
    });

    it("sends all files in order once every one is uploaded, the last with the text and the reply", async () => {
        const uploads = ["1", "2", "3"].map(() => Promise.withResolvers<{ content_uri: string }>());
        let started = 0;
        client.uploadContent.mockImplementation((() => uploads[started++].promise) as any);
        const replyToEvent = mkEvent({
            event: true,
            type: "m.room.message",
            user: "@bob:example.org",
            room: ROOM,
            content: { body: "?" },
        });
        composerAttachments.add(ROOM, [file("1"), file("2"), file("3")]);
        const text = {
            msgtype: MsgType.Text,
            body: "**hi**",
            format: "org.matrix.custom.html",
            formatted_body: "<b>hi</b>",
        } as any;
        const result = sendAttached({ client, roomId: ROOM, replyToEvent, text });
        expect(names()).toEqual([]);

        await vi.waitFor(() => expect(started).toBe(3));
        uploads[0].resolve({ content_uri: "mxc://example.org/1" });
        uploads[2].resolve({ content_uri: "mxc://example.org/3" });
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(sent).toEqual([]);
        uploads[1].resolve({ content_uri: "mxc://example.org/2" });

        expect(await result).toBe(true);
        expect(sent.map((c) => c.filename ?? c.body)).toEqual(["1", "2", "3"]);
        expect(sent[0]["m.relates_to"]).toBeUndefined();
        expect(sent[2]).toMatchObject({
            "body": "**hi**",
            "formatted_body": "<b>hi</b>",
            "filename": "3",
            "m.relates_to": { "m.in_reply_to": { event_id: replyToEvent.getId() } },
        });
    });

    it("puts back what wasn't uploaded, and gives the text to the last one that was", async () => {
        let uploads = 0;
        client.uploadContent.mockImplementation((async () => {
            if (++uploads === 2) throw new Error("offline");
            return { content_uri: "mxc://example.org/1" };
        }) as any);
        composerAttachments.add(ROOM, [file("1"), file("2")]);
        const text = { msgtype: MsgType.Text, body: "hi" } as any;
        expect(await sendAttached({ client, roomId: ROOM, text })).toBe(true);
        expect(sent).toHaveLength(1);
        expect(sent[0]).toMatchObject({ body: "hi", filename: "1" });
        expect(names()).toEqual(["2"]);
        expect(Modal.createDialog).toHaveBeenCalledTimes(1);
    });

    it("marks the photos and videos sent together as one album, without the other files", async () => {
        // Photos can't be drawn in a test: only what's added to each message is looked at.
        vi.spyOn(ContentMessages.prototype, "sendContentToRoom").mockImplementation((async (
            ...args: Parameters<ContentMessages["sendContentToRoom"]>
        ) => {
            const [previous, hooks] = [args[5], args[8]!];
            hooks.onUploaded();
            await previous;
            const content = {} as Parameters<typeof hooks.finish>[0];
            hooks.finish(content);
            sent.push(content);
        }) as any);
        const albums = async (...types: string[]): Promise<unknown[]> => {
            sent.length = 0;
            composerAttachments.add(
                ROOM,
                types.map((type) => new File(["x"], "x", { type })),
            );
            await sendAttached({ client, roomId: ROOM });
            return sent.map((content) => content["app.telemat.album"]);
        };

        const album = { id: expect.any(String), images: 1, videos: 1 };
        const found = await albums("image/jpeg", "application/pdf", "image/gif", "video/mp4");
        expect(found).toEqual([album, undefined, undefined, album]);
        expect(found[0]).toEqual(found[3]);
        expect(await albums("image/jpeg", "application/pdf")).toEqual([undefined, undefined]);
    });

    it("says when nothing was sent", async () => {
        client.uploadContent.mockRejectedValue(new Error("offline"));
        composerAttachments.add(ROOM, [file("1"), file("2")]);
        expect(await sendAttached({ client, roomId: ROOM })).toBe(false);
        expect(names()).toEqual(["1", "2"]);
        expect(Modal.createDialog).toHaveBeenCalledTimes(1);
    });

    it("schedules the uploaded files together, or gives them all back", async () => {
        const schedule = vi.spyOn(scheduledMessages, "schedule").mockResolvedValue();
        composerAttachments.add(ROOM, [file("1"), file("2")]);
        const text = { msgtype: MsgType.Text, body: "hi" } as any;
        expect(await sendAttached({ client, roomId: ROOM, text, sendAt: 5000 })).toBe(true);
        expect(sent).toEqual([]);
        expect(schedule).toHaveBeenCalledTimes(1);
        const [, roomId, threadId, contents, sendAt] = schedule.mock.calls[0];
        expect([roomId, threadId, sendAt]).toEqual([ROOM, null, 5000]);
        expect(contents).toMatchObject([{ body: "1" }, { body: "hi", filename: "2" }]);

        schedule.mockRejectedValue(new Error("no"));
        composerAttachments.add(ROOM, [file("1"), file("2")]);
        expect(await sendAttached({ client, roomId: ROOM, text, sendAt: 5000 })).toBe(false);
        expect(names()).toEqual(["1", "2"]);
        expect(Modal.createDialog).toHaveBeenCalledTimes(1);
    });
});
