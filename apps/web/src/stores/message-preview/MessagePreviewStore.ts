/*
Copyright 2024 New Vector Ltd.
Copyright 2020 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import {
    Direction,
    type Room,
    RelationType,
    MatrixEvent,
    M_POLL_START,
    RoomEvent,
    type EmptyObject,
    EventType,
    Filter,
    KnownMembership,
} from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import { isNullOrUndefined } from "matrix-js-sdk/src/utils";

import { type ActionPayload } from "../../dispatcher/payloads";
import { AsyncStoreWithClient } from "../AsyncStoreWithClient";
import defaultDispatcher from "../../dispatcher/dispatcher";
import { MessageEventPreview } from "./previews/MessageEventPreview";
import { PollStartEventPreview } from "./previews/PollStartEventPreview";
import { type TagID } from "../room-list-v3/skip-list/tag";
import { LegacyCallInviteEventPreview } from "./previews/LegacyCallInviteEventPreview";
import { LegacyCallAnswerEventPreview } from "./previews/LegacyCallAnswerEventPreview";
import { LegacyCallHangupEvent } from "./previews/LegacyCallHangupEvent";
import { StickerEventPreview } from "./previews/StickerEventPreview";
import { UPDATE_EVENT } from "../AsyncStore";
import { type Preview } from "./previews";
import shouldHideEvent from "../../shouldHideEvent";
import { RTCNotificationEventPreview } from "./previews/RTCNotificationEventPreview";
import { CallStore, CallStoreEvent } from "../CallStore";

// Emitted event for when a room's preview has changed. First argument will the room for which
// the change happened.
const ROOM_PREVIEW_CHANGED = "room_preview_changed";

// The maximum number of events we're willing to look back on to get a preview.
const MAX_EVENTS_BACKWARDS = 50;

// Telemat: what's asked of the server for a chat with no message among its loaded events.
const LAST_MESSAGES_FILTER = {
    types: [EventType.RoomMessage, EventType.RoomMessageEncrypted, EventType.Sticker, M_POLL_START.name],
};

// type merging ftw
type TAG_ANY = "im.vector.any";
const TAG_ANY: TAG_ANY = "im.vector.any";

export interface MessagePreview {
    event: MatrixEvent;
    isThreadReply: boolean;
    text: string;
}

const isThreadReply = (event: MatrixEvent): boolean => {
    // a thread root event cannot be a thread reply
    if (event.isThreadRoot) return false;

    const thread = event.getThread();

    // it cannot be a thread reply if there is no thread
    if (!thread) return false;

    const relation = event.getRelation();

    if (
        !!relation &&
        relation.rel_type === RelationType.Annotation &&
        relation.event_id === thread.rootEvent?.getId()
    ) {
        // annotations on the thread root are not a thread reply
        return false;
    }

    return true;
};

const mkMessagePreview = (text: string, event: MatrixEvent): MessagePreview => {
    return {
        event,
        text,
        isThreadReply: isThreadReply(event),
    };
};

export class MessagePreviewStore extends AsyncStoreWithClient<EmptyObject> {
    private static readonly internalInstance = (() => {
        const instance = new MessagePreviewStore();
        void instance.start();
        return instance;
    })();

    /**
     * @internal Public for test only
     */
    public static testInstance(): MessagePreviewStore {
        return new MessagePreviewStore();
    }

    // null indicates the preview is empty / irrelevant
    private previews = new Map<string, Map<TagID | TAG_ANY, MessagePreview | null>>();

    /** Telemat: the previews being made for the first time, for who asks meanwhile not to get none. */
    private readonly generating = new Map<string, Promise<void>>();

    /** Telemat: the last messages of chats whose loaded events have none, from the server. */
    private readonly fetched = new Map<string, Promise<MatrixEvent[]>>();

    // Previewers keyed by event type
    private readonly previewers: Record<string, { isState: boolean; previewer: Preview }>;

    private constructor() {
        super(defaultDispatcher, {});
        this.previewers = {
            "m.room.message": { isState: false, previewer: new MessageEventPreview() },
            "m.call.invite": { isState: false, previewer: new LegacyCallInviteEventPreview() },
            "m.call.answer": { isState: false, previewer: new LegacyCallAnswerEventPreview() },
            "m.call.hangup": { isState: false, previewer: new LegacyCallHangupEvent() },
            "m.sticker": { isState: false, previewer: new StickerEventPreview() },
            // Telemat: no "reacted to" previews; a chat shows its last message, like in Telegram, and is sorted and timed
            // by it too.
            [M_POLL_START.name]: { isState: false, previewer: new PollStartEventPreview() },
            [M_POLL_START.altName]: { isState: false, previewer: new PollStartEventPreview() },
            [EventType.RTCNotification]: { isState: false, previewer: new RTCNotificationEventPreview() },
        };
    }

    public static get instance(): MessagePreviewStore {
        return MessagePreviewStore.internalInstance;
    }

    public static getPreviewChangedEventName(room: Room): string {
        return `${ROOM_PREVIEW_CHANGED}:${room?.roomId}`;
    }

    /**
     * Gets the pre-translated preview for a given room
     * @param room The room to get the preview for.
     * @param inTagId The tag ID in which the room resides
     * @returns The preview, or null if none present.
     */
    public async getPreviewForRoom(room: Room, inTagId: TagID): Promise<MessagePreview | null> {
        if (!room) return null; // invalid room, just return nothing

        // Telemat: also when there was none, e.g. as the list was there before the chat's messages were.
        if (!this.previews.get(room.roomId)?.get(TAG_ANY)) {
            let generating = this.generating.get(room.roomId);
            if (!generating) {
                generating = this.generatePreview(room, inTagId).finally(() => this.generating.delete(room.roomId));
                this.generating.set(room.roomId, generating);
            }
            await generating;
        }

        const previews = this.previews.get(room.roomId);
        if (!previews) return null;

        if (previews.has(inTagId)) {
            return previews.get(inTagId)!;
        }
        return previews.get(TAG_ANY) ?? null;
    }

    public generatePreviewForEvent(event: MatrixEvent): string {
        const previewDef = this.previewers[event.getType()];
        return previewDef?.previewer.getTextFor(event, undefined, true) ?? "";
    }

    /** Telemat: the last messages of a chat from the server, asked for once. */
    private fetchLastMessages(room: Room): Promise<MatrixEvent[]> {
        const client = this.matrixClient;
        if (!client || room.getMyMembership() !== KnownMembership.Join) return Promise.resolve([]);
        let messages = this.fetched.get(room.roomId);
        if (!messages) {
            messages = (async () => {
                const filter = new Filter(client.getSafeUserId());
                filter.setDefinition({ room: { timeline: LAST_MESSAGES_FILTER } });
                const { chunk } = await client.createMessagesRequest(room.roomId, null, 10, Direction.Backward, filter);
                const events = chunk.map((event) => new MatrixEvent(event)).reverse();
                for (const event of events) {
                    event.sender = room.getMember(event.getSender()!);
                    if (!event.isRelation(RelationType.Replace)) continue;
                    events.find((target) => target.getId() === event.relationEventId)?.makeReplaced(event);
                }
                return events;
            })().catch((e) => {
                logger.warn(`Couldn't get the last messages of ${room.roomId}`, e);
                // Another time, e.g. with a connection.
                this.fetched.delete(room.roomId);
                return [];
            });
            this.fetched.set(room.roomId, messages);
        }
        return messages;
    }

    private async generatePreview(room: Room, tagId?: TagID): Promise<void> {
        const loaded = [...room.getLiveTimeline().getEvents(), ...room.getPendingEvents()];
        if (await this.generatePreviewFrom(room, loaded, tagId)) return;
        if (await this.generatePreviewFrom(room, await this.fetchLastMessages(room), tagId)) return;

        // At this point, we didn't generate a preview so clear it
        const hadPreview = !!this.previews.get(room.roomId)?.get(TAG_ANY);
        this.previews.set(room.roomId, new Map<TagID | TAG_ANY, MessagePreview | null>());
        // Telemat: who listens asks again, which looks for one again.
        if (!hadPreview) return;
        this.emit(UPDATE_EVENT, this);
        this.emit(MessagePreviewStore.getPreviewChangedEventName(room), room);
    }

    /** Makes the preview of the last of the events that has one; says whether any has. */
    private async generatePreviewFrom(room: Room, all: MatrixEvent[], tagId?: TagID): Promise<boolean> {
        // Telemat: an edit changes its message, and isn't the last one itself. Without the message, it's better than none.
        const ids = new Set(all.map((event) => event.getId()));
        const events = all.filter(
            (event) => !event.isRelation(RelationType.Replace) || !ids.has(event.relationEventId),
        );

        // sort events from oldest to newest
        events.sort((a: MatrixEvent, b: MatrixEvent) => {
            return a.getTs() - b.getTs();
        });

        let map = this.previews.get(room.roomId);
        if (!map) {
            map = new Map<TagID | TAG_ANY, MessagePreview | null>();
            this.previews.set(room.roomId, map);
        }

        // Set the tags so we know what to generate
        if (!map.has(TAG_ANY)) map.set(TAG_ANY, null);
        if (tagId && !map.has(tagId)) map.set(tagId, null);

        let changed = false;
        for (let i = events.length - 1; i >= 0; i--) {
            if (i === events.length - MAX_EVENTS_BACKWARDS) {
                // limit reached - clear the preview by breaking out of the loop
                break;
            }

            const event = events[i];

            await this.matrixClient?.decryptEventIfNeeded(event);
            const shouldHide = shouldHideEvent(event);
            if (shouldHide) continue;
            const previewDef = this.previewers[event.getType()];
            if (!previewDef) continue;
            if (previewDef.isState && isNullOrUndefined(event.getStateKey())) continue;

            const anyPreviewText = previewDef.previewer.getTextFor(event);
            if (!anyPreviewText) continue; // not previewable for some reason

            changed = changed || anyPreviewText !== map.get(TAG_ANY)?.text;
            map.set(TAG_ANY, mkMessagePreview(anyPreviewText, event));

            const tagsToGenerate = Array.from(map.keys()).filter((t) => t !== TAG_ANY); // we did the any tag above
            for (const genTagId of tagsToGenerate) {
                const realTagId = genTagId === TAG_ANY ? undefined : genTagId;
                const preview = previewDef.previewer.getTextFor(event, realTagId);

                // Telemat: kept also when it's the same as without a tag, or the next message would have none for it.
                changed = changed || preview !== map.get(genTagId)?.text;
                map.set(genTagId, preview ? mkMessagePreview(preview, event) : null);
            }

            if (changed) {
                // We've muted the underlying Map, so just emit that we've changed.
                this.previews.set(room.roomId, map);
                this.emit(UPDATE_EVENT, this);
                this.emit(MessagePreviewStore.getPreviewChangedEventName(room), room);
            }
            return true; // we're done
        }
        return false;
    }

    protected async onAction(payload: ActionPayload): Promise<void> {
        if (!this.matrixClient) return;

        if (payload.action === "MatrixActions.Room.timeline" || payload.action === "MatrixActions.Event.decrypted") {
            const event = payload.event; // TODO: Type out the dispatcher
            const roomId = event.getRoomId();
            const isHistoricalEvent = payload.hasOwnProperty("isLiveEvent") && !payload.isLiveEvent;

            if (!roomId || !this.previews.has(roomId) || isHistoricalEvent) return;

            const room = this.matrixClient.getRoom(roomId);

            if (!room) return;

            await this.generatePreview(room, TAG_ANY);
        }
    }

    protected async onReady(): Promise<void> {
        if (!this.matrixClient) return;
        this.matrixClient.on(RoomEvent.LocalEchoUpdated, this.onLocalEchoUpdated);
        this.matrixClient.on(RoomEvent.Redaction, this.onRedaction);
        CallStore.instance.on(CallStoreEvent.Call, this.onCallChanged);
        // Telemat: the chats whose messages weren't there yet when their previews were asked for.
        for (const [roomId, previews] of [...this.previews]) {
            const room = previews.get(TAG_ANY) ? null : this.matrixClient.getRoom(roomId);
            if (room) void this.generatePreview(room, TAG_ANY);
        }
    }

    protected async onNotReady(): Promise<void> {
        if (!this.matrixClient) return;
        this.matrixClient.off(RoomEvent.LocalEchoUpdated, this.onLocalEchoUpdated);
        this.matrixClient.off(RoomEvent.Redaction, this.onRedaction);
        CallStore.instance.off(CallStoreEvent.Call, this.onCallChanged);
        this.fetched.clear();
    }

    /**
     * A redaction usually lands in the timeline, which regenerates the preview anyway, but the local redactions a
     * retention policy applies to expired messages do not, so the preview would keep the expired message's text.
     */
    private onRedaction = async (_redaction: MatrixEvent, room: Room): Promise<void> => {
        if (!this.previews.has(room.roomId)) return;
        await this.generatePreview(room, TAG_ANY);
    };

    /**
     * The rtc notification preview depends on whether the call is still going, so regenerate it when the call
     * starts or ends.
     */
    private onCallChanged = async (_call: unknown, roomId: string): Promise<void> => {
        if (!this.previews.has(roomId)) return;
        const room = this.matrixClient?.getRoom(roomId);
        if (!room) return;
        await this.generatePreview(room, TAG_ANY);
    };

    protected onLocalEchoUpdated = async (ev: MatrixEvent, room: Room): Promise<void> => {
        if (!this.previews.has(room.roomId)) return;
        await this.generatePreview(room, TAG_ANY);
    };
}
