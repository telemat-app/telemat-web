/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type ReactNode, useEffect, useRef, useState } from "react";
import { PlaySolidIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

// The ring around the circle, in the SVG's units: the circle is 240px.
const SIZE = 240;
const STROKE = 4;
const RADIUS = SIZE / 2 - STROKE / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function formatTime(seconds: number): string {
    const s = Math.max(0, Math.floor(seconds));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * A round video message played like Telegram's: no player controls, a tap plays or pauses it, a ring around it fills
 * as it plays, and a badge tells the time left. The video comes from Element's video body, inside [children].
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
            setPlaying(!video.paused && !video.ended);
            setTime(video.currentTime);
            if (Number.isFinite(video.duration) && video.duration > 0) setDuration(video.duration);
        };
        const ended = (): void => {
            video.currentTime = 0;
            update();
        };
        const events = ["play", "pause", "timeupdate", "loadedmetadata", "durationchange"];
        events.forEach((e) => video.addEventListener(e, update));
        video.addEventListener("ended", ended);
        update();
        return () => {
            events.forEach((e) => video.removeEventListener(e, update));
            video.removeEventListener("ended", ended);
        };
    }, [video]);

    const toggle = (): void => {
        if (!video) return;
        if (video.paused) {
            video.muted = false;
            void video.play();
        } else {
            video.pause();
        }
    };

    const progress = duration > 0 ? Math.min(1, time / duration) : 0;
    const started = playing || time > 0;
    return (
        <div ref={ref} className="mx_TelematCirclePlayer">
            {children}
            {video && (
                <button
                    type="button"
                    className={"mx_TelematCirclePlayer_overlay" + (playing ? " mx_TelematCirclePlayer_playing" : "")}
                    aria-label={playing ? "Pause" : "Play"}
                    onClick={toggle}
                >
                    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="mx_TelematCirclePlayer_ring" aria-hidden>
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
