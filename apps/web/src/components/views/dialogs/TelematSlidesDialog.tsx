/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useRef } from "react";
import { useCreateAutoDisposedViewModel, useViewModel } from "@element-hq/web-shared-components";

import ImageView from "../elements/ImageView";
import Spinner from "../elements/Spinner";
import Modal from "../../../Modal";
import { type RoomPermalinkCreator } from "../../../utils/permalinks/Permalinks";
import { SlidesViewModel, type SlidesViewModelProps } from "../../../telemat/SlidesViewModel";
import { formatFullDateNoDayNoTime } from "../../../DateUtils";

interface Props extends SlidesViewModelProps {
    /** Whose pictures they are, for those that aren't messages. */
    title?: string;
    permalinkCreator?: RoomPermalinkCreator;
    /** Goes to a message in the chat. */
    goTo?: (eventId: string) => void;
    onFinished: () => void;
}

/** How far a finger has to move sideways to go to another picture. */
const SWIPE_DISTANCE = 50;

/** Pictures and videos full screen, one at a time: with the arrows, a swipe, or a row of small ones below. */
export function TelematSlidesDialog({ title, permalinkCreator, goTo, onFinished, ...props }: Props): JSX.Element {
    const vm = useCreateAutoDisposedViewModel(() => new SlidesViewModel(props));
    const { slides, index, src } = useViewModel(vm);
    const touch = useRef<{ x: number; y: number } | undefined>(undefined);
    const slide = slides[index];

    useEffect(() => vm.start(), [vm]);

    let body: JSX.Element | undefined;
    if (src === "") {
        body = <Spinner />;
    } else if (src && slide.event?.getContent().msgtype === "m.video") {
        body = (
            <video
                key={slide.key}
                className="mx_TelematSlides_video"
                src={src}
                controls
                autoPlay
                playsInline
                onMouseDown={(ev) => ev.stopPropagation()}
            />
        );
    }

    const info = slide.event ? undefined : (
        <div className="mx_ImageView_info_wrapper">
            <div className="mx_ImageView_info">
                <div className="mx_ImageView_info_sender">{title}</div>
                <div className="mx_TelematSlides_caption">
                    {[
                        slides.length > 1 && `${index + 1} of ${slides.length}`,
                        slide.date && formatFullDateNoDayNoTime(new Date(slide.date)),
                    ]
                        .filter(Boolean)
                        .join(" · ")}
                </div>
            </div>
        </div>
    );

    const strip =
        !slide.event && slides.length > 1 ? (
            <div className="mx_TelematSlides_strip">
                {slides.map(({ key, thumbnail }, i) => (
                    <button
                        key={key}
                        type="button"
                        aria-label={`Picture ${i + 1} of ${slides.length}`}
                        aria-current={i === index}
                        ref={i === index ? scrollIntoStrip : undefined}
                        onClick={() => void vm.show(i)}
                    >
                        <img src={thumbnail ?? undefined} alt="" loading="lazy" />
                    </button>
                ))}
            </div>
        ) : undefined;

    return (
        <div
            className="mx_TelematSlides"
            onTouchStart={(ev) => {
                const inStrip = (ev.target as Element).closest(".mx_TelematSlides_strip, video");
                touch.current =
                    ev.touches.length === 1 && !inStrip
                        ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY }
                        : undefined;
            }}
            onTouchEnd={(ev) => {
                if (!touch.current) return;
                const x = ev.changedTouches[0].clientX - touch.current.x;
                const y = ev.changedTouches[0].clientY - touch.current.y;
                touch.current = undefined;
                if (Math.abs(x) < SWIPE_DISTANCE || Math.abs(x) < 2 * Math.abs(y)) return;
                if (x > 0) vm.goToPrevious();
                else vm.goToNext();
            }}
        >
            <ImageView
                src={src}
                name={slide.name}
                mxEvent={slide.event}
                permalinkCreator={permalinkCreator}
                navigation={vm}
                onFinished={onFinished}
                telematBody={body}
                telematInfo={info}
                telematFooter={strip}
                telematShowInChat={
                    slide.event && goTo
                        ? () => {
                              onFinished();
                              goTo(slide.event!.getId()!);
                          }
                        : undefined
                }
            />
        </div>
    );
}

function scrollIntoStrip(button: HTMLButtonElement | null): void {
    button?.scrollIntoView?.({ block: "nearest", inline: "center" });
}

export function openSlides(props: Omit<Props, "onFinished">): void {
    Modal.createDialog(TelematSlidesDialog, props, "mx_Dialog_lightbox", undefined, true);
}
