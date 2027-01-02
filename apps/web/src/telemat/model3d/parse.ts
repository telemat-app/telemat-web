/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

/**
 * Reads point clouds and 3D models: PLY, PCD, XYZ, STL and OBJ, text and binary. Telemat for Android reads the same
 * (Model3dParser.kt), with the same tests.
 */
export interface Model3d {
    /** Three numbers a point, from the first point on, as the coordinates of a map don't fit in 32 bits. */
    positions: Float32Array;
    /** Red, green and blue a point, if the file has colours. */
    colors?: Uint8Array;
    /** How strongly each point reflected, if the file says so. */
    intensities?: Float32Array;
    /** Three points a triangle; none for a point cloud. */
    triangles?: Uint32Array;
    up: "y" | "z";
}

/** More points than these aren't told apart on a screen: every second, third... is taken. */
const MAX_POINTS = 4_000_000;

const EXTENSION = /\.(ply|pcd|xyz|stl|obj)$/i;

export const isModel3d = (fileName: string | undefined): boolean => !!fileName && EXTENSION.test(fileName);

/** @throws Error when it isn't such a file, or has no points. */
export function parseModel3d(data: ArrayBuffer, fileName: string): Model3d {
    const extension = EXTENSION.exec(fileName)?.[1].toLowerCase();
    const bytes = new Uint8Array(data);
    let model: Model3d;
    if (extension === "ply") model = parsePly(bytes);
    else if (extension === "pcd") model = parsePcd(bytes);
    else if (extension === "xyz") model = parseXyz(bytes);
    else if (extension === "stl") model = parseStl(bytes);
    else if (extension === "obj") model = parseObj(bytes);
    else throw new Error("Not a 3D file");
    if (model.positions.length === 0) throw new Error("It has no points");
    return model;
}

/** Gathers points, leaving out those that are nowhere. */
class Points {
    private readonly positions: Float32Array;
    private readonly colors?: Uint8Array;
    private readonly intensities?: Float32Array;
    private origin?: [number, number, number];
    private count = 0;
    /** Where each point of the file went, for the triangles; -1 for one left out. */
    public readonly indices?: Int32Array;

    public constructor(size: number, hasColors: boolean, hasIntensities: boolean, hasTriangles: boolean) {
        this.positions = new Float32Array(size * 3);
        if (hasColors) this.colors = new Uint8Array(size * 3);
        else if (hasIntensities) this.intensities = new Float32Array(size);
        if (hasTriangles) this.indices = new Int32Array(size).fill(-1);
    }

    public add(index: number, x: number, y: number, z: number, r = 0, g = 0, b = 0, intensity = 0): void {
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
        this.origin ??= [x, y, z];
        const at = this.count * 3;
        this.positions[at] = x - this.origin[0];
        this.positions[at + 1] = y - this.origin[1];
        this.positions[at + 2] = z - this.origin[2];
        if (this.colors) {
            this.colors[at] = r;
            this.colors[at + 1] = g;
            this.colors[at + 2] = b;
        }
        if (this.intensities) this.intensities[this.count] = intensity;
        if (this.indices) this.indices[index] = this.count;
        this.count++;
    }

    public build(up: "y" | "z", faces?: number[]): Model3d {
        const model: Model3d = { positions: this.positions.slice(0, this.count * 3), up };
        if (this.colors) model.colors = this.colors.slice(0, this.count * 3);
        if (this.intensities) model.intensities = this.intensities.slice(0, this.count);
        if (faces?.length && this.indices) {
            const triangles: number[] = [];
            for (let i = 0; i < faces.length; i += 3) {
                const corners = [0, 1, 2].map((k) => this.indices![faces[i + k]] ?? -1);
                if (corners.every((corner) => corner >= 0)) triangles.push(...corners);
            }
            if (triangles.length) model.triangles = Uint32Array.from(triangles);
        }
        return model;
    }
}

const strideFor = (count: number, hasFaces = false): number => (hasFaces ? 1 : Math.ceil(count / MAX_POINTS) || 1);

const decoder = new TextDecoder("latin1");

