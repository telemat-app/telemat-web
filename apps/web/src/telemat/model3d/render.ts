/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type Model3d } from "./parse";

const VERTEX = `#version 300 es
uniform mat4 view;
uniform float size;
in vec3 position;
in vec3 color;
out vec3 tint;
out vec3 place;
void main() {
    gl_Position = view * vec4(position, 1.0);
    gl_PointSize = clamp(size / gl_Position.w, 1.5, 24.0);
    tint = color;
    place = position;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform bool isMesh;
uniform vec3 eye;
in vec3 tint;
in vec3 place;
out vec4 result;
void main() {
    if (isMesh) {
        // Each triangle as light as it faces the viewer, which needs nothing but its corners.
        vec3 normal = normalize(cross(dFdx(place), dFdy(place)));
        float light = abs(dot(normal, normalize(eye - place)));
        result = vec4(tint * (0.25 + 0.75 * light), 1.0);
    } else {
        // Round points.
        vec2 from = gl_PointCoord - 0.5;
        if (dot(from, from) > 0.25) discard;
        result = vec4(tint, 1.0);
    }
}`;

const FIELD_OF_VIEW = (45 * Math.PI) / 180;

export interface Camera {
    /** Around the model, and above it, in radians. */
    azimuth: number;
    elevation: number;
    /** How much closer than where the whole of it is seen. */
    zoom: number;
    /** What's in the middle, from the model's own middle. */
    target: [number, number, number];
}

export const startCamera = (): Camera => ({ azimuth: 0.6, elevation: 0.45, zoom: 1, target: [0, 0, 0] });

/** The middle and size of a model, whatever few points are far off, as scans have them. */
export function bounds(positions: Float32Array): { center: [number, number, number]; radius: number } {
    const count = positions.length / 3;
    const step = Math.max(1, Math.floor(count / 20_000));
    const center: [number, number, number] = [0, 0, 0];
    let squares = 0;
    for (let axis = 0; axis < 3; axis++) {
        const values: number[] = [];
        for (let i = 0; i < count; i += step) values.push(positions[i * 3 + axis]);
        values.sort((a, b) => a - b);
        const low = values[Math.floor((values.length - 1) * 0.01)];
        const high = values[Math.ceil((values.length - 1) * 0.99)];
        center[axis] = (low + high) / 2;
        squares += (high - low) ** 2;
    }
    return { center, radius: Math.sqrt(squares) / 2 || 1 };
}

/** Blue to red by way of green, for what has no colours of its own. */
export function ramp(share: number): [number, number, number] {
    const t = Math.min(1, Math.max(0, share)) * 4;
    const level = (x: number): number => Math.round(255 * (0.15 + 0.85 * Math.min(1, Math.max(0, x))));
    return [level(t - 2), level(t < 2 ? t : 4 - t), level(2 - t)];
}

/** The colours to draw: the file's, or by how strongly a point reflected, or by height; grey for a surface. */
export function shownColors(model: Model3d): Uint8Array {
    if (model.colors) return model.colors;
    const count = model.positions.length / 3;
    const colors = new Uint8Array(count * 3);
    if (model.triangles) return colors.fill(200);
    const axis = model.up === "z" ? 2 : 1;
    const value = (i: number): number => model.intensities?.[i] ?? model.positions[i * 3 + axis];
    const sample: number[] = [];
    for (let i = 0; i < count; i += Math.max(1, Math.floor(count / 20_000))) sample.push(value(i));
    sample.sort((a, b) => a - b);
    const low = sample[Math.floor((sample.length - 1) * 0.02)];
    const range = sample[Math.ceil((sample.length - 1) * 0.98)] - low || 1;
    for (let i = 0; i < count; i++) colors.set(ramp((value(i) - low) / range), i * 3);
    return colors;
}

type Vector = [number, number, number];
const cross = (a: Vector, b: Vector): Vector => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Draws a model on a canvas, from wherever the camera is. */
export class Model3dRenderer {
    private readonly gl: WebGL2RenderingContext;
    private readonly count: number;
    private readonly center: Vector;
    private readonly radius: number;
    private readonly locations: Record<"view" | "size" | "isMesh" | "eye", WebGLUniformLocation | null>;

