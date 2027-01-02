/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { shownUserId } from "matrix-js-sdk/src/models/room-member";
import React, { type JSX, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { logger } from "matrix-js-sdk/src/logger";
import { type MediaEventContent } from "matrix-js-sdk/src/types";
import { Direction, type MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";
import { Button, Form, IconButton, Search } from "@vector-im/compound-web";
import {
    CalendarIcon,
    ChatIcon,
    CloseIcon,
    LinkIcon,
    PlaySolidIcon,
    SearchIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";

import BaseCard from "./BaseCard";
import EmptyState from "./EmptyState";
import Spinner from "../elements/Spinner";
import AccessibleButton from "../elements/AccessibleButton";
import MemberAvatar from "../avatars/MemberAvatar";
import MessageEvent from "../messages/MessageEvent";
import { openSlides } from "../dialogs/TelematSlidesDialog";
import {
    attachmentsOf,
    ChatSearch,
    endOfDay,
    isGif,
    linksOf,
    messageText,
    type SearchKind,
    snippet,
    startOfDay,
} from "../../../telemat/chatSearch";
import { type Slide } from "../../../telemat/SlidesViewModel";
import { useIsPhone } from "../../../telemat/phone";
import { mediaFromContent, mediaFromMxc } from "../../../customisations/Media";
import { MediaEventHelper } from "../../../utils/MediaEventHelper";
import { type RoomPermalinkCreator } from "../../../utils/permalinks/Permalinks";
import { formatFullDateNoDayNoTime, formatTime } from "../../../DateUtils";
import { getUserLanguage } from "../../../i18n/settings";
import { SDKContext } from "../../../contexts/SDKContext";
import RoomContext, { TimelineRenderingType } from "../../../contexts/RoomContext";
import { ScopedRoomContextProvider } from "../../../contexts/ScopedRoomContext";
import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import { useDispatcher } from "../../../hooks/useDispatcher";
import SettingsStore from "../../../settings/SettingsStore";
import defaultDispatcher from "../../../dispatcher/dispatcher";
import { Action } from "../../../dispatcher/actions";
import { type ViewRoomPayload } from "../../../dispatcher/payloads/ViewRoomPayload";

const TABS: { kind: SearchKind; label: string; empty: string }[] = [
    { kind: "text", label: "Messages", empty: "No messages found" },
    { kind: "media", label: "Media", empty: "No photos or videos" },
    { kind: "video", label: "Videos", empty: "No videos" },
    { kind: "file", label: "Files", empty: "No files" },
    { kind: "link", label: "Links", empty: "No links" },
    { kind: "voice", label: "Voice", empty: "No voice or round video messages" },
    { kind: "music", label: "Music", empty: "No music" },
];

/** The wait after the last letter before the words are searched for. */
const TYPING_MS = 300;
/** Pixels before the list's end at which more is asked for. */
const LOAD_AHEAD = 600;

interface Props {
    room: Room;
    permalinkCreator: RoomPermalinkCreator;
    initial?: { kind?: SearchKind; query?: string };
    onClose: () => void;
}

interface SearchState {
    kind: SearchKind;
    query: string;
    /** The day to look from back, as the date field has it. */
    date: string;
}

// On a phone the search gives way to the chat when a result is opened: here is where to go on when it's opened again.
const leftOff = new Map<string, SearchState>();

/** Search in a chat like Telegram's: its messages by words, its media, files, links and so on, also by date. */
export function TelematChatSearch({ room, permalinkCreator, initial, onClose }: Props): JSX.Element {
    const client = useMatrixClientContext();
    const sdkContext = useContext(SDKContext);
    const roomContext = useContext(RoomContext);
    const isPhone = useIsPhone();
    const [start] = useState<SearchState>(
        () => leftOff.get(room.roomId) ?? { kind: initial?.kind ?? "text", query: initial?.query ?? "", date: "" },
    );
    const [kind, setKind] = useState(start.kind);
    const [query, setQuery] = useState(start.query);
    const [typed, setTyped] = useState(start.query);
    const [date, setDate] = useState(start.date);
    const [dateError, setDateError] = useState<string>();
    const field = useRef<HTMLInputElement>(null);
    const calendar = useRef<HTMLInputElement>(null);
    const [today] = useState(() => dayOf(new Date()));

    useEffect(() => {
        leftOff.delete(room.roomId);
    }, [room]);

    useEffect(() => {
        const timer = setTimeout(() => setQuery(typed.trim()), TYPING_MS);
        return () => clearTimeout(timer);
    }, [typed]);

    useDispatcher(defaultDispatcher, (payload) => {
        if (payload.action === Action.FocusMessageSearch && !payload.initialText) {
            setKind("text");
            field.current?.focus();
        }
    });

    const goTo = useCallback(
        (eventId: string): void => {
            if (isPhone) {
                leftOff.set(room.roomId, { kind, query, date });
                sdkContext.rightPanelStore.hide(room.roomId);
            }
            defaultDispatcher.dispatch<ViewRoomPayload>({
                action: Action.ViewRoom,
                event_id: eventId,
                highlighted: true,
                room_id: room.roomId,
                metricsTrigger: undefined, // room doesn't change
            });
        },
        [isPhone, sdkContext, room, kind, query, date],
    );

    // A day picked with nothing to look for is a place in the chat to go to.
    const jumpsToDate = kind === "text" && !query;
    const pickDate = async (picked: string): Promise<void> => {
        setDateError(undefined);
        if (!picked || !jumpsToDate) {
            setDate(picked);
            return;
        }
        try {
            const { event_id: eventId } = await client.timestampToEvent(
                room.roomId,
                startOfDay(picked),
                Direction.Forward,
            );
            goTo(eventId);
        } catch (e) {
            logger.warn("Failed to find the day in the chat", e);
            setDateError("There are no messages from that day or later.");
        }
    };

    const header = (
        <Form.Root className="mx_TelematChatSearch_header" onSubmit={(ev) => ev.preventDefault()}>
            <Search
                name="chat_search"
                placeholder="Search in this chat"
                className="mx_no_textinput"
                ref={field}
                value={typed}
                autoFocus={start.kind === "text"}
                onChange={(ev) => setTyped(ev.currentTarget.value)}
                onKeyDown={(ev) => {
                    if (ev.key !== "Escape" || !typed) return;
                    ev.stopPropagation();
                    setTyped("");
                }}
            />
            <span className="mx_TelematChatSearch_calendar">
                <IconButton
                    size="32px"
                    tooltip={jumpsToDate ? "Go to a date" : "Up to a date"}
                    onClick={() => calendar.current?.showPicker()}
                >
                    <CalendarIcon />
                </IconButton>
                <input
                    ref={calendar}
                    type="date"
                    tabIndex={-1}
                    aria-label="Date"
                    value={date}
                    max={today}
                    onChange={(ev) => void pickDate(ev.currentTarget.value)}
                />
            </span>
        </Form.Root>
    );

    return (
        <ScopedRoomContextProvider {...roomContext} timelineRenderingType={TimelineRenderingType.File}>
            <BaseCard className="mx_TelematChatSearch" header={header} onClose={onClose} withoutScrollContainer>
                <div className="mx_TelematChatSearch_tabs" role="tablist">
                    {TABS.map((tab) => (
                        <button
                            key={tab.kind}
                            type="button"
                            role="tab"
                            aria-selected={tab.kind === kind}
                            onClick={(ev) => {
                                setKind(tab.kind);
                                setDateError(undefined);
                                ev.currentTarget.scrollIntoView?.({ inline: "center", block: "nearest" });
                            }}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
                {date && !jumpsToDate && (
                    <div className="mx_TelematChatSearch_date">
                        Up to {formatFullDateNoDayNoTime(new Date(startOfDay(date)))}
                        <IconButton size="24px" tooltip="Any date" onClick={() => setDate("")}>
                            <CloseIcon />
                        </IconButton>
                    </div>
                )}
                {dateError && <div className="mx_TelematChatSearch_date">{dateError}</div>}
                {jumpsToDate ? (
                    <EmptyState
                        Icon={SearchIcon}
                        title="Search in this chat"
                        description="Type any words, or pick a date to go to it. The photos, files and links are in their tabs."
                    />
                ) : (
                    <Results
                        // Each search starts anew, from the top.
                        key={`${kind} ${date} ${query}`}
                        room={room}
                        kind={kind}
                        query={query}
                        before={date ? endOfDay(date) : undefined}
                        permalinkCreator={permalinkCreator}
                        goTo={goTo}
                    />
                )}
            </BaseCard>
        </ScopedRoomContextProvider>
    );
}

/** A day as a date field has it, here and not in UTC. */
function dayOf(date: Date): string {
    const pad = (n: number): string => String(n).padStart(2, "0");
    return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join("-");
}

interface ResultsProps {
    room: Room;
    kind: SearchKind;
    query: string;
    before?: number;
    permalinkCreator: RoomPermalinkCreator;
    goTo: (eventId: string) => void;
}

function Results({ room, kind, query, before, permalinkCreator, goTo }: ResultsProps): JSX.Element {
    const client = useMatrixClientContext();
    const [search] = useState(() => new ChatSearch(client, room, { kind, query, before }));
    const [events, setEvents] = useState<MatrixEvent[]>([]);
    const [status, setStatus] = useState<"idle" | "loading" | "nothing-yet" | "failed" | "done">("idle");
    const items = useRef<MatrixEvent[]>([]);
    const request = useRef<Promise<boolean>>(undefined);
    const gone = useRef(false);
    const list = useRef<HTMLDivElement>(null);
    const isGrid = kind === "media" || kind === "video";

    /** Gets the next results: whether there were any. One request at a time, also for the viewer. */
    const loadMore = useCallback((): Promise<boolean> => {
        const load = async (): Promise<boolean> => {
            setStatus("loading");
            try {
                const page = await search.next();
                if (gone.current) return false;
                const found = isGrid ? page.events.flatMap((event) => attachmentsOf(event, kind)) : page.events;
                items.current = [...items.current, ...found];
                setEvents(items.current);
                setStatus(!page.more ? "done" : found.length ? "idle" : "nothing-yet");
                return found.length > 0;
            } catch (e) {
                logger.warn("Failed to search in the chat", e);
                if (!gone.current) setStatus("failed");
                return false;
            } finally {
                request.current = undefined;
            }
        };
        return (request.current ??= load());
    }, [search, kind, isGrid]);

    useEffect(() => {
        gone.current = false;
        return () => {
            gone.current = true;
        };
    }, []);

    const loadIfNeeded = useCallback((): void => {
        const el = list.current;
        if (el && status === "idle" && el.scrollHeight - el.scrollTop - el.clientHeight < LOAD_AHEAD) void loadMore();
    }, [status, loadMore]);
    // Also when what was found doesn't fill the panel.
    useEffect(loadIfNeeded, [loadIfNeeded, events]);

    const open = (index: number): void =>
        openSlides({
            slides: items.current.map(slideOf),
            index,
            older: "left",
            permalinkCreator,
            goTo,
            loadMore: async () => ((await loadMore()) ? items.current.map(slideOf) : undefined),
        });

    const months: { label: string; from: number; events: MatrixEvent[] }[] = [];
    events.forEach((event, i) => {
        const label = monthOf(event);
        if (months[months.length - 1]?.label !== label) months.push({ label, from: i, events: [] });
        months[months.length - 1].events.push(event);
    });

    let end: ReactNode;
    if (status === "loading") {
        end = <Spinner />;
    } else if (status === "nothing-yet") {
        // Reading a long chat for something rare takes a while: go on only when asked to.
        end = (
            <Button kind="tertiary" size="md" onClick={() => void loadMore()}>
                Search further back
            </Button>
        );
    } else if (status === "failed") {
        end = (
            <Button kind="tertiary" size="md" onClick={() => void loadMore()}>
                That didn’t work. Try again
            </Button>
        );
    } else if (status === "done" && !events.length) {
        end = (
            <EmptyState
                Icon={SearchIcon}
                title={TABS.find((tab) => tab.kind === kind)!.empty}
                description={
                    query
                        ? "Try other words."
                        : before
                          ? "Try a later date."
                          : "What is sent in this chat appears here."
                }
            />
        );
    }

    return (
        <div className="mx_TelematChatSearch_list" ref={list} onScroll={loadIfNeeded}>
            {months.map((month) => (
                <section key={`${month.label} ${month.from}`}>
                    <h3>{month.label}</h3>
                    <div className={isGrid ? "mx_TelematChatSearch_grid" : undefined}>
                        {month.events.map((event, i) => {
                            const key = `${event.getId()} ${month.from + i}`;
                            if (isGrid)
                                return <MediaTile key={key} event={event} onClick={() => open(month.from + i)} />;
                            if (kind === "text") return <TextRow key={key} event={event} query={query} goTo={goTo} />;
                            if (kind === "link") return <LinkRow key={key} event={event} goTo={goTo} />;
                            return <AttachmentRow key={key} event={event} kind={kind} goTo={goTo} />;
                        })}
                    </div>
                </section>
            ))}
            <div className="mx_TelematChatSearch_end">{end}</div>
        </div>
    );
}

function slideOf(event: MatrixEvent, index: number): Slide {
    const content = event.getContent();
    return { key: `${event.getId()} ${index}`, name: content.filename ?? content.body ?? "", event };
}

function monthOf(event: MatrixEvent): string {
    const date = event.getDate() ?? new Date(0);
    return date.toLocaleDateString(getUserLanguage(), {
        month: "long",
        year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    });
}

function whenOf(event: MatrixEvent): string {
    const date = event.getDate() ?? new Date(0);
    const now = new Date();
    if (date.toDateString() === now.toDateString()) {
        return formatTime(date, SettingsStore.getValue("showTwelveHourTimestamps"));
    }
    return date.toLocaleDateString(getUserLanguage(), {
        day: "numeric",
        month: "short",
        year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
    });
}

function MediaTile({ event, onClick }: { event: MatrixEvent; onClick: () => void }): JSX.Element {
    const content = event.getContent();
    const isVideo = content.msgtype === "m.video";
    const media = useMemo(() => mediaFromContent(content as MediaEventContent), [content]);
    const [decrypted, setDecrypted] = useState<string | null>(null);

    useEffect(() => {
        if (!media.isEncrypted) return;
        const helper = new MediaEventHelper(event);
        let gone = false;
        const url = media.hasThumbnail || isVideo ? helper.thumbnailUrl : helper.sourceUrl;
        url.value
            .then((value) => {
                if (gone) helper.destroy();
                else setDecrypted(value);
            })
            .catch((e) => logger.warn("Failed to decrypt a thumbnail", e));
        return () => {
            gone = true;
            helper.destroy();
        };
    }, [event, media, isVideo]);

    // A video without a thumbnail of its own: the homeserver can't make one.
    const plain = isVideo && !media.hasThumbnail ? null : media.getSquareThumbnailHttp(120);
    const src = media.isEncrypted ? decrypted : plain;
    const seconds = Math.round((content.info?.duration ?? 0) / 1000);
    return (
        <button
            type="button"
            className="mx_TelematChatSearch_tile"
            aria-label={`${isVideo ? "Video" : "Photo"}, ${whenOf(event)}`}
            onClick={onClick}
        >
            {src && <img src={src} alt="" loading="lazy" />}
            {isVideo && !src && <PlaySolidIcon />}
            {isVideo && (
                <span>
                    {isGif(content)
                        ? "GIF"
                        : seconds
                          ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
                          : "Video"}
                </span>
            )}
        </button>
    );
}

function TextRow({
    event,
    query,
    goTo,
}: {
    event: MatrixEvent;
    query: string;
    goTo: (id: string) => void;
}): JSX.Element {
    const content = event.getContent();
    const text = messageText(content) || content.filename || "";
    return (
        <AccessibleButton className="mx_TelematChatSearch_row" onClick={() => goTo(event.getId()!)}>
            <MemberAvatar member={event.sender} fallbackUserId={event.getSender()} size="36px" hideTitle />
            <div className="mx_TelematChatSearch_rowMain">
                <div className="mx_TelematChatSearch_rowTop">
                    <span dir="auto">{event.sender?.name ?? shownUserId(event.getSender()!)}</span>
                    <time>{whenOf(event)}</time>
                </div>
                <div className="mx_TelematChatSearch_text" dir="auto">
                    {snippet(text, query).map((piece, i) =>
                        React.createElement(piece.hit ? "mark" : "span", { key: i }, piece.text),
                    )}
                </div>
            </div>
        </AccessibleButton>
    );
}

/** Whose and when, with a button to the message: under a link or a file, which open themselves. */
function Source({ event, goTo }: { event: MatrixEvent; goTo: (id: string) => void }): JSX.Element {
    return (
        <div className="mx_TelematChatSearch_source">
            <span dir="auto">{event.sender?.name ?? shownUserId(event.getSender()!)}</span>
            <time>{whenOf(event)}</time>
            <IconButton size="24px" tooltip="Show in chat" onClick={() => goTo(event.getId()!)}>
                <ChatIcon />
            </IconButton>
        </div>
    );
}

function LinkRow({ event, goTo }: { event: MatrixEvent; goTo: (id: string) => void }): JSX.Element {
    const links = useMemo(() => linksOf(event.getContent()), [event]);
    return (
        <div className="mx_TelematChatSearch_item">
            {links.map((link) => {
                const image = link.image?.startsWith("mxc://") && mediaFromMxc(link.image).getSquareThumbnailHttp(48);
                return (
                    <a
                        key={link.url}
                        className="mx_TelematChatSearch_link"
                        href={link.url}
                        target="_blank"
                        rel="noreferrer noopener"
                    >
                        <span className="mx_TelematChatSearch_linkIcon">
                            {image ? <img src={image} alt="" loading="lazy" /> : <LinkIcon />}
                        </span>
                        <span className="mx_TelematChatSearch_linkText" dir="auto">
                            <b>{link.title || hostOf(link.url)}</b>
                            {link.description && <span>{link.description}</span>}
                            <span className="mx_TelematChatSearch_url">{link.url}</span>
                        </span>
                    </a>
                );
            })}
            <Source event={event} goTo={goTo} />
        </div>
    );
}

function hostOf(url: string): string {
    try {
        return new URL(url).hostname.replace(/^www\./, "");
    } catch {
        return url;
    }
}

function AttachmentRow({
    event,
    kind,
    goTo,
}: {
    event: MatrixEvent;
    kind: SearchKind;
    goTo: (id: string) => void;
}): JSX.Element {
    const attachments = useMemo(() => attachmentsOf(event, kind), [event, kind]);
    return (
        <div className="mx_TelematChatSearch_item">
            {attachments.map((attachment, i) => (
                <MessageEvent
                    key={`${attachment.getId()} ${i}`}
                    mxEvent={attachment}
                    showUrlPreview={false}
                    telematInAlbum={true}
                />
            ))}
            <Source event={event} goTo={goTo} />
        </div>
    );
}
