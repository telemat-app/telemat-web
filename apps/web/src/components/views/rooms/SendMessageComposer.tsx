/*
Copyright 2024 New Vector Ltd.
Copyright 2019-2023 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, {
    createRef,
    type KeyboardEvent,
    type SyntheticEvent,
    type RefAttributes,
    type ReactElement,
} from "react";
import { CollapseIcon, ExpandIcon } from "@vector-im/compound-design-tokens/assets/web/icons";
import {
    type MatrixEvent,
    type IEventRelation,
    type Room,
    EventType,
    MsgType,
    RelationType,
    THREAD_RELATION_TYPE,
} from "matrix-js-sdk/src/matrix";
import { type DebouncedFunc, throttle } from "lodash";
import { logger } from "matrix-js-sdk/src/logger";
import { type Composer as ComposerEvent } from "@matrix-org/analytics-events/types/typescript/Composer";

import { type RoomMessageEventContent } from "../../../../@types/url-preview";
import dis from "../../../dispatcher/dispatcher";
import EditorModel from "../../../editor/model";
import {
    containsEmote,
    htmlSerializeIfNeeded,
    startsWith,
    stripEmoteCommand,
    stripPrefix,
    textSerialize,
    unescapeMessage,
} from "../../../editor/serialize";
import BasicMessageComposer, { REGEX_EMOTICON } from "./BasicMessageComposer";
import { CommandPartCreator, type Part, type PartCreator, type SerializedPart } from "../../../editor/parts";
import { findEditableEvent } from "../../../utils/EventUtils";
import SendHistoryManager from "../../../SendHistoryManager";
import { CommandCategories } from "../../../slash-commands/SlashCommands";
import { useMatrixClientContext, type MatrixClientProps } from "../../../contexts/MatrixClientContext";
import { Action } from "../../../dispatcher/actions";
import { containsEmoji } from "../../../effects/utils";
import { CHAT_EFFECTS } from "../../../effects";
import { MatrixClientPeg } from "../../../MatrixClientPeg";
import { DRAFT_UPDATE_EVENT, draftParts, draftSync, type RemoteDraft } from "../../../telemat/draftSync";
import { getKeyBindingsManager } from "../../../KeyBindingsManager";
import SettingsStore from "../../../settings/SettingsStore";
import { type ActionPayload } from "../../../dispatcher/payloads";
import { decorateStartSendingTime, sendRoundTripMetric } from "../../../sendTimePerformanceMetrics";
import RoomContext, { TimelineRenderingType } from "../../../contexts/RoomContext";
import DocumentPosition from "../../../editor/position";
import { ComposerType } from "../../../dispatcher/payloads/ComposerInsertPayload";
import { getSlashCommand, isSlashCommand, runSlashCommand, shouldSendAnyway } from "../../../editor/commands";
import { KeyBindingAction } from "../../../accessibility/KeyboardShortcuts";
import { PosthogAnalytics } from "../../../PosthogAnalytics";
import { addReplyToMessageContent } from "../../../utils/Reply";
import { doMaybeLocalRoomAction } from "../../../utils/local-room";
import { type Caret } from "../../../editor/caret";
import { type IDiff } from "../../../editor/diff";
import { getBlobSafeMimeType } from "../../../utils/blobs";
import { getEmojiRegex } from "../../../HtmlUtils";
import { attachMentions, attachRelation, attachUrlPreviews } from "../../../utils/messages";
import { type RoomUploadViewModel, useRoomUploadViewModel } from "../../../viewmodels/room/RoomUploadViewModel";
import { type MessageComposerUrlPreviewViewModel } from "../../../viewmodels/composer/MessageComposerUrlPreviewViewModel";
import { linksIn } from "../../../utils/UrlUtils";
import { attachmentsKey, composerAttachments, sendAttached } from "../../../telemat/attachments";
import { joinParts, undoSend, type UndoneDraft } from "../../../telemat/undoSend";
import { scheduledMessages } from "../../../telemat/scheduled";
import { type MessageComposerUrlPreviewSnapshot } from "@element-hq/web-shared-components";
import { isPhone } from "../../../telemat/phone";

// The prefix used when persisting editor drafts to localstorage.
export const EDITOR_STATE_STORAGE_PREFIX = "mx_cider_state_";

// exported for tests
export function createMessageContent(
    sender: string,
    model: EditorModel,
    replyToEvent: MatrixEvent | undefined,
    relation: IEventRelation | undefined,
): RoomMessageEventContent {
    const isEmote = containsEmote(model);
    if (isEmote) {
        model = stripEmoteCommand(model);
    }
    if (startsWith(model, "//")) {
        model = stripPrefix(model, "/");
    }
    model = unescapeMessage(model);

    // Telemat: the plain body without the underline's tags, which only the HTML needs.
    const body = textSerialize(model).replace(/<\/?u>/g, "");

    const content: RoomMessageEventContent = {
        msgtype: isEmote ? MsgType.Emote : MsgType.Text,
        body: body,
    };
    const formattedBody = htmlSerializeIfNeeded(model, {
        useMarkdown: SettingsStore.getValue("MessageComposerInput.useMarkdown"),
    });
    if (formattedBody) {
        content.format = "org.matrix.custom.html";
        content.formatted_body = formattedBody;
    }

    // Build the mentions property and add it to the event content.
    attachMentions(sender, content, model, replyToEvent);

    attachRelation(content, relation);
    if (replyToEvent) {
        addReplyToMessageContent(content, replyToEvent);
    }

    return content;
}

// exported for tests
export function isQuickReaction(model: EditorModel): boolean {
    const parts = model.parts;
    if (parts.length == 0) return false;
    const text = textSerialize(model);
    // shortcut takes the form "+:emoji:" or "+ :emoji:""
    // can be in 1 or 2 parts
    if (parts.length <= 2) {
        const hasShortcut = text.startsWith("+") || text.startsWith("+ ");
        const emojiMatch = text.match(getEmojiRegex());
        if (hasShortcut && emojiMatch && emojiMatch.length == 1) {
            return emojiMatch[0] === text.substring(1) || emojiMatch[0] === text.substring(2);
        }
    }
    return false;
}

interface ISendMessageComposerProps extends MatrixClientProps {
    room: Room;
    uploadVm: RoomUploadViewModel;
    placeholder?: string;
    relation?: IEventRelation;
    replyToEvent?: MatrixEvent;
    disabled?: boolean;
    onChange?(model: EditorModel): void;
    toggleStickerPickerOpen: () => void;
    urlPreviewVm: MessageComposerUrlPreviewViewModel;
}

interface ISendMessageActionProps {
    /**
     * The composer's URL previews to bundle with the message, or undefined if URL previews are
     * turned off for the sender.
     */
    urlPreviewSnapshot: MessageComposerUrlPreviewSnapshot | undefined;
}

