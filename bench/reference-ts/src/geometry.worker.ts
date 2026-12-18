import { plot } from "../city";
import type { Job, GeometryData } from "./geometry";
self.onmessage = ({ data }: MessageEvent<Job[]>) => {
  const transfer: ArrayBuffer[] = [];
  const results: GeometryData[] = data.map(({ lot, seed, a, b, step }) => {
    const result = plot(lot, seed, a, b, step);
    for (const attr of Object.values(result)) transfer.push(attr.buffer);
    return result;
  });
  self.postMessage(results, { transfer });
};