    /** @throws Error when the browser can't draw in 3D. */
    public constructor(
        private readonly canvas: HTMLCanvasElement,
        private readonly model: Model3d,
    ) {
        const gl = canvas.getContext("webgl2", { antialias: true, preserveDrawingBuffer: true });
        if (!gl) throw new Error("This browser can't draw in 3D");
        this.gl = gl;
        const { center, radius } = bounds(model.positions);
        this.center = center;
        this.radius = radius;
        this.count = model.triangles?.length ?? model.positions.length / 3;

        const program = gl.createProgram();
        for (const [type, source] of [
            [gl.VERTEX_SHADER, VERTEX],
            [gl.FRAGMENT_SHADER, FRAGMENT],
        ] as const) {
            const shader = gl.createShader(type)!;
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
        }
        gl.linkProgram(program);
        gl.useProgram(program);
        const buffer = (name: string, data: Float32Array | Uint8Array): void => {
            gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
            gl.bufferData(gl.ARRAY_BUFFER, data as BufferSource, gl.STATIC_DRAW);
            const at = gl.getAttribLocation(program, name);
            gl.enableVertexAttribArray(at);
            const isBytes = data instanceof Uint8Array;
            gl.vertexAttribPointer(at, 3, isBytes ? gl.UNSIGNED_BYTE : gl.FLOAT, isBytes, 0, 0);
        };
        buffer("position", model.positions);
        buffer("color", shownColors(model));
        if (model.triangles) {
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, model.triangles as BufferSource, gl.STATIC_DRAW);
        }
        gl.enable(gl.DEPTH_TEST);
        const locate = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(program, name);
        this.locations = { view: locate("view"), size: locate("size"), isMesh: locate("isMesh"), eye: locate("eye") };
    }

    /** The directions of the screen in the model: right, up and towards the viewer. */
    private axes({ azimuth, elevation }: Camera): [Vector, Vector, Vector] {
        const [ca, sa, ce, se] = [Math.cos(azimuth), Math.sin(azimuth), Math.cos(elevation), Math.sin(elevation)];
        const turn = ([x, y, z]: Vector): Vector => (this.model.up === "z" ? [x, y, z] : [x, z, -y]);
        const back = turn([sa * ce, -ca * ce, se]);
        const right = turn([ca, sa, 0]);
        return [right, cross(back, right), back];
    }

    /** Moves what's in the middle by a part of the screen's height. */
    public pan(camera: Camera, dx: number, dy: number): void {
        const [right, up] = this.axes(camera);
        const size = 2 * this.distance(camera) * Math.tan(FIELD_OF_VIEW / 2);
        for (let k = 0; k < 3; k++) camera.target[k] += (-dx * right[k] + dy * up[k]) * size;
    }

    private distance(camera: Camera): number {
        return (this.radius / Math.sin(FIELD_OF_VIEW / 2) / camera.zoom) * 0.85;
    }

    public draw(camera: Camera, background: Vector): void {
        const { gl, canvas } = this;
        const { width, height } = canvas;
        gl.viewport(0, 0, width, height);
        gl.clearColor(background[0], background[1], background[2], 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        const [right, up, back] = this.axes(camera);
        const distance = this.distance(camera);
        const middle = this.center.map((value, k) => value + camera.target[k]) as Vector;
        const eye = middle.map((value, k) => value + back[k] * distance) as Vector;
        // A narrow screen sees the whole of it too.
        const focal = (1 / Math.tan(FIELD_OF_VIEW / 2)) * Math.min(1, width / height);
        const near = distance * 0.01;
        const far = distance + this.radius * 20;
        const depth = (far + near) / (near - far);
        const shift = (2 * far * near) / (near - far);
        const rows = [right, up, back];
        const moved = rows.map((row) => -dot(row, eye));
        const sx = (focal * height) / width;
        // prettier-ignore
        const view = [0, 1, 2].flatMap((k) => [right[k] * sx, up[k] * focal, back[k] * depth, -back[k]])
            .concat([moved[0] * sx, moved[1] * focal, moved[2] * depth + shift, -moved[2]]);
        gl.uniformMatrix4fv(this.locations.view, false, view);
        gl.uniform3fv(this.locations.eye, eye);
        gl.uniform1i(this.locations.isMesh, this.model.triangles ? 1 : 0);
        // About as large as the points are apart, so that a surface looks closed.
        const spacing = this.radius / Math.sqrt(Math.max(1, this.count) / 4);
        gl.uniform1f(this.locations.size, spacing * focal * height * 0.6);
        if (this.model.triangles) gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
        else gl.drawArrays(gl.POINTS, 0, this.count);
    }

    /** Browsers only have a few of these at a time. */
    public dispose(): void {
        this.gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
}

/** What the models are on, in both themes: colours of scans are mostly dark ones. */
export const BACKGROUND: Vector = [0.13, 0.14, 0.16];

/** A picture of a model, for before it's opened and for apps that can't. */
export async function pictureOf(model: Model3d, width = 800, height = 500): Promise<HTMLCanvasElement> {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const renderer = new Model3dRenderer(canvas, model);
    renderer.draw(startCamera(), BACKGROUND);
    const picture = document.createElement("canvas");
    picture.width = width;
    picture.height = height;
    picture.getContext("2d")!.drawImage(canvas, 0, 0);
    renderer.dispose();
    return picture;
}
