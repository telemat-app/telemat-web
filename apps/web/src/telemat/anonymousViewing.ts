/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

/**
 * Reading a chat without the others knowing, from "View anonymously" in the menu of a chat: until something is sent
 * there, or the user asks to mark it as read, no read receipt, read marker or typing notification leaves for it. It
 * ends without a trace once another chat is opened. A reload keeps it, as opening the chat normally would mark it read.
 */
const STORAGE_KEY = "mx_telemat_anonymous_room";

let roomId: string | null = readStored();
const listeners = new Set<() => void>();

function readStored(): string | null {
    try {
        return sessionStorage.getItem(STORAGE_KEY);
    } catch {
        return null;
    }
}

function set(newRoomId: string | null): void {
    if (roomId === newRoomId) return;
    roomId = newRoomId;
    try {
        if (newRoomId) sessionStorage.setItem(STORAGE_KEY, newRoomId);
        else sessionStorage.removeItem(STORAGE_KEY);
    } catch {
        // Only a reload needs it.
    }
    listeners.forEach((listener) => listener());
}

/** To call before the chat is opened. */
export function startAnonymousViewing(room: string): void {
    set(room);
}

/** The chat is read from now on. The caller marks it as read. */
export function endAnonymousViewing(): void {
    set(null);
}

/** Another chat, or none, is on the screen now. */
export function onOpenRoomChanged(newRoomId: string | null): void {
    if (roomId !== newRoomId) set(null);
}

export function isViewingAnonymously(room: string | null | undefined): boolean {
    return !!room && roomId === room;
}

/** Tells when {@link isViewingAnonymously} may have changed. */
export function subscribeAnonymousViewing(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}