// The height of about six lines of text, from which the composer can be opened bigger.
const LONG_TEXT_HEIGHT_PX = 6 * 18 + 6;

interface ISendMessageComposerState {
    /** Telemat: the text is long, so the box can be opened bigger, like Telegram's. */
    overflowing: boolean;
    expanded: boolean;
    hasText: boolean;
}

export class SendMessageComposer extends React.Component<ISendMessageComposerProps, ISendMessageComposerState> {
    public state: ISendMessageComposerState = { overflowing: false, expanded: false, hasText: false };
    private rootRef = createRef<HTMLDivElement>();

    public static contextType = RoomContext;
    declare public context: React.ContextType<typeof RoomContext>;

    private readonly prepareToEncrypt?: DebouncedFunc<() => void>;
    private readonly editorRef = createRef<BasicMessageComposer>();
    private model: EditorModel;
    private currentlyComposedEditorState: SerializedPart[] | null = null;
    private dispatcherRef?: string;
    private sendHistoryManager: SendHistoryManager;
    private unmounted = false;
    private removeFromUndoSend?: () => void;

    public constructor(props: ISendMessageComposerProps, context: React.ContextType<typeof RoomContext>) {
        super(props, context);

        if (this.props.mxClient.getCrypto() && this.props.mxClient.isRoomEncrypted(this.props.room.roomId)) {
            this.prepareToEncrypt = throttle(
                () => {
                    this.props.mxClient.getCrypto()?.prepareToEncrypt(this.props.room);
                },
                60000,
                { leading: true, trailing: false },
            );
        }

        const partCreator = new CommandPartCreator(this.props.room, this.props.mxClient);
        this.model = new EditorModel([], partCreator);
        this.sendHistoryManager = new SendHistoryManager(this.props.room.roomId, "mx_cider_history_");
    }

