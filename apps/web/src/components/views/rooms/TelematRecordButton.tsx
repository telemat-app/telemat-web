/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/
import React, { type JSX, type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { logger } from "matrix-js-sdk/src/logger";
import {
    ChevronUpIcon,
    LockIcon,
    MicOnSolidIcon,
    SendSolidIcon,
    SwitchCameraSolidIcon,
    VideoCallSolidIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";

import Modal from "../../../Modal";
import ErrorDialog from "../dialogs/ErrorDialog";
import { PlaybackManager } from "../../../audio/PlaybackManager";
import {
    cameraError,
    canRecordCircles,
    CircleRecorder,
    type CircleRecording,
    MAX_CIRCLE_MS,
    mayAskFor,
} from "../../../telemat/circleRecorder";
import { CANCEL_DISTANCE, HOLD_MS, holdOutcome, LOCK_DISTANCE, tooShort } from "../../../telemat/holdToRecord";
import { useIsPhone } from "../../../telemat/phone";

type Kind = "voice" | "video";

/** The composer's own voice recorder. */
export interface VoiceRecorder {
    /** False when the microphone couldn't be opened, which the user was told. */
    start(): Promise<boolean>;
    send(): Promise<void>;
    cancel(): Promise<void>;
}

interface Props {
    voice: VoiceRecorder;
    onVideo: (recording: CircleRecording) => void;
    /** There's something to send: the send button is here instead. */
    hidden: boolean;
}

/** One recording, from pressing the button on. */
interface Take {
    kind: Kind;
    /** "held" by the finger or "locked", then "send" or "cancel". */
    phase: "held" | "locked" | "send" | "cancel";
    startedAt?: number;
    /** The browser may be asking for the camera or the microphone until it's started. */
    mayAsk: boolean;
    recorder?: CircleRecorder;
}

// What the button records, the same in all chats until switched.
let lastKind: Kind = "voice";

const keepFocus = (ev: React.SyntheticEvent): void => ev.preventDefault();

/**
 * The phone composer's record button, like in Telemat for Android: a tap switches between voice and video messages,
 * holding it records and letting go sends; sliding left cancels and sliding up locks the recording. The keyboard stays
 * as it is.
 */
export function TelematRecordButton(props: Props): JSX.Element | null {
    return useIsPhone() ? <RecordButton {...props} /> : null;
}

function RecordButton({ voice, onVideo, hidden }: Props): JSX.Element {
    const button = useRef<HTMLButtonElement>(null);
    const preview = useRef<HTMLVideoElement>(null);
    const take = useRef<Take>(undefined);
    const down = useRef<{ x: number; y: number; timer: number }>(undefined);
    const [kind, setKind] = useState(canRecordCircles() ? lastKind : "voice");
    const [shown, setShown] = useState<{ kind: Kind; locked: boolean }>();
    const [drag, setDrag] = useState({ x: 0, y: 0 });
    const [elapsed, setElapsed] = useState(0);
    const [facing, setFacing] = useState("user");
    const [bar, setBar] = useState({ top: 0, height: 0 });

    const hide = useCallback((): void => {
        setShown(undefined);
        setDrag({ x: 0, y: 0 });
        setElapsed(0);
        setFacing("user");
    }, []);

    /** Ends the recording: sends it, or drops it. */
    const finish = (send: boolean): void => {
        const current = take.current;
        if (!current || current.phase === "send" || current.phase === "cancel") return;
        current.phase = send && current.startedAt ? "send" : "cancel";
        hide();
        // Not started yet, e.g. while the browser asks for the camera: `begin` sees to it.
        if (!current.startedAt) return;
        if (current.kind === "video") {
            // The recorder's own promise sends the video.
            if (send) current.recorder!.stop();
            else current.recorder!.close();
        } else {
            void (send ? voice.send() : voice.cancel());
        }
    };

    const lock = (): void => {
        const current = take.current;
        if (current?.phase !== "held") return;
        current.phase = "locked";
        navigator.vibrate?.(20);
        setDrag({ x: 0, y: 0 });
        // A voice message goes on in the composer, with its stop, delete and send buttons.
        if (current.kind === "voice" && current.startedAt) hide();
        else setShown({ kind: current.kind, locked: true });
    };

    const begin = async (locked: boolean): Promise<void> => {
        const current: Take = { kind, phase: locked ? "locked" : "held", mayAsk: true };
        take.current = current;
        void mayAskFor("microphone", ...(kind === "video" ? (["camera"] as const) : [])).then((mayAsk) => {
            current.mayAsk = mayAsk;
        });
        const isOver = (): boolean => current.phase === "send" || current.phase === "cancel";
        const row = button.current!.closest(".mx_MessageComposer_row") ?? button.current!;
        const { top, height } = row.getBoundingClientRect();
        setBar({ top, height });
        setShown({ kind, locked });
        navigator.vibrate?.(20);
        try {
            if (kind === "voice") {
                const started = await voice.start();
                if (isOver()) return void (started && voice.cancel());
                if (!started) {
                    current.phase = "cancel";
                    return hide();
                }
                current.startedAt = Date.now();
                if ((current.phase as Take["phase"]) === "locked") hide();
                return;
            }
            PlaybackManager.instance.pauseAllExcept();
            const recorder = (current.recorder = new CircleRecorder());
            const stream = await recorder.open();
            if (isOver()) return recorder.close();
            if (preview.current) preview.current.srcObject = stream;
            const recorded = recorder.start();
            current.startedAt = Date.now();
            const recording = await recorded;
            recorder.close();
            if (current.phase !== "cancel") onVideo(recording);
        } catch (e) {
            logger.error("Couldn't record a message", e);
            current.recorder?.close();
            const told = isOver() && !current.startedAt;
            current.phase = "cancel";
            hide();
            // Also when the finger is gone: the browser asked for the camera meanwhile.
            if (kind === "video" || !told) {
                Modal.createDialog(ErrorDialog, { title: "Couldn't record", description: cameraError(e) });
            }
        }
    };

    const isRecording = !!shown;
    useEffect(() => {
        if (!isRecording) return;
        const timer = window.setInterval(() => {
            const startedAt = take.current?.startedAt;
            if (!startedAt) return;
            const ms = Date.now() - startedAt;
            setElapsed(ms);
            if (take.current!.kind === "video" && ms >= MAX_CIRCLE_MS) {
                take.current!.phase = "send";
                take.current!.recorder!.stop();
                hide();
            }
        }, 100);
        const place = (): void => {
            const row = button.current?.closest(".mx_MessageComposer_row");
            if (!row) return;
            const { top, height } = row.getBoundingClientRect();
            setBar({ top, height });
        };
        window.addEventListener("resize", place);
        return () => {
            window.clearInterval(timer);
            window.removeEventListener("resize", place);
        };
    }, [isRecording, hide]);

    // Leaving the chat: a voice message is kept by the composer's recorder, the camera is turned off.
    useEffect(
        () => () => {
            window.clearTimeout(down.current?.timer);
            const current = take.current;
            if (current?.kind === "video" && current.phase !== "send") {
                current.phase = "cancel";
                current.recorder?.close();
            }
        },
        [],
    );

    // Otherwise the touch goes on to move the focus, which closes the keyboard, or to open the browser's own menu.
    useEffect(() => {
        const el = button.current!;
        const onTouch = (ev: TouchEvent): void => ev.preventDefault();
        el.addEventListener("touchstart", onTouch, { passive: false });
        return () => el.removeEventListener("touchstart", onTouch);
    }, []);

    const switchKind = (): void => {
        if (!canRecordCircles()) return void begin(true);
        lastKind = kind === "voice" ? "video" : "voice";
        setKind(lastKind);
        navigator.vibrate?.(20);
    };

    const onPointerDown = (ev: PointerEvent): void => {
        if (ev.button !== 0 || down.current) return;
        button.current!.setPointerCapture(ev.pointerId);
        // The last recording is over, or goes on in the composer.
        if (!shown) take.current = undefined;
        const timer = window.setTimeout(() => void begin(false), HOLD_MS);
        down.current = { x: ev.clientX, y: ev.clientY, timer };
    };

    const onPointerMove = (ev: PointerEvent): void => {
        if (!down.current || take.current?.phase !== "held") return;
        const x = Math.min(0, ev.clientX - down.current.x);
        const y = Math.min(0, ev.clientY - down.current.y);
        const outcome = holdOutcome(x, y);
        if (outcome === "cancel") finish(false);
        else if (outcome === "lock") lock();
        else setDrag({ x, y });
    };

    const onPointerEnd = (ev: PointerEvent): void => {
        if (!down.current) return;
        window.clearTimeout(down.current.timer);
        down.current = undefined;
        const current = take.current;
        if (current?.phase === "held" && !current.startedAt && current.mayAsk) {
            // The finger is needed to answer the browser: the recording starts once it's allowed, and goes on without it.
            lock();
        } else if (current?.phase === "held") {
            finish(ev.type === "pointerup" && !tooShort(current.startedAt, Date.now()));
        } else if (!current || current.phase !== "locked") {
            // The rest of a cancelled gesture isn't a tap.
            if (ev.type === "pointerup" && !current) switchKind();
        }
        if (take.current?.phase !== "locked") take.current = undefined;
    };

    const switchCamera = async (): Promise<void> => {
        const recorder = take.current?.recorder;
        if (!recorder) return;
        try {
            await recorder.switchCamera();
        } catch (e) {
            logger.warn("Couldn't switch the camera", e);
        }
        setFacing(recorder.facing);
    };

    const Icon = kind === "voice" ? MicOnSolidIcon : VideoCallSolidIcon;
    const label = kind === "voice" ? "Voice message" : "Video message";
    const time = `${Math.floor(elapsed / 60_000)}:${String(Math.floor(elapsed / 1000) % 60).padStart(2, "0")}`;
    return (
        <>
            <button
                ref={button}
                type="button"
                className="mx_TelematRecordButton"
                hidden={hidden && !shown}
                aria-label={`${label}: hold to record, tap to switch`}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerEnd}
                onPointerCancel={onPointerEnd}
                onMouseDown={keepFocus}
                onContextMenu={keepFocus}
                // From a keyboard or a screen reader: nothing to hold.
                onClick={(ev) => ev.detail === 0 && !shown && void begin(true)}
            >
                <Icon />
            </button>
            {shown &&
                createPortal(
                    <div
                        className={`mx_TelematHoldRecorder mx_TelematHoldRecorder_${shown.kind}`}
                        onMouseDown={keepFocus}
                        // A new touch while it isn't locked: the finger was lifted unnoticed, e.g. to allow the camera.
                        onPointerDown={() => !shown.locked && lock()}
                    >
                        {shown.kind === "video" && (
                            <div className="mx_TelematHoldRecorder_picture" style={{ height: bar.top }}>
                                <div
                                    className="mx_TelematHoldRecorder_circle"
                                    style={
                                        {
                                            "--telemat-circle-progress": `${(elapsed / MAX_CIRCLE_MS) * 360}deg`,
                                        } as React.CSSProperties
                                    }
                                >
                                    <video
                                        ref={preview}
                                        className={facing === "user" ? "mx_TelematHoldRecorder_mirrored" : undefined}
                                        autoPlay
                                        muted
                                        playsInline
                                    />
                                </div>
                                <button
                                    type="button"
                                    className="mx_TelematHoldRecorder_camera"
                                    aria-label="Switch camera"
                                    onPointerDown={(ev) => ev.stopPropagation()}
                                    onClick={switchCamera}
                                >
                                    <SwitchCameraSolidIcon />
                                </button>
                            </div>
                        )}
                        <div className="mx_TelematHoldRecorder_bar" style={bar}>
                            <span className="mx_TelematHoldRecorder_dot" />
                            {shown.locked && !elapsed ? (
                                <span>Waiting for the {shown.kind === "video" ? "camera" : "microphone"}…</span>
                            ) : (
                                <span role="timer">{time}</span>
                            )}
                            {shown.locked ? (
                                <button
                                    type="button"
                                    className="mx_TelematHoldRecorder_cancel"
                                    onClick={() => finish(false)}
                                >
                                    Cancel
                                </button>
                            ) : (
                                <span
                                    className="mx_TelematHoldRecorder_hint"
                                    style={{
                                        transform: `translateX(${drag.x * 0.6}px)`,
                                        opacity: 1 + drag.x / CANCEL_DISTANCE,
                                    }}
                                >
                                    ‹ Slide to cancel
                                </span>
                            )}
                            {!shown.locked && (
                                <span
                                    className="mx_TelematHoldRecorder_lock"
                                    style={{ transform: `translateY(${drag.y * 0.3}px)` }}
                                >
                                    <LockIcon />
                                    <ChevronUpIcon style={{ opacity: 1 + drag.y / LOCK_DISTANCE }} />
                                </span>
                            )}
                            <button
                                type="button"
                                className="mx_TelematHoldRecorder_button"
                                aria-label={shown.locked ? "Send" : label}
                                disabled={shown.locked && !elapsed}
                                style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }}
                                onClick={() => shown.locked && finish(true)}
                            >
                                {shown.locked ? <SendSolidIcon /> : <Icon />}
                            </button>
                        </div>
                    </div>,
                    document.body,
                )}
        </>
    );
}
