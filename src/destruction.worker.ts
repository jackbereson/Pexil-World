import RAPIER from "@dimforge/rapier3d-compat";
import {
  destructionFrames,
  fractureStride,
  maxRigidFragments,
  type DestructionRequest,
  type DestructionResult,
} from "./destruction-contract";

const ready = RAPIER.init();
self.onmessage = ({ data }: MessageEvent<DestructionRequest>) => {
  void ready
    .then(() => {
      const result = simulate(data);
      self.postMessage(result, {
        transfer: [result.pieces.buffer, result.poses.buffer],
      });
    })
    .catch((error) => self.postMessage({ id: data.id, error: String(error) }));
};

function simulate(request: DestructionRequest): DestructionResult {
  const { pieces, surfaces, origin } = request;
  const count = pieces.length / fractureStride;
  if (
    !Number.isInteger(count) ||
    count > maxRigidFragments ||
    !pieces.every(Number.isFinite) ||
    surfaces.length > 16
  )
    throw Error("Invalid fracture request");
  const world = new RAPIER.World({ x: 0, y: -28, z: 0 });
  world.timestep = 1 / 60;
  try {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(210, 0.5, 210)
        .setTranslation(origin[0], 0.5, origin[2])
        .setFriction(0.85),
    );
    for (const { offset, positions, indices } of surfaces) {
      world.createCollider(
        RAPIER.ColliderDesc.trimesh(positions, indices)
          .setTranslation(...offset)
          .setFriction(0.85)
          .setRestitution(0.12),
      );
    }
    let seed = request.seed >>> 0;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const bodies: RAPIER.RigidBody[] = [];
    for (let i = 0; i < pieces.length; i += fractureStride) {
      const [x, y, z, sx, sy, sz] = pieces.subarray(i, i + 6);
      const yaw = pieces[i + 9];
      const dx = x - origin[0],
        dz = z - origin[2];
      const distance = Math.hypot(dx, dz);
      const angle =
        (distance > 0.5 ? Math.atan2(dz, dx) : random() * Math.PI * 2) +
        (random() - 0.5) * 0.7;
      const speed =
        (17 + 20 * (1 - Math.min(1, distance / 65))) * (0.8 + random() * 0.4);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(x, y, z)
          .setRotation({
            x: 0,
            y: Math.sin(yaw / 2),
            z: 0,
            w: Math.cos(yaw / 2),
          })
          .setLinvel(
            Math.cos(angle) * speed,
            11 + random() * 14,
            Math.sin(angle) * speed,
          )
          .setAngvel({
            x: (random() - 0.5) * 11,
            y: (random() - 0.5) * 9,
            z: (random() - 0.5) * 12,
          })
          .setLinearDamping(0.45)
          .setAngularDamping(0.7)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(
          Math.max(0.25, sx * 0.46),
          Math.max(0.25, sy * 0.46),
          Math.max(0.25, sz * 0.46),
        )
          .setDensity(1.4)
          .setFriction(0.8)
          .setRestitution(0.24),
        body,
      );
      bodies.push(body);
    }
    const poses = new Float32Array(destructionFrames * count * 7);
    for (let frame = 0; frame < destructionFrames; frame++) {
      if (frame) {
        world.step();
        world.step();
      }
      for (let i = 0; i < bodies.length; i++) {
        const p = bodies[i].translation(),
          q = bodies[i].rotation();
        poses.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w], (frame * count + i) * 7);
      }
    }
    return { id: request.id, pieces, poses };
  } finally {
    world.free();
  }
}