    public componentDidMount(): void {
        this.unmounted = false;
        window.addEventListener("beforeunload", this.saveStoredEditorState);
        this.dispatcherRef = dis.register(this.onAction);

        // Restore the draft here rather than in the constructor, as another composer for the same room
        // may be unmounting in this same render (e.g. the right panel timeline when a call ends), and it
        // only saves its draft in componentWillUnmount, which React runs before componentDidMount,
        // but after our constructor.
        const parts = this.restoreStoredEditorState(this.model.partCreator);
        if (parts) {
            this.model.reset(parts);
        }

        this.removeFromUndoSend = undoSend.addComposer(this.editorStateKey, this.takeBack);

        // Telemat: the draft kept the same on the user's other devices and tabs.
        if (!this.isThreadComposer) {
            draftSync.noteText(this.props.room.roomId, textSerialize(this.model));
            draftSync.on(DRAFT_UPDATE_EVENT, this.onRemoteDraft);
        }
    }

    /** Telemat: a message whose sending was undone, before what was typed since. */
    private takeBack = ({ parts, replyEventId }: UndoneDraft): void => {
        this.model.reset(joinParts(parts, this.model.serializeParts()));
        const event = replyEventId && !this.props.replyToEvent && this.props.room.findEventById(replyEventId);
        if (event) {
            dis.dispatch({ action: "reply_to_event", event, context: this.context.timelineRenderingType });
        }
        this.editorRef.current?.focus();
    };

    private get isThreadComposer(): boolean {
        return this.props.relation?.rel_type === THREAD_RELATION_TYPE.name;
    }

    /** A draft from another device: taken only over what came from there before, or nothing, not what's typed here. */
    private onRemoteDraft = ({ roomId, previousText, text }: RemoteDraft): void => {
        if (roomId !== this.props.room.roomId || this.isThreadComposer) return;
        const current = textSerialize(this.model);
        if (current.trim() && current !== previousText) return;
        this.model.reset(draftParts(text) as SerializedPart[]);
    };

    public componentDidUpdate(prevProps: ISendMessageComposerProps): void {
        const replyingToThread = this.props.relation?.key === THREAD_RELATION_TYPE.name;
        const differentEventTarget = this.props.relation?.event_id !== prevProps.relation?.event_id;

        const threadChanged = replyingToThread && differentEventTarget;
        if (threadChanged) {
            const partCreator = new CommandPartCreator(this.props.room, this.props.mxClient);
            const parts = this.restoreStoredEditorState(partCreator) || [];
            this.model.reset(parts);
            this.editorRef.current?.focus();
            this.removeFromUndoSend?.();
            this.removeFromUndoSend = undoSend.addComposer(this.editorStateKey, this.takeBack);
        }
    }

    private onKeyDown = (event: KeyboardEvent): void => {
        // ignore any keypress while doing IME compositions
        if (this.editorRef.current?.isComposing(event)) {
            return;
        }
        const replyingToThread = this.props.relation?.key === THREAD_RELATION_TYPE.name;
        const action = getKeyBindingsManager().getMessageComposerAction(event);
        switch (action) {
            case KeyBindingAction.SendMessage: {
                // Telemat: on phones the text stays focused while recording, see BasicMessageComposer.
                if (this.props.disabled) return event.preventDefault();
                const urlPreviewSnapshot = this.props.urlPreviewVm.getSnapshotForSending();
                void this.sendMessage({ urlPreviewSnapshot });
                event.preventDefault();
                break;
            }
            case KeyBindingAction.SelectPrevSendHistory:
            case KeyBindingAction.SelectNextSendHistory: {
                // Try select composer history
                const selected = this.selectSendHistory(action === KeyBindingAction.SelectPrevSendHistory);
                if (selected) {
                    // We're selecting history, so prevent the key event from doing anything else
                    event.preventDefault();
                }
                break;
            }
            case KeyBindingAction.ShowStickerPicker: {
                if (!SettingsStore.getValue("MessageComposerInput.showStickersButton")) {
                    return; // Do nothing if there is no Stickers button
                }
                this.props.toggleStickerPickerOpen();
                event.preventDefault();
                break;
            }
            case KeyBindingAction.EditPrevMessage:
                // selection must be collapsed and caret at start
                if (this.editorRef.current?.isSelectionCollapsed() && this.editorRef.current?.isCaretAtStart()) {
                    const events = this.context.liveTimeline
                        ?.getEvents()
                        .concat(replyingToThread ? [] : this.props.room.getPendingEvents());
                    const editEvent = events
                        ? findEditableEvent({
                              events,
                              isForward: false,
                              matrixClient: MatrixClientPeg.safeGet(),
                          })
                        : undefined;
                    if (editEvent) {
                        // We're selecting history, so prevent the key event from doing anything else
                        event.preventDefault();
                        dis.dispatch({
                            action: Action.EditEvent,
                            event: editEvent,
                            timelineRenderingType: this.context.timelineRenderingType,
                        });
                    }
                }
                break;
            case KeyBindingAction.CancelReplyOrEdit:
                if (!!this.context.replyToEvent) {
                    dis.dispatch({
                        action: "reply_to_event",
                        event: null,
                        context: this.context.timelineRenderingType,
                    });
                    event.preventDefault();
                    event.stopPropagation();
                }
                break;
        }
    };

