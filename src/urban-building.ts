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
  // Include the removed extents when finding the original building's pivot so
  // its surviving geometry does not shift when a corner collapses.
  const fractures = data.fractures?.slice();
  if (fractures) for (let i = 0; i < fractures.length; i += 10) {
    minX = Math.min(minX, fractures[i] - fractures[i + 3] / 2);
    maxX = Math.max(maxX, fractures[i] + fractures[i + 3] / 2);
    minZ = Math.min(minZ, fractures[i + 2] - fractures[i + 5] / 2);
    maxZ = Math.max(maxZ, fractures[i + 2] + fractures[i + 5] / 2);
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
  if (fractures) for (let i = 0; i < fractures.length; i += 10) {
    const x = fractures[i] - cx, z = fractures[i + 2] - cz;
    fractures[i] = 25 + (x * c - z * s) * scale;
    fractures[i + 2] = 25 + (x * s + z * c) * scale;
    fractures[i + 3] *= scale;
    fractures[i + 5] *= scale;
    fractures[i + 9] = -angle;
  }
  return { ...data, positions, normals, ...(fractures ? { fractures } : {}) };
}
