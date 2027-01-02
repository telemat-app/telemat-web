/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { MatrixEvent, RoomMember } from "matrix-js-sdk/src/matrix";
import { shownUserId } from "matrix-js-sdk/src/models/room-member";
import { describe, expect, it } from "vitest";

/** The js-sdk is patched for this (patches/matrix-js-sdk.patch). */
describe("shownUserId", () => {
    it("has the messenger instead of the ID a bridge made", () => {
        expect(shownUserId("@telegram_123456:example.org")).toBe("Telegram");
        expect(shownUserId("@whatsapp_4915112345678:example.org")).toBe("WhatsApp +4915112345678");
        expect(shownUserId("@whatsapp_lid-99:example.org")).toBe("WhatsApp");
        expect(shownUserId("@messenger_1:example.org")).toBe("FB Messenger");
    });

    it("leaves people on Matrix alone", () => {
        expect(shownUserId("@anna:example.org")).toBe("@anna:example.org");
        expect(shownUserId("@telegrambot:example.org")).toBe("@telegrambot:example.org");
    });

    it("is what someone without a name is called", () => {
        const member = new RoomMember("!a:example.org", "@signal_0b1c:example.org");
        member.setMembershipEvent(
            new MatrixEvent({
                type: "m.room.member",
                state_key: "@signal_0b1c:example.org",
                content: { membership: "join" },
            }),
        );
        expect(member.name).toBe("Signal");
    });

    it("isn't put beside a name that two people on a messenger share", () => {
        const member = new RoomMember("!a:example.org", "@telegram_1:example.org");
        member.setMembershipEvent(
            new MatrixEvent({
                type: "m.room.member",
                state_key: "@telegram_1:example.org",
                content: { membership: "join", displayname: "Anna" },
            }),
            { getUserIdsWithDisplayName: () => ["@telegram_1:example.org", "@telegram_2:example.org"] } as never,
        );
        expect(member.name).toBe("Anna");
        expect(member.disambiguate).toBe(false);
    });
});