/** The end of the line that starts with [word], within the first 64 KB. */
function headerEnd(bytes: Uint8Array, word: string): number {
    const head = decoder.decode(bytes.subarray(0, 65536));
    const at = head.search(new RegExp(`^${word}`, "m"));
    const end = at < 0 ? -1 : head.indexOf("\n", at);
    if (end < 0) throw new Error("The file's header is incomplete");
    return end + 1;
}

const SIZES: Record<string, number> = {
    char: 1, int8: 1, uchar: 1, uint8: 1, short: 2, int16: 2, ushort: 2, uint16: 2,
    int: 4, int32: 4, uint: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8,
}; // prettier-ignore

function readScalar(view: DataView, at: number, type: string, little: boolean): number {
    switch (type) {
        case "char":
        case "int8":
            return view.getInt8(at);
        case "uchar":
        case "uint8":
            return view.getUint8(at);
        case "short":
        case "int16":
            return view.getInt16(at, little);
        case "ushort":
        case "uint16":
            return view.getUint16(at, little);
        case "int":
        case "int32":
            return view.getInt32(at, little);
        case "uint":
        case "uint32":
            return view.getUint32(at, little);
        case "float":
        case "float32":
            return view.getFloat32(at, little);
        case "double":
        case "float64":
            return view.getFloat64(at, little);
        default:
            throw new Error(`Unknown type ${type}`);
    }
}

interface PlyProperty {
    name: string;
    type: string;
    /** The type of a list's length; none for a single value. */
    lengthType?: string;
}

interface PlyElement {
    name: string;
    count: number;
    properties: PlyProperty[];
}

function parsePly(bytes: Uint8Array): Model3d {
    const start = headerEnd(bytes, "end_header");
    const lines = decoder.decode(bytes.subarray(0, start)).split(/\r?\n/);
    if (lines[0].trim() !== "ply") throw new Error("Not a PLY file");
    let format = "ascii";
    const elements: PlyElement[] = [];
    for (const line of lines) {
        const words = line.trim().split(/\s+/);
        if (words[0] === "format") format = words[1];
        else if (words[0] === "element") elements.push({ name: words[1], count: Number(words[2]), properties: [] });
        else if (words[0] === "property" && words[1] === "list")
            elements.at(-1)?.properties.push({ name: words[4], type: words[3], lengthType: words[2] });
        else if (words[0] === "property") elements.at(-1)?.properties.push({ name: words[2], type: words[1] });
    }

    const vertices = elements.find((element) => element.name === "vertex");
    if (!vertices) throw new Error("It has no points");
    const find = (...names: string[]): number => vertices.properties.findIndex((p) => names.includes(p.name));
    const [x, y, z] = [find("x"), find("y"), find("z")];
    if (x < 0 || y < 0 || z < 0) throw new Error("Its points have no coordinates");
    const [r, g, b] = [
        find("red", "r", "diffuse_red"),
        find("green", "g", "diffuse_green"),
        find("blue", "b", "diffuse_blue"),
    ];
    const hasColors = r >= 0 && g >= 0 && b >= 0;
    // Written as 0 to 1 by some.
    const colorScale = hasColors && /^(float|double)/.test(vertices.properties[r].type) ? 255 : 1;
    const intensity = find("intensity", "scalar_Intensity", "scalar_intensity", "reflectance");
    const hasFaces = elements.some((element) => element.name === "face" && element.count > 0);
    const stride = strideFor(vertices.count, hasFaces);
    const points = new Points(Math.ceil(vertices.count / stride), hasColors, intensity >= 0, hasFaces);
    const faces: number[] = [];

    const next =
        format === "ascii" ? textReader(bytes, start) : binaryReader(bytes, start, format === "binary_little_endian");
    for (const element of elements) {
        const values = Array.from({ length: element.properties.length }, () => 0);
        const isFace = element.name === "face";
        for (let i = 0; i < element.count; i++) {
            for (let p = 0; p < element.properties.length; p++) {
                const property = element.properties[p];
                if (property.lengthType === undefined) {
                    values[p] = next(property.type);
                    continue;
                }
                const length = next(property.lengthType);
                const isCorners = isFace && /^vertex_ind(ex|ices)$/.test(property.name);
                let first = 0;
                let last = 0;
                for (let k = 0; k < length; k++) {
                    const corner = next(property.type);
                    if (!isCorners) continue;
                    // A face of more corners is a fan of triangles.
                    if (k === 0) first = corner;
                    else if (k >= 2) faces.push(first, last, corner);
                    last = corner;
                }
            }
            if (element === vertices && i % stride === 0) {
                points.add(
                    i, values[x], values[y], values[z],
                    values[r] * colorScale, values[g] * colorScale, values[b] * colorScale, values[intensity],
                ); // prettier-ignore
            }
        }
        if (isFace || (element === vertices && !hasFaces)) break;
    }
    return points.build("z", faces);
}

