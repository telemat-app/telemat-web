/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { logger } from "matrix-js-sdk/src/logger";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";
import {
    BaseViewModel,
    type LightboxNavigationViewActions,
    type LightboxNavigationViewSnapshot,
} from "@element-hq/web-shared-components";

import { MediaEventHelper } from "../utils/MediaEventHelper";

/** One picture or video of a viewer. */
export interface Slide {
    key: string;
    name: string;
    /** The message it's from. */
    event?: MatrixEvent;
    /** Its address, where it isn't a message's. */
    src?: string;
    thumbnail?: string | null;
    /** When it was set or sent, in ms, where it's known. */
    date?: number;
}

export interface SlidesViewModelProps {
    /** Newest first. */
    slides: Slide[];
    index: number;
    /** The side the older ones are on: left for messages, like in the chat; right for profile pictures. */
    older: "left" | "right";
    /** Gets more, and gives all of them, or undefined when there are no more. */
    loadMore?: () => Promise<Slide[] | undefined>;
    /** Whether to get more at once, not when the last one is reached. */
    loadAtStart?: boolean;
}

export interface SlidesViewModelSnapshot extends LightboxNavigationViewSnapshot {
    slides: Slide[];
    index: number;
    /** The address of the one shown; empty while it loads, null when it couldn't be. */
    src: string | null;
}

/** Steps through pictures and videos in a viewer: those a search found, or a person's profile pictures. */
export class SlidesViewModel
    extends BaseViewModel<SlidesViewModelSnapshot, SlidesViewModelProps>
    implements LightboxNavigationViewActions
{
    private helper?: MediaEventHelper;
    private mayHaveMore: boolean;

    public constructor(props: SlidesViewModelProps) {
        super(props, {
            slides: props.slides,
            index: props.index,
            src: "",
            canGoToPrevious: false,
            canGoToNext: false,
            isNavigating: false,
        });
        this.mayHaveMore = !!props.loadMore;
        this.disposables.track(() => this.helper?.destroy());
    }

    public start(): void {
        // In development, React can call this on a view model it has already disposed.
        if (this.isDisposed) return;
        void this.show(this.props.index);
        if (this.props.loadAtStart) void this.loadMore();
    }

    public goToPrevious = (): void => this.step(this.props.older === "left" ? 1 : -1);

    public goToNext = (): void => this.step(this.props.older === "left" ? -1 : 1);

    public show = async (index: number): Promise<void> => {
        const slide = this.snapshot.current.slides[index];
        if (!slide) return;
        this.helper?.destroy();
        this.helper = undefined;
        this.snapshot.merge({ index, src: slide.src ?? "", ...this.ends(index) });
        if (slide.src || !slide.event) return;
        const helper = (this.helper = new MediaEventHelper(slide.event));
        const src = await helper.sourceUrl.value.catch((e) => {
            logger.warn("Failed to load a picture for the viewer", e);
            return null;
        });
        // Unless another one is shown by now.
        if (this.helper === helper && !this.isDisposed) this.snapshot.merge({ src });
    };

    private step(by: 1 | -1): void {
        const { index, slides, isNavigating } = this.snapshot.current;
        if (slides[index + by]) {
            void this.show(index + by);
        } else if (by === 1 && this.mayHaveMore && !isNavigating) {
            void this.loadMore().then(() => {
                if (!this.isDisposed && this.snapshot.current.index === index) void this.show(index + 1);
            });
        }
    }

    /** Which ways there is something. */
    private ends(
        index: number,
        slides = this.snapshot.current.slides,
    ): Pick<SlidesViewModelSnapshot, "canGoToPrevious" | "canGoToNext"> {
        const older = index < slides.length - 1 || (this.mayHaveMore && !this.props.loadAtStart);
        const newer = index > 0;
        return this.props.older === "left"
            ? { canGoToPrevious: older, canGoToNext: newer }
            : { canGoToPrevious: newer, canGoToNext: older };
    }

    /** Gets more; for pictures listed at once, all there are. */
    private async loadMore(): Promise<void> {
        const { loadMore, loadAtStart } = this.props;
        if (!loadMore) return;
        if (!loadAtStart) this.snapshot.merge({ isNavigating: true });
        try {
            do {
                const slides = await loadMore();
                if (this.isDisposed) return;
                if (!slides) this.mayHaveMore = false;
                const shown = slides ?? this.snapshot.current.slides;
                this.snapshot.merge({ slides: shown, ...this.ends(this.snapshot.current.index, shown) });
                if (!loadAtStart) return;
            } while (this.mayHaveMore);
        } catch (e) {
            logger.warn("Failed to get more pictures for the viewer", e);
        } finally {
            if (!this.isDisposed) this.snapshot.merge({ isNavigating: false });
        }
    }
}
