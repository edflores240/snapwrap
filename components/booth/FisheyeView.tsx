'use client';

import React, { useEffect, useRef } from 'react';
import { FISHEYE_A, FISHEYE_K } from '@/lib/fisheye';

interface FisheyeViewProps {
    stream: MediaStream | null;
    /** Width / height of the frame being shown (the slot the photo will fill) */
    aspect: number;
    zoom: number;
    mirrored: boolean;
    filter: string;
    /** 'ok' once a frame has been drawn; 'fail' if the lens can't run here (the plain camera picture should show instead) */
    onStatus?: (s: 'ok' | 'fail') => void;
    className?: string;
}

const VERT = `attribute vec2 p; varying vec2 uv; void main(){ uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
// Same mapping as applyFisheyeToCanvas in lib/fisheye.ts, with the cover-crop and zoom folded in
const FRAG = `precision mediump float;
varying vec2 uv;
uniform sampler2D tex;
uniform float aspect;   // frame width / height
uniform vec2 cropOrigin;
uniform vec2 cropSize;
void main(){
  vec2 halfSize = vec2(aspect, 1.0) * 0.5;
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
  float d = length(p) / length(halfSize);
  float s = ${FISHEYE_A.toFixed(3)} + ${FISHEYE_K.toFixed(3)} * d * d;
  vec2 q = p * s / vec2(aspect, 1.0) + 0.5;
  vec2 t = vec2(cropOrigin.x + q.x * cropSize.x, cropOrigin.y + (1.0 - q.y) * cropSize.y);
  gl_FragColor = texture2D(tex, t);
}`;

/**
 * Live camera picture with the fisheye lens applied. Draws on the GPU every frame; the zoom is applied to the
 * picture before the lens, exactly like the saved photo.
 */
export default function FisheyeView({ stream, aspect, zoom, mirrored, filter, onStatus, className }: FisheyeViewProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const live = useRef({ aspect, zoom });
    live.current = { aspect, zoom };
    const statusRef = useRef(onStatus);
    statusRef.current = onStatus;

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || !stream) return;
        const video = document.createElement('video');
        video.muted = true; video.playsInline = true; video.autoplay = true;
        // Some browsers only keep a video's frames coming while it is in the page
        video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
        document.body.appendChild(video);
        video.srcObject = stream;
        video.play().catch(() => { });
        videoRef.current = video;

        const gl = canvas.getContext('webgl', { premultipliedAlpha: false });
        const compile = (type: number, src: string) => { const s = gl!.createShader(type)!; gl!.shaderSource(s, src); gl!.compileShader(s); return s; };
        const prog = gl?.createProgram();
        if (!gl || !prog) { statusRef.current?.('fail'); video.remove(); return; }
        const vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, FRAG);
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            console.error('Fisheye shader failed:', gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs), gl.getProgramInfoLog(prog));
            statusRef.current?.('fail');
            video.remove();
            return;
        }
        gl.useProgram(prog);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'p');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const u = (n: string) => gl.getUniformLocation(prog, n);

        let raf = 0;
        let reported = false;
        const draw = () => {
            raf = requestAnimationFrame(draw);
            if (video.readyState < 2 || !video.videoWidth) return;
            const { aspect: a, zoom: z } = live.current;
            const vw = video.videoWidth, vh = video.videoHeight;
            // Same cover-crop and zoom as takePhoto
            let cw = vw, ch = vh;
            if (vw / vh > a) cw = vh * a; else ch = vw / a;
            cw /= z; ch /= z;
            const cx = (vw - cw) / 2, cy = (vh - ch) / 2;
            const h = 720, w = Math.round(h * a);
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
            gl.viewport(0, 0, w, h);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
            gl.uniform1f(u('aspect'), a);
            gl.uniform2f(u('cropOrigin'), cx / vw, cy / vh);
            gl.uniform2f(u('cropSize'), cw / vw, ch / vh);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            if (!reported) { reported = true; statusRef.current?.('ok'); }
        };
        raf = requestAnimationFrame(draw);
        return () => {
            cancelAnimationFrame(raf);
            video.pause(); video.srcObject = null; video.remove(); videoRef.current = null;
            gl.deleteTexture(tex); gl.deleteBuffer(buf); gl.deleteProgram(prog);
        };
    }, [stream]);

    return (
        <canvas
            ref={canvasRef}
            className={className}
            style={{ transform: mirrored ? 'scaleX(-1)' : undefined, filter: filter === 'none' ? undefined : filter }}
        />
    );
}
