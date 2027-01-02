/*
Copyright 2026 Element Creations Ltd.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { CheckIcon, UserProfileIcon } from "@vector-im/compound-design-tokens/assets/web/icons";
import { SDKContextClass } from "../../contexts/SDKContextClass.ts";
import {
    BaseViewModel,
    RoomNotifState,
    type RoomListItemViewSnapshot,
    type RoomListItemViewActions,
    type Section,
    type TelematMenuItem,
    type TelematPersonChat,
    type UserStatus,
} from "@element-hq/web-shared-components";
import { ClientEvent, KnownMembership, RoomEvent } from "matrix-js-sdk/src/matrix";
import { isEqual } from "lodash";
import { CallType } from "matrix-js-sdk/src/webrtc/call";
import { logger } from "matrix-js-sdk/src/logger";

import type { Room, MatrixClient, RoomMember, ClientEventHandlerMap } from "matrix-js-sdk/src/matrix";
import type { RoomNotificationState } from "../../stores/notifications/RoomNotificationState";
import { RoomNotificationStateStore } from "../../stores/notifications/RoomNotificationStateStore";
import { NotificationStateEvents } from "../../stores/notifications/NotificationState";
import { MessagePreviewStore } from "../../stores/message-preview";
import { DefaultTagID } from "../../stores/room-list-v3/skip-list/tag";
import DMRoomMap from "../../utils/DMRoomMap";
import SettingsStore from "../../settings/SettingsStore";
import { NotificationLevel } from "../../stores/notifications/NotificationLevel";
import { hasAccessToNotificationMenu, hasAccessToOptionsMenu } from "./utils";
import { EchoChamber } from "../../stores/local-echo/EchoChamber";
import { PROPERTY_UPDATED } from "../../stores/local-echo/GenericEchoChamber";
import { CachedRoomKey } from "../../stores/local-echo/RoomEchoChamber";
import { RoomNotifState as ElementRoomNotifState } from "../../RoomNotifs";
import { shouldShowComponent } from "../../customisations/helpers/UIComponents";
import { UIComponent } from "../../settings/UIFeature";
import { CallStore, CallStoreEvent } from "../../stores/CallStore";
import { clearRoomNotification, setMarkedUnreadState } from "../../utils/notifications";
import { tagRoom } from "../../utils/room/tagRoom";
import { UPDATE_EVENT } from "../../stores/AsyncStore";
import { keepIfSame } from "../../utils/keepIfSame";
import dispatcher from "../../dispatcher/dispatcher";
import { Action } from "../../dispatcher/actions";
import type { ViewRoomPayload } from "../../dispatcher/payloads/ViewRoomPayload";
import PosthogTrackers from "../../PosthogTrackers";
import { type Call, CallEvent } from "../../models/Call";
import type RoomListStoreV3 from "../../stores/room-list-v3/RoomListStoreV3";
import { getCustomSectionData, isDefaultSectionTag } from "../../stores/room-list-v3/section";
import { _t } from "../../languageHandler";
import { fetchUserStatus } from "../../utils/userStatus";
import { type Community } from "../../telemat/communities";
import { drafts, DRAFTS_UPDATE_EVENT } from "../../telemat/drafts";
import { lastActivityTime } from "../../telemat/lastActivity";
import { calm, CALM_UPDATE_EVENT } from "../../telemat/calm";
import { isBirthdayToday } from "../../telemat/birthdays";
import { isOneToOne, personName, unfoldedPeople } from "../../telemat/people";
import {
    ACCOUNT_PROFILES_UPDATE_EVENT,
    accountLabel,
    accountPhoto,
    accountProfiles,
} from "../../telemat/accountProfiles";
import { communityItems, personalItems } from "../../telemat/chatMenu";
import { chatOrigin } from "../../telemat/origin";
import { typingText, watchTyping } from "../../telemat/typing";
import { reminders } from "../../telemat/reminders";
import { snackbar } from "../../telemat/snackbar";
import { isUnanswered } from "../../telemat/unanswered";
import { startAnonymousViewing } from "../../telemat/anonymousViewing";
import { showSamePersonPicker } from "../../components/views/dialogs/TelematSamePersonDialog";

/**
 * View section type without `isSelected` field
 */
type Sections = Array<Omit<Section, "isSelected">>;

