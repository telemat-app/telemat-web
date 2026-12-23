/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type ReactNode, useId } from "react";

/** A round speech bubble with its tail at the bottom left, the shape of Messenger's, WhatsApp's and Signal's logos. */
const BUBBLE = "M12 2.5a9.5 9.5 0 1 1-5.4 17.3l-3.8 1.6 1.3-4.1A9.5 9.5 0 0 1 12 2.5z";

interface Style {
    /** One colour, or several from the bottom left to the top right. */
    background: string[];
    glyph: ReactNode;
    /** The glyph's size, of the icon's. */
    scale: number;
    square?: boolean;
}

const STYLES: Record<string, Style> = {
    telegram: {
        background: ["#2aabee"],
        scale: 0.68,
        glyph: <path fill="#fff" d="M2.2 11.2 21 3.6l-3.4 16.8-6-4.4L9 19l.2-4.4 8-7.4-9.6 6z" />,
    },
    whatsapp: {
        background: ["#25d366"],
        scale: 0.78,
        glyph: (
            <>
                <path fill="none" stroke="#fff" strokeWidth="1.9" d={BUBBLE} />
                <path
                    fill="#fff"
                    d="M8.6 7.4C9.1 7 9.6 7.2 9.8 7.6l.8 1.8c.2.4 0 .8-.3 1.1l-.4.4c.6 1.3 1.7 2.5 3.1 3.1l.4-.4c.3-.3.7-.4 1.1-.2l1.8.8c.4.2.6.7.2 1.2-.7 1-1.7 1.4-2.9 1-2.8-.9-5.2-3.3-6.1-6.1-.3-1.1.1-2.2 1.1-2.9z"
                />
            </>
        ),
    },
    instagram: {
        background: ["#feda75", "#fa7e1e", "#d62976", "#962fbf", "#4f5bd5"],
        scale: 0.72,
        square: true,
        glyph: (
            <>
                <g fill="none" stroke="#fff" strokeWidth="2">
                    <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
                    <circle cx="12" cy="12" r="4" />
                </g>
                <circle cx="16.9" cy="7.1" r="1.1" fill="#fff" />
            </>
        ),
    },
    messenger: {
        background: ["#0695ff", "#a334fa", "#ff6968"],
        scale: 0.74,
        glyph: (
            <>
                <path fill="#fff" d={BUBBLE} />
                <path fill="#7b4dfa" d="m6.2 14.6 4.4-5 2.4 2.3 4.8-2.5-4.4 5-2.4-2.3z" />
            </>
        ),
    },
    signal: { background: ["#3a76f0"], scale: 0.7, glyph: <path fill="#fff" d={BUBBLE} /> },
    matrix: {
        background: ["#1a1a1a"],
        scale: 0.72,
        glyph: (
            <g fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round">
                <path d="M5 3H3v18h2M19 3h2v18h-2" />
                <path d="M8 16v-6m0 2c0-1.2.9-2 2-2s2 .8 2 2v4m0-4c0-1.2.9-2 2-2s2 .8 2 2v4" />
            </g>
        ),
    },
};

function styleOf(network: string): Style | undefined {
    return STYLES[network.toLowerCase().replace(/^(fb|facebook) /, "")];
}

/** Whether there's an icon for a network, by its name, e.g. "Telegram" or "Facebook Messenger". */
export function hasMessengerIcon(network: string): boolean {
    return !!styleOf(network);
}

/** A messenger's icon on the tabs, drawn like in Telemat for Android; "Matrix" is one too. */
export function MessengerIcon({ network }: { network: string }): JSX.Element | null {
    const gradient = useId();
    const style = styleOf(network);
    if (!style) return null;
    const { background, glyph, scale, square } = style;
    return (
        <svg className="mx_TelematMessengerIcon" viewBox="0 0 24 24" aria-hidden="true">
            {background.length > 1 && (
                <linearGradient id={gradient} x1="0" y1="1" x2="1" y2="0">
                    {background.map((color, i) => (
                        <stop key={color} offset={i / (background.length - 1)} stopColor={color} />
                    ))}
                </linearGradient>
            )}
            <rect
                width="24"
                height="24"
                rx={square ? 6.7 : 12}
                fill={background.length > 1 ? `url(#${gradient})` : background[0]}
            />
            <g transform={`translate(${12 * (1 - scale)} ${12 * (1 - scale)}) scale(${scale})`}>{glyph}</g>
        </svg>
    );
}
