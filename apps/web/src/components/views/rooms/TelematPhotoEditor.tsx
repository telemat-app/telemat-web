/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/
import React, { type JSX, type PointerEvent, useEffect, useRef, useState } from "react";
import classNames from "classnames";
import { Button, IconButton, InlineSpinner } from "@vector-im/compound-web";
import {
    CloseIcon,
    CropIcon,
    EditIcon,
    FlipHorizontalIcon,
    ReplyIcon,
    RotateLeftIcon,
    TextFormattingIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";

import { type Attachment, composerAttachments } from "../../../telemat/attachments";
import {
    type Crop,
    type CropHandle,
    cropHandleAt,
    dragCrop,
    drawPhoto,
    type DrawnLine,
    exportPhoto,
    hasEdits,
    isText,
    mirror,
    noEdits,
    type Point,
    toOriginal,
    toShown,
    turnedSize,
    turnLeft,
    WHOLE,
    type WrittenText,
} from "../../../telemat/photoEdits";

/** Those that stay as they are when they're drawn anew. */
export const canEditPhoto = (file: File): boolean => /^image\/(jpeg|png|webp|bmp|avif)$/.test(file.type);

type Tool = "crop" | "draw" | "write";

// The same as in Telemat for Android; the first is the one to start with.
const COLORS = ["#ff3b30", "#ffffff", "#000000", "#ff9500", "#ffcc00", "#34c759", "#0a84ff", "#af52de"];
const WIDTHS = [0.008, 0.016, 0.035];

interface Props {
    attachmentsKey: string;
    attachment: Attachment;
    onFinished: () => void;
}

/** An attached photo over the chat, which is still seen behind it: to look at, crop, turn, draw and write on. */
export function TelematPhotoEditor({ attachmentsKey, attachment, onFinished }: Props): JSX.Element {
    const original = attachment.original ?? attachment.file;
    const [image, setImage] = useState<ImageBitmap>();
    const [error, setError] = useState<string>();
    const [edits, setEdits] = useState(() => attachment.edits ?? noEdits());
    const [tool, setTool] = useState<Tool>();
    const [color, setColor] = useState(COLORS[0]);
    const [width, setWidth] = useState(WIDTHS[1]);
    const [writingId, setWritingId] = useState<number>();
    const [isSaving, setIsSaving] = useState(false);
    const [room, setRoom] = useState({ width: 0, height: 0 });
    const stage = useRef<HTMLDivElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        createImageBitmap(original).then(setImage, () => setError("This photo can't be read"));
    }, [original]);
    useEffect(() => {
        const observer = new ResizeObserver(([entry]) => setRoom(entry.contentRect));
        observer.observe(stage.current!);
        return () => observer.disconnect();
    }, []);

    // Cropped, only what's kept is shown, until it's cropped again.
    const crop: Crop = tool === "crop" ? WHOLE : edits.crop;
    const size = image && turnedSize(image, edits.turn);
    const [cropWidth, cropHeight] = [crop.right - crop.left, crop.bottom - crop.top];
    const scale = size
        ? Math.min(room.width / (size.width * cropWidth), room.height / (size.height * cropHeight), 2)
        : 0;
    const shown = { width: (size?.width ?? 0) * cropWidth * scale, height: (size?.height ?? 0) * cropHeight * scale };

    useEffect(() => {
        const element = canvas.current;
        if (!element || !image || !shown.width) return;
        const ratio = window.devicePixelRatio || 1;
        element.width = Math.round(shown.width * ratio);
        element.height = Math.round(shown.height * ratio);
        const context = element.getContext("2d")!;
        const [w, h] = [element.width / cropWidth, element.height / cropHeight];
        context.translate(-crop.left * w, -crop.top * h);
        drawPhoto(context, image, edits, w, h);
        if (tool === "crop") drawFrame(context, edits.crop, w, h, ratio);
    }, [image, edits, tool, shown.width, shown.height, crop, cropWidth, cropHeight]);

    const writing = edits.marks.find((mark) => isText(mark) && mark.id === writingId) as WrittenText | undefined;
    const changeText = (id: number, change: Partial<WrittenText>): void =>
        setEdits((now) => ({
            ...now,
            marks: now.marks.map((mark) => (isText(mark) && mark.id === id ? { ...mark, ...change } : mark)),
        }));
    const finishWriting = (): void => {
        setWritingId(undefined);
        // One left empty is none.
        setEdits((now) => ({ ...now, marks: now.marks.filter((mark) => !isText(mark) || mark.text.trim()) }));
    };
    const choose = (next: Tool): void => {
        finishWriting();
        setTool(tool === next ? undefined : next);
    };

    const drag = useRef<{ at: Point; handle?: CropHandle; line?: DrawnLine; text?: WrittenText; isMoved?: boolean }>(
        undefined,
    );
    /** Where on the whole turned photo the pointer is. */
    const shownAt = (e: PointerEvent): Point => {
        const box = canvas.current!.getBoundingClientRect();
        return {
            x: crop.left + ((e.clientX - box.left) / box.width) * cropWidth,
            y: crop.top + ((e.clientY - box.top) / box.height) * cropHeight,
        };
    };
    const onDown = (e: PointerEvent): void => {
        if (!tool || !size) return;
        canvas.current!.setPointerCapture(e.pointerId);
        const at = shownAt(e);
        if (tool === "crop") {
            drag.current = { at, handle: cropHandleAt(edits.crop, at, { x: 24 / shown.width, y: 24 / shown.height }) };
        } else if (tool === "draw") {
            const line = { points: [toOriginal(edits.turn, at)], color, width };
            drag.current = { at, line };
            setEdits({ ...edits, marks: [...edits.marks, line] });
        } else {
            const text = edits.marks.filter(isText).find((mark) => {
                const place = toShown(edits.turn, mark.place);
                return (
                    Math.abs(place.y - at.y) < mark.size &&
                    Math.abs(place.x - at.x) < Math.max(mark.size, mark.size * mark.text.length * 0.35)
                );
            });
            drag.current = { at, text };
        }
    };
    const onMove = (e: PointerEvent): void => {
        const now = drag.current;
        if (!now) return;
        const at = shownAt(e);
        if (now.handle) {
            setEdits({ ...edits, crop: dragCrop(edits.crop, now.handle, at.x - now.at.x, at.y - now.at.y) });
        } else if (now.line) {
            now.line = { ...now.line, points: [...now.line.points, toOriginal(edits.turn, at)] };
            setEdits({ ...edits, marks: [...edits.marks.slice(0, -1), now.line] });
        } else if (now.text) {
            const [from, to] = [toOriginal(edits.turn, now.at), toOriginal(edits.turn, at)];
            const place = { x: now.text.place.x + to.x - from.x, y: now.text.place.y + to.y - from.y };
            now.text = { ...now.text, place };
            changeText(now.text.id, { place });
            now.isMoved ||= Math.hypot(e.movementX, e.movementY) > 1;
        }
        now.at = at;
    };
    const onUp = (): void => {
        const now = drag.current;
        drag.current = undefined;
        if (tool !== "write" || !now || now.isMoved) return;
        if (now.text) {
            setWritingId(now.text.id);
        } else if (writing) {
            // A click beside what's being written ends it.
            finishWriting();
        } else {
            const text: WrittenText = {
                id: Date.now(),
                text: "",
                place: toOriginal(edits.turn, now.at),
                color,
                size: 0.09,
                on: edits.turn,
            };
            setEdits({ ...edits, marks: [...edits.marks, text] });
            setWritingId(text.id);
        }
    };

    const save = async (): Promise<void> => {
        if (!image) return;
        setIsSaving(true);
        const marks = edits.marks.filter((mark) => !isText(mark) || mark.text.trim());
        const final = { ...edits, marks };
        try {
            const file = hasEdits(final) ? await exportPhoto(image, final, original) : original;
            composerAttachments.edit(attachmentsKey, attachment.id, file, original, final);
            onFinished();
        } catch (e) {
            setError((e as Error).message);
            setIsSaving(false);
        }
    };

    const toolButton = (name: Tool, label: string, icon: JSX.Element): JSX.Element => (
        <IconButton
            tooltip={label}
            aria-pressed={tool === name}
            className={classNames({ mx_TelematPhotoEditor_on: tool === name })}
            onClick={() => choose(name)}
        >
            {icon}
        </IconButton>
    );
    return (
        <div className="mx_TelematPhotoEditor" role="dialog" aria-label={attachment.file.name}>
            <div className="mx_TelematPhotoEditor_bar">
                <IconButton tooltip="Close" onClick={onFinished}>
                    <CloseIcon />
                </IconButton>
                <span className="mx_TelematPhotoEditor_space" />
                {edits.marks.length > 0 && tool !== "crop" && (
                    <IconButton
                        tooltip="Undo"
                        onClick={() => {
                            setWritingId(undefined);
                            setEdits({ ...edits, marks: edits.marks.slice(0, -1) });
                        }}
                    >
                        <ReplyIcon />
                    </IconButton>
                )}
                {toolButton("crop", "Crop and turn", <CropIcon />)}
                {toolButton("draw", "Draw", <EditIcon />)}
                {toolButton("write", "Write", <TextFormattingIcon />)}
                <Button size="md" disabled={!image || isSaving} onClick={() => void save()}>
                    Done
                </Button>
            </div>
            <div className="mx_TelematPhotoEditor_stage" ref={stage}>
                {error ?? (!image && <InlineSpinner size={32} />)}
                {image && (
                    <canvas
                        ref={canvas}
                        style={{ width: shown.width, height: shown.height }}
                        className={classNames({ mx_TelematPhotoEditor_active: !!tool })}
                        onPointerDown={onDown}
                        onPointerMove={onMove}
                        onPointerUp={onUp}
                        onPointerCancel={() => (drag.current = undefined)}
                    />
                )}
            </div>
            <div className="mx_TelematPhotoEditor_bar mx_TelematPhotoEditor_options">
                {tool === "crop" && (
                    <>
                        <IconButton tooltip="Turn to the left" onClick={() => setEdits(turnLeft(edits))}>
                            <RotateLeftIcon />
                        </IconButton>
                        <IconButton tooltip="Mirror" onClick={() => setEdits(mirror(edits))}>
                            <FlipHorizontalIcon />
                        </IconButton>
                        <Button
                            kind="tertiary"
                            size="md"
                            onClick={() => setEdits({ ...noEdits(), marks: edits.marks })}
                        >
                            Reset
                        </Button>
                    </>
                )}
                {(tool === "draw" || tool === "write") &&
                    COLORS.map((choice) => (
                        <button
                            key={choice}
                            type="button"
                            aria-label={choice}
                            aria-pressed={choice === color}
                            className="mx_TelematPhotoEditor_color"
                            style={{ background: choice }}
                            onClick={() => {
                                setColor(choice);
                                if (writing) changeText(writing.id, { color: choice });
                            }}
                        />
                    ))}
                {tool === "draw" &&
                    WIDTHS.map((choice, i) => (
                        <button
                            key={choice}
                            type="button"
                            aria-label={["Thin", "Medium", "Thick"][i]}
                            aria-pressed={choice === width}
                            className="mx_TelematPhotoEditor_width"
                            onClick={() => setWidth(choice)}
                        >
                            <span style={{ width: 6 + i * 6, height: 6 + i * 6 }} />
                        </button>
                    ))}
                {writing && (
                    <>
                        <Button
                            kind="tertiary"
                            size="md"
                            onClick={() => changeText(writing.id, { size: Math.max(0.03, writing.size / 1.2) })}
                        >
                            A−
                        </Button>
                        <Button
                            kind="tertiary"
                            size="md"
                            onClick={() => changeText(writing.id, { size: Math.min(0.4, writing.size * 1.2) })}
                        >
                            A+
                        </Button>
                        <input
                            type="text"
                            autoFocus
                            key={writing.id}
                            value={writing.text}
                            placeholder="Write on the photo"
                            onChange={(e) => changeText(writing.id, { text: e.target.value })}
                            onKeyDown={(e) => {
                                if (e.key !== "Enter") return;
                                e.preventDefault();
                                finishWriting();
                            }}
                        />
                    </>
                )}
                {tool === "write" && !writing && <span>Click where to write, or drag what you wrote</span>}
            </div>
        </div>
    );
}

