/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { decompressLzf, isModel3d, parseModel3d } from "./parse";
import { bounds, ramp, shownColors } from "./render";

const text = (content: string): ArrayBuffer => new TextEncoder().encode(content).buffer as ArrayBuffer;

function withBinary(header: string, size: number, write: (view: DataView) => void): ArrayBuffer {
    const head = new TextEncoder().encode(header);
    const bytes = new Uint8Array(head.length + size);
    bytes.set(head);
    write(new DataView(bytes.buffer, head.length));
    return bytes.buffer;
}

const PLY_COLORS = ["x", "y", "z"].map((n) => `property float ${n}\n`).join("") +
    ["red", "green", "blue"].map((n) => `property uchar ${n}\n`).join(""); // prettier-ignore

// The same cases are in Telemat for Android's Model3dParserTest.kt.
describe("parseModel3d", () => {
    it("knows its files by their names", () => {
        expect(isModel3d("scan_20270102.PLY")).toBe(true);
        expect(isModel3d("notes.txt")).toBe(false);
        expect(isModel3d(undefined)).toBe(false);
    });

    it("reads a binary PLY with colours, from its first point on", () => {
        const header = `ply\nformat binary_little_endian 1.0\nelement vertex 2\n${PLY_COLORS}end_header\n`;
        const model = parseModel3d(
            withBinary(header, 30, (view) => {
                [500000, 1, 2].forEach((v, i) => view.setFloat32(i * 4, v, true));
                [10, 20, 30].forEach((v, i) => view.setUint8(12 + i, v));
                [500001, 3, 5].forEach((v, i) => view.setFloat32(15 + i * 4, v, true));
                [40, 50, 60].forEach((v, i) => view.setUint8(27 + i, v));
            }),
            "a.ply",
        );
        expect([...model.positions]).toEqual([0, 0, 0, 1, 2, 3]);
        expect([...model.colors!]).toEqual([10, 20, 30, 40, 50, 60]);
        expect(model.triangles).toBeUndefined();
    });

    it("reads a text PLY with faces, which become triangles", () => {
        const model = parseModel3d(
            text(
                "ply\nformat ascii 1.0\ncomment a square\nelement vertex 4\nproperty double x\nproperty double y\nproperty double z\n" +
                    "element face 1\nproperty list uchar int vertex_indices\nend_header\n0 0 0\n1 0 0\n1 1 0\n0 1 0\n4 0 1 2 3\n",
            ),
            "a.ply",
        );
        expect([...model.triangles!]).toEqual([0, 1, 2, 0, 2, 3]);
    });

    it("reads a text PCD with packed colours, leaving out points that are nowhere", () => {
        const model = parseModel3d(
            text(
                "# .PCD v.7\nVERSION .7\nFIELDS x y z rgb\nSIZE 4 4 4 4\nTYPE F F F U\nCOUNT 1 1 1 1\nWIDTH 3\nHEIGHT 1\n" +
                    "POINTS 3\nDATA ascii\n1 1 1 16711680\nnan nan nan 0\n2 2 2 255\n",
            ),
            "a.pcd",
        );
        expect([...model.positions]).toEqual([0, 0, 0, 1, 1, 1]);
        expect([...model.colors!]).toEqual([255, 0, 0, 0, 0, 255]);
    });

    it("reads a compressed PCD, where each field of all points comes after the other", () => {
        const header =
            "VERSION .7\nFIELDS x y z intensity\nSIZE 4 4 4 4\nTYPE F F F F\nCOUNT 1 1 1 1\nWIDTH 2\nHEIGHT 1\nPOINTS 2\nDATA binary_compressed\n";
        const model = parseModel3d(
            withBinary(header, 8 + 33, (view) => {
                view.setUint32(0, 33, true);
                view.setUint32(4, 32, true);
                // One run of 32 bytes as they are.
                view.setUint8(8, 31);
                [0, 1, 0, 2, 0, 3, 7, 9].forEach((v, i) => view.setFloat32(9 + i * 4, v, true));
            }),
            "a.pcd",
        );
        expect([...model.positions]).toEqual([0, 0, 0, 1, 2, 3]);
        expect([...model.intensities!]).toEqual([7, 9]);
    });

    it("decompresses what repeats", () => {
        // "abc", then 6 bytes from 3 back.
        expect([...decompressLzf(new Uint8Array([2, 97, 98, 99, 4 << 5, 2]), 9)]).toEqual([
            ...new TextEncoder().encode("abcabcabc"),
        ]);
    });

    it("reads STL, text and binary", () => {
        const solid =
            "solid x\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid";
        expect([...parseModel3d(text(solid), "a.stl").triangles!]).toEqual([0, 1, 2]);
        const binary = withBinary("solid but binary".padEnd(80), 54, (view) => {
            view.setUint32(0, 1, true);
            [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((v, i) => view.setFloat32(4 + i * 4, v, true));
        });
        expect([...parseModel3d(binary, "a.stl").positions]).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    });

    it("reads OBJ, with corners counted from the end too", () => {
        const model = parseModel3d(text("v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1/1/1 2//1 -1\n"), "a.obj");
        expect([...model.triangles!]).toEqual([0, 1, 2]);
        expect(model.up).toBe("y");
    });

    it("reads XYZ", () => {
        expect([...parseModel3d(text("0 0 0 255 0 0\n1, 2, 3, 0, 255, 0\n"), "a.xyz").colors!]).toEqual([
            255, 0, 0, 0, 255, 0,
        ]);
    });

    it("says what's wrong with a file", () => {
        expect(() => parseModel3d(text("hello"), "a.ply")).toThrow("header is incomplete");
        expect(() => parseModel3d(text("nothing here"), "a.xyz")).toThrow("no points");
        const cut = `ply\nformat ascii 1.0\nelement vertex 2\n${PLY_COLORS}end_header\n0 0 0 1 2 3\n`;
        expect(() => parseModel3d(text(cut), "a.ply")).toThrow("ends too early");
    });
});

describe("how a model is shown", () => {
    it("is as large as most of it, not as a few points far off", () => {
        const positions = new Float32Array(3000);
        for (let i = 0; i < 1000; i++) positions[i * 3] = i % 100;
        positions[0] = 1e6;
        expect(bounds(positions).radius).toBeLessThan(60);
    });

    it("is coloured by height without colours of its own", () => {
        const colors = shownColors({ positions: new Float32Array([0, 0, 0, 0, 0, 10]), up: "z" });
        expect([...colors]).toEqual([...ramp(0), ...ramp(1)]);
        expect(ramp(0)[2]).toBe(255);
        expect(ramp(1)[0]).toBe(255);
    });
});
