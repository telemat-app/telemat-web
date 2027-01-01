/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, Method } from "matrix-js-sdk/src/matrix";
import { decodeBase64, encodeUnpaddedBase64 } from "matrix-js-sdk/src/base64";

import { ensureOwnKeys } from "./ownKeys";

/**
 * Verifies a device with a code, where the usual request can't get there: a verified device encrypts the account's
 * secrets with a random code and leaves them in the account data, and the new one, where the code is typed, takes them.
 * It needs nothing from the other device but the code. Shared with Android (VerificationCodes.kt) and described in
 * telemat-server docs/FORMAT.md.
 */
export const VERIFY_CODE_TYPE = "app.telemat.verification_code";

/** What is in the account data; nothing once the code was used or withdrawn. */
interface SealedSecrets {
    salt: string;
    iv: string;
    ciphertext: string;
    /** In ms since the epoch. */
    expires_at: number;
}

// Without the letters that look like digits (Crockford's base 32): 16 of them are 80 bits.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const CODE_LENGTH = 16;
const LIFETIME_MS = 10 * 60 * 1000;
const ITERATIONS = 100_000;

export class VerifyCodeError extends Error {}

/** The code as it's shown: in fours. */
export function formatCode(code: string): string {
    return code.replace(/(.{4})(?=.)/g, "$1-");
}

/** What was typed or pasted, without what's between, and with letters that look like digits as these. */
export function normalizeCode(text: string): string {
    return text
        .toUpperCase()
        .replace(/O/g, "0")
        .replace(/[IL]/g, "1")
        .replace(/[^0-9A-Z]/g, "");
}

function newCode(): string {
    return Array.from(crypto.getRandomValues(new Uint8Array(CODE_LENGTH)), (byte) => ALPHABET[byte % 32]).join("");
}

async function deriveKey(code: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
    const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, [
        "deriveKey",
    ]);
    return crypto.subtle.deriveKey(
        { name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS },
        material,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
    );
}

export async function seal(secrets: string, code: string, userId: string, expiresAt: number): Promise<SealedSecrets> {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoder = new TextEncoder();
    const ciphertext = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: encoder.encode(userId) },
        await deriveKey(code, salt),
        encoder.encode(secrets),
    );
    return {
        salt: encodeUnpaddedBase64(salt),
        iv: encodeUnpaddedBase64(iv),
        ciphertext: encodeUnpaddedBase64(new Uint8Array(ciphertext)),
        expires_at: expiresAt,
    };
}

export async function unseal(sealed: SealedSecrets, code: string, userId: string): Promise<string> {
    const bytes = (base64: string): Uint8Array<ArrayBuffer> => new Uint8Array(decodeBase64(base64));
    try {
        const secrets = await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: bytes(sealed.iv), additionalData: new TextEncoder().encode(userId) },
            await deriveKey(code, bytes(sealed.salt)),
            bytes(sealed.ciphertext),
        );
        return new TextDecoder().decode(secrets);
    } catch {
        throw new VerifyCodeError("This isn't the code the other device shows now.");
    }
}

const path = (client: MatrixClient): string =>
    `/user/${encodeURIComponent(client.getSafeUserId())}/account_data/${VERIFY_CODE_TYPE}`;

/** Past the client, whose account data may not be there yet while it loads. */
const write = (client: MatrixClient, content: object): Promise<object> =>
    client.http.authedRequest(Method.Put, path(client), undefined, content);

/** Whether this device can verify others: it has the secrets itself. */
export async function canShowCode(client: MatrixClient): Promise<boolean> {
    const crypto = client.getCrypto();
    return !!crypto?.exportSecretsBundle && (await crypto.isCrossSigningReady());
}

/** A new code for another device. The one before doesn't work any more. */
export async function createCode(client: MatrixClient): Promise<{ code: string; expiresAt: number }> {
    const secrets = await client.getCrypto()!.exportSecretsBundle!();
    const code = newCode();
    const expiresAt = Date.now() + LIFETIME_MS;
    await write(client, await seal(JSON.stringify(secrets), code, client.getSafeUserId(), expiresAt));
    return { code, expiresAt };
}

export async function withdrawCode(client: MatrixClient): Promise<void> {
    await write(client, {});
}

/** Verifies this device with the code another one shows. */
export async function enterCode(client: MatrixClient, text: string): Promise<void> {
    const code = normalizeCode(text);
    if (code.length !== CODE_LENGTH) throw new VerifyCodeError(`The code has ${CODE_LENGTH} letters and digits.`);
    const sealed = await client.http
        .authedRequest<Partial<SealedSecrets>>(Method.Get, path(client))
        .catch((e): Partial<SealedSecrets> => {
            if (e?.errcode === "M_NOT_FOUND") return {};
            throw e;
        });
    if (!sealed.ciphertext || !sealed.expires_at || sealed.expires_at < Date.now()) {
        throw new VerifyCodeError("The code has expired or was used already. Get a new one on the other device.");
    }
    const secrets = JSON.parse(await unseal(sealed as SealedSecrets, code, client.getSafeUserId()));
    const crypto = client.getCrypto()!;
    await crypto.importSecretsBundle!(secrets);
    // The other devices see it as verified once its keys, which are there already, are signed too.
    await ensureOwnKeys(client);
    await crypto.crossSignDevice(client.getDeviceId()!);
    await crypto.checkKeyBackupAndEnable();
    await withdrawCode(client);
}
