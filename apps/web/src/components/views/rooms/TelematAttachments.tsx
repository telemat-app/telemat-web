/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useCallback, useSyncExternalStore } from "react";
import { CloseIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import Modal from "../../../Modal";
import { type Attachment, ATTACHMENTS_UPDATE_EVENT, composerAttachments } from "../../../telemat/attachments";
import { fileSize } from "../../../utils/FileUtils";
import ImageView from "../elements/ImageView";
import { canEditPhoto, TelematPhotoEditor } from "./TelematPhotoEditor";

function countText(attachments: Attachment[]): string {
    const count = attachments.length;
    const noun = attachments.every(({ file }) => file.type.startsWith("image/")) ? "image" : "file";
    return `${count} ${noun}${count === 1 ? "" : "s"} attached`;
}

function Preview({ attachment, attachmentsKey }: { attachment: Attachment; attachmentsKey: string }): JSX.Element {
    const { file, previewUrl } = attachment;
    if (previewUrl && file.type.startsWith("image/")) {
        return (
            <button
                type="button"
                className="mx_TelematAttachments_media"
                title={file.name}
                onClick={() =>
                    canEditPhoto(attachment.original ?? file)
                        ? Modal.createDialog(
                              TelematPhotoEditor,
                              { attachmentsKey, attachment },
                              "mx_Dialog_lightbox",
                              undefined,
                              true,
                          )
                        : Modal.createDialog(
                              ImageView,
                              { src: previewUrl, name: file.name },
                              "mx_Dialog_lightbox",
                              undefined,
                              true,
                          )
                }
            >
                <img src={previewUrl} alt={file.name} />
            </button>
        );
    }
    if (previewUrl) return <video src={previewUrl} title={file.name} muted preload="metadata" />;
    return (
        <div className="mx_TelematAttachments_file" title={file.name}>
            <span>{file.name}</span>
            <span>{fileSize(file.size)}</span>
        </div>
    );
}

/** The files that will be sent with the message being written, each to be looked at or removed. */
export function TelematAttachments({ attachmentsKey }: { attachmentsKey: string }): JSX.Element | null {
    const subscribe = useCallback((onChange: () => void) => {
        composerAttachments.on(ATTACHMENTS_UPDATE_EVENT, onChange);
        return () => composerAttachments.off(ATTACHMENTS_UPDATE_EVENT, onChange);
    }, []);
    const attachments = useSyncExternalStore(subscribe, () => composerAttachments.get(attachmentsKey));

    if (attachments.length === 0) return null;
    return (
        // The text box keeps the focus.
        <div className="mx_TelematAttachments" onMouseDown={(ev) => ev.preventDefault()}>
            <div className="mx_TelematAttachments_header">
                <span>{countText(attachments)}</span>
                {attachments.length > 1 && (
                    <button type="button" onClick={() => composerAttachments.take(attachmentsKey)}>
                        Remove all
                    </button>
                )}
            </div>
            <ul>
                {attachments.map((attachment) => (
                    <li key={attachment.id}>
                        <Preview attachment={attachment} attachmentsKey={attachmentsKey} />
                        <button
                            type="button"
                            className="mx_TelematAttachments_remove"
                            aria-label={`Remove ${attachment.file.name}`}
                            title="Remove"
                            onClick={() => composerAttachments.remove(attachmentsKey, attachment.id)}
                        >
                            <CloseIcon width="16px" height="16px" />
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    );
}
