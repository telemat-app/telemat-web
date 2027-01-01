/*
Copyright 2024 New Vector Ltd.
Copyright 2020, 2021 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { VerificationPhase, VerificationRequestEvent, type VerificationRequest } from "matrix-js-sdk/src/crypto-api";
import { VerificationMethod } from "matrix-js-sdk/src/types";
import { type User } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import { sleep } from "matrix-js-sdk/src/utils";

import { MatrixClientPeg } from "../../../MatrixClientPeg";
import { _t } from "../../../languageHandler";
import BaseDialog from "./BaseDialog";
import EncryptionPanel from "../right_panel/EncryptionPanel";
import { type HandshakeStatus, verificationHandshake } from "../../../telemat/verificationHandshake";

// Telemat: how many times a request which didn't reach the other device is sent again by itself.
const MAX_RESENDS = 3;

interface IProps {
    verificationRequest?: VerificationRequest;
    verificationRequestPromise?: Promise<VerificationRequest>;
    onFinished: () => void;
    member?: User;
    /** Telemat: for a request to the user's own devices, how to make a new one in place of one which didn't arrive. */
    createRequest?: () => Promise<VerificationRequest>;
    /** Telemat: the device the request is for, all of the user's when undefined. */
    deviceId?: string;
    /** Telemat: verifies with a code instead, once this dialog is closed. */
    onUseCode?: () => void;
}

interface IState {
    // The VerificationRequest that is ongoing. This can be replaced if a
    // promise was supplied in the props and it completes.
    verificationRequest?: VerificationRequest;

    // What phase the VerificationRequest is at. This is part of
    // verificationRequest but we have it as independent state because we need
    // to update when it changes.
    //
    // We listen to the `Change` event on verificationRequest and update phase
    // when that fires.
    phase?: VerificationPhase;

    /** The promise of the current request, replaced when it's sent again. */
    verificationRequestPromise?: Promise<VerificationRequest>;
    /** Whether the other devices display the request. */
    handshakeStatus?: HandshakeStatus;
    /** Why the request couldn't be sent. */
    requestError?: string;
}

export default class VerificationRequestDialog extends React.Component<IProps, IState> {
    private unmounted = false;
    private resends = 0;
    private stopWatching?: () => void;

    public constructor(props: IProps) {
        super(props);
        this.state = {
            verificationRequest: this.props.verificationRequest,
            phase: this.props.verificationRequest?.phase,
            verificationRequestPromise: this.props.verificationRequestPromise,
        };
    }

    public componentDidMount(): void {
        // Listen to when the verificationRequest changes, so we can keep our
        // phase up-to-date.
        this.state.verificationRequest?.on(VerificationRequestEvent.Change, this.onRequestChange);

        this.followPromise(this.props.verificationRequestPromise);
    }

    private followPromise(promise?: Promise<VerificationRequest>): void {
        void promise?.then(
            (r) => {
                if (this.unmounted) return;

                // The request promise completed, so we have a new request

                // Stop listening to the old request (if we have one, which normally we won't)
                this.state.verificationRequest?.off(VerificationRequestEvent.Change, this.onRequestChange);

                // And start listening to the new one
                r.on(VerificationRequestEvent.Change, this.onRequestChange);

                this.setState({ verificationRequest: r, phase: r.phase });
                this.watch(r);
            },
            (e) => {
                logger.error("Couldn't send the verification request", e);
                if (this.unmounted || this.state.verificationRequest) return;
                const reason = e instanceof Error ? e.message : String(e);
                this.setState({ requestError: `The request couldn't be sent: ${reason}.` });
            },
        );
    }

    /** Asks the other devices whether they display the request, until it's answered. */
    private watch(request: VerificationRequest): void {
        if (!this.props.createRequest || !request.transactionId || !this.isWaiting(request)) return;
        this.stopWatching = verificationHandshake.watch(
            request.transactionId,
            this.props.deviceId,
            (handshakeStatus) => this.setState({ handshakeStatus }),
            () => {
                if (this.resends >= MAX_RESENDS) return;
                this.resends++;
                this.sendAgain();
            },
        );
    }

    private isWaiting(request?: VerificationRequest): boolean {
        return !!request?.isSelfVerification && request.initiatedByMe && request.phase === VerificationPhase.Requested;
    }