interface RoomItemProps {
    room: Room;
    client: MatrixClient;
    roomListStore: RoomListStoreV3;
    /** Unfolds or folds the community this item is the row of (Telemat). */
    onToggleCommunity?: () => void;
}

/**
 * View model for an individual room list item.
 * Manages per-room subscriptions and updates only when this specific room's data changes.
 * Implements RoomListItemViewActions to provide interaction callbacks.
 */
export class RoomListItemViewModel
    extends BaseViewModel<RoomListItemViewSnapshot, RoomItemProps>
    implements RoomListItemViewActions
{
    private notifState: RoomNotificationState;
    /**
     * Track the current call for this room to manager listeners
     */
    private currentCall: Call | null = null;
    /**
     * The sections available in the "Move to section" submenu (tag + display name), identical
     * for every update of this item. Computing it reads the custom section settings, so it is
     * built once and rebuilt only when those settings change (see {@link onCustomSectionsChange})
     * rather than on every snapshot rebuild; only the per-room isSelected flag is derived per
     * snapshot (see {@link buildSections}).
     */
    private availableSections: Sections;

    /**
     * The user ID of the other user if this room is a DM, used to show their user status.
     */
    private readonly dmUserId?: string;

    /** The chats of the person this item is the row of, when they have several (Telemat). */
    private personChats?: Room[];
    /** The last messages of these chats, and what stops following them (Telemat). */
    private personPreviews = new Map<string, string | undefined>();
    private unfollowPerson: (() => void)[] = [];

    public constructor(props: RoomItemProps) {
        // Get notification state first so we can generate a complete initial snapshot
        const notifState = RoomNotificationStateStore.instance.getRoomState(props.room);
        const availableSections = RoomListItemViewModel.computeAvailableSections(props.roomListStore);
        const initialItem = RoomListItemViewModel.generateItemSync(
            props.room,
            props.client,
            notifState,
            availableSections,
        );
        super(props, initialItem);

        this.notifState = notifState;
        this.availableSections = availableSections;

        // Subscribe to notification state changes for this room
        this.disposables.trackListener(this.notifState, NotificationStateEvents.Update, this.onNotificationChanged);

        // Subscribe to changes of the room's notification setting (all messages, mentions only, ...).
        // The notification state above does not report a change between the non-mute settings.
        this.disposables.trackListener(
            EchoChamber.forRoom(props.room),
            PROPERTY_UPDATED,
            this.onEchoChamberPropertyUpdated,
        );

        // Telemat: "typing…" in place of the last message while someone types, like Telegram.
        this.disposables.track(
            watchTyping(props.client, props.room.roomId, () => void this.loadAndSetMessagePreview()),
        );

        // Subscribe to message preview changes for this specific room
        this.disposables.trackListener(
            MessagePreviewStore.instance,
            MessagePreviewStore.getPreviewChangedEventName(props.room),
            this.onMessagePreviewChanged,
        );

        // Telemat: an unsent message is shown instead of the last one.
        this.disposables.trackListener(drafts, DRAFTS_UPDATE_EVENT, (...args: unknown[]) => {
            const chats = this.personChats ?? [this.props.room];
            if (chats.some((chat) => chat.roomId === args[0])) void this.loadAndSetMessagePreview();
        });

        // Subscribe to settings changes for message preview toggle
        const settingsWatchRef = SettingsStore.watchSetting(
            "RoomList.showMessagePreview",
            null,
            this.onMessagePreviewSettingChanged,
        );
        this.disposables.track(() => {
            SettingsStore.unwatchSetting(settingsWatchRef);
        });

        // Telemat: dots for the numbers, or no previews.
        this.disposables.trackListener(calm, CALM_UPDATE_EVENT, () => {
            this.updateItem();
            void this.loadAndSetMessagePreview();
        });

        // Subscribe to settings changes for section toggle
        const settingsShowSectionsRef = SettingsStore.watchSetting(
            "RoomList.showSections",
            null,
            this.onShowSectionsChange,
        );
        this.disposables.track(() => SettingsStore.unwatchSetting(settingsShowSectionsRef));

        // Subscribe to call state changes
        this.disposables.trackListener(CallStore.instance, CallStoreEvent.Call, this.onCallStateChanged);
        // If there is an active call for this room, listen to participant changes
        this.listenToCallParticipants();

        // Subscribe to room-specific events
        this.disposables.trackListener(props.room, RoomEvent.Name, this.onRoomChanged);
        this.disposables.trackListener(props.room, RoomEvent.Tags, this.onRoomChanged);

        // Rebuild the available sections when their order changes or when one is created/renamed/removed
        const orderSectionsRef = SettingsStore.watchSetting("RoomList.OrderedCustomSections", null, () =>
            this.onCustomSectionsChange(),
        );
        const sectionDataRef = SettingsStore.watchSetting("RoomList.CustomSectionData", null, () =>
            this.onCustomSectionsChange(),
        );
        this.disposables.track(() => {
            SettingsStore.unwatchSetting(orderSectionsRef);
            SettingsStore.unwatchSetting(sectionDataRef);
        });

        // Load message preview asynchronously (sync data is already complete)
        void this.loadAndSetMessagePreview();

        // If this room is a DM, show the MSC4426 user status of the other user
        this.dmUserId = DMRoomMap.shared().getUserIdForRoomId(props.room.roomId) ?? undefined;
        if (this.dmUserId) {
            props.client.on(ClientEvent.UserProfileUpdate, this.onUserProfileUpdate);
            this.disposables.track(() => {
                props.client.off(ClientEvent.UserProfileUpdate, this.onUserProfileUpdate);
            });

            this.updateUserStatus();
        }
    }

    public dispose(): void {
        super.dispose();
        this.unfollowPerson.forEach((stop) => stop());
        this.currentCall?.off(CallEvent.Participants, this.onCallParticipantsChanged);
        this.currentCall?.off(CallEvent.CallTypeChanged, this.onCallTypeChanged);
    }

    private onNotificationChanged = (): void => {
        this.updateItem();
    };

    private onEchoChamberPropertyUpdated = (key: unknown): void => {
        if (key === CachedRoomKey.NotificationVolume) this.updateItem();
    };

    private onMessagePreviewChanged = (): void => {
        void this.loadAndSetMessagePreview();
    };

    private onMessagePreviewSettingChanged = (): void => {
        void this.loadAndSetMessagePreview();
    };

    private readonly onShowSectionsChange = (): void => {
        const areSectionsEnabled = SettingsStore.getValue("RoomList.showSections");
        this.snapshot.merge({ areSectionsEnabled });
    };

    /**
     * Handler for call participant changes. Only updates the item if the call moves between having participants and not having participants, to avoid unnecessary updates.
     * @param participants The current call participants
     */
    private onCallParticipantsChanged = (participants: Map<RoomMember, Set<string>>): void => {
        const hasCall = Boolean(this.snapshot.current.notification.callType);
        // There is already an active call, we don't need to update the item
        if (hasCall && participants.size > 0) return;

        this.updateItem();
    };

    /**
     * Handler for call type changes. Only updates the item if the call type is actually present in the snapshot.
     */
    private onCallTypeChanged = (): void => {
        if (this.snapshot.current.notification.callType !== undefined) this.updateItem();
    };

    /**
     * Listen to participant changes for the current call in this room (if any) to trigger updates when participants join/leave the call.
     */
    private listenToCallParticipants(): void {
        const call = CallStore.instance.getCall(this.props.room.roomId);

        // Remove listeners from previous call (if any) and add to new call to track changes
        if (call !== this.currentCall) {
            this.currentCall?.off(CallEvent.Participants, this.onCallParticipantsChanged);
            this.currentCall?.off(CallEvent.CallTypeChanged, this.onCallTypeChanged);
            call?.on(CallEvent.Participants, this.onCallParticipantsChanged);
            call?.on(CallEvent.CallTypeChanged, this.onCallTypeChanged);
        }
        this.currentCall = call;
    }

    private onCallStateChanged = (): void => {
        // Only update if call state for this room actually changed
        const call = CallStore.instance.getCall(this.props.room.roomId);

        this.listenToCallParticipants();

        const currentCallType = this.snapshot.current.notification.callType;
        const newCallType =
            call && call.participants.size > 0 ? (call.callType === CallType.Voice ? "voice" : "video") : undefined;

        if (currentCallType !== newCallType) {
            this.updateItem();
        }
    };

    private onRoomChanged = (): void => {
        this.updateItem();
    };

    /**
     * Update the item snapshot with current sync data.
     * Preserves the message preview which is managed separately.
     */
    private updateItem(): void {
        const newItem = this.withPerson(
            RoomListItemViewModel.generateItemSync(
                this.props.room,
                this.props.client,
                this.notifState,
                this.availableSections,
            ),
        );
        this.snapshot.merge({
            ...newItem,
            notification: keepIfSame(this.snapshot.current.notification, newItem.notification),
            sections: keepIfSame(this.snapshot.current.sections, newItem.sections),
            // Preserve message preview - it's managed separately by loadAndSetMessagePreview
            messagePreview: this.personChats ? newItem.messagePreview : this.snapshot.current.messagePreview,
            telematDraft: this.snapshot.current.telematDraft,
        });
    }

    /**
     * Load the message preview for this room if enabled.
     * Returns undefined if previews are disabled or couldn't be loaded.
     */
    private async loadMessagePreview(room = this.props.room): Promise<string | undefined> {
        const shouldShowMessagePreview = SettingsStore.getValue("RoomList.showMessagePreview");
        if (!shouldShowMessagePreview) {
            return undefined;
        }

        const typing = typingText(room);
        if (typing) return typing;
        if (calm.state.hidePreviews) return undefined;

        const draft = drafts.textOf(room.roomId);
        if (draft) return draft;
        const isDm = Boolean(DMRoomMap.shared().getUserIdForRoomId(room.roomId)) || isOneToOne(room);
        const messagePreviewTag = isDm ? DefaultTagID.DM : DefaultTagID.Untagged;
        const preview = await MessagePreviewStore.instance.getPreviewForRoom(room, messagePreviewTag);
        return preview?.text;
    }

    /**
     * Load and set the message preview if it differs from current.
     */
    private async loadAndSetMessagePreview(): Promise<void> {
        if (this.personChats) return this.loadPersonPreviews(this.personChats);
        const messagePreview = await this.loadMessagePreview();
        this.snapshot.merge({
            messagePreview,
            telematDraft: !!messagePreview && messagePreview === drafts.textOf(this.props.room.roomId),
            timestamp: lastActivityTime(this.props.room),
        });
    }

    /**
     * Handler for profile updates received via sync, to keep the DM user's status up to date.
     */
    private onUserProfileUpdate: ClientEventHandlerMap[ClientEvent.UserProfileUpdate] = async (userId) => {
        if (userId !== this.dmUserId || !SettingsStore.getValue("feature_user_status")) return;
        this.snapshot.merge({
            userStatus: await fetchUserStatus(this.props.client, this.dmUserId),
        });
    };

    /**
     * Fetch and set the user status of the DM user, if the feature is enabled.
     */
    private updateUserStatus(): void {
        (async () => {
            let userStatus: UserStatus | undefined;
            if (this.dmUserId && SettingsStore.getValue("feature_user_status")) {
                userStatus = await fetchUserStatus(this.props.client, this.dmUserId);
            }
            if (this.disposables.isDisposed) return;
            this.snapshot.merge({ userStatus });
        })().catch((ex) => {
            logger.warn(`Failed to update userStatus for ${this.dmUserId}`, ex);
        });
    }

    /**
     * Generate a complete RoomListItem with all synchronous data.
     * Message preview is loaded separately to avoid blocking initial render.
     */
    private static generateItemSync(
        room: Room,
        client: MatrixClient,
        notifState: RoomNotificationState,
        availableSections: Sections,
    ): RoomListItemViewSnapshot {
        // Get room tags for menu state
        const roomTags = room.tags;
        const isDm = Boolean(DMRoomMap.shared().getUserIdForRoomId(room.roomId));

        // Message preview will be loaded asynchronously and updated separately
        const messagePreview = undefined;

        const isFavourite = Boolean(roomTags[DefaultTagID.Favourite]);
        const isLowPriority = Boolean(roomTags[DefaultTagID.LowPriority]);
        const isArchived = Boolean(roomTags[DefaultTagID.Archived]);

        // More options menu state
        const showMoreOptionsMenu = hasAccessToOptionsMenu(room);
        const showNotificationMenu = hasAccessToNotificationMenu(room, client.isGuest(), isArchived);

        // Notification levels
        const canMarkAsRead = notifState.level > NotificationLevel.None;
        const canMarkAsUnread = !canMarkAsRead && !isArchived;

        const canInvite = room.canInvite(client.getUserId()!) && !isDm && shouldShowComponent(UIComponent.InviteUsers);
        const canCopyRoomLink = !isDm;

        // Get the current room notification state from EchoChamber
        const echoChamber = EchoChamber.forRoom(room);
        const elementRoomNotifState = echoChamber.notificationVolume;

        // Convert element-web RoomNotifState to shared-components RoomNotifState
        let roomNotifState: RoomNotifState;
        switch (elementRoomNotifState) {
            case ElementRoomNotifState.AllMessages:
                roomNotifState = RoomNotifState.AllMessages;
                break;
            case ElementRoomNotifState.AllMessagesLoud:
                roomNotifState = RoomNotifState.AllMessagesLoud;
                break;
            case ElementRoomNotifState.MentionsOnly:
                roomNotifState = RoomNotifState.MentionsOnly;
                break;
            case ElementRoomNotifState.Mute:
                roomNotifState = RoomNotifState.Mute;
                break;
            default:
                roomNotifState = RoomNotifState.AllMessages;
        }

        const isNotificationMute = elementRoomNotifState === ElementRoomNotifState.Mute;

        // Video room and call state tracking
        const call = CallStore.instance.getCall(room.roomId);
        const participantCount = call?.participants.size ?? 0;
        const hasParticipantsInCall = participantCount > 0;
        const callType =
            call?.callType === CallType.Voice ? "voice" : call?.callType === CallType.Video ? "video" : undefined;

        // Build sections list for the "Move to section" submenu
        const sections: Section[] = RoomListItemViewModel.buildSections(roomTags, availableSections);
        const areSectionsEnabled = SettingsStore.getValue("RoomList.showSections");

        // A room with a pending invitation always sits in the Invites section, so it can't be moved
        // to another one, by dragging it or through the menu entries that assign a section.
        const canChangeSection = room.getMyMembership() !== KnownMembership.Invite;

        return {
            id: room.roomId,
            room,
            name: withBirthday(room.name, room),
            isBold: notifState.hasAnyNotificationOrActivity,
            messagePreview,
            timestamp: lastActivityTime(room),
            notification: {
                hasAnyNotificationOrActivity: notifState.hasAnyNotificationOrActivity || hasParticipantsInCall,
                isUnsentMessage: notifState.isUnsentMessage,
                invited: notifState.invited,
                isMention: notifState.isMention,
                isActivityNotification: notifState.isActivityNotification,
                isNotification: notifState.isNotification,
                hasUnreadCount: notifState.hasUnreadCount,
                // Without one, it's a dot.
                count: calm.state.dots ? 0 : notifState.count,
                muted: isNotificationMute,
                callType: hasParticipantsInCall ? callType : undefined,
            },
            showMoreOptionsMenu,
            showNotificationMenu,
            isFavourite,
            isLowPriority,
            isDm,
            canInvite,
            canCopyRoomLink,
            canMarkAsRead,
            canMarkAsUnread,
            roomNotifState,
            sections,
            areSectionsEnabled,
            canChangeSection,
        };
    }

    private community?: Community;

    /** Shows the row of a community, or a chat under an unfolded community, among the chats (Telemat). */
    public setCommunity(community: Community | undefined, nested: boolean): void {
        this.community = community;
        const telematCommunity = community && {
            expanded: community.expanded,
            chats: community.chats.length,
            unreadChats: community.unreadChats,
            // Its chats come newest first.
            timestamp: community.chats[0] && lastActivityTime(community.chats[0]),
        };
        const current = this.snapshot.current;
        if (current.telematNested === nested && isEqual(current.telematCommunity, telematCommunity)) return;
        this.snapshot.merge({ telematCommunity, telematNested: nested });
    }

    /** Makes this the row of a person with several chats, or of its own chat alone (Telemat). */
    public setPerson(chats: Room[] | undefined): void {
        if (!chats && !this.personChats) return;
        const isSame =
            chats?.length === this.personChats?.length && !!chats?.every((chat) => this.personChats!.includes(chat));
        this.personChats = chats;
        if (!isSame) this.followPerson(chats ?? []);
        this.updateItem();
    }

    /** Keeps the line of each of the person's chats up to date; the row's own chat is followed anyway. */
    private followPerson(chats: Room[]): void {
        this.unfollowPerson.forEach((stop) => stop());
        this.unfollowPerson = [];
        if (chats.length === 0) return;
        const follow = (
            emitter: { on(event: string, f: () => void): unknown; off(event: string, f: () => void): unknown },
            event: string,
            listener: () => void,
        ): void => {
            emitter.on(event, listener);
            this.unfollowPerson.push(() => emitter.off(event, listener));
        };
        const { roomViewStore } = SDKContextClass.instance;
        follow(roomViewStore, UPDATE_EVENT, this.onOpenChatChanged);
        follow(accountProfiles, ACCOUNT_PROFILES_UPDATE_EVENT, this.onRoomChanged);
        for (const chat of chats) {
            const loadPreview = (): void => void this.loadPersonPreviews([chat]);
            follow(MessagePreviewStore.instance, MessagePreviewStore.getPreviewChangedEventName(chat), loadPreview);
            this.unfollowPerson.push(watchTyping(this.props.client, chat.roomId, loadPreview));
            if (chat === this.props.room) continue;
            const state = RoomNotificationStateStore.instance.getRoomState(chat);
            follow(state, NotificationStateEvents.Update, this.onNotificationChanged);
        }
        void this.loadPersonPreviews(chats);
    }

    private onOpenChatChanged = (): void => {
        const { telematChats } = this.snapshot.current;
        const open = SDKContextClass.instance.roomViewStore.getRoomId();
        if (telematChats?.some((chat) => chat.isOpen !== (chat.id === open))) this.updateItem();
    };

    private async loadPersonPreviews(chats: Room[]): Promise<void> {
        await Promise.all(
            chats.map(async (chat) => {
                this.personPreviews.set(chat.roomId, await this.loadMessagePreview(chat));
            }),
        );
        if (this.disposables.isDisposed || !this.personChats) return;
        const [newest] = this.personChats;
        // Someone who's typing is shown instead.
        const isDraft = (chat: Room): boolean => {
            const draft = drafts.textOf(chat.roomId);
            return !!draft && draft === this.personPreviews.get(chat.roomId);
        };
        this.snapshot.merge({
            messagePreview: this.personPreviews.get(newest.roomId),
            telematDraft: isDraft(newest),
            timestamp: lastActivityTime(newest),
            telematChats: this.otherChats(this.personChats),
        });
    }

    /** The person's chats but the newest, in an order that doesn't change, so a tap never lands on another. */
    private otherChats([, ...chats]: Room[]): TelematPersonChat[] {
        const open = SDKContextClass.instance.roomViewStore.getRoomId();
        const lines = chats
            .map((room): TelematPersonChat => {
                const state = RoomNotificationStateStore.instance.getRoomState(room);
                const { label, logo } = chatOrigin(room);
                const account = accountProfiles.ofChat(room.roomId);
                return {
                    id: room.roomId,
                    label,
                    logo,
                    account: account && {
                        label: accountLabel(account),
                        number: account.number,
                        photo: accountPhoto(account),
                    },
                    preview: this.personPreviews.get(room.roomId),
                    timestamp: lastActivityTime(room),
                    isOpen: room.roomId === open,
                    notification: {
                        hasAnyNotificationOrActivity: state.hasAnyNotificationOrActivity,
                        isUnsentMessage: state.isUnsentMessage,
                        invited: false,
                        isMention: state.isMention,
                        isActivityNotification: state.isActivityNotification,
                        isNotification: state.isNotification,
                        hasUnreadCount: state.hasUnreadCount,
                        count: calm.state.dots ? 0 : state.count,
                        muted: state.muted,
                    },
                };
            })
            .sort(
                (a, b) =>
                    a.label.localeCompare(b.label) ||
                    (a.account?.number ?? 0) - (b.account?.number ?? 0) ||
                    (a.id < b.id ? -1 : 1),
            );
        return keepIfSame(this.snapshot.current.telematChats ?? [], lines);
    }

    /** The chats this item stands for: its own, or all of its person's (Telemat). */
    private get chats(): Room[] {
        return this.personChats ?? [this.props.room];
    }

    /** What the row of a person shows of all their chats together (Telemat). */
    private withPerson(item: RoomListItemViewSnapshot): RoomListItemViewSnapshot {
        const chats = this.personChats;
        if (!chats) return { ...item, telematPerson: false, telematChats: undefined };
        // The row is their newest chat, whichever of them it was made for.
        const [newest] = chats;
        const own =
            newest === this.props.room
                ? item
                : RoomListItemViewModel.generateItemSync(
                      newest,
                      this.props.client,
                      RoomNotificationStateStore.instance.getRoomState(newest),
                      this.availableSections,
                  );
        const states = chats.map((room) => RoomNotificationStateStore.instance.getRoomState(room));
        const canMarkAsRead = states.some((state) => state.level > NotificationLevel.None);
        return {
            ...item,
            room: newest,
            telematPerson: true,
            telematChats: this.otherChats(chats),
            telematChatsUnfolded: unfoldedPeople.has(chats),
            name: withBirthday(personName(chats), newest),
            isBold: own.isBold,
            timestamp: own.timestamp,
            notification: own.notification,
            messagePreview: this.personPreviews.get(newest.roomId),
            isFavourite: chats.some((room) => !!room.tags[DefaultTagID.Favourite]),
            canMarkAsRead,
            canMarkAsUnread: !canMarkAsRead,
        };
    }

    public onOpenRoom = (): void => {
        // Telemat: a community's row unfolds its chats instead.
        if (this.snapshot.current.telematCommunity) {
            this.props.onToggleCommunity?.();
            return;
        }
        // Telemat: a person's row opens their newest chat.
        this.onOpenTelematChat((this.personChats?.[0] ?? this.props.room).roomId);
    };

    public onToggleTelematChats = (): void => {
        unfoldedPeople.toggle(this.chats);
        this.updateItem();
    };

    public onOpenTelematChat = (roomId: string): void => {
        // Telemat: clicking the open chat again closes it, back to the home page, like Esc in Telegram.
        if (SDKContextClass.instance.roomViewStore.getRoomId() === roomId) {
            dispatcher.dispatch({ action: Action.ViewHomePage });
            return;
        }
        dispatcher.dispatch<ViewRoomPayload>({
            action: Action.ViewRoom,
            room_id: roomId,
            metricsTrigger: "RoomList",
        });
    };

    public onMarkAsRead = async (): Promise<void> => {
        await Promise.all(this.chats.map((room) => clearRoomNotification(room, this.props.client)));
        PosthogTrackers.trackInteraction("WebRoomListRoomTileContextMenuMarkRead");
    };

    public onMarkAsUnread = async (): Promise<void> => {
        await setMarkedUnreadState(this.props.room, this.props.client, true);
        PosthogTrackers.trackInteraction("WebRoomListRoomTileContextMenuMarkUnread");
    };

    /** Telemat: "No answer needed" while someone waits for one, and which chats are with the same person. */
    public getTelematMenuItems = (): TelematMenuItem[] => {
        const items: TelematMenuItem[] = [];
        const { room } = this.props;
        if (this.community) return communityItems(room, this.community.chats);
        const waiting = this.chats.filter(isUnanswered).map((chat) => chat.roomId);
        if (waiting.length > 0) {
            items.push({
                label: "No answer needed",
                Icon: CheckIcon,
                onSelect: () =>
                    void snackbar.run(reminders.setNoAnswer(waiting), "It's no longer under Unanswered", () =>
                        reminders.undoNoAnswer(waiting),
                    ),
            });
        }
        items.push(...personalItems(room, this.chats));
        if (!isOneToOne(room)) return items;
        items.push({ label: "Same person as…", Icon: UserProfileIcon, onSelect: () => showSamePersonPicker(room) });
        return items;
    };

    public onViewAnonymously = (): void => {
        startAnonymousViewing(this.props.room.roomId);
        dispatcher.dispatch<ViewRoomPayload>({
            action: Action.ViewRoom,
            room_id: this.props.room.roomId,
            metricsTrigger: "RoomList",
        });
    };

    public onToggleFavorite = (): void => {
        this.tagChats(DefaultTagID.Favourite, this.snapshot.current.isFavourite);
        PosthogTrackers.trackInteraction("WebRoomListRoomTileContextMenuFavouriteToggle");
    };

    public onToggleLowPriority = (): void => {
        this.tagChats(DefaultTagID.LowPriority, this.snapshot.current.isLowPriority);
    };

    /** Takes a tag off all the chats this item stands for, or gives it to all. */
    private tagChats(tag: string, isOn: boolean): void {
        this.chats.filter((room) => !!room.tags[tag] === isOn).forEach((room) => tagRoom(room, tag));
    }

    public onInvite = (): void => {
        dispatcher.dispatch({
            action: "view_invite",
            roomId: this.props.room.roomId,
        });
        PosthogTrackers.trackInteraction("WebRoomListRoomTileContextMenuInviteItem");
    };

    public onCopyRoomLink = (): void => {
        dispatcher.dispatch({
            action: "copy_room",
            room_id: this.props.room.roomId,
        });
    };

    public onLeaveRoom = (): void => {
        const isArchived = Boolean(this.props.room.tags[DefaultTagID.Archived]);
        dispatcher.dispatch({
            action: isArchived ? "forget_room" : "leave_room",
            room_id: this.props.room.roomId,
        });
        PosthogTrackers.trackInteraction("WebRoomListRoomTileContextMenuLeaveItem");
    };

    public onSetRoomNotifState = (notifState: RoomNotifState): void => {
        // Convert shared-components RoomNotifState to element-web RoomNotifState
        let elementNotifState: ElementRoomNotifState;
        switch (notifState) {
            case "all_messages":
                elementNotifState = ElementRoomNotifState.AllMessages;
                break;
            case "all_messages_loud":
                elementNotifState = ElementRoomNotifState.AllMessagesLoud;
                break;
            case "mentions_only":
                elementNotifState = ElementRoomNotifState.MentionsOnly;
                break;
            case "mute":
                elementNotifState = ElementRoomNotifState.Mute;
                break;
            default:
                elementNotifState = ElementRoomNotifState.AllMessages;
        }

        // Set the notification state using EchoChamber
        for (const room of this.chats) EchoChamber.forRoom(room).notificationVolume = elementNotifState;
    };

    public onCreateSection = async (): Promise<void> => {
        // The room the menu was opened on is preselected in the dialog, which takes care of
        // adding it to the new section.
        await this.props.roomListStore.createSection(this.props.room.roomId);
        PosthogTrackers.trackSectionCreation("RoomListItemOverflowMenu");
    };

    public onToggleSection = (tag: string): void => {
        tagRoom(this.props.room, tag, true);
    };

    public onRemoveFromSection = (): void => {
        const roomTags = this.props.room.tags;
        const sectionTag = this.props.roomListStore.orderedSectionTags.find((tag) => Boolean(roomTags[tag]));
        if (sectionTag) {
            tagRoom(this.props.room, sectionTag, true);
        }
    };

    private onCustomSectionsChange = (): void => {
        // Rebuild the available sections and the sections list to reflect the new settings
        this.availableSections = RoomListItemViewModel.computeAvailableSections(this.props.roomListStore);
        const sections = RoomListItemViewModel.buildSections(this.props.room.tags, this.availableSections);
        this.snapshot.merge({ sections: keepIfSame(this.snapshot.current.sections, sections) });
    };

    /**
     * Compute the sections available in the "Move to section" submenu.
     * Order follows the canonical section order from RoomListStoreV3.
     * Reads the custom section settings, so callers should cache the result and recompute only
     * when those settings change.
     */
    private static computeAvailableSections(roomListStore: RoomListStoreV3): Sections {
        const customSectionData = getCustomSectionData();

        return (
            roomListStore.orderedSectionTags
                // Exclude the Chats because the user toggle the other sections to move rooms in and out of the Chats section.
                // Also exclude the default sections because they are available as toggles in the main context menu, and we don't want them to be duplicated in the "Move to section" submenu.
                .filter((tag) => !isDefaultSectionTag(tag))
                .map((tag) => ({
                    tag,
                    name: RoomListItemViewModel.getSectionName(tag, customSectionData),
                }))
        );
    }

    /**
     * Build the list of sections for the "Move to section" submenu by deriving the per-room
     * selected state from the room's tags.
     */
    private static buildSections(roomTags: Room["tags"], availableSections: Sections): Section[] {
        return availableSections.map(({ tag, name }) => ({
            tag,
            name,
            isSelected: Boolean(roomTags[tag]),
        }));
    }

    /**
     * Get the display name for a section based on its tag.
     */
    private static getSectionName(tag: string, customSectionData: Record<string, { name: string }>): string {
        if (tag === DefaultTagID.Favourite) return _t("room_list|section|favourites");
        if (tag === DefaultTagID.LowPriority) return _t("room_list|section|low_priority");
        return customSectionData[tag]?.name || tag;
    }
}

/** Telemat: a cake by the name, only on the day. */
function withBirthday(name: string, room: Room): string {
    return isBirthdayToday(room) ? `${name} 🎂` : name;
}