    // we keep sent messages/commands in a separate history (separate from undo history)
    // so you can alt+up/down in them
    private selectSendHistory(up: boolean): boolean {
        const delta = up ? -1 : 1;
        // True if we are not currently selecting history, but composing a message
        if (this.sendHistoryManager.currentIndex === this.sendHistoryManager.history.length) {
            // We can't go any further - there isn't any more history, so nop.
            if (!up) {
                return false;
            }
            this.currentlyComposedEditorState = this.model.serializeParts();
        } else if (
            this.currentlyComposedEditorState &&
            this.sendHistoryManager.currentIndex + delta === this.sendHistoryManager.history.length
        ) {
            // True when we return to the message being composed currently
            this.model.reset(this.currentlyComposedEditorState);
            this.sendHistoryManager.currentIndex = this.sendHistoryManager.history.length;
            return true;
        }
        const { parts, replyEventId } = this.sendHistoryManager.getItem(delta);
        dis.dispatch({
            action: "reply_to_event",
            event: replyEventId ? this.props.room.findEventById(replyEventId) : null,
            context: this.context.timelineRenderingType,
        });
        if (parts) {
            this.model.reset(parts);
            this.editorRef.current?.focus();
        }
        return true;
    }

    private sendQuickReaction(): void {
        const timeline = this.context.liveTimeline;
        if (!timeline) return;
        const events = timeline.getEvents();
        const reaction = this.model.parts[1].text;
        for (let i = events.length - 1; i >= 0; i--) {
            if (events[i].getType() === EventType.RoomMessage) {
                let shouldReact = true;
                const lastMessage = events[i];
                const userId = MatrixClientPeg.safeGet().getSafeUserId();
                const messageReactions = this.props.room.relations.getChildEventsForEvent(
                    lastMessage.getId()!,
                    RelationType.Annotation,
                    EventType.Reaction,
                );

                // if we have already sent this reaction, don't redact but don't re-send
                if (messageReactions) {
                    const myReactionEvents =
                        messageReactions.getAnnotationsBySender()?.[userId] || new Set<MatrixEvent>();
                    const myReactionKeys = [...myReactionEvents]
                        .filter((event) => !event.isRedacted())
                        .map((event) => event.getRelation()?.key);
                    shouldReact = !myReactionKeys.includes(reaction);
                }
                if (shouldReact) {
                    void MatrixClientPeg.safeGet().sendEvent(lastMessage.getRoomId()!, EventType.Reaction, {
                        "m.relates_to": {
                            rel_type: RelationType.Annotation,
                            event_id: lastMessage.getId()!,
                            key: reaction,
                        },
                    });
                    dis.dispatch({ action: "message_sent" });
                }
                break;
            }
        }
    }

