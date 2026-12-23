/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useRef, useState } from "react";
import { logger } from "matrix-js-sdk/src/logger";
import { SwitchCameraSolidIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import BaseDialog from "./BaseDialog";
import DialogButtons from "../elements/DialogButtons";
import AccessibleButton from "../elements/AccessibleButton";
import { formatSeconds } from "../../../DateUtils";
import { PlaybackManager } from "../../../audio/PlaybackManager";
import { CircleRecorder, type CircleRecording, MAX_CIRCLE_MS } from "../../../telemat/circleRecorder";

interface Props {
    onSend: (recording: CircleRecording) => void;
    onFinished: () => void;
}

function cameraError(e: unknown): string {
    switch ((e as Error)?.name) {
        case "NotAllowedError":
            return "Telemat may not use the camera and the microphone. Allow them for this site in the browser.";
        case "NotFoundError":
            return "No camera or microphone found.";
        case "NotReadableError":
            return "The camera is in use by another app.";
        default:
            return "Couldn't open the camera.";
    }
}

/** Records a round video message: a minute at most, watched once more before it's sent. */
export default function TelematCircleDialog({ onSend, onFinished }: Props): JSX.Element {
    const recorder = useRef<CircleRecorder>(undefined);
    const preview = useRef<HTMLVideoElement>(null);
    const [phase, setPhase] = useState<"opening" | "ready" | "recording" | "done">("opening");
    const [facing, setFacing] = useState("user");
    const [switching, setSwitching] = useState(false);
    const [elapsed, setElapsed] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const [recording, setRecording] = useState<{ result: CircleRecording; url: string }>();
    // Raised to record once more, which opens the camera again.
    const [take, setTake] = useState(0);

    useEffect(() => {
        PlaybackManager.instance.pauseAllExcept();
        const current = new CircleRecorder();
        recorder.current = current;
        let closed = false;
        current.open().then(
            (stream) => {
                if (closed) return;
                if (preview.current) preview.current.srcObject = stream;
                setPhase("ready");
            },
            (e) => {
                logger.error("Couldn't open the camera", e);
                current.close();
                if (!closed) setError(cameraError(e));
            },
        );
        return () => {
            closed = true;
            current.close();
        };
    }, [take]);

    useEffect(() => {
        if (phase !== "recording") return;
        const timer = setInterval(() => {
            const ms = recorder.current!.elapsedMs;
            setElapsed(ms);
            if (ms >= MAX_CIRCLE_MS) recorder.current!.stop();
        }, 100);
        return () => clearInterval(timer);
    }, [phase]);

    useEffect(() => {
        if (recording) return () => URL.revokeObjectURL(recording.url);
    }, [recording]);

    const start = (): void => {
        const current = recorder.current!;
        setElapsed(0);
        try {
            current.start().then(
                (result) => {
                    // Closed while recording: nothing to show.
                    if (recorder.current !== current) return;
                    current.close();
                    setRecording({ result, url: URL.createObjectURL(result.file) });
                    setElapsed(result.durationMs);
                    setPhase("done");
                },
                (e) => setError(e.message),
            );
            setPhase("recording");
        } catch (e) {
            logger.error("Couldn't record a video message", e);
            setError("This browser can't record video.");
        }
    };

    const again = (): void => {
        setRecording(undefined);
        setElapsed(0);
        setPhase("opening");
        setTake((n) => n + 1);
    };

    const switchCamera = (): void => {
        setSwitching(true);
        recorder
            .current!.switchCamera()
            .catch((e) => logger.warn("Couldn't switch the camera", e))
            .finally(() => {
                setFacing(recorder.current!.facing);
                setSwitching(false);
            });
    };

    const progress = Math.min(elapsed / MAX_CIRCLE_MS, 1);

    return (
        <BaseDialog className="mx_TelematCircleDialog" onFinished={onFinished} title="Video message">
            <div className="mx_Dialog_content">
                {error ? (
                    <p className="mx_TelematHome_error">{error}</p>
                ) : (
                    <>
                        <div
                            className="mx_TelematCircleDialog_circle"
                            style={{ "--telemat-circle-progress": `${progress * 360}deg` } as React.CSSProperties}
                        >
                            {recording ? (
                                <video key="recorded" src={recording.url} autoPlay loop playsInline controls={false} />
                            ) : (
                                <video
                                    key="camera"
                                    ref={preview}
                                    className={facing === "user" ? "mx_TelematCircleDialog_mirrored" : undefined}
                                    autoPlay
                                    muted
                                    playsInline
                                />
                            )}
                        </div>
                        <div className="mx_TelematCircleDialog_status">
                            <span role="timer">
                                {formatSeconds(Math.floor(elapsed / 1000))} / {formatSeconds(MAX_CIRCLE_MS / 1000)}
                            </span>
                            {(phase === "ready" || phase === "recording") && (
                                <AccessibleButton
                                    className="mx_TelematCircleDialog_switch"
                                    title="Switch camera"
                                    disabled={switching}
                                    onClick={switchCamera}
                                >
                                    <SwitchCameraSolidIcon />
                                </AccessibleButton>
                            )}
                        </div>
                    </>
                )}
            </div>
            {error ? (
                <DialogButtons primaryButton="Close" onPrimaryButtonClick={onFinished} hasCancel={false} />
            ) : recording ? (
                <DialogButtons
                    primaryButton="Send"
                    onPrimaryButtonClick={() => {
                        onSend(recording.result);
                        onFinished();
                    }}
                    cancelButton="Record again"
                    onCancel={again}
                />
            ) : (
                <DialogButtons
                    primaryButton={phase === "recording" ? "Stop" : "Record"}
                    primaryDisabled={phase === "opening" || switching}
                    onPrimaryButtonClick={phase === "recording" ? () => recorder.current!.stop() : start}
                    onCancel={onFinished}
                />
            )}
        </BaseDialog>
    );
}
