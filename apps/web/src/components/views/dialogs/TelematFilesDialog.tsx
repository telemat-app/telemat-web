/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { fileNameOf, fitsShare, loadFile, selectedFiles, uniqueNames } from "../../../telemat/selectedFiles";
import { snackbar } from "../../../telemat/snackbar";
import { FileDownloader } from "../../../utils/FileDownloader";
import DialogButtons from "../elements/DialogButtons";
import ProgressBar from "../elements/ProgressBar";
import BaseDialog from "./BaseDialog";

interface Props {
    /** The messages with the files, in the order to hand them over. */
    events: MatrixEvent[];
    target: "share" | "download";
    onFinished: () => void;
}

type Step =
    | { kind: "loading" }
    /** A browser only lets a page share right after a tap. */
    | { kind: "ready"; files: File[]; problem?: string }
    | { kind: "failed"; count: number };

const plural = (n: number): string => (n === 1 ? "1 file" : `${n} files`);

// Browsers drop downloads that are started all at once.
const BETWEEN_DOWNLOADS_MS = 400;

const downloader = new FileDownloader();

/**
 * Downloads the chosen files one by one: to save them, or to hand them to another app, as many at a time as the browser
 * allows.
 */
export default function TelematFilesDialog({ events, target, onFinished }: Props): JSX.Element {
    const names = useMemo(() => uniqueNames(events.map(fileNameOf)), [events]);
    const [step, setStep] = useState<Step>({ kind: "loading" });
    // How many files are dealt with, out of those of this round.
    const [done, setDone] = useState(0);
    const closed = useRef(false);
    const queue = useRef(events.map((_, i) => i));
    const failed = useRef<number[]>([]);
    // Downloaded, but too much for the share before it.
    const held = useRef<File | undefined>(undefined);
    const handedOver = useRef(0);

    const finish = useCallback((): void => {
        if (handedOver.current > 0) {
            selectedFiles.end();
            if (target === "download") snackbar.show({ text: `${plural(handedOver.current)} downloaded` });
        }
        onFinished();
    }, [onFinished, target]);

    const download = useCallback(async (file: File): Promise<void> => {
        if (handedOver.current > 0) await new Promise((resolve) => setTimeout(resolve, BETWEEN_DOWNLOADS_MS));
        if (closed.current) return;
        await downloader.download({ blob: file, name: file.name });
        handedOver.current++;
    }, []);

    /** Goes on until there's something to tap, or nothing left. */
    const run = useCallback(async (): Promise<void> => {
        setStep({ kind: "loading" });
        const files: File[] = held.current ? [held.current] : [];
        held.current = undefined;
        while (queue.current.length > 0) {
            const index = queue.current[0];
            let file: File | undefined;
            try {
                file = await loadFile(events[index], names[index]);
            } catch (e) {
                logger.error("Telemat: couldn't download a chosen file", e);
                failed.current.push(index);
            }
            if (closed.current) return;
            queue.current.shift();
            setDone((n) => n + 1);
            if (!file) continue;
            if (target === "download") {
                await download(file);
                if (closed.current) return;
            } else if (fitsShare(files, file)) {
                files.push(file);
            } else {
                held.current = file;
                break;
            }
        }
        if (files.length > 0) setStep({ kind: "ready", files });
        else if (failed.current.length > 0) setStep({ kind: "failed", count: failed.current.length });
        else finish();
    }, [download, events, finish, names, target]);

    useEffect(() => {
        closed.current = false;
        void run();
        return () => {
            closed.current = true;
        };
        // Once: the files are those chosen when it was opened.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const share = async (files: File[]): Promise<void> => {
        try {
            await navigator.share({ files });
        } catch (e) {
            // Closed without choosing an app: the button is still there.
            if ((e as Error).name === "AbortError") return;
            logger.warn("Telemat: the browser didn't share the files", e);
            setStep({ kind: "ready", files, problem: "Your browser can't share these files. Download them instead." });
            return;
        }
        handedOver.current += files.length;
        await run();
    };

    const downloadInstead = async (files: File[]): Promise<void> => {
        for (const file of files) await download(file);
        await run();
    };

    const retry = (): void => {
        queue.current = failed.current;
        failed.current = [];
        setDone((n) => n - queue.current.length);
        void run();
    };

    let content: JSX.Element;
    if (step.kind === "loading") {
        content = (
            <>
                <div className="mx_Dialog_content">
                    <p>
                        Downloading {Math.min(done + 1, events.length)} of {events.length}…
                    </p>
                    <ProgressBar value={done} max={events.length} />
                </div>
                <DialogButtons primaryButton="Cancel" onPrimaryButtonClick={finish} hasCancel={false} />
            </>
        );
    } else if (step.kind === "ready") {
        const { files, problem } = step;
        const isAll = files.length === events.length;
        const from = handedOver.current + 1;
        const to = handedOver.current + files.length;
        content = (
            <>
                <div className="mx_Dialog_content">
                    <p>
                        {problem ??
                            (isAll
                                ? `${plural(files.length)} ready.`
                                : `Browsers share only some files at a time. Share these, and the next ones follow.`)}
                    </p>
                </div>
                <DialogButtons
                    primaryButton={
                        problem
                            ? `Download ${plural(files.length)}`
                            : isAll
                              ? "Share"
                              : `Share ${from === to ? from : `${from}–${to}`} of ${events.length}`
                    }
                    onPrimaryButtonClick={() => void (problem ? downloadInstead(files) : share(files))}
                    onCancel={finish}
                />
            </>
        );
    } else {
        content = (
            <>
                <div className="mx_Dialog_content">
                    <p>{plural(step.count)} couldn&apos;t be downloaded. Check your connection.</p>
                </div>
                <DialogButtons
                    primaryButton="Try again"
                    onPrimaryButtonClick={retry}
                    cancelButton={handedOver.current > 0 ? "Go on without" : "Cancel"}
                    onCancel={finish}
                />
            </>
        );
    }

    return (
        <BaseDialog
            className="mx_TelematFilesDialog"
            onFinished={finish}
            title={target === "share" ? `Share ${plural(events.length)}` : `Download ${plural(events.length)}`}
        >
            {content}
        </BaseDialog>
    );
}