    /*
     * The URL preview VM snapshot before the composer is cleared
     */
    /**
     * Has the homeserver send the composed message later, like Telegram's scheduled messages; the composer is cleared
     * as when sending. Slash commands are sent as text.
     */
    public async scheduleMessage(sendAt: number): Promise<void> {
        const model = this.model;
        const hasAttachments = composerAttachments.get(this.attachmentsKey).length > 0;
        if (model.isEmpty) {
            if (hasAttachments) await this.sendWithAttachments(undefined, [], sendAt);
            return;
        }
        const replyToEvent = this.props.replyToEvent;
        const content = createMessageContent(
            this.props.mxClient.getSafeUserId(),
            model,
            replyToEvent,
            this.props.relation,
        );
        if (!content.body.trim() && !hasAttachments) return;
        const clearComposer = (): void => {
            model.reset([]);
            this.editorRef.current?.clearUndoHistory();
            this.editorRef.current?.focus();
            this.clearStoredEditorState();
        };
        if (hasAttachments) {
            // Uploading takes a while, in which the next message can be written.
            const parts = model.serializeParts();
            clearComposer();
            return this.sendWithAttachments(content, parts, sendAt);
        }
        const threadId =
            this.props.relation?.rel_type === THREAD_RELATION_TYPE.name ? this.props.relation.event_id! : null;
        await scheduledMessages.schedule(this.props.mxClient, this.props.room.roomId, threadId, [content], sendAt);
        clearComposer();
        if (replyToEvent) {
            dis.dispatch({ action: "reply_to_event", event: null, context: this.context.timelineRenderingType });
        }
    }

