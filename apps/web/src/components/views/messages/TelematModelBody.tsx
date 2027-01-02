/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useRef, useState } from "react";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import { type FileContent } from "matrix-js-sdk/src/types";
import { IconButton, InlineSpinner } from "@vector-im/compound-web";
import {
    CloseIcon,
    DownloadIcon,
    RestartIcon,
    SpotlightIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";

import Modal from "../../../Modal";
import { type MediaEventHelper } from "../../../utils/MediaEventHelper";
import { fileSize } from "../../../utils/FileUtils";
import { useDownloadMedia } from "../../../hooks/useDownloadMedia";
import { type Model3d, parseModel3d } from "../../../telemat/model3d/parse";
import { BACKGROUND, type Camera, Model3dRenderer, pictureOf, startCamera } from "../../../telemat/model3d/render";

/** Larger ones are only read when they're opened, if they came without a picture. */
const PICTURE_MAX_BYTES = 8 * 1024 * 1024;

/** Pictures made here, by event, for when the chat is opened again. */
const pictures = new Map<string, string>();

async function load(helper: MediaEventHelper): Promise<Model3d> {
    const blob = await helper.sourceBlob.value;
    return parseModel3d(await blob.arrayBuffer(), helper.fileName);
}

const describe = (model: Model3d): string =>
    model.triangles
        ? `${(model.triangles.length / 3).toLocaleString()} triangles`
        : `${(model.positions.length / 3).toLocaleString()} points`;

interface Props {
    mxEvent: MatrixEvent;
    mediaEventHelper: MediaEventHelper;
}

/** A point cloud or 3D model: its picture, and on a click the thing itself, to turn around. */
export function TelematModelBody({ mxEvent, mediaEventHelper }: Props): JSX.Element {
    const { info } = mxEvent.getContent<FileContent>();
    const eventId = mxEvent.getId() ?? "";
    const [picture, setPicture] = useState<string | null | undefined>(() => pictures.get(eventId));

    useEffect(() => {
        if (pictures.has(eventId)) return;
        let isCurrent = true;
        const find = async (): Promise<string | null> => {
            if (mediaEventHelper.media.hasThumbnail) return mediaEventHelper.thumbnailUrl.value;
            if (!info?.size || info.size > PICTURE_MAX_BYTES) return null;
            const canvas = await pictureOf(await load(mediaEventHelper));
            const made = canvas.toDataURL("image/jpeg", 0.85);
            pictures.set(eventId, made);
            return made;
        };
        find().then(
            (url) => isCurrent && setPicture(url),
            (e) => {
                logger.warn("Telemat: no picture of a 3D file", e);
                if (isCurrent) setPicture(null);
            },
        );
        return () => {
            isCurrent = false;
        };
    }, [eventId, info?.size, mediaEventHelper]);

    return (
        <button
            type="button"
            className="mx_TelematModel"
            onClick={() =>
                Modal.createDialog(
                    TelematModelDialog,
                    { mxEvent, mediaEventHelper },
                    "mx_Dialog_lightbox",
                    undefined,
                    true,
                )
            }
        >
            <span className="mx_TelematModel_picture">
                {picture ? <img src={picture} alt="" /> : picture === undefined ? <InlineSpinner /> : <SpotlightIcon />}
                <span className="mx_TelematModel_badge">3D</span>
            </span>
            <span className="mx_TelematModel_name">{mediaEventHelper.fileName}</span>
            <span className="mx_TelematModel_size">{info?.size ? fileSize(info.size) : ""}</span>
        </button>
    );
}

function TelematModelDialog({
    mxEvent,
    mediaEventHelper,
    onFinished,
}: Props & { onFinished: () => void }): JSX.Element {
    const [model, setModel] = useState<Model3d>();
    const [error, setError] = useState<string>();
    const [reset, setReset] = useState(0);
    const url = mediaEventHelper.media.srcHttp ?? "";
    const { download, loading } = useDownloadMedia(url, mediaEventHelper.fileName, mxEvent);

    useEffect(() => {
        load(mediaEventHelper).then(setModel, (e: Error) => setError(e.message));
    }, [mediaEventHelper]);

    return (
        <div className="mx_TelematModelDialog" role="dialog" aria-label={mediaEventHelper.fileName}>
            <div className="mx_TelematModelDialog_bar">
                <span>
                    <strong>{mediaEventHelper.fileName}</strong>
                    <span>{model && describe(model)}</span>
                </span>
                <IconButton tooltip="View from the start" onClick={() => setReset(reset + 1)}>
                    <RestartIcon />
                </IconButton>
                <IconButton tooltip="Download" disabled={loading} onClick={() => void download()}>
                    <DownloadIcon />
                </IconButton>
                <IconButton tooltip="Close" onClick={onFinished}>
                    <CloseIcon />
                </IconButton>
            </div>
            {model ? (
                <Viewer key={reset} model={model} onError={setError} />
            ) : (
                !error && (
                    <div className="mx_TelematModelDialog_state">
                        <InlineSpinner size={32} />
                    </div>
                )
            )}
            {error && <div className="mx_TelematModelDialog_state">This file can't be shown: {error}</div>}
            {model && !error && (
                <div className="mx_TelematModelDialog_hint">
                    Drag to turn, pinch or scroll to zoom, two fingers to move
                </div>
            )}
        </div>
    );
}

/** Turns slowly by itself until it's touched, which shows that it isn't a picture. */
function Viewer({ model, onError }: { model: Model3d; onError: (message: string) => void }): JSX.Element {
    const canvas = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const element = canvas.current!;
        let renderer: Model3dRenderer;
        try {
            renderer = new Model3dRenderer(element, model);
        } catch (e) {
            onError((e as Error).message);
            return;
        }
        const camera: Camera = startCamera();
        let isTouched = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        let isStale = true;
        let frame = 0;
        let before = performance.now();
        const draw = (now: number): void => {
            if (!isTouched) {
                camera.azimuth += Math.min(0.1, (now - before) / 1000) * 0.25;
                isStale = true;
            }
            before = now;
            const scale = Math.min(2, window.devicePixelRatio || 1);
            const [width, height] = [element.clientWidth * scale, element.clientHeight * scale].map(Math.round);
            if (element.width !== width || element.height !== height) {
                element.width = width;
                element.height = height;
                isStale = true;
            }
            if (isStale && width && height) renderer.draw(camera, BACKGROUND);
            isStale = false;
            frame = requestAnimationFrame(draw);
        };
        frame = requestAnimationFrame(draw);

        const pointers = new Map<number, { x: number; y: number }>();
        const middle = (): { x: number; y: number; apart: number } => {
            const all = [...pointers.values()];
            const x = all.reduce((sum, p) => sum + p.x, 0) / all.length;
            const y = all.reduce((sum, p) => sum + p.y, 0) / all.length;
            return { x, y, apart: all.length > 1 ? Math.hypot(all[0].x - all[1].x, all[0].y - all[1].y) : 0 };
        };
        const zoomBy = (factor: number): void => {
            camera.zoom = Math.min(50, Math.max(0.3, camera.zoom * factor));
            isStale = true;
        };
        const onDown = (e: PointerEvent): void => {
            isTouched = true;
            element.setPointerCapture(e.pointerId);
            pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        };
        const onMove = (e: PointerEvent): void => {
            if (!pointers.has(e.pointerId)) return;
            const was = middle();
            pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            const now = middle();
            const [dx, dy] = [(now.x - was.x) / element.clientHeight, (now.y - was.y) / element.clientHeight];
            if (pointers.size > 1 || e.shiftKey || e.buttons === 2) {
                renderer.pan(camera, dx, dy);
                if (was.apart && now.apart) zoomBy(now.apart / was.apart);
            } else {
                camera.azimuth -= dx * 4;
                camera.elevation = Math.min(1.55, Math.max(-1.55, camera.elevation + dy * 4));
            }
            isStale = true;
        };
        const onUp = (e: PointerEvent): void => void pointers.delete(e.pointerId);
        const onWheel = (e: WheelEvent): void => {
            e.preventDefault();
            isTouched = true;
            zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
        };
        const onMenu = (e: Event): void => e.preventDefault();
        element.addEventListener("pointerdown", onDown);
        element.addEventListener("pointermove", onMove);
        element.addEventListener("pointerup", onUp);
        element.addEventListener("pointercancel", onUp);
        element.addEventListener("wheel", onWheel, { passive: false });
        element.addEventListener("contextmenu", onMenu);
        // The canvas goes with them.
        return () => {
            cancelAnimationFrame(frame);
            renderer.dispose();
        };
    }, [model, onError]);

    return <canvas ref={canvas} className="mx_TelematModelDialog_canvas" />;
}
