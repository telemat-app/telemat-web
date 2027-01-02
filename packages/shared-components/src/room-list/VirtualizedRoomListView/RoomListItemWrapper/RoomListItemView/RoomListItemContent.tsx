/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { type JSX, memo, type ReactNode, useState } from "react";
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
    const chats = item.telematChats;
    const buttons = chats?.filter((chat) => item.telematChatsUnfolded || needsButton(chat)) ?? [];

    return (
        <Flex
            className={classNames(styles.container, {
                [styles.dragging]: isDragging,
            })}
            gap="var(--cpd-space-3x)"
            align={buttons.length > 0 ? "start" : "center"}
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
                    {chats && (
                        <ChatStack
                            chats={chats}
                            unfolded={!!item.telematChatsUnfolded}
                            onToggle={vm.onToggleTelematChats}
                        />
                    )}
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
                        {item.telematDraft && !community && preview && <span className={styles.draft}>Draft: </span>}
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
                {buttons.map((chat) => (
                    <PersonChatButton key={chat.id} chat={chat} onOpen={vm.onOpenTelematChat} />
                ))}
            </div>
        </Flex>
    );
});

/** Telemat: a person's other chat that isn't left in the stack: something is new there, or it's the open one. */
const needsButton = (chat: TelematPersonChat): boolean =>
    chat.isOpen || (chat.notification.hasAnyNotificationOrActivity && !chat.notification.muted);

/** How many logos are seen in a stack; the rest is a number. */
const MAX_STACKED = 4;

/** Telemat: where else a person has chats, as a stack of logos that unfolds to a button for each. */
function ChatStack({
    chats,
    unfolded,
    onToggle,
}: {
    chats: TelematPersonChat[];
    unfolded: boolean;
    onToggle?: () => void;
}): JSX.Element | null {
    const stacked = chats.filter((chat) => !needsButton(chat));
    if (!unfolded && stacked.length === 0) return null;
    const shown = stacked.length > MAX_STACKED ? stacked.slice(0, MAX_STACKED - 1) : stacked;
    const label = unfolded ? "Fewer chats" : `Also on ${[...new Set(stacked.map((chat) => chat.label))].join(", ")}`;
    return (
        <div
            className={classNames(styles.chatStack, { [styles.chatStackUnfolded]: unfolded })}
            role="button"
            tabIndex={-1}
            aria-expanded={unfolded}
            aria-label={label}
            title={label}
            onClick={(event) => {
                event.stopPropagation();
                onToggle?.();
            }}
        >
            {!unfolded && shown.map((chat) => <ChatLogo key={chat.id} logo={chat.logo} />)}
            {!unfolded && stacked.length > shown.length && (
                <span className={styles.chatStackMore}>+{stacked.length - shown.length}</span>
            )}
            <ChevronDownIcon
                className={classNames(styles.chevron, { [styles.chevronExpanded]: unfolded })}
                aria-hidden={true}
            />
        </div>
    );
}

function ChatLogo({ logo }: { logo?: string }): JSX.Element {
    return logo ? (
        <img className={styles.personChatLogo} src={logo} alt="" />
    ) : (
        <ChatIcon className={styles.personChatLogo} aria-hidden={true} />
    );
}

/** How long a tapped button is seen pressed before the chat covers it on a phone. */
const PRESSED_MS = 90;

/** Telemat: a person's chat on one messenger, under their newest: a button that lights up by itself. */
function PersonChatButton({
    chat,
    onOpen,
}: {
    chat: TelematPersonChat;
    onOpen?: (roomId: string) => void;
}): JSX.Element {
    const { notification, account } = chat;
    const [isPressed, setPressed] = useState(false);
    const release = (): void => setPressed(false);
    const label = [chat.label, account?.label, notification.count > 0 && `${notification.count}`].filter(Boolean);

    const open = (event: React.MouseEvent): void => {
        // Not the row, which opens the newest chat.
        event.stopPropagation();
        if ((event.nativeEvent as PointerEvent).pointerType !== "touch") {
            onOpen?.(chat.id);
            return;
        }
        setPressed(true);
        setTimeout(() => {
            onOpen?.(chat.id);
            release();
        }, PRESSED_MS);
    };
    return (
        <div
            className={classNames(styles.personChat, {
                [styles.personChatOpen]: chat.isOpen,
                [styles.personChatUnread]: notification.hasAnyNotificationOrActivity,
                [styles.personChatPressed]: isPressed,
            })}
            data-telemat-room={chat.id}
            role="button"
            tabIndex={-1}
            aria-label={label.join(", ")}
            title={[chat.label, account?.label].filter(Boolean).join(" · ")}
            onPointerDown={() => setPressed(true)}
            onPointerUp={release}
            onPointerCancel={release}
            onPointerLeave={release}
            onClick={open}
        >
            <span className={styles.personChatOrigin}>
                <ChatLogo logo={chat.logo} />
                {account &&
                    (account.photo ? (
                        <img className={styles.personChatAccount} src={account.photo} alt="" />
                    ) : (
                        <span className={styles.personChatAccount}>{account.number}</span>
                    ))}
            </span>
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