    public async sendMessage({ urlPreviewSnapshot }: ISendMessageActionProps): Promise<void> {
        const model = this.model;
        const hasAttachments = composerAttachments.get(this.attachmentsKey).length > 0;

        if (model.isEmpty) {
            if (hasAttachments) await this.sendWithAttachments();
            return;
        }

        const posthogEvent: ComposerEvent = {
            eventName: "Composer",
            isEditing: false,
            messageType: "Text",
            isReply: !!this.props.replyToEvent,
            inThread: this.props.relation?.rel_type === THREAD_RELATION_TYPE.name,
        };
        if (posthogEvent.inThread && this.props.relation!.event_id) {
            const threadRoot = this.props.room.findEventById(this.props.relation!.event_id);
            posthogEvent.startsThread = threadRoot?.getThread()?.events.length === 1;
        }
        PosthogAnalytics.instance.trackEvent<ComposerEvent>(posthogEvent);

        // Replace emoticon at the end of the message
        if (SettingsStore.getValue("MessageComposerInput.autoReplaceEmoji")) {
            const indexOfLastPart = model.parts.length - 1;
            const positionInLastPart = model.parts[indexOfLastPart].text.length;
            this.editorRef.current?.replaceEmoticon(
                new DocumentPosition(indexOfLastPart, positionInLastPart),
                REGEX_EMOTICON,
            );
        }

        const replyToEvent = this.props.replyToEvent;
        let shouldSend = true;
        let content: RoomMessageEventContent | null = null;

        if (!containsEmote(model) && isSlashCommand(this.model)) {
            const [cmd, args, commandText] = getSlashCommand(this.props.room.roomId, this.model);
            if (cmd) {
                const threadId =
                    this.props.relation?.rel_type === THREAD_RELATION_TYPE.name ? this.props.relation?.event_id : null;

                let commandSuccessful: boolean;
                [content, commandSuccessful] = await runSlashCommand(
                    MatrixClientPeg.safeGet(),
                    cmd,
                    args,
                    this.props.room.roomId,
                    threadId ?? null,
                );
                if (!commandSuccessful) {
                    return; // errored
                }

                if (
                    content &&
                    [CommandCategories.messages as string, CommandCategories.effects as string].includes(cmd.category)
                ) {
                    // Attach any mentions which might be contained in the command content.
                    attachMentions(this.props.mxClient.getSafeUserId(), content, model, replyToEvent);
                    attachRelation(content, this.props.relation);
                    if (replyToEvent) {
                        addReplyToMessageContent(content, replyToEvent);
                    }
                } else {
                    shouldSend = false;
                }
            } else {
                const sendAnyway = await shouldSendAnyway(commandText);
                // re-focus the composer after QuestionDialog is closed
                dis.dispatch({
                    action: Action.FocusAComposer,
                    context: this.context.timelineRenderingType,
                });
                // if !sendAnyway bail to let the user edit the composer and try again
                if (!sendAnyway) return;
            }
        }

        if (!hasAttachments && isQuickReaction(model)) {
            shouldSend = false;
            this.sendQuickReaction();
        }

        const clearComposerAndPushHistory = (): void => {
            this.sendHistoryManager.save(model, replyToEvent);
            // clear composer
            model.reset([]);
            this.editorRef.current?.clearUndoHistory();
            this.editorRef.current?.focus();
            this.clearStoredEditorState();
            if (shouldSend && SettingsStore.getValue("scrollToBottomOnMessageSent")) {
                dis.dispatch({
                    action: "scroll_to_bottom",
                    timelineRenderingType: this.context.timelineRenderingType,
                });
            }
        };

        if (shouldSend) {
            const { roomId } = this.props.room;
            if (!content) {
                content = createMessageContent(
                    this.props.mxClient.getSafeUserId(),
                    model,
                    replyToEvent,
                    this.props.relation,
                );
            }

            // don't bother sending an empty message
            if (!content.body.trim() && !hasAttachments) return;

            // must be read before the composer is cleared out from under us
            const messageHasLinks = linksIn(this.model.contentPlainText).size !== 0;

            // clear composer first so the user doesn't actually see the delay of attach URL preview image files
            const parts = model.serializeParts();
            clearComposerAndPushHistory();
            if (hasAttachments) return this.sendWithAttachments(content, parts);
            if (
                await attachUrlPreviews(
                    this.props.mxClient,
                    this.props.room,
                    urlPreviewSnapshot,
                    content,
                    messageHasLinks,
                )
            ) {
                return;
            }

            if (SettingsStore.getValue("Performance.addSendMessageTimingMetadata")) {
                decorateStartSendingTime(content);
            }

            const threadId =
                this.props.relation?.rel_type === THREAD_RELATION_TYPE.name ? this.props.relation.event_id : null;

            // Telemat: it waits a few seconds, and an "Undo" brings it back here.
            const heldAs = undoSend.prepare(this.props.room, this.editorStateKey, {
                parts,
                replyEventId: replyToEvent?.getId(),
            });
            const prom = doMaybeLocalRoomAction(
                roomId,
                (actualRoomId: string) =>
                    this.props.mxClient.sendMessage(actualRoomId, threadId ?? null, content!, ...heldAs),
                this.props.mxClient,
            );
            if (replyToEvent) {
                // Clear reply_to_event as we put the message into the queue
                // if the send fails, retry will handle resending.
                dis.dispatch({
                    action: "reply_to_event",
                    event: null,
                    context: this.context.timelineRenderingType,
                });
            }
            dis.dispatch({ action: "message_sent" });
            CHAT_EFFECTS.forEach((effect) => {
                if (containsEmoji(content!, effect.emojis)) {
                    // For initial threads launch, chat effects are disabled
                    // see #19731
                    const isNotThread = this.props.relation?.rel_type !== THREAD_RELATION_TYPE.name;
                    if (isNotThread) {
                        dis.dispatch({ action: `effects.${effect.command}` });
                    }
                }
            });
            if (SettingsStore.getValue("Performance.addSendMessageTimingMetadata")) {
                void prom.then((resp) => {
                    sendRoundTripMetric(this.props.mxClient, roomId, resp.event_id);
                });
            }
        } else {
            clearComposerAndPushHistory();
        }
    }

    private get attachmentsKey(): string {
        return attachmentsKey(this.props.room.roomId, this.props.relation);
    }

    /** Sends the attached files, with the text, if any; if none could be sent, everything is back in the composer. */
    private async sendWithAttachments(
        text?: RoomMessageEventContent,
        parts: SerializedPart[] = [],
        sendAt?: number,
    ): Promise<void> {
        const { room, relation, replyToEvent, mxClient } = this.props;
        const context = this.context.timelineRenderingType;
        const sending = sendAttached({ client: mxClient, roomId: room.roomId, relation, replyToEvent, text, sendAt });
        if (replyToEvent) dis.dispatch({ action: "reply_to_event", event: null, context });
        if (sendAt === undefined && SettingsStore.getValue("scrollToBottomOnMessageSent")) {
            dis.dispatch({ action: "scroll_to_bottom", timelineRenderingType: context });
        }
        if (await sending) return;

        if (this.model.isEmpty) this.model.reset(parts);
        if (this.unmounted) {
            this.saveStoredEditorState();
        } else if (replyToEvent) {
            dis.dispatch({ action: "reply_to_event", event: replyToEvent, context });
        }
    }

