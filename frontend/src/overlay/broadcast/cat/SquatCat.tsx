import * as React from "react";
import atlas from "./cat.json";
import image from "./cat.png?inline";

type Clip = keyof typeof atlas.clips;
type Token = string | number | null;
export type CatMode = "idle" | "live" | "paused" | "done";
export interface SquatCatProps {
  mode: CatMode;
  /** Change only on a new accepted rep. Keep the latest ID between renders. */
  repId?: Token;
  /** Change for a new redemption, tip or subscription. */
  supportId?: Token;
  /** Optional tracked pose, 0 standing to 1 deepest. Overrides rep playback. */
  depth?: number | null;
  size?: number | string;
  reducedMotion?: boolean;
  className?: string;
  label?: string;
}

function useReducedMotion(force?: boolean) {
  const [reduce, setReduce] = React.useState(false);
  React.useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduce(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  return force ?? reduce;
}

const duration = (name: Clip) =>
  atlas.clips[name].reduce((ms, f) => ms + f.ms, 0);
type Burst = {
  clip: "rep" | "surprise" | "liveSurprise";
  start: number;
  mode: CatMode;
};

/** Visual only. The bot owns counts, completion, and the next set. */
export function SquatCat({
  mode,
  repId = null,
  supportId = null,
  depth = null,
  size = 128,
  reducedMotion,
  className,
  label,
}: SquatCatProps) {
  const reduce = useReducedMotion(reducedMotion);
  const tracked = mode === "live" && depth != null && Number.isFinite(depth);
  const last = React.useRef({ repId, supportId });
  const [burst, setBurst] = React.useState<Burst | null>(null);
  React.useEffect(() => {
    const rep = repId != null && repId !== last.current.repId;
    const gift = supportId != null && supportId !== last.current.supportId;
    if (repId != null) last.current.repId = repId;
    if (supportId != null) last.current.supportId = supportId;
    if (mode === "done" || tracked) {
      setBurst(null);
      return;
    }
    if (rep && mode === "live")
      setBurst({ clip: "rep", start: performance.now(), mode });
    else if (gift)
      setBurst((prev) =>
        prev?.clip === "rep" && prev.mode === mode
          ? prev
          : {
              clip: mode === "live" ? "liveSurprise" : "surprise",
              start: performance.now(),
              mode,
            },
      );
    else setBurst((prev) => (prev?.mode === mode ? prev : null));
  }, [repId, supportId, mode, tracked]);
  const once = burst?.mode === mode && !tracked ? burst : null;
  const clip: Clip = once?.clip ?? mode;
  const [frame, setFrame] = React.useState<string>(atlas.clips[mode][0].frame);
  React.useEffect(() => {
    if (tracked) return;
    const start = once?.start ?? performance.now();
    const total = duration(clip);
    let timer: number | undefined;
    function tick() {
      const elapsed = Math.max(0, performance.now() - start);
      if (once && elapsed >= total) {
        setBurst((current) => (current === once ? null : current));
        return;
      }
      if (reduce) {
        setFrame(atlas.clips[clip][0].frame);
        if (once) timer = window.setTimeout(tick, Math.max(1, total - elapsed));
        return;
      }
      let offset = elapsed % total;
      for (const f of atlas.clips[clip]) {
        if (offset < f.ms) {
          setFrame(f.frame);
          timer = window.setTimeout(tick, Math.max(1, f.ms - offset));
          break;
        }
        offset -= f.ms;
      }
    }
    tick();
    return () => window.clearTimeout(timer);
  }, [clip, once, reduce, tracked]);
  const shown = tracked
    ? "down" + (reduce ? 0 : Math.round(8 * Math.min(1, Math.max(0, depth!))))
    : frame;
  const index = (atlas.ids as readonly string[]).indexOf(shown);
  const x = index % atlas.cols,
    y = Math.floor(index / atlas.cols);
  return (
    <span
      className={className}
      data-frame={shown}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{
        display: "inline-block",
        flex: "none",
        width: size,
        aspectRatio: `${atlas.width} / ${atlas.height}`,
        verticalAlign: "middle",
        imageRendering: "pixelated",
        backgroundImage: "url(" + image + ")",
        backgroundRepeat: "no-repeat",
        backgroundSize: atlas.cols * 100 + "% " + atlas.rows * 100 + "%",
        backgroundPosition:
          (x * 100) / (atlas.cols - 1) +
          "% " +
          (y * 100) / (atlas.rows - 1) +
          "%",
      }}
    />
  );
}
export default SquatCat;
