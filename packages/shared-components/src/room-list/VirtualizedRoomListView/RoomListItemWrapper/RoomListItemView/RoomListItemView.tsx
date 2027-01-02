/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { type JSX, memo, useCallback, useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import classNames from "classnames";
import { useMergeRefs } from "react-merge-refs";

import { Flex } from "../../../../core/utils/Flex";
import { type NotificationDecorationData } from "./NotificationDecoration";
import { RoomListItemContextMenu } from "./RoomListItemContextMenu";
import { RoomListItemContent } from "./RoomListItemContent";
import { type RoomNotifState } from "./RoomNotifs";
import styles from "./RoomListItemView.module.css";
import { useViewModel, type ViewModel } from "../../../../core/viewmodel";
import { type UserStatus } from "../../../../core/userStatus";
import { _t } from "../../../../core/i18n/i18n";

/**
 * Opaque type representing a Room object from the parent application
 */
export type Room = unknown;

/**
 * Generate an accessible label for a room based on its notification state.
 */
function getA11yLabel(roomName: string, notification: NotificationDecorationData): string {
    if (notification.isUnsentMessage) {
        return _t("room_list|a11y|unsent_message", { roomName });
    } else if (notification.invited) {
        return _t("room_list|a11y|invitation", { roomName });
    } else if (notification.isMention && notification.count) {
        return _t("room_list|a11y|mention", { roomName, count: notification.count });
    } else if (notification.hasUnreadCount && notification.count) {
        return _t("room_list|a11y|unread", { roomName, count: notification.count });
    } else if (notification.callType === "voice") {
        return _t("room_list|a11y|voice_call", { roomName });
    } else if (notification.callType === "video") {
        return _t("room_list|a11y|video_call", { roomName });
    } else {
        return _t("room_list|a11y|default", { roomName });
    }
}

/**
 * Describes a section that a room can be assigned to.
 * Used to render toggle items in the "Move to section" submenu.
 */
export interface Section {
    /** The tag that identifies this section (e.g. `m.favourite`, custom tag) */
    tag: string;
    /** The human-readable display name of the section */
    name: string;
    /** Whether the room currently belongs to this section */
    isSelected: boolean;
}

/**
 * Snapshot for a room list item.
 * Contains all the data needed to render a room in the list.
 */
export interface RoomListItemViewSnapshot {
    /** Unique identifier for the room (used for list keying) */
    id: string;
    /** The opaque Room object from the client (e.g., matrix-js-sdk Room) */
    room: Room;
    /** The name of the room */
    name: string;
    /** Whether the room name should be bolded (has unread/activity) */
    isBold: boolean;
    /** Optional message preview text */
    messagePreview?: string;
    /** When the room was last active, already formatted, e.g. "14:05" or "Dec 9" */
    timestamp?: string;
    /** The MSC4426 user status of the other user in a DM room, if any */
    userStatus?: UserStatus;
    /** Notification decoration data */
    notification: NotificationDecorationData;
    /** Whether the more options menu should be shown */
    showMoreOptionsMenu: boolean;
    /** Whether the notification menu should be shown */
    showNotificationMenu: boolean;
    /** Whether the room is a favourite room */
    isFavourite: boolean;
    /** Whether the room is a low priority room */
    isLowPriority: boolean;
    /** Whether the room is a direct message */
    isDm: boolean;
    /** Can invite other users in the room */
    canInvite: boolean;
    /** Can copy the room link */
    canCopyRoomLink: boolean;
    /** Can mark the room as read */
    canMarkAsRead: boolean;
    /** Can mark the room as unread */
    canMarkAsUnread: boolean;
    /** The room's notification state */
    roomNotifState: RoomNotifState;
    /** Available sections the room can be assigned to */
    sections: Section[];
    /** Whether sections are enabled in the room list */
    areSectionsEnabled: boolean;
    /**
     * Whether the room can be moved to another section, by dragging it or through the menu entries
     * that assign a section (Favourited, Low priority and "Move to").
     */
    canChangeSection: boolean;
    /**
     * Telemat: the row of a community (a space inside the open one) among the chats, which unfolds to its chats, with
     * how many chats it has and how many of them are unread, and when its newest chat was active.
     */
    telematCommunity?: { expanded: boolean; chats: number; unreadChats: number; timestamp?: string };
    /** Telemat: the preview is what the user has written and not sent. */
    telematDraft?: boolean;
    /** Telemat: a chat under an unfolded community, indented. */
    telematNested?: boolean;
    /** Telemat: the row of a person with several chats, whose actions are for all of them. */
    telematPerson?: boolean;
    /**
     * Telemat: that person's other chats, while the row itself is their newest. Those that wait for the user have a
     * button under it, and all do once they're unfolded; the rest are a stack of logos.
     */
    telematChats?: TelematPersonChat[];
    telematChatsUnfolded?: boolean;
}

/** Telemat: a chat with a person who has several, on one of their messengers. */
export interface TelematPersonChat {
    id: string;
    /** The messenger, e.g. "WhatsApp". */
    label: string;
    /** The address of the messenger's logo; Matrix has none. */
    logo?: string;
    /** Which of the user's accounts on the messenger, when there are several: by its photo, or else its number. */
    account?: { label: string; number: number; photo?: string };
    /** The last message, or that they're typing. */
    preview?: string;
    timestamp?: string;
    notification: NotificationDecorationData;
    /** Whether it's the chat that is open. */
    isOpen: boolean;
}

/** Telemat: an entry of a chat's menu, there only while it applies. */
export interface TelematMenuItem {
    label: string;
    Icon: React.ComponentType<React.SVGAttributes<SVGElement>>;
    onSelect: () => void;
}

/**
 * Actions interface for room list item operations.
 * Implemented by the room item view model.
 */
export interface RoomListItemViewActions {
    /** Called when the room should be opened */
    onOpenRoom: () => void;
    /** Telemat: called when one of a person's chats should be opened */
    onOpenTelematChat?: (roomId: string) => void;
    /** Telemat: called when a person's other chats should be unfolded, or folded again */
    onToggleTelematChats?: () => void;
    /** Called when the room should be marked as read */
    onMarkAsRead: () => void;
    /** Called when the room should be marked as unread */
    onMarkAsUnread: () => void;
    /** Telemat: called when the room should be opened without the others seeing that it is read */
    onViewAnonymously?: () => void;
    /** Telemat: what else can be done with the chat right now, asked for when the menu opens */
    getTelematMenuItems?: () => TelematMenuItem[];
    /** Called when the room's favorite status should be toggled */
    onToggleFavorite: () => void;
    /** Called when the room's low priority status should be toggled */
    onToggleLowPriority: () => void;
    /** Called when inviting users to the room */
    onInvite: () => void;
    /** Called when copying the room link */
    onCopyRoomLink: () => void;
    /** Called when leaving the room */
    onLeaveRoom: () => void;
    /** Called when setting the room notification state */
    onSetRoomNotifState: (state: RoomNotifState) => void;
    /** Called when creating a new section */
    onCreateSection: () => void;
    /** Called when toggling a room's membership in a section */
    onToggleSection: (tag: string) => void;
    /** Called when removing the room from a section */
    onRemoveFromSection: () => void;
}

/**
 * The view model type for a room list item
 */
export type RoomListItemViewModel = ViewModel<RoomListItemViewSnapshot, RoomListItemViewActions>;

/**
 * Props for RoomListItemView component
 */
export interface RoomListItemViewProps extends Omit<React.HTMLAttributes<HTMLButtonElement>, "onFocus"> {
    /** The room item view model */
    vm: RoomListItemViewModel;
    /** Whether the room is selected */
    isSelected: boolean;
    /** Whether the room should be focused */
    isFocused: boolean;
    /** Callback when item receives focus */
    onFocus: (roomId: string, e: React.FocusEvent) => void;
    /** Whether this is the first item in the list */
    isFirstItem: boolean;
    /** Whether this is the last item in the list */
    isLastItem: boolean;
    /** Function to render the room avatar */
    renderAvatar: (room: Room) => ReactNode;
    /** Whether this item is the source of an active drag operation */
    isDragSource?: boolean;
    ref?: Ref<Element>;
}

/**
 * A presentational room list item component.
 * Displays room name, avatar, message preview, and notifications.
 */
export const RoomListItemView = memo(function RoomListItemView({
    vm,
    isSelected,
    isFocused,
    onFocus,
    isFirstItem,
    isLastItem,
    renderAvatar,
    isDragSource = false,
    ref,
    ...props
}: RoomListItemViewProps): JSX.Element {
    const internalRef = useRef<HTMLButtonElement>(null);
    const mergedRef = useMergeRefs([ref, internalRef]);
    const item = useViewModel(vm);

    // Reveal the hover menu when the row or one of its buttons receives keyboard focus. Keep it
    // visible while focus moves within the row or its menus so the buttons stay reachable by Tab
    // and can receive focus again when a menu closes.
    const [keyboardActive, setKeyboardActive] = useState(false);

    // The hover menu is mounted on demand rather than rendered for every row and hidden with CSS,
    // because its icon buttons carry label tooltips, and a mounted tooltip costs a subtree, a portal
    // and a Floating-UI context each.
    const [pointerOver, setPointerOver] = useState(false);
    // Counted rather than held as a boolean: both menus report into it, and a boolean would take
    // either one's close as meaning neither is open.
    const [openMenus, setOpenMenus] = useState(0);
    const onMenuOpenChange = useCallback(
        (open: boolean) => setOpenMenus((count) => Math.max(0, count + (open ? 1 : -1))),
        [],
    );

    useEffect(() => {
        if (isFocused) {
            internalRef.current?.focus({ preventScroll: true });
        }
    }, [isFocused]);

    const onMouseMove = (): void => setPointerOver(true);
    const onMouseLeave = (): void => setPointerOver(false);

    const onItemFocus = (e: React.FocusEvent<HTMLButtonElement>): void => {
        onFocus(item.id, e);
        // Tab can reach a menu button from a mouse-focused row. Focus events from the
        // portaled menu also bubble here, so check that the focus target is in the row.
        if (e.currentTarget.contains(e.target) && e.target.matches(":focus-visible")) {
            setKeyboardActive(true);
        }
    };

    const onItemBlur = (e: React.FocusEvent<HTMLButtonElement>): void => {
        // Keep it revealed while focus is on a child menu button, and while one of the menus is open
        // (focus is then in the portaled popover, outside the row). The latter means that when the
        // menu closes with Escape, the trigger is still revealed, so the popover's own focus
        // restoration lands on it instead of dropping to <body>. Clear once focus leaves for good.
        if (!e.currentTarget.contains(e.relatedTarget) && !e.currentTarget.querySelector('[data-state="open"]')) {
            setKeyboardActive(false);
        }
    };

    // Generate a11y label from notification state and room name
    const a11yLabel = getA11yLabel(item.name, item.notification);

    const row = (
        <Flex
            as="button"
            ref={mergedRef}
            // Telemat: for a tap on the picture of the list while the app starts (telemat-last-screen.js).
            data-telemat-room={item.telematCommunity ? undefined : item.id}
            className={classNames(styles.roomListItem, "mx_RoomListItemView", {
                [styles.keyboardActive]: keyboardActive,
                [styles.selected]: isSelected,
                [styles.bold]: item.isBold,
                [styles.firstItem]: isFirstItem,
                [styles.lastItem]: isLastItem,
                [styles.dragSource]: isDragSource,
                [styles.nested]: item.telematNested,
                [styles.person]: item.telematChats,
                mx_RoomListItemView_selected: isSelected,
            })}
            gap="var(--cpd-space-3x)"
            align="stretch"
            type="button"
            aria-label={a11yLabel}
            onClick={vm.onOpenRoom}
            onFocus={onItemFocus}
            onBlur={onItemBlur}
            // `mousemove` rather than `mouseenter`, which a list scrolling under a stationary
            // cursor fires for every row it passes.
            onMouseMove={onMouseMove}
            onMouseLeave={onMouseLeave}
            tabIndex={isFocused ? 0 : -1}
            // oxlint-disable-next-line jsx-a11y/role-supports-aria-props -- only set when the role passed in props is option
            aria-selected={props.role === "option" ? isSelected : undefined}
            aria-expanded={item.telematCommunity?.expanded}
            {...props}
        >
            <RoomListItemContent
                vm={vm}
                renderAvatar={renderAvatar}
                showHoverMenu={pointerOver || keyboardActive || openMenus > 0}
                onMenuOpenChange={onMenuOpenChange}
            />
        </Flex>
    );
    // Telemat: a community's row has no menu of a chat's.
    return <RoomListItemContextMenu vm={vm}>{row}</RoomListItemContextMenu>;
});
