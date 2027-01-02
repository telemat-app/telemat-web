/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import {
    type IEventRelation,
    type MatrixClient,
    type MatrixEvent,
    THREAD_RELATION_TYPE,
    TypedEventEmitter,
} from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import { secureRandomString } from "matrix-js-sdk/src/randomstring";

import { type RoomMessageEventContent } from "../../@types/url-preview";
import ContentMessages from "../ContentMessages";
import ErrorDialog from "../components/views/dialogs/ErrorDialog";
import Modal from "../Modal";
import { doMaybeLocalRoomAction } from "../utils/local-room";
import { attachMentions } from "../utils/messages";
import { addReplyToMessageContent } from "../utils/Reply";
import { type PhotoEdits } from "./photoEdits";
import { deleteMedia, mediaUris, scheduledMessages } from "./scheduled";

/** A file attached to a message that's being written. */
export interface Attachment {
    id: number;
    file: File;
    /** Shows a photo or a video before it's sent. */
    previewUrl?: string;
    /** What was attached and what was done to it, for a photo that was edited, which editing goes on from. */
    original?: File;
    edits?: PhotoEdits;
}

/** Emitted with the key of the composer whose attachments changed. */
export const ATTACHMENTS_UPDATE_EVENT = "telemat.attachments_update";

const NONE: Attachment[] = [];

/** Which composer files are attached in: a chat's, or a thread's. */
export function attachmentsKey(roomId: string, relation?: IEventRelation): string {
    return relation?.rel_type === THREAD_RELATION_TYPE.name ? `${roomId}_${relation.event_id}` : roomId;
}

/**
 * The files pasted, dropped or picked while writing, kept next to the text until it's sent, like the text's draft when
 * another chat is opened, but only while the app is open.
 */
class ComposerAttachments extends TypedEventEmitter<
    typeof ATTACHMENTS_UPDATE_EVENT,
    { [ATTACHMENTS_UPDATE_EVENT]: (key: string) => void }
> {
    private readonly attachments = new Map<string, Attachment[]>();
    private nextId = 1;

    public get(key: string): Attachment[] {
        return this.attachments.get(key) ?? NONE;
    }

    public add(key: string, files: File[]): Attachment[] {
        const added = files.map((file) => ({
            id: this.nextId++,
            file,
            previewUrl: /^(image|video)\//.test(file.type) ? URL.createObjectURL(file) : undefined,
        }));
        this.set(key, [...this.get(key), ...added]);
        return added;
    }

    /** Puts the edited photo in the place of the one attached. */
    public edit(key: string, id: number, file: File, original: File, edits: PhotoEdits): void {
        const before = this.get(key).filter((attachment) => attachment.id === id);
        this.set(
            key,
            this.get(key).map((attachment) =>
                attachment.id === id
                    ? { id, file, original, edits, previewUrl: URL.createObjectURL(file) }
                    : attachment,
            ),
        );
        this.release(before);
    }

    public remove(key: string, id: number): void {
        this.release(this.get(key).filter((attachment) => attachment.id === id));
        this.set(
            key,
            this.get(key).filter((attachment) => attachment.id !== id),
        );
    }

    /** Empties the composer of its files, which are returned. */
    public take(key: string): File[] {
        const taken = this.get(key);
        this.release(taken);
        this.set(key, []);
        return taken.map(({ file }) => file);
    }

    private set(key: string, attachments: Attachment[]): void {
        if (attachments.length) this.attachments.set(key, attachments);
        else this.attachments.delete(key);
        this.emit(ATTACHMENTS_UPDATE_EVENT, key);
    }

    private release(attachments: Attachment[]): void {
        for (const { previewUrl } of attachments) {
            if (previewUrl) URL.revokeObjectURL(previewUrl);
        }
    }
}

export const composerAttachments = new ComposerAttachments();

interface AttachedMessage {
    client: MatrixClient;
    roomId: string;
    relation?: IEventRelation;
    replyToEvent?: MatrixEvent;
    /** What was written along with the files. */
    text?: RoomMessageEventContent;
    /** When the homeserver is to send it, in ms since the epoch, rather than now. */
    sendAt?: number;
}

/**
 * Sends a composer's files as ordinary messages right after each other, which Telemat shows as one album and other apps
 * as a series of photos. The last one has the text, as its caption, and is the reply. They're all uploaded before the
 * first is sent, so they arrive together. The files that couldn't be uploaded are attached again; those that couldn't be
 * scheduled too, all of them.
 *
 * @returns whether anything was sent or scheduled, so also the text.
 */
