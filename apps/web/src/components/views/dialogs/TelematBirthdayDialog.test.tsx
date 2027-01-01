/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { beforeEach, describe, expect, it, type Mocked } from "vitest";
import { mkStubRoom, stubClient } from "test-utils";
import { render, screen, waitFor } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";

import { people } from "../../../telemat/people";
import TelematBirthdayDialog from "./TelematBirthdayDialog";

describe("TelematBirthdayDialog", () => {
    let client: Mocked<MatrixClient>;
    beforeEach(() => {
        client = stubClient() as Mocked<MatrixClient>;
        client.getRooms.mockReturnValue([]);
        people.start(client);
    });

    it("writes a birthday down, without the year if it isn't known", async () => {
        const room = mkStubRoom("!anna:server", "Anna", client);
        // As Modal shows it, without the client's context.
        render(<TelematBirthdayDialog room={room} onFinished={() => {}} />);
        await userEvent.selectOptions(screen.getByLabelText("Month"), "2");
        await userEvent.selectOptions(screen.getByLabelText("Day"), "29");
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        await waitFor(() =>
            expect(client.setAccountData).toHaveBeenCalledWith("app.telemat.settings", {
                birthdays: { "!anna:server": "--02-29" },
            }),
        );
    });
});