    public componentWillUnmount(): void {
        this.unmounted = true;
        this.removeFromUndoSend?.();
        draftSync.off(DRAFT_UPDATE_EVENT, this.onRemoteDraft);
        dis.unregister(this.dispatcherRef);
        window.removeEventListener("beforeunload", this.saveStoredEditorState);
        this.saveStoredEditorState();
    }

    private get editorStateKey(): string {
        let key = EDITOR_STATE_STORAGE_PREFIX + this.props.room.roomId;
        if (this.props.relation?.rel_type === THREAD_RELATION_TYPE.name) {
            key += `_${this.props.relation.event_id}`;
        }
        return key;
    }

    private clearStoredEditorState(): void {
        localStorage.removeItem(this.editorStateKey);
    }

    private restoreStoredEditorState(partCreator: PartCreator): Part[] | null {
        const replyingToThread = this.props.relation?.key === THREAD_RELATION_TYPE.name;
        if (replyingToThread) {
            return null;
        }

        const json = localStorage.getItem(this.editorStateKey);
        if (json) {
            try {
                const { parts: serializedParts, replyEventId } = JSON.parse(json);
                const parts: Part[] = serializedParts.map((p: SerializedPart) => partCreator.deserializePart(p));
                if (replyEventId) {
                    dis.dispatch({
                        action: "reply_to_event",
                        event: this.props.room.findEventById(replyEventId),
                        context: this.context.timelineRenderingType,
                    });
                }
                return parts;
            } catch (e) {
                logger.error(e);
            }
        }

        return null;
    }

    // should save state when editor has contents or reply is open
    private shouldSaveStoredEditorState = (): boolean => {
        return !this.model.isEmpty || !!this.props.replyToEvent;
    };

    private saveStoredEditorState = (): void => {
        if (this.shouldSaveStoredEditorState()) {
            const item = SendHistoryManager.createItem(this.model, this.props.replyToEvent);
            localStorage.setItem(this.editorStateKey, JSON.stringify(item));
        } else {
            this.clearStoredEditorState();
        }
    };

    private onAction = (payload: ActionPayload): void => {
        // don't let the user into the composer if it is disabled - all of these branches lead
        // to the cursor being in the composer
        if (this.props.disabled) return;

        switch (payload.action) {
            case "reply_to_event":
            case Action.FocusSendMessageComposer:
                if ((payload.context ?? TimelineRenderingType.Room) === this.context.timelineRenderingType) {
                    this.editorRef.current?.focus();
                }
                break;
            case Action.ComposerInsert:
                if (payload.timelineRenderingType !== this.context.timelineRenderingType) break;
                if (payload.composerType !== ComposerType.Send) break;

                if (payload.userId) {
                    this.editorRef.current?.insertMention(payload.userId);
                } else if (payload.event) {
                    this.editorRef.current?.insertQuotedMessage(payload.event);
                } else if (payload.text) {
                    this.editorRef.current?.insertPlaintext(payload.text, payload.isApart);
                }
                break;
        }
    };

    private onPaste = (event: Event | SyntheticEvent, data: DataTransfer): boolean => {
        // Prioritize text on the clipboard over files if RTF is present as Office on macOS puts a bitmap
        // in the clipboard as well as the content being copied. Modern versions of Office seem to not do this anymore.
        // We check text/rtf instead of text/plain as when copy+pasting a file from Finder or Gnome Image Viewer
        // it puts the filename in as text/plain which we want to ignore.
        if (data.files.length && !data.types.includes("text/rtf")) {
            void this.props.uploadVm.initiateViaDataTransfer(data);
            return true; // to skip internal onPaste handler
        }

        // Safari `Insert from iPhone or iPad`
        // data.getData("text/html") returns a string like: <img src="blob:https://...">
        if (data.types.includes("text/html")) {
            const imgElementStr = data.getData("text/html");
            const parser = new DOMParser();
            const imgDoc = parser.parseFromString(imgElementStr, "text/html");

            if (
                imgDoc.getElementsByTagName("img").length !== 1 ||
                !imgDoc.querySelector("img")?.src.startsWith("blob:") ||
                imgDoc.childNodes.length !== 1
            ) {
                console.log("Failed to handle pasted content as Safari inserted content");

                // Fallback to internal onPaste handler
                return false;
            }
            const imgSrc = imgDoc.querySelector("img")!.src;

            fetch(imgSrc).then(
                (response) => {
                    response.blob().then(
                        (imgBlob) => {
                            const type = imgBlob.type;
                            const safetype = getBlobSafeMimeType(type);
                            const ext = type.split("/")[1];
                            const parts = response.url.split("/");
                            const filename = parts[parts.length - 1];
                            const file = new File([imgBlob], filename + "." + ext, { type: safetype });
                            void this.props.uploadVm.initiateViaInputFiles([file]);
                        },
                        (error) => {
                            console.log(error);
                        },
                    );
                },
                (error) => {
                    console.log(error);
                },
            );

            // Skip internal onPaste handler
            return true;
        }

        return false;
    };

