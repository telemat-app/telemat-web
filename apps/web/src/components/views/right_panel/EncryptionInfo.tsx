/*
Copyright 2024 New Vector Ltd.
Copyright 2019, 2020 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { type RoomMember, type User } from "matrix-js-sdk/src/matrix";

import { _t } from "../../../languageHandler";
import AccessibleButton from "../elements/AccessibleButton";
import Spinner from "../elements/Spinner";
import { type HandshakeStatus } from "../../../telemat/verificationHandshake";

export const PendingActionSpinner: React.FC<{ text: string }> = ({ text }) => {
    return (
        <div className="mx_EncryptionInfo_spinner">
            <Spinner />
            {text}
        </div>
    );
};

interface IProps {
    waitingForOtherParty: boolean;
    waitingForNetwork: boolean;
    member: RoomMember | User;
    onStartVerification: () => Promise<void>;
    isRoomEncrypted: boolean;
    inDialog: boolean;
    isSelfVerification: boolean;
    handshakeStatus?: HandshakeStatus;
    onSendAgain?: () => void;
    /** Telemat: why the request couldn't be sent. */
    requestError?: string;
    /** Telemat: verifies with a code instead, which needs no request. */
    onUseCode?: () => void;
}

const EncryptionInfo: React.FC<IProps> = ({
    waitingForOtherParty,
    waitingForNetwork,
    member,
    onStartVerification,
    isRoomEncrypted,
    inDialog,
    isSelfVerification,
    handshakeStatus,
    onSendAgain,
    requestError,
    onUseCode,
}: IProps) => {
    let content: JSX.Element;
    if (waitingForOtherParty && isSelfVerification) {
        // Telemat: says whether the request is displayed there, and lets the user send it again.
        let text = _t("encryption|verification|once_accepted_can_continue");
        if (requestError) text = requestError;
        else if (handshakeStatus?.shownOn.length)
            text = _t("encryption|verification|shown_on", { devices: handshakeStatus.shownOn.join(", ") });
        else if (handshakeStatus) text = _t("encryption|verification|no_answer_yet");
        content = (
            <div className="mx_TelematVerifyRequest">
                <p>{text}</p>
                {(handshakeStatus || requestError) && onSendAgain && (
                    <AccessibleButton kind="link_inline" onClick={onSendAgain}>
                        {_t("encryption|verification|send_again")}
                    </AccessibleButton>
                )}
                {onUseCode && (
                    <div className="mx_TelematVerifyRequest_hint">
                        The request didn't appear?{" "}
                        <AccessibleButton kind="link_inline" onClick={onUseCode}>
                            Use a code instead
                        </AccessibleButton>
                        <br />
                        One device shows a code, you enter it on the other. No request is needed for it.
                    </div>
                )}
            </div>
        );
    } else if (waitingForOtherParty || waitingForNetwork) {
        let text: string;
        if (waitingForOtherParty) {
            text = _t("encryption|verification|waiting_for_user_accept", {
                displayName: (member as User).displayName || (member as RoomMember).name || member.userId,
            });
        } else {
            text = _t("encryption|verification|accepting");
        }
        content = <PendingActionSpinner text={text} />;
    } else {
        content = (
            <AccessibleButton
                kind="primary"
                className="mx_UserInfo_wideButton mx_UserInfo_startVerification"
                onClick={onStartVerification}
            >
                {_t("encryption|verification|start_button")}
            </AccessibleButton>
        );
    }

    let description: JSX.Element;
    if (isRoomEncrypted) {
        description = (
            <div>
                <p>{_t("user_info|room_encrypted")}</p>
                <p>{_t("user_info|room_encrypted_detail")}</p>
            </div>
        );
    } else {
        description = (
            <div>
                <p>{_t("user_info|room_unencrypted")}</p>
                <p>{_t("user_info|room_unencrypted_detail")}</p>
            </div>
        );
    }

    if (inDialog) {
        return content;
    }

    return (
        <React.Fragment>
            <div data-testid="encryption-info-description" className="mx_UserInfo_container">
                <h3>{_t("settings|security|encryption_section")}</h3>
                {description}
            </div>
            <div className="mx_UserInfo_container">
                <h3>{_t("user_info|verify_button")}</h3>
                <div>
                    <p>{_t("user_info|verify_explainer")}</p>
                    <p>{_t("encryption|verification|in_person")}</p>
                    {content}
                </div>
            </div>
        </React.Fragment>
    );
};

export default EncryptionInfo;
