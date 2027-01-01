/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { type JSX, memo, type ReactNode } from "react";
import { Text, Tooltip } from "@vector-im/compound-web";
import PinSolidIcon from "@vector-im/compound-design-tokens/assets/web/icons/pin-solid";
import ChatIcon from "@vector-im/compound-design-tokens/assets/web/icons/chat-solid";
import ChevronDownIcon from "@vector-im/compound-design-tokens/assets/web/icons/chevron-down";
import classNames from "classnames";

import { Flex } from "../../../../core/utils/Flex";
import { useViewModel } from "../../../../core/viewmodel";
import { NotificationDecoration } from "./NotificationDecoration";
import { RoomListItemHoverMenu } from "./RoomListItemHoverMenu";
import { type Room, type RoomListItemViewModel, type TelematPersonChat } from "./RoomListItemView";
import styles from "./RoomListItemView.module.css";

/**
 * Props for {@link RoomListItemContent}.
 */
export interface RoomListItemContentProps {
    /** The room item view model */
    vm: RoomListItemViewModel;
    /** Function to render the room avatar */
    renderAvatar: (room: Room) => ReactNode;
    /** Whether the item is being dragged */
    isDragging?: boolean;
    /** Whether to mount the hover menu, which the row reveals on hover, keyboard focus or an open menu */
    showHoverMenu?: boolean;
    /** Reports each hover menu popover opening and closing to the row */
    onMenuOpenChange?: (open: boolean) => void;
}

/**
 * The inner content of a room list item: avatar, room name, message preview,
 * hover menu and notification decoration. Used both inside the full
 * {@link RoomListItemView} and inside the drag overlay.
 */
export const RoomListItemContent = memo(function RoomListItemContent({
    vm,
    renderAvatar,
    isDragging = false,
    showHoverMenu = false,
    onMenuOpenChange,
}: RoomListItemContentProps): JSX.Element {
    const item = useViewModel(vm);
    // Telemat: a community's row shows how many chats it has and how many are unread, and when the newest was active.
    const community = item.telematCommunity;
    const timestamp = community ? community.timestamp : item.timestamp;
    const preview = community ? (community.chats === 1 ? "1 chat" : `${community.chats} chats`) : item.messagePreview;
    const notification = community
        ? {
              ...item.notification,
              hasAnyNotificationOrActivity: community.unreadChats > 0,
              isNotification: community.unreadChats > 0,
              hasUnreadCount: community.unreadChats > 0,
              count: community.unreadChats,
              isMention: false,
              isActivityNotification: false,
              invited: false,
              isUnsentMessage: false,
              muted: false,
              callType: undefined,
          }
        : item.notification;

    const hoverMenu = !community &&
        !isDragging &&
        showHoverMenu &&
        (item.showMoreOptionsMenu || item.showNotificationMenu) && (
            <RoomListItemHoverMenu
                showMoreOptionsMenu={item.showMoreOptionsMenu}
                showNotificationMenu={item.showNotificationMenu}
                vm={vm}
                onMenuOpenChange={onMenuOpenChange}
            />
        );
    const pin = item.isFavourite && <PinSolidIcon className={styles.pin} aria-hidden={true} />;

    // Telemat: a person with several chats has the name, and a line for each messenger that opens the chat there.
    if (item.telematChats) {
        return (
            <Flex
                className={classNames(styles.container, { [styles.dragging]: isDragging })}
                gap="var(--cpd-space-3x)"
                align="start"
            >
                {renderAvatar(item.room)}
                <div className={styles.content}>
                    <div className={styles.line}>
                        <div className={styles.roomName} title={item.name} data-testid="room-name">
                            {item.name}
                        </div>
                        {hoverMenu}
                        {pin}
                    </div>
                    {item.telematChats.map((chat) => (
                        <PersonChatLine key={chat.id} chat={chat} onOpen={vm.onOpenTelematChat} />
                    ))}
                </div>
            </Flex>
        );
    }

    return (
        <Flex
            className={classNames(styles.container, {
                [styles.dragging]: isDragging,
            })}
            gap="var(--cpd-space-3x)"
            align="center"
        >
            {renderAvatar(item.room)}
            {/* Telemat: two lines like Telemat for Android, the name and the time, then the preview and the badges,
                each pinned to the end of its line whatever the length of the text before it */}
            <div className={styles.content}>
                <div className={styles.line}>
                    <div className={styles.roomName} title={item.name} data-testid="room-name">
                        {item.name}
                        {item.userStatus && (
                            <Tooltip description={item.userStatus.text} maxWidth="30ch" maxLines={1}>
                                <Text as="span" className={styles.userStatusEmoji}>
                                    {item.userStatus.emoji}
                                </Text>
                            </Tooltip>
                        )}
                    </div>
                    {timestamp && (
                        <span
                            className={classNames(styles.timestamp, {
                                [styles.timestampUnread]: notification.hasUnreadCount && !notification.muted,
                            })}
                            aria-hidden={true}
                        >
                            {timestamp}
                        </span>
                    )}
                </div>
                <div className={styles.line}>
                    <Text as="div" size="sm" className={styles.preview} title={preview}>
                        {preview}
                    </Text>
                    {hoverMenu}
                    {/* Telemat: a pinned (favourite) chat shows a pin, like in Telemat for Android */}
                    {pin}
                    {/* aria-hidden because we summarise the unread count/notification status in a11yLabel */}
                    <div className={styles.notificationDecoration} aria-hidden={true}>
                        <NotificationDecoration {...notification} />
                    </div>
                    {community && (
                        <ChevronDownIcon
                            className={classNames(styles.chevron, { [styles.chevronExpanded]: community.expanded })}
                            aria-hidden={true}
                        />
                    )}
                </div>
            </div>
        </Flex>
    );
});

/** Telemat: a person's chat on one messenger, within their row. */
function PersonChatLine({ chat, onOpen }: { chat: TelematPersonChat; onOpen?: (roomId: string) => void }): JSX.Element {
    const { notification } = chat;
    return (
        <div
            className={classNames(styles.personChat, {
                [styles.personChatOpen]: chat.isOpen,
                [styles.personChatUnread]: notification.hasAnyNotificationOrActivity,
            })}
            data-telemat-room={chat.id}
            role="button"
            tabIndex={-1}
            aria-label={`${chat.label}${notification.count > 0 ? `, ${notification.count}` : ""}`}
            title={chat.label}
            onClick={(event) => {
                // Not the row, which opens the newest.
                event.stopPropagation();
                onOpen?.(chat.id);
            }}
        >
            {chat.logo ? (
                <img className={styles.personChatLogo} src={chat.logo} alt="" />
            ) : (
                <ChatIcon className={styles.personChatLogo} aria-hidden={true} />
            )}
            <Text as="div" size="sm" className={styles.preview}>
                {chat.preview || chat.label}
            </Text>
            {chat.timestamp && (
                <span
                    className={classNames(styles.timestamp, {
                        [styles.timestampUnread]: notification.hasUnreadCount && !notification.muted,
                    })}
                    aria-hidden={true}
                >
                    {chat.timestamp}
                </span>
            )}
            {(notification.hasAnyNotificationOrActivity || notification.muted || notification.callType) && (
                <NotificationDecoration {...notification} />
            )}
        </div>
    );
}
