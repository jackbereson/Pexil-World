import type { Job, GeometryData } from "./geometry";
import { orientBuilding } from "./urban-building";
const module = import("../city");
self.onmessage = ({ data }: MessageEvent<Job[]>) => {
  void processBatch(data).catch((error) => {
    setTimeout(() => {
      throw error;
    }, 0);
  });
};
async function processBatch(data: Job[]) {
  const { plot } = await module;
  const transfer: ArrayBuffer[] = [];
  const results: GeometryData[] = data.map(
    ({ lot, seed, a, b, step, omitStreets, surface }) => {
      const mesh = plot(lot, seed, a, b, step, omitStreets, surface);
      const result =
        lot.urbanYaw === undefined
          ? mesh
          : orientBuilding(mesh, lot.urbanYaw, step);
      for (const attr of Object.values(result))
        if (attr?.buffer instanceof ArrayBuffer) transfer.push(attr.buffer);
      return result;
    },
  );
  self.postMessage(results, { transfer });
}
