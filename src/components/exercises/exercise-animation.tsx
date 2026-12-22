"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Pause, Play } from "lucide-react";
import { DEFAULT_VIEW, getExerciseAnimation, type ExerciseAnimation } from "@/lib/exercise-animations/exercises";
import { drawFrame, drawThumbnail } from "@/lib/exercise-animations/frame";
import type { Phase } from "@/lib/exercise-animations/moves";
import { createPlayer, type PlayerState } from "@/lib/exercise-animations/player";
import type { Paint, Shape } from "@/lib/exercise-animations/rig";
import type { WorkerReply, WorkerRequest } from "@/lib/exercise-animations/worker";
import { useLocale, useT } from "@/lib/i18n/context";
import type { ExerciseTitleProps } from "./exercise-title";

const viewBox = (animation: ExerciseAnimation) => (animation.view ?? DEFAULT_VIEW).join(" ");

function Paths({ shapes }: { shapes: Shape[] }) {
  return shapes.map((shape, i) => <path key={i} d={shape.d} fill={`var(--figure-${shape.paint})`} />);
}

export default function AnimatedTitle({ name, displayName }: ExerciseTitleProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const animation = getExerciseAnimation(name);
  const still = useMemo(() => animation && drawThumbnail(animation), [animation]);
  if (!animation || !still) return <p className="font-medium">{displayName}</p>;

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-label={t("animation.show", { name: displayName })}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-3 text-left"
      >
        <svg
          viewBox={still.viewBox}
          aria-hidden
          className="h-12 w-16 shrink-0 rounded-lg border border-card-border"
        >
          <Paths shapes={still.shapes} />
        </svg>
        <span className="font-medium flex-1 min-w-0">{displayName}</span>
        <ChevronDown size={18} className={`shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <ExerciseAnimationPlayer name={name} />}
    </div>
  );
}

export function ExerciseAnimationPlayer({ name }: { name: string }) {
  const animation = getExerciseAnimation(name);
  return animation ? <Player name={name} animation={animation} /> : null;
}

const PAINTS: Paint[] = [
  "body", "far", "shirt", "shorts", "shorts-far", "shoe", "shoe-far", "hair",
  "muscle", "metal", "metal-far", "wood", "pad", "room", "furniture", "shadow",
];

function readColors(element: Element) {
  const style = getComputedStyle(element);
  return Object.fromEntries(PAINTS.map((p) => [p, style.getPropertyValue(`--figure-${p}`).trim()])) as PlayerState["colors"];
}

// Animates off the main thread, so scrolling and tapping stay smooth while an
// animation is open. Only a browser without that ability draws on the page's
// own thread.
function startPlayer(name: string, canvas: HTMLCanvasElement, onPhase: (phase: Phase) => void) {
  if ("transferControlToOffscreen" in canvas && typeof Worker !== "undefined") {
    const worker = new Worker(new URL("../../lib/exercise-animations/worker.ts", import.meta.url), { type: "module" });
    const offscreen = canvas.transferControlToOffscreen();
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => onPhase(data);
    worker.postMessage({ name, canvas: offscreen } satisfies WorkerRequest, [offscreen]);
    return {
      update: (state: PlayerState) => worker.postMessage(state satisfies WorkerRequest),
      stop: () => worker.terminate(),
    };
  }
  return createPlayer(name, canvas, onPhase);
}

function Player({ name, animation }: { name: string; animation: NonNullable<ReturnType<typeof getExerciseAnimation>> }) {
  const t = useT();
  const { locale } = useLocale();
  const boxRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  // Once it has played, the canvas stays, paused or not.
  const [started, setStarted] = useState(playing);
  const [phase, setPhase] = useState<Phase | null>(null);
  const [still] = useState(() => drawFrame(animation, animation.still, 0));
  const playingRef = useRef(playing);
  const updateRef = useRef<() => void>(() => {});

  useEffect(() => {
    playingRef.current = playing;
    updateRef.current();
  }, [playing]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || !started) return;
    // Made here rather than rendered: a canvas can be handed to a worker only
    // once, and effects may run again on the same elements.
    const canvas = document.createElement("canvas");
    canvas.className = "absolute inset-0 h-full w-full";
    box.append(canvas);
    const player = startPlayer(name, canvas, setPhase);
    let visible = false;

    function update() {
      const width = Math.round(box!.clientWidth * window.devicePixelRatio);
      if (width === 0) return;
      player.update({
        running: visible && playingRef.current,
        width,
        height: Math.round(box!.clientHeight * window.devicePixelRatio),
        colors: readColors(box!),
      });
    }
    updateRef.current = update;

    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    visibility.observe(box);
    const size = new ResizeObserver(update);
    size.observe(box);
    const theme = window.matchMedia("(prefers-color-scheme: dark)");
    theme.addEventListener("change", update);
    return () => {
      updateRef.current = () => {};
      visibility.disconnect();
      size.disconnect();
      theme.removeEventListener("change", update);
      player.stop();
      canvas.remove();
    };
  }, [name, started]);

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => {
          setPlaying((v) => !v);
          setStarted(true);
        }}
        aria-label={t(playing ? "animation.pause" : "animation.play")}
        className="relative block w-full overflow-hidden rounded-xl border border-card-border"
      >
        <div ref={boxRef} className="relative aspect-[4/3] w-full">
          {/* Until the first frame arrives. */}
          {phase === null && (
            <svg viewBox={viewBox(animation)} aria-hidden className="block w-full">
              <Paths shapes={still} />
            </svg>
          )}
        </div>
        <span className="absolute left-3 top-2 text-sm font-medium text-muted">{phase && t(`animation.${phase}`)}</span>
        <span className="absolute bottom-2 right-3 text-muted">{playing ? <Pause size={16} /> : <Play size={16} />}</span>
      </button>
      <p className="text-xs text-muted flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: "var(--figure-muscle)" }} />
        {animation.muscles.map((m) => t(`coach.muscle.${m}`)).join(" · ")}
      </p>
      {locale === "de" && animation.cue && <p className="text-sm">{animation.cue}</p>}
    </div>
  );
}
