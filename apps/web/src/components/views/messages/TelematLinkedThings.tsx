/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/
import React, { type JSX, useMemo, useState } from "react";
import { type MatrixEvent, MsgType } from "matrix-js-sdk/src/matrix";
import { Button, InlineSpinner } from "@vector-im/compound-web";
import { PopOutIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { type GithubDetails, githubDetails, type LinkedThing, linkedThings } from "../../../telemat/linkedThings";

/** Cards for what the links of a message lead to, which show it here on a click. */
export function TelematLinkedThings({ mxEvent }: { mxEvent: MatrixEvent }): JSX.Element | null {
    const { msgtype, body } = mxEvent.getContent();
    const things = useMemo(
        () => (msgtype === MsgType.Text && typeof body === "string" ? linkedThings(body) : []),
        [msgtype, body],
    );
    if (things.length === 0) return null;
    return (
        <div className="mx_TelematLinked">
            {things.map((thing) => (
                <LinkedCard key={thing.url} thing={thing} />
            ))}
        </div>
    );
}

function LinkedCard({ thing }: { thing: LinkedThing }): JSX.Element {
    const [isShown, setIsShown] = useState(false);
    const link = { href: thing.url, target: "_blank", rel: "noreferrer noopener" };
    return (
        <div className="mx_TelematLinked_card" data-service={thing.service}>
            <div className="mx_TelematLinked_bar">
                <a {...link}>
                    {thing.title}
                    <PopOutIcon />
                </a>
                <Button kind="tertiary" size="md" onClick={() => setIsShown(!isShown)}>
                    {isShown ? "Hide" : "Show here"}
                </Button>
            </div>
            {isShown && thing.embed && <Embedded thing={thing} embed={thing.embed} />}
            {isShown && thing.github && <Github path={thing.github} />}
        </div>
    );
}

function Embedded({ thing, embed }: { thing: LinkedThing; embed: string }): JSX.Element {
    const [attempt, setAttempt] = useState(0);
    const size = thing.shape >= 10 ? { height: thing.shape } : { aspectRatio: String(1 / thing.shape) };
    return (
        <>
            <iframe
                key={attempt}
                src={embed}
                title={thing.title}
                style={size}
                // Its own page needs to be itself to play and to know who's signed in, but not to lead this one away.
                sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-presentation allow-storage-access-by-user-activation"
                allow="fullscreen; encrypted-media; picture-in-picture; storage-access"
                // YouTube only plays for those who say where they are.
                referrerPolicy="strict-origin-when-cross-origin"
            />
            {thing.signIn && (
                <div className="mx_TelematLinked_hint">
                    Doesn&apos;t show?{" "}
                    <a href={thing.signIn} target="_blank" rel="noreferrer noopener">
                        Sign in to Google
                    </a>{" "}
                    in this browser, then{" "}
                    <button type="button" onClick={() => setAttempt(attempt + 1)}>
                        try again
                    </button>
                    .
                </div>
            )}
        </>
    );
}

function Github({ path }: { path: string }): JSX.Element {
    const [details, setDetails] = useState<GithubDetails | Error>();
    React.useEffect(() => {
        githubDetails(path).then(setDetails, setDetails);
    }, [path]);
    if (!details) return <InlineSpinner />;
    if (details instanceof Error) return <div className="mx_TelematLinked_hint">{details.message}</div>;
    return (
        <div className="mx_TelematLinked_github">
            <strong>{details.title}</strong>
            <span>{details.state}</span>
            {details.text && <p>{details.text}</p>}
        </div>
    );
}
