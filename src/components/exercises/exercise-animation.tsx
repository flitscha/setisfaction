"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Pause, Play } from "lucide-react";
import { DEFAULT_VIEW, getExerciseAnimation, type ExerciseAnimation } from "@/lib/exercise-animations/exercises";
import { drawFrame, drawThumbnail, stateAt } from "@/lib/exercise-animations/frame";
import type { Shape } from "@/lib/exercise-animations/rig";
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
  return animation ? <Player animation={animation} /> : null;
}

function Player({ animation }: { animation: NonNullable<ReturnType<typeof getExerciseAnimation>> }) {
  const t = useT();
  const { locale } = useLocale();
  const svgRef = useRef<SVGSVGElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const elapsedRef = useRef(0);
  const [playing, setPlaying] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  // What React draws; from then on the loop below moves the paths directly,
  // so a running animation never re-renders anything.
  const [first] = useState(() => drawFrame(animation, animation.still, 0));

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !playing) return;
    const paths = svg.querySelectorAll("path");
    let request = 0;
    let last: number | null = null;

    function draw(now: number) {
      // Capped, so returning to the tab doesn't jump.
      if (last !== null) elapsedRef.current += Math.min(now - last, 50);
      last = now;
      const { t: at, phase, sway } = stateAt(animation, elapsedRef.current);
      drawFrame(animation, at, sway).forEach((shape, i) => paths[i]?.setAttribute("d", shape.d));
      const label = t(`animation.${phase}`);
      if (labelRef.current && labelRef.current.textContent !== label) labelRef.current.textContent = label;
      request = requestAnimationFrame(draw);
    }

    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(request);
      last = null;
      if (entry.isIntersecting) request = requestAnimationFrame(draw);
    });
    observer.observe(svg);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(request);
    };
  }, [animation, playing, t]);

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setPlaying((v) => !v)}
        aria-label={t(playing ? "animation.pause" : "animation.play")}
        className="relative block w-full overflow-hidden rounded-xl border border-card-border"
      >
        <svg ref={svgRef} viewBox={viewBox(animation)} aria-hidden className="block w-full">
          <Paths shapes={first} />
        </svg>
        <span ref={labelRef} className="absolute left-3 top-2 text-sm font-medium text-muted" />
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