export async function sendAttached({
    client,
    roomId,
    relation,
    replyToEvent,
    text,
    sendAt,
}: AttachedMessage): Promise<boolean> {
    const key = attachmentsKey(roomId, relation);
    const files = composerAttachments.take(key);
    const uploaded = files.map(() => false);
    const failures: string[] = [];
    const contents: RoomMessageEventContent[] = [];
    // Known once all are uploaded.
    let album: OutgoingAlbum | null | undefined;

    await doMaybeLocalRoomAction(
        roomId,
        async (actualRoomId) => {
            const uploads = files.map(() => Promise.withResolvers<void>());
            const allUploaded = Promise.all(uploads.map(({ promise }) => promise));
            let previous: Promise<unknown> = allUploaded;
            for (const [i, file] of files.entries()) {
                previous = ContentMessages.sharedInstance().sendContentToRoom(
                    file,
                    actualRoomId,
                    relation,
                    client,
                    undefined,
                    previous,
                    undefined,
                    undefined,
                    {
                        onUploaded: () => {
                            uploaded[i] = true;
                            uploads[i].resolve();
                        },
                        onFailed: (reason) => {
                            // Once uploaded, the message is in the chat, with a button to try again.
                            if (!uploaded[i] && reason) failures.push(reason);
                            uploads[i].resolve();
                        },
                        finish: (content) => {
                            album ??= albumOf(files.filter((_, i) => uploaded[i]));
                            if (album && isInAlbum(file)) Object.assign(content, { [ALBUM_KEY]: album });
                            if (i !== uploaded.lastIndexOf(true)) return;
                            if (replyToEvent) {
                                attachMentions(client.getSafeUserId(), content, null, replyToEvent);
                                addReplyToMessageContent(content, replyToEvent);
                            }
                            if (text?.body.trim()) addCaption(content, text);
                        },
                        take: sendAt === undefined ? undefined : (content) => contents.push(content),
                    },
                );
            }
            await previous;
            if (sendAt === undefined || !contents.length) return;
            const threadId = relation?.rel_type === THREAD_RELATION_TYPE.name ? relation.event_id! : null;
            try {
                await scheduledMessages.schedule(client, actualRoomId, threadId, contents, sendAt);
            } catch (e) {
                logger.error("Couldn't schedule the attached files", e);
                void deleteMedia(client, contents.flatMap(mediaUris));
                uploaded.fill(false);
                failures.push(...files.map(() => "The server didn't schedule the message."));
            }
        },
        client,
    ).catch((e) => {
        logger.error("Couldn't send the attached files", e);
        failures.push("Couldn't start the chat.");
    });

    const unsent = files.filter((_, i) => !uploaded[i]);
    if (unsent.length) composerAttachments.add(key, unsent);
    if (failures.length) {
        Modal.createDialog(ErrorDialog, {
            title: `${failures.length === 1 ? "A file wasn't" : `${failures.length} files weren't`} ${sendAt === undefined ? "sent" : "scheduled"}`,
            description: `${[...new Set(failures)].join(" ")} You'll find what's left in the message box.`,
        });
    }
    return unsent.length < files.length;
}

/** Photos and videos sent together, for the bridges to make an album of on the messenger (docs/FORMAT.md). */
const ALBUM_KEY = "app.telemat.album";
interface OutgoingAlbum {
    id: string;
    images: number;
    videos: number;
}

const isInAlbum = ({ type }: File): boolean => /^(image|video)\//.test(type) && type !== "image/gif";

function albumOf(files: File[]): OutgoingAlbum | null {
    const items = files.filter(isInAlbum);
    if (items.length < 2) return null;
    const images = items.filter(({ type }) => type.startsWith("image/")).length;
    return { id: secureRandomString(16), images, videos: items.length - images };
}

/** Makes the text the caption of a file, whose name moves to `filename` (MSC2530). */
function addCaption(content: Record<string, any>, text: Record<string, any>): void {
    content.filename = content.body;
    content.body = text.body;
    if (text.formatted_body) {
        content.format = text.format;
        content.formatted_body = text.formatted_body;
    }
    if (text["m.mentions"]) content["m.mentions"] = text["m.mentions"];
}
