/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { nativeCallLink, nativeChatLink, roomSubtitle } from "./nativeChats";

describe("nativeChatLink", () => {
    it.each([
        ["Telegram · Work", "Telegram private chat · @anna · +420123", undefined, "tg://resolve?domain=anna"],
        ["Telegram", "Telegram private chat · +420123", undefined, "tg://resolve?phone=420123"],
        ["WhatsApp", "WhatsApp private chat · +420123", undefined, "https://wa.me/420123"],
        ["Signal", "Signal private chat with +420123", undefined, "https://signal.me/#p/+420123"],
        ["Instagram", undefined, "1234", "https://www.instagram.com/direct/t/1234/"],
        ["Facebook Messenger", undefined, "1234", "https://www.facebook.com/messages/t/1234/"],
        ["WhatsApp", "Our group · +420123", undefined, undefined],
        ["Instagram", undefined, "not-a-number", undefined],
        [undefined, undefined, undefined, undefined],
    ])("%s, %s, %s", (network, topic, chatId, link) => {
        expect(nativeChatLink(network, topic, chatId)).toBe(link);
    });

    it("falls back to the messenger itself for calls", () => {
        expect(nativeCallLink("Signal", "Signal private chat")).toBe("sgnl://");
        expect(nativeCallLink("Telegram · Work", "Our group")).toBe("tg://");
        expect(nativeCallLink("Matrix")).toBeUndefined();
    });

    it("leaves only the details in the line under the name", () => {
        expect(roomSubtitle("Signal private chat with +420123")).toBe("+420123");
        expect(roomSubtitle("Telegram private chat · @anna")).toBe("@anna");
        expect(roomSubtitle("Signal private chat")).toBeUndefined();
    });
});
