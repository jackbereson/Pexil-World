/** Fracture records use renderer XYZ, actual removed extents, linear RGB and yaw. */
export const fractureStride = 10;
export const destructionFps = 30;
export const destructionFrames = destructionFps * 6 + 1;
export const maxRigidFragments = 96;
export type DestructionRequest = {
  id: number;
  seed: number;
  origin: [number, number, number];
  pieces: Float32Array;
  // Static remaining voxel surfaces, using plot-local vertices and world offsets.
  surfaces: {
    offset: [number, number, number];
    positions: Float32Array;
    indices: Uint32Array;
  }[];
};
export type DestructionResult = {
  id: number;
  pieces: Float32Array;
  // Frame-major rigid-body translations and quaternions (xyz, xyzw).
  poses: Float32Array;
};
