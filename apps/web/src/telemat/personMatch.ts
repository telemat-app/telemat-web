/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

/**
 * How alike two names are, to find the chats with the same person: messengers have them in another order, without the
 * surname, or in another alphabet. Telemat for Android has the same (PersonMatch.kt).
 */

// Names written in Cyrillic, as they're mostly written in Latin letters.
const CYRILLIC: Record<string, string> = {
    ...{ а: "a", б: "b", в: "v", г: "g", ґ: "g", д: "d", е: "e", є: "ie", ё: "e", ж: "zh", з: "z", и: "i", і: "i" },
    ...{ ї: "i", й: "i", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f" },
    ...{ х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "i", ь: "", э: "e", ю: "iu", я: "ia" },
};

/** A name's words in plain Latin letters, where spellings like Sofiya, Sofiia and Софія are the same. */
export function nameWords(name: string): string[] {
    const plain = name
        .toLowerCase()
        // Before the accents go, as й and ї are и and і with one.
        .replace(/[Ѐ-ӿ]/g, (letter) => CYRILLIC[letter] ?? letter)
        .normalize("NFD")
        .replace(/\p{M}|['’]/gu, "")
        .replace(/kh/g, "h")
        .replace(/[yj]/g, "i")
        .replace(/w/g, "v")
        .replace(/(\p{L})\1+/gu, "$1");
    return plain.match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** 3 for the same name, 2 when one has all of the other's, 1 when they share a name, 0 for different people. */
export function likeness(a: string, b: string): number {
    const [short, long] = [nameWords(a).filter(isName), nameWords(b).filter(isName)].sort(
        (x, y) => x.length - y.length,
    );
    if (short.length === 0) return 0;
    const shared = short.filter((word) => long.some((other) => isSameWord(word, other)));
    if (shared.length === short.length) return short.length === long.length ? 3 : 2;
    return shared.some((word) => word.length > 2) ? 1 : 0;
}

/** Whether the name has what's searched for, in any alphabet. */
export function isNameFound(name: string, query: string): boolean {
    const plain = (text: string): string => nameWords(text).join(" ");
    return (
        name.toLowerCase().includes(query.trim().toLowerCase()) ||
        (!!plain(query) && plain(name).includes(plain(query)))
    );
}

// Phone numbers and initials say nothing about who it is.
const isName = (word: string): boolean => word.length > 1 && /\p{L}/u.test(word);

function isSameWord(a: string, b: string): boolean {
    if (a === b) return true;
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    if (short.length < 4) return false;
    return long.startsWith(short) || (short.length > 4 && isOneLetterOff(short, long));
}

function isOneLetterOff(short: string, long: string): boolean {
    if (long.length - short.length > 1) return false;
    let at = 0;
    while (at < short.length && short[at] === long[at]) at++;
    return short.slice(at + (short.length === long.length ? 1 : 0)) === long.slice(at + 1);
}
