/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { type JSX, memo, type ReactNode } from "react";
import { Text, Tooltip } from "@vector-im/compound-web";
import PinSolidIcon from "@vector-im/compound-design-tokens/assets/web/icons/pin-solid";
import classNames from "classnames";

import { Flex } from "../../../../core/utils/Flex";
import { useViewModel } from "../../../../core/viewmodel";
import { NotificationDecoration } from "./NotificationDecoration";
import { RoomListItemHoverMenu } from "./RoomListItemHoverMenu";
import { type Room, type RoomListItemViewModel } from "./RoomListItemView";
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
                    {item.timestamp && (
                        <span
                            className={classNames(styles.timestamp, {
                                [styles.timestampUnread]: item.notification.hasUnreadCount && !item.notification.muted,
                            })}
                            aria-hidden={true}
                        >
                            {item.timestamp}
                        </span>
                    )}
                </div>
                <div className={styles.line}>
                    <Text as="div" size="sm" className={styles.preview} title={item.messagePreview}>
                        {item.messagePreview}
                    </Text>
                    {!isDragging && showHoverMenu && (item.showMoreOptionsMenu || item.showNotificationMenu) && (
                        <RoomListItemHoverMenu
                            showMoreOptionsMenu={item.showMoreOptionsMenu}
                            showNotificationMenu={item.showNotificationMenu}
                            vm={vm}
                            onMenuOpenChange={onMenuOpenChange}
                        />
                    )}
                    {/* Telemat: a pinned (favourite) chat shows a pin, like in Telemat for Android */}
                    {item.isFavourite && <PinSolidIcon className={styles.pin} aria-hidden={true} />}
                    {/* aria-hidden because we summarise the unread count/notification status in a11yLabel */}
                    <div className={styles.notificationDecoration} aria-hidden={true}>
                        <NotificationDecoration {...item.notification} />
                    </div>
                </div>
            </div>
        </Flex>
    );
});