/** The next number of a text, whatever its type. */
function textReader(bytes: Uint8Array, start: number): () => number {
    let at = start;
    return () => {
        while (at < bytes.length && bytes[at] <= 32) at++;
        if (at >= bytes.length) throw new Error("The file ends too early");
        const from = at;
        while (at < bytes.length && bytes[at] > 32) at++;
        return Number(String.fromCharCode(...bytes.subarray(from, at)));
    };
}

function binaryReader(bytes: Uint8Array, start: number, little: boolean): (type: string) => number {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = start;
    return (type) => {
        const size = SIZES[type];
        if (at + size > bytes.length) throw new Error("The file ends too early");
        const value = readScalar(view, at, type, little);
        at += size;
        return value;
    };
}

function parsePcd(bytes: Uint8Array): Model3d {
    const start = headerEnd(bytes, "DATA");
    const header = new Map<string, string[]>();
    for (const line of decoder.decode(bytes.subarray(0, start)).split(/\r?\n/)) {
        const [word, ...values] = line.trim().split(/\s+/);
        header.set(word, values);
    }
    const fields = header.get("FIELDS") ?? [];
    const sizes = (header.get("SIZE") ?? []).map(Number);
    const types = header.get("TYPE") ?? [];
    const counts = (header.get("COUNT") ?? fields.map(() => "1")).map(Number);
    const count = Number(
        header.get("POINTS")?.[0] ?? Number(header.get("WIDTH")?.[0]) * Number(header.get("HEIGHT")?.[0] ?? 1),
    );
    const [x, y, z] = ["x", "y", "z"].map((name) => fields.indexOf(name));
    if (x < 0 || y < 0 || z < 0 || !count) throw new Error("It has no points");
    const rgb = fields.findIndex((name) => name === "rgb" || name === "rgba");
    const intensity = fields.indexOf("intensity");
    const stride = strideFor(count);
    const points = new Points(Math.ceil(count / stride), rgb >= 0, intensity >= 0, false);
    const layout = header.get("DATA")![0];

    // The colour is three bytes of one number, which some write as a float.
    const bits = new DataView(new ArrayBuffer(4));
    const addColored = (i: number, at: (field: number) => number): void => {
        let packed = 0;
        if (rgb >= 0) {
            packed = at(rgb);
            if (types[rgb] === "F") {
                bits.setFloat32(0, packed);
                packed = bits.getUint32(0);
            }
        }
        const strength = intensity >= 0 ? at(intensity) : 0;
        points.add(i, at(x), at(y), at(z), (packed >> 16) & 255, (packed >> 8) & 255, packed & 255, strength);
    };

    if (layout === "ascii") {
        const next = textReader(bytes, start);
        const values = fields.map(() => 0);
        for (let i = 0; i < count; i++) {
            for (let f = 0; f < fields.length; f++) for (let k = 0; k < counts[f]; k++) values[f] = next();
            if (i % stride === 0) addColored(i, (field) => values[field]);
        }
        return points.build("z");
    }

    const offsets: number[] = [];
    let pointSize = 0;
    fields.forEach((_, f) => {
        offsets.push(pointSize);
        pointSize += sizes[f] * counts[f];
    });
    let data = bytes.subarray(start);
    const isCompressed = layout === "binary_compressed";
    if (isCompressed) {
        const view = new DataView(data.buffer, data.byteOffset);
        data = decompressLzf(data.subarray(8, 8 + view.getUint32(0, true)), view.getUint32(4, true));
    }
    if (data.length < count * pointSize) throw new Error("The file ends too early");
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const TYPES: Record<string, string> = {
        F4: "float", F8: "double", U1: "uchar", U2: "ushort", U4: "uint", I1: "char", I2: "short", I4: "int",
    }; // prettier-ignore
    const kinds = fields.map((_, f) => TYPES[types[f] + sizes[f]]);
    for (let i = 0; i < count; i += stride) {
        // Compressed, each field of all points comes after the other.
        addColored(i, (f) =>
            readScalar(
                view,
                isCompressed ? offsets[f] * count + i * sizes[f] * counts[f] : i * pointSize + offsets[f],
                kinds[f],
                true,
            ),
        );
    }
    return points.build("z");
}