/** What's cut off, darker, and the frame around what's kept. */
function drawFrame(context: CanvasRenderingContext2D, crop: Crop, w: number, h: number, ratio: number): void {
    const [x, y, width, height] = [
        crop.left * w,
        crop.top * h,
        (crop.right - crop.left) * w,
        (crop.bottom - crop.top) * h,
    ];
    context.fillStyle = "rgba(0, 0, 0, 0.55)";
    context.beginPath();
    context.rect(0, 0, w, h);
    context.rect(x, y, width, height);
    context.fill("evenodd");
    context.strokeStyle = "#fff";
    context.lineWidth = ratio;
    context.strokeRect(x, y, width, height);
    context.lineWidth = 4 * ratio;
    const corner = Math.min(20 * ratio, width / 3, height / 3);
    for (const [cx, dx] of [
        [x, 1],
        [x + width, -1],
    ]) {
        for (const [cy, dy] of [
            [y, 1],
            [y + height, -1],
        ]) {
            context.beginPath();
            context.moveTo(cx + dx * corner, cy + 2 * dy * ratio);
            context.lineTo(cx + 2 * dx * ratio, cy + 2 * dy * ratio);
            context.lineTo(cx + 2 * dx * ratio, cy + dy * corner);
            context.stroke();
        }
    }
}
