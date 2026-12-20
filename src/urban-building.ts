import type { GeometryData } from "./geometry";

/** Rotate the elevated voxel building and its foundation inside a surveyed pad.
 * Ground faces stay in their original tile so adjoining terrain remains flush.
 */
export function orientBuilding(
  data: GeometryData,
  yaw: number,
  step: number,
): GeometryData {
  const { positions: source, normals: sourceNormals } = data;
  const elevated: number[] = [];
  let minX = Infinity,
    minZ = Infinity,
    maxX = -Infinity,
    maxZ = -Infinity;
  // The Rust mesh emits four vertices per face. The vertical ground layer is
  // one voxel (or one coarse LOD voxel) high.
  for (let i = 0; i < source.length; i += 12) {
    if (
      Math.max(source[i + 1], source[i + 4], source[i + 7], source[i + 10]) <=
      step
    )
      continue;
    elevated.push(i);
    for (let v = i; v < i + 12; v += 3) {
      minX = Math.min(minX, source[v]);
      maxX = Math.max(maxX, source[v]);
      minZ = Math.min(minZ, source[v + 2]);
      maxZ = Math.max(maxZ, source[v + 2]);
    }
  }
  if (!elevated.length) return data;
  const cx = (minX + maxX) / 2,
    cz = (minZ + maxZ) / 2,
    angle = (yaw * Math.PI) / 180,
    c = Math.cos(angle),
    s = Math.sin(angle);
  const width = maxX - minX,
    depth = maxZ - minZ;
  const scale = Math.min(
    1,
    37 /
      Math.max(
        1,
        Math.abs(c) * width + Math.abs(s) * depth,
        Math.abs(s) * width + Math.abs(c) * depth,
      ),
  );
  const positions = Float32Array.from(source),
    normals = Float32Array.from(sourceNormals);
  for (const i of elevated)
    for (let v = i; v < i + 12; v += 3) {
      const x = source[v] - cx,
        z = source[v + 2] - cz;
      positions[v] = 25 + (x * c - z * s) * scale;
      positions[v + 2] = 25 + (x * s + z * c) * scale;
      const nx = sourceNormals[v],
        nz = sourceNormals[v + 2];
      normals[v] = nx * c - nz * s;
      normals[v + 2] = nx * s + nz * c;
    }
  return { ...data, positions, normals };
}
