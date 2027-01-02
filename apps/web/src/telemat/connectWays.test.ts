/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { connectFacts, connectFactsOnPhone, connectWays } from "./connectWays";

const flows = (...ids: string[]): { id: string; name: string; description: string }[] =>
    ids.map((id) => ({ id, name: `Name of ${id}`, description: "" }));
const idsOf = (ways: { id: string }[]): string[] => ways.map((way) => way.id);

// The same cases are in Telemat for Android's ConnectWaysTest.kt.
describe("connectWays", () => {
    it("never offers bots' and manual sign-ins", () => {
        const { main, other } = connectWays("telegram", flows("phone", "qr", "bot", "manual"), false);
        expect(idsOf(main)).toEqual(["qr", "phone"]);
        expect(other).toEqual([]);
    });

    it("has the code to scan among the other ways on a phone, which can't scan its own screen", () => {
        const { main, other } = connectWays("whatsapp", flows("qr", "phone"), true);
        expect(idsOf(main)).toEqual(["phone"]);
        expect(idsOf(other)).toEqual(["qr"]);
        expect(connectWays("signal", flows("qr"), true).main).toHaveLength(1);
        expect(other[0].detail).toContain("second screen");
    });

    it("offers a password first, and cookies as another way", () => {
        const { main, other } = connectWays("instagram", flows("android", "instagram", "instagram-password"), false);
        expect(idsOf(main)).toEqual(["android"]);
        expect(idsOf(other)).toEqual(["instagram-password", "instagram"]);
    });

    it("offers only what the bridge has", () => {
        const { main, other } = connectWays("messenger", flows("messenger"), false);
        expect(idsOf(main)).toEqual(["messenger"]);
        expect(other).toEqual([]);
    });

    it("has a bridge's new way in the bridge's words", () => {
        const { other } = connectWays("signal", flows("qr", "passkey"), false);
        expect(other).toEqual([{ id: "passkey", title: "Name of passkey", detail: "" }]);
    });
});

describe("connectFacts", () => {
    it("names who runs the server", () => {
        const [, readers] = connectFacts("telegram", "Telegram", "Vera");
        expect(readers.title).toBe("Vera could read them");
        expect(readers.detail).toBe(
            "The copies here aren't end-to-end encrypted: Vera, who runs this server, has the technical means to. Other people on it can't.",
        );
    });

    it("says it too when the server doesn't name anyone, and that WhatsApp's encryption ends here", () => {
        const [, readers] = connectFacts("whatsapp", "WhatsApp");
        expect(readers.title).toBe("Whoever runs this server could read them");
        expect(readers.detail).toContain("WhatsApp encrypts them end to end, but the copies here aren't");
    });
});

describe("connectFactsOnPhone", () => {
    it("says what whoever runs the server can still see", () => {
        const facts = connectFactsOnPhone("Telegram", "Vera Example");
        expect(facts.map((fact) => fact.title)).toContain("Nobody else can read your messages");
        expect(facts[1].detail).toContain("Vera Example could see the names of people and groups");
        expect(connectFactsOnPhone("Telegram")[1].detail).toContain("Whoever runs the server");
    });
});
