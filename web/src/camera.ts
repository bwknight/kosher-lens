import { useEffect, useRef, useState } from "react";
import type { Gray } from "./motion";

export type CameraState = "starting" | "ready" | "denied" | "missing";

/** Runs the rear camera while the component is mounted and the page is visible. */
export function useCamera() {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<CameraState>("starting");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stream: MediaStream | null = null, wanted = 0;
    const stop = () => { wanted++; stream?.getTracks().forEach((x) => x.stop()); stream = null; };
    const start = async () => {
      stop();
      const mine = wanted;
      setState("starting");
      try {
        if (!navigator.mediaDevices) throw new DOMException("", "NotFoundError");
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (mine !== wanted) return s.getTracks().forEach((x) => x.stop());
        stream = s;
        video.current!.srcObject = s;
        await video.current!.play();
        if (mine === wanted) setState("ready");
      } catch (err) {
        if (mine === wanted) setState((err as Error).name === "NotAllowedError" ? "denied" : "missing");
      }
    };
    const onVisibility = () => { if (document.hidden) stop(); else void start(); };
    document.addEventListener("visibilitychange", onVisibility);
    void start();
    return () => { document.removeEventListener("visibilitychange", onVisibility); stop(); };
  }, [attempt]);
  return { video, state, retry: () => setAttempt((n) => n + 1) };
}

/** Repeats `work` with a pause between runs, never overlapping, until the returned function is called. */
export function every(ms: number, work: () => Promise<void> | void): () => void {
  let on = true, timer = 0;
  const tick = async () => {
    try { await work(); } catch (err) { console.warn(err); }
    if (on) timer = window.setTimeout(tick, ms);
  };
  timer = window.setTimeout(tick, ms);
  return () => { on = false; clearTimeout(timer); };
}

const canvases = new Map<string, HTMLCanvasElement>();
export function draw(source: CanvasImageSource, w: number, h: number, longest: number, use: string) {
  const scale = Math.min(1, longest / Math.max(w, h));
  let c = canvases.get(use);
  if (!c) canvases.set(use, (c = document.createElement("canvas")));
  c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  const ctx = c.getContext("2d", { willReadFrequently: use !== "jpeg" })!;
  ctx.drawImage(source, 0, 0, c.width, c.height);
  return { canvas: c, ctx };
}

export function grayFrame(v: HTMLVideoElement): Gray {
  const { canvas: c, ctx } = draw(v, v.videoWidth, v.videoHeight, 128, "gray");
  const rgba = ctx.getImageData(0, 0, c.width, c.height).data, data = new Uint8Array(c.width * c.height);
  for (let i = 0; i < data.length; i++) data[i] = (rgba[i * 4]! * 77 + rgba[i * 4 + 1]! * 150 + rgba[i * 4 + 2]! * 29) >> 8;
  return { data, width: c.width, height: c.height };
}

export const jpeg = (source: CanvasImageSource, w: number, h: number, longest: number, quality: number) =>
  new Promise<Blob>((ok, fail) => draw(source, w, h, longest, "jpeg").canvas.toBlob((b) => (b ? ok(b) : fail(new Error("no image"))), "image/jpeg", quality));
