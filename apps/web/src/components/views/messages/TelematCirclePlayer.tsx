/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type CSSProperties, type JSX, type ReactNode, useEffect, useRef, useState } from "react";
import { PlaySolidIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { isOnRing, ringProgress } from "../../../telemat/progressRing";

// The ring around the circle, in the SVG's units: the circle is 240px.
const SIZE = 240;
const STROKE = 4;
// With room for the handle on it.
const RADIUS = SIZE / 2 - 7;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

// While it plays, the circle grows as far as the chat has room for it.
const MAX_EXPANDED = 420;
const SIDE_ROOM = 96;
const HEIGHT_SHARE = 0.7;
// As long as the transition in the stylesheet, and a bit.
const GROW_MS = 300;
// How wide the ring is for a finger.
const GRIP = 28;
const KEY_SECONDS = 2;

function expandedSize(element: HTMLElement): number {
    const panel = element.closest(".mx_ScrollPanel") ?? document.documentElement;
    const room = Math.min(panel.clientWidth - SIDE_ROOM, panel.clientHeight * HEIGHT_SHARE);
    return Math.round(Math.max(SIZE, Math.min(MAX_EXPANDED, room)));
}

/** Makes the circle small again which was played last: one plays at a time. */
let stopLast: (() => void) | undefined;

function formatTime(seconds: number): string {
    const s = Math.max(0, Math.floor(seconds));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * A round video message played like Telegram's: no player controls, a tap plays or pauses it, a ring around it fills
 * as it plays and can be dragged along to go through it, and a badge tells the time left. It's larger from when it's played until its end. The video comes from Element's video body, inside [children].
 */
export function TelematCirclePlayer({
    durationMs,
    children,
}: {
    durationMs?: number;
    children: ReactNode;
}): JSX.Element {
    const ref = useRef<HTMLDivElement>(null);
    const [video, setVideo] = useState<HTMLVideoElement | null>(null);
    const [playing, setPlaying] = useState(false);
    const [time, setTime] = useState(0);
    const [duration, setDuration] = useState((durationMs ?? 0) / 1000);
    const [expanded, setExpanded] = useState<number>();
    const isDragging = useRef(false);
    /** The click after letting go of the ring isn't one on the video. */
    const wasDragged = useRef(false);

    // The video element comes once the video body has loaded, and may be replaced: find it, without its controls.
    useEffect(() => {
        const root = ref.current;
        if (!root) return;
        const find = (): void => {
            const v = root.querySelector("video");
            if (v?.controls) v.controls = false;
            setVideo(v);
        };
        find();
        const observer = new MutationObserver(find);
        observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["controls"] });
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        if (!video) return;
        const update = (): void => {
            if (isDragging.current) return;
            setPlaying(!video.paused && !video.ended);
            setTime(video.currentTime);
            if (Number.isFinite(video.duration) && video.duration > 0) setDuration(video.duration);
        };
        const stop = (): void => {
            video.pause();
            setExpanded(undefined);
        };
        const onPlay = (): void => {
            if (stopLast !== stop) stopLast?.();
            stopLast = stop;
            if (ref.current) setExpanded(expandedSize(ref.current));
        };
        const ended = (): void => {
            if (isDragging.current) return;
            video.currentTime = 0;
            setExpanded(undefined);
            update();
        };
        const events = ["play", "pause", "timeupdate", "loadedmetadata", "durationchange"];
        events.forEach((e) => video.addEventListener(e, update));
        video.addEventListener("play", onPlay);
        video.addEventListener("ended", ended);
        update();
        return () => {
            events.forEach((e) => video.removeEventListener(e, update));
            video.removeEventListener("play", onPlay);
            video.removeEventListener("ended", ended);
            if (stopLast === stop) stopLast = undefined;
        };
    }, [video]);

    // Grown at the edge of the chat, it would be cut off.
    useEffect(() => {
        if (!expanded) return;
        const timer = window.setTimeout(
            () => ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
            GROW_MS,
        );
        return () => clearTimeout(timer);
    }, [expanded]);

    const toggle = (): void => {
        if (!video) return;
        if (wasDragged.current) {
            wasDragged.current = false;
            return;
        }
        if (video.paused) {
            video.muted = false;
            void video.play();
        } else {
            video.pause();
        }
    };

    const progress = duration > 0 ? Math.min(1, time / duration) : 0;
    const started = playing || time > 0;

    const seek = (to: number): void => {
        if (!video || !duration) return;
        const seconds = Math.max(0, Math.min(1, to)) * duration;
        video.currentTime = seconds;
        setTime(seconds);
    };
    const onRing = (ev: React.PointerEvent): void => {
        const box = ev.currentTarget.getBoundingClientRect();
        seek(ringProgress(ev.clientX - box.left, ev.clientY - box.top, box.width, progress));
    };
    /** Dragging along the ring goes through the video, which waits meanwhile. */
    const onPointerDown = (ev: React.PointerEvent): void => {
        const box = ev.currentTarget.getBoundingClientRect();
        wasDragged.current = false;
        if (!video || !started || !isOnRing(ev.clientX - box.left, ev.clientY - box.top, box.width)) return;
        ev.currentTarget.setPointerCapture(ev.pointerId);
        isDragging.current = wasDragged.current = true;
        video.pause();
        onRing(ev);
    };
    const onPointerMove = (ev: React.PointerEvent): void => {
        if (isDragging.current) onRing(ev);
    };
    const onPointerUp = (): void => {
        if (!isDragging.current) return;
        isDragging.current = false;
        // It goes on if it was playing.
        if (playing) void video?.play();
    };
    const onKeyDown = (ev: React.KeyboardEvent): void => {
        const step = { ArrowLeft: -KEY_SECONDS, ArrowRight: KEY_SECONDS }[ev.key];
        if (!step || !started || !duration) return;
        ev.preventDefault();
        ev.stopPropagation();
        seek((time + step) / duration);
    };
    return (
        <div
            ref={ref}
            className="mx_TelematCirclePlayer"
            style={expanded ? ({ "--telemat-circle-size": `${expanded}px` } as CSSProperties) : undefined}
        >
            {children}
            {video && (
                <button
                    type="button"
                    className={"mx_TelematCirclePlayer_overlay" + (playing ? " mx_TelematCirclePlayer_playing" : "")}
                    aria-label={playing ? "Pause" : "Play"}
                    onClick={toggle}
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                    onKeyDown={onKeyDown}
                >
                    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="mx_TelematCirclePlayer_ring" aria-hidden>
                        {started && (
                            <circle
                                className="mx_TelematCirclePlayer_grip"
                                cx={SIZE / 2}
                                cy={SIZE / 2}
                                r={SIZE / 2 - GRIP / 2}
                                strokeWidth={GRIP}
                            />
                        )}
                        {started && (
                            <circle
                                className="mx_TelematCirclePlayer_track"
                                cx={SIZE / 2}
                                cy={SIZE / 2}
                                r={RADIUS}
                                strokeWidth={STROKE}
                            />
                        )}
                        {started && (
                            <circle
                                className="mx_TelematCirclePlayer_handle"
                                cx={SIZE / 2 + RADIUS * Math.cos(2 * Math.PI * progress)}
                                cy={SIZE / 2 + RADIUS * Math.sin(2 * Math.PI * progress)}
                                r={6}
                            />
                        )}
                        {started && (
                            <circle
                                cx={SIZE / 2}
                                cy={SIZE / 2}
                                r={RADIUS}
                                strokeWidth={STROKE}
                                strokeDasharray={CIRCUMFERENCE}
                                strokeDashoffset={CIRCUMFERENCE * (1 - progress)}
                            />
                        )}
                    </svg>
                    {!playing && (
                        <span className="mx_TelematCirclePlayer_play">
                            <PlaySolidIcon width="28px" height="28px" />
                        </span>
                    )}
                    {duration > 0 && (
                        <span className="mx_TelematCirclePlayer_time">
                            {formatTime(started ? duration - time : duration)}
                        </span>
                    )}
                </button>
            )}
        </div>
    );
}