/** LZF, which PCD files are compressed with. */
export function decompressLzf(input: Uint8Array, size: number): Uint8Array {
    const output = new Uint8Array(size);
    let from = 0;
    let to = 0;
    while (from < input.length) {
        const control = input[from++];
        if (control < 32) {
            output.set(input.subarray(from, from + control + 1), to);
            from += control + 1;
            to += control + 1;
            continue;
        }
        let length = control >> 5;
        if (length === 7) length += input[from++];
        let source = to - ((control & 31) << 8) - input[from++] - 1;
        if (source < 0) throw new Error("The file is damaged");
        for (let k = 0; k < length + 2; k++) output[to++] = output[source++];
    }
    return output;
}

function parseXyz(bytes: Uint8Array): Model3d {
    const rows: number[][] = [];
    for (const line of decoder.decode(bytes).split("\n")) {
        const values = line.trim().split(/[\s,;]+/).map(Number); // prettier-ignore
        if (values.length >= 3 && values.slice(0, 3).every(Number.isFinite)) rows.push(values);
    }
    const hasColors =
        rows.length > 0 && rows.every((row) => row.length >= 6 && row.slice(3, 6).every((v) => v >= 0 && v <= 255));
    const hasIntensities = rows.length > 0 && rows.every((row) => row.length === 4);
    const points = new Points(rows.length, hasColors, hasIntensities, false);
    rows.forEach((row, i) => points.add(i, row[0], row[1], row[2], row[3], row[4], row[5], row[3]));
    return points.build("z");
}

function parseStl(bytes: Uint8Array): Model3d {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = bytes.length >= 84 ? view.getUint32(80, true) : 0;
    // Binary ones may start with "solid" too, but their length says what they are.
    if (bytes.length >= 84 && bytes.length >= 84 + count * 50 && count > 0 && bytes.length < 84 + (count + 1) * 50) {
        const points = new Points(count * 3, false, false, true);
        for (let i = 0; i < count * 3; i++) {
            const at = 84 + Math.floor(i / 3) * 50 + 12 + (i % 3) * 12;
            points.add(i, view.getFloat32(at, true), view.getFloat32(at + 4, true), view.getFloat32(at + 8, true));
        }
        return points.build(
            "z",
            Array.from({ length: count * 3 }, (_, i) => i),
        );
    }
    const corners = [...decoder.decode(bytes).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)];
    const points = new Points(corners.length, false, false, true);
    corners.forEach((corner, i) => points.add(i, Number(corner[1]), Number(corner[2]), Number(corner[3])));
    return points.build("z", corners.map((_, i) => i)); // prettier-ignore
}

function parseObj(bytes: Uint8Array): Model3d {
    const vertices: number[][] = [];
    const faces: number[] = [];
    for (const line of decoder.decode(bytes).split("\n")) {
        const words = line.trim().split(/\s+/);
        if (words[0] === "v") vertices.push(words.slice(1).map(Number));
        else if (words[0] === "f") {
            // "vertex/texture/normal", from 1, or back from the last one.
            const corners = words.slice(1).map((word) => {
                const index = parseInt(word, 10);
                return index < 0 ? vertices.length + index : index - 1;
            });
            for (let k = 2; k < corners.length; k++) faces.push(corners[0], corners[k - 1], corners[k]);
        }
    }
    const hasColors = vertices.length > 0 && vertices.every((vertex) => vertex.length >= 6);
    const points = new Points(vertices.length, hasColors, false, true);
    vertices.forEach(([x, y, z, r, g, b], i) => points.add(i, x, y, z, r * 255, g * 255, b * 255));
    return points.build("y", faces);
}
