"use client";

import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

/** How long the tint takes to fade away once the model has answered. */
export const SCAN_FADE_MS = 700;

const VERTEX = `
attribute vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}`;

// Light washing over water. Three swells cross the image, each from its own
// direction well outside the picture, at its own pace and with its own uneven
// edge, so no two fronts match and nothing lines up with the frame. A swell is
// a crisp bright edge with a glow trailing behind it, and they are added as
// light, so they pass through each other and brighten where they cross.
const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float time;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

// Smooth noise between 0 and 1.
float noise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x),
    mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

// spacing: the gap between one front and the next. pace: fronts a second.
// start: how far through its cycle the swell is at the beginning, set so its
// first front is just coming into the picture.
float swell(vec2 p, vec2 from, float spacing, float pace, float start, float seed) {
  // The edge is pushed forward and back by slow noise, so it is never an arc.
  float d = distance(p, from)
    + 0.42 * (noise(p * 1.3 + seed + time * 0.22) - 0.5)
    + 0.12 * (noise(p * 3.7 - seed - time * 0.3) - 0.5);
  // 0 on a front, rising to 1 just ahead of the front that follows it.
  float behind = fract(time * pace - d / spacing + start);
  return smoothstep(0.0, 0.035, behind) * exp(-behind * 7.5);
}

void main() {
  // Measured in image heights: the picture is 'wide' across and 1 tall.
  float wide = size.x / size.y;
  vec2 p = gl_FragCoord.xy / size.y;

  float light =
    swell(p, vec2(-1.2, -0.9), 1.9, 0.8, 0.74, 3.1) +
    0.8 * swell(p, vec2(wide + 0.9, 1.6), 2.3, 0.62, 0.2, 11.7) +
    0.7 * swell(p, vec2(wide * 0.35, -1.6), 2.6, 0.5, 0.31, 23.4);

  vec3 colour = mix(vec3(0.62), vec3(0.96), clamp(light, 0.0, 1.0));
  float alpha = clamp(light * 0.9, 0.0, 0.8);
  gl_FragColor = vec4(colour * alpha, alpha);
}`;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

/**
 * Shown over an X-ray while the model reads it: a gray tint fades in, uneven
 * swells of light pass quickly over the image, and with `leaving` the whole
 * thing fades out again over `SCAN_FADE_MS`. Decoration only. With reduced
 * motion, or without WebGL, only the tint is shown.
 */
export function ScanWaves({ leaving = false }: { leaving?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const gl = element.getContext("webgl", { premultipliedAlpha: true, antialias: false });
    if (!gl) return;

    const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!vertex || !fragment || !program) return;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);

    // One triangle that covers the whole canvas.
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const scale = Math.min(window.devicePixelRatio || 1, 2);
    element.width = Math.round(element.clientWidth * scale);
    element.height = Math.round(element.clientHeight * scale);
    gl.viewport(0, 0, element.width, element.height);
    gl.uniform2f(gl.getUniformLocation(program, "size"), element.width, element.height);
    const time = gl.getUniformLocation(program, "time");

    const started = performance.now();
    let frame = requestAnimationFrame(function draw(now) {
      gl.uniform1f(time, (now - started) / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      frame = requestAnimationFrame(draw);
    });

    // The context is left alone: in development React runs this effect twice
    // on the same canvas, and a context that has been dropped cannot draw again.
    return () => {
      cancelAnimationFrame(frame);
      gl.deleteProgram(program);
    };
  }, []);

  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 bg-neutral-400/25 ease-out",
        leaving ? "animate-out fill-mode-forwards fade-out" : "animate-in fade-in",
      )}
      style={{ animationDuration: `${leaving ? SCAN_FADE_MS : 500}ms` }}
    >
      <canvas ref={canvas} className="size-full mix-blend-screen blur-[1.5px]" />
    </div>
  );
}
