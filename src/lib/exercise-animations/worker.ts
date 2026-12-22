import type { Phase } from "./moves";
import { createPlayer, type PlayerState } from "./player";

export type WorkerRequest = { name: string; canvas: OffscreenCanvas } | PlayerState;
export type WorkerReply = Phase;

let player: ReturnType<typeof createPlayer> | null = null;

self.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
  if ("canvas" in data) player = createPlayer(data.name, data.canvas, (phase) => self.postMessage(phase satisfies WorkerReply));
  else player?.update(data);
};