    /** Replaces the unanswered request with a new one. */
    private readonly sendAgain = (): void => {
        const { createRequest } = this.props;
        const previous = this.state.verificationRequest;
        if (!createRequest || (previous ? !this.isWaiting(previous) : !this.state.requestError)) return;
        this.stopWatching?.();
        previous?.off(VerificationRequestEvent.Change, this.onRequestChange);
        const verificationRequestPromise = (async () => {
            // Once the panel doesn't show the previous one anymore, which would say that it was cancelled.
            await sleep(0);
            try {
                await previous?.cancel();
            } catch (e) {
                logger.warn("Couldn't cancel the previous verification request", e);
            }
            const request = await createRequest();
            // The callers only know the first request.
            if (this.unmounted) void request.cancel();
            return request;
        })();
        verificationRequestPromise.catch(() => {
            // The panel then says that the previous one was cancelled.
            if (!this.unmounted && previous) this.setState({ verificationRequest: previous, phase: previous.phase });
        });
        this.setState({
            verificationRequest: undefined,
            phase: undefined,
            handshakeStatus: undefined,
            requestError: undefined,
            verificationRequestPromise,
        });
        this.followPromise(verificationRequestPromise);
    };

    private readonly useCode = (): void => {
        this.props.onFinished();
        this.props.onUseCode?.();
    };

    public componentWillUnmount(): void {
        this.unmounted = true;
        this.stopWatching?.();
        // The callers cancel the first request, not one sent in its place.
        if (this.state.verificationRequestPromise !== this.props.verificationRequestPromise) {
            void this.state.verificationRequest?.cancel();
        }
        // Stop listening for changes to the request when we close
        this.state.verificationRequest?.off(VerificationRequestEvent.Change, this.onRequestChange);
    }

    /**
     * The verificationRequest changed, so we need to make sure we update our
     * state to have the correct phase.
     *
     * Note: this is called when verificationRequest changes in some way, not
     * when we replace verificationRequest with some new request.
     */
    private readonly onRequestChange = (): void => {
        if (!this.isWaiting(this.state.verificationRequest)) this.stopWatching?.();
        this.setState((prevState) => ({
            phase: prevState.verificationRequest?.phase,
        }));
    };

    public render(): React.ReactNode {
        const request = this.state.verificationRequest;
        const otherUserId = request?.otherUserId;
        const member = this.props.member || (otherUserId ? MatrixClientPeg.safeGet().getUser(otherUserId) : null);
        const title = this.dialogTitle(request);

        if (!member) return null;

        return (
            <BaseDialog
                className="mx_InfoDialog"
                onFinished={this.props.onFinished}
                contentId="mx_Dialog_content"
                title={title}
                hasCancel={true}
            >
                <EncryptionPanel
                    layout="dialog"
                    verificationRequest={this.state.verificationRequest}
                    verificationRequestPromise={this.state.verificationRequestPromise}
                    handshakeStatus={this.state.handshakeStatus}
                    onSendAgain={this.sendAgain}
                    requestError={this.state.requestError}
                    onUseCode={this.props.onUseCode && this.useCode}
                    onClose={this.props.onFinished}
                    member={member}
                    isRoomEncrypted={false}
                />
            </BaseDialog>
        );
    }

    private dialogTitle(request?: VerificationRequest): string {
        if (!request && this.props.createRequest) {
            return _t("encryption|verification|verification_dialog_title_start_on_other_device");
        }
        if (request?.isSelfVerification) {
            switch (request.phase) {
                case VerificationPhase.Ready:
                    return _t("encryption|verification|verification_dialog_title_choose");
                case VerificationPhase.Done:
                    return _t("encryption|verification|verification_dialog_title_verified");
                case VerificationPhase.Started:
                    switch (request.chosenMethod) {
                        case VerificationMethod.Reciprocate:
                            return _t("encryption|verification|verification_dialog_title_confirm_green_shield");
                        case VerificationMethod.Sas:
                            return _t("encryption|verification|verification_dialog_title_compare_emojis");
                        default:
                            return _t("encryption|verification|verification_dialog_title_device");
                    }
                case VerificationPhase.Unsent:
                case VerificationPhase.Requested:
                    return _t("encryption|verification|verification_dialog_title_start_on_other_device");
                case VerificationPhase.Cancelled:
                    return _t("encryption|verification|verification_dialog_title_failed");
                default:
                    return _t("encryption|verification|verification_dialog_title_device");
            }
        } else {
            return _t("encryption|verification|verification_dialog_title_user");
        }
    }
}