    private onChange = (selection?: Caret, inputType?: string, diff?: IDiff): void => {
        // We call this in here rather than onKeyDown as that would trip it on global shortcuts e.g. Ctrl-k also
        if (!!diff) {
            this.prepareToEncrypt?.();
        }

        this.props.onChange?.(this.model);
        if (!this.isThreadComposer) draftSync.publish(this.props.room.roomId, textSerialize(this.model));
        requestAnimationFrame(() => this.measureOverflow(!!inputType));
    };

    private measureOverflow(byTyping = false): void {
        const input = this.rootRef.current?.querySelector<HTMLElement>(".mx_BasicMessageComposer_input");
        if (!input) return;
        // From about six lines, like Telegram's, before the box starts to scroll.
        const overflowing = input.scrollHeight > LONG_TEXT_HEIGHT_PX || input.scrollHeight > input.clientHeight + 4;
        // Once sent, the box closes again.
        const expanded = this.state.expanded && (byTyping || !this.model.isEmpty);
        const hasText = !this.model.isEmpty;
        if (
            overflowing !== this.state.overflowing ||
            expanded !== this.state.expanded ||
            hasText !== this.state.hasText
        ) {
            this.setState({ overflowing, expanded, hasText });
        }
    }

    private toggleExpanded = (ev: React.MouseEvent): void => {
        ev.stopPropagation();
        this.setState({ expanded: !this.state.expanded }, () => {
            this.editorRef.current?.focus();
            this.measureOverflow(true);
        });
    };

    public openFullScreen(): void {
        this.setState({ expanded: true }, () => this.editorRef.current?.focus());
    }

    private focusComposer = (): void => {
        this.editorRef.current?.focus();
    };

    public render(): React.ReactNode {
        const threadId =
            this.props.relation?.rel_type === THREAD_RELATION_TYPE.name ? this.props.relation.event_id : undefined;
        return (
            <div
                ref={this.rootRef}
                className={"mx_SendMessageComposer" + (this.state.expanded ? " mx_SendMessageComposer_expanded" : "")}
                onClick={this.focusComposer}
                onKeyDown={this.onKeyDown}
            >
                {(this.state.overflowing || this.state.expanded || (isPhone() && this.state.hasText)) && (
                    <button
                        type="button"
                        className="mx_SendMessageComposer_expand"
                        aria-label={this.state.expanded ? "Make the text box smaller" : "Make the text box bigger"}
                        title={this.state.expanded ? "Smaller" : "Bigger"}
                        onMouseDown={(ev) => ev.preventDefault()}
                        onClick={this.toggleExpanded}
                    >
                        {this.state.expanded ? <CollapseIcon /> : <ExpandIcon />}
                    </button>
                )}
                <BasicMessageComposer
                    onChange={this.onChange}
                    ref={this.editorRef}
                    model={this.model}
                    room={this.props.room}
                    threadId={threadId}
                    label={this.props.placeholder}
                    placeholder={this.props.placeholder}
                    onPaste={this.onPaste}
                    disabled={this.props.disabled}
                />
            </div>
        );
    }
}

function SendMessageComposerWrapped(
    props: Omit<ISendMessageComposerProps, "mxClient" | "uploadVm"> &
        RefAttributes<InstanceType<typeof SendMessageComposer>>,
): ReactElement {
    const client = useMatrixClientContext();
    const uploadVm = useRoomUploadViewModel();
    return <SendMessageComposer {...props} mxClient={client} uploadVm={uploadVm} />;
}

export default SendMessageComposerWrapped;
