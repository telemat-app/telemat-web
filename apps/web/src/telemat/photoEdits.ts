/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/
/**
 * What's done to a photo before it's sent: turned, mirrored, cropped, drawn and written on. Places are shares of the
 * photo as it came, and sizes of its shorter side, so that marks stay on what they're about when the photo is turned
 * afterwards. The same as Telemat for Android's ImageMarks.kt.
 */
export interface Point {
    x: number;
    y: number;
}

export interface Crop {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

/** First a quarter to the right [quarters] times, then mirrored. */
export interface Turn {
    quarters: number;
    isMirrored: boolean;
}

export interface DrawnLine {
    points: Point[];
    color: string;
    width: number;
}

export interface WrittenText {
    id: number;
    text: string;
    /** Its middle. */
    place: Point;
    color: string;
    size: number;
    /** How the photo was turned when it was written, which it's upright for. */
    on: Turn;
}

export type Mark = DrawnLine | WrittenText;

export const isText = (mark: Mark): mark is WrittenText => "text" in mark;

export interface PhotoEdits {
    turn: Turn;
    /** Of the photo as it's turned. */
    crop: Crop;
    marks: Mark[];
}

export const WHOLE: Crop = { left: 0, top: 0, right: 1, bottom: 1 };
export const noEdits = (): PhotoEdits => ({ turn: { quarters: 0, isMirrored: false }, crop: WHOLE, marks: [] });

export const hasEdits = ({ turn, crop, marks }: PhotoEdits): boolean =>
    turn.quarters !== 0 ||
    turn.isMirrored ||
    marks.length > 0 ||
    (Object.keys(WHOLE) as (keyof Crop)[]).some((k) => crop[k] !== WHOLE[k]);

/** Where a place of the photo as it came is on it now. */
export function toShown({ quarters, isMirrored }: Turn, { x, y }: Point): Point {
    const turned = [
        { x, y },
        { x: 1 - y, y: x },
        { x: 1 - x, y: 1 - y },
        { x: y, y: 1 - x },
    ][quarters];
    return isMirrored ? { x: 1 - turned.x, y: turned.y } : turned;
}

export function toOriginal({ quarters, isMirrored }: Turn, shown: Point): Point {
    const x = isMirrored ? 1 - shown.x : shown.x;
    const { y } = shown;
    return [
        { x, y },
        { x: y, y: 1 - x },
        { x: 1 - x, y: 1 - y },
        { x: 1 - y, y: x },
    ][quarters];
}

/** A quarter to the left, with what's kept of it. */
export function turnLeft({ turn, crop, marks }: PhotoEdits): PhotoEdits {
    return {
        // Mirrored, a turn of the photo is the other way around for who looks at it.
        turn: { ...turn, quarters: (turn.quarters + (turn.isMirrored ? 1 : 3)) % 4 },
        crop: { left: crop.top, top: 1 - crop.right, right: crop.bottom, bottom: 1 - crop.left },
        marks,
    };
}

export function mirror({ turn, crop, marks }: PhotoEdits): PhotoEdits {
    return {
        turn: { ...turn, isMirrored: !turn.isMirrored },
        crop: { ...crop, left: 1 - crop.right, right: 1 - crop.left },
        marks,
    };
}

export type CropHandle = { x: -1 | 0 | 1; y: -1 | 0 | 1 };
const SMALLEST = 0.05;

/** What's under a finger or the mouse: a corner, an edge, or the middle, which moves all of it. */
export function cropHandleAt(crop: Crop, at: Point, reach: Point): CropHandle | undefined {
    const side = (value: number, low: number, high: number, near: number): -1 | 0 | 1 =>
        Math.abs(value - low) < near ? -1 : Math.abs(value - high) < near ? 1 : 0;
    const isIn =
        at.x > crop.left - reach.x &&
        at.x < crop.right + reach.x &&
        at.y > crop.top - reach.y &&
        at.y < crop.bottom + reach.y;
    return isIn
        ? { x: side(at.x, crop.left, crop.right, reach.x), y: side(at.y, crop.top, crop.bottom, reach.y) }
        : undefined;
}

export function dragCrop(crop: Crop, { x, y }: CropHandle, dx: number, dy: number): Crop {
    const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
    if (x === 0 && y === 0) {
        const left = clamp(crop.left + dx, 0, 1 - (crop.right - crop.left));
        const top = clamp(crop.top + dy, 0, 1 - (crop.bottom - crop.top));
        return { left, top, right: left + crop.right - crop.left, bottom: top + crop.bottom - crop.top };
    }
    return {
        left: x < 0 ? clamp(crop.left + dx, 0, crop.right - SMALLEST) : crop.left,
        right: x > 0 ? clamp(crop.right + dx, crop.left + SMALLEST, 1) : crop.right,
        top: y < 0 ? clamp(crop.top + dy, 0, crop.bottom - SMALLEST) : crop.top,
        bottom: y > 0 ? clamp(crop.bottom + dy, crop.top + SMALLEST, 1) : crop.bottom,
    };
}

/** The size of the turned photo, before it's cropped. */
export const turnedSize = (image: { width: number; height: number }, turn: Turn): { width: number; height: number } =>
    turn.quarters % 2 ? { width: image.height, height: image.width } : { width: image.width, height: image.height };

/** Draws the photo with its marks, turned, [width] x [height] large with its top left corner at 0, 0. */
export function drawPhoto(
    context: CanvasRenderingContext2D,
    image: CanvasImageSource & { width: number; height: number },
    { turn, marks }: PhotoEdits,
    width: number,
    height: number,
): void {
    const [w, h] = turn.quarters % 2 ? [height, width] : [width, height];
    context.save();
    context.translate(width / 2, height / 2);
    context.scale(turn.isMirrored ? -1 : 1, 1);
    context.rotate((turn.quarters * Math.PI) / 2);
    context.translate(-w / 2, -h / 2);
    context.drawImage(image, 0, 0, w, h);
    const unit = Math.min(w, h);
    for (const mark of marks) {
        if (isText(mark)) drawText(context, mark, w, h, unit);
        else drawLine(context, mark, w, h, unit);
    }
    context.restore();
}

function drawLine(context: CanvasRenderingContext2D, line: DrawnLine, w: number, h: number, unit: number): void {
    const points = line.points.map(({ x, y }) => ({ x: x * w, y: y * h }));
    context.strokeStyle = line.color;
    context.lineWidth = line.width * unit;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    // Curves through the middles of the points, as hands don't draw corners.
    for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        context.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
    const last = points[points.length - 1];
    context.lineTo(last.x, last.y);
    context.stroke();
}

const isLight = (color: string): boolean => {
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
    return 0.3 * r + 0.59 * g + 0.11 * b > 140;
};

function drawText(context: CanvasRenderingContext2D, mark: WrittenText, w: number, h: number, unit: number): void {
    const size = mark.size * unit;
    context.save();
    context.translate(mark.place.x * w, mark.place.y * h);
    // Back from how the photo was turned, for the letters to be upright on it.
    context.rotate((-mark.on.quarters * Math.PI) / 2);
    context.scale(mark.on.isMirrored ? -1 : 1, 1);
    context.font = `700 ${size}px Inter, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.lineJoin = "round";
    context.lineWidth = size * 0.14;
    // An edge that lets it be read on anything.
    context.strokeStyle = isLight(mark.color) ? "rgba(0, 0, 0, 0.8)" : "rgba(255, 255, 255, 0.8)";
    context.fillStyle = mark.color;
    const lines = mark.text.split("\n");
    lines.forEach((line, i) => {
        const y = (i - (lines.length - 1) / 2) * size * 1.2;
        context.strokeText(line, 0, y);
        context.fillText(line, 0, y);
    });
    context.restore();
}

/** The edited photo as a file, with the name it had. */
export async function exportPhoto(image: ImageBitmap, edits: PhotoEdits, file: File): Promise<File> {
    const { width, height } = turnedSize(image, edits.turn);
    const { left, top, right, bottom } = edits.crop;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * (right - left)));
    canvas.height = Math.max(1, Math.round(height * (bottom - top)));
    const context = canvas.getContext("2d")!;
    context.translate(-left * width, -top * height);
    drawPhoto(context, image, edits, width, height);
    const type = file.type === "image/png" || file.type === "image/webp" ? file.type : "image/jpeg";
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
    if (!blob) throw new Error("The photo couldn't be written");
    return new File([blob], type === "image/jpeg" ? file.name.replace(/\.[^.]+$/, "") + ".jpg" : file.name, { type });
}
