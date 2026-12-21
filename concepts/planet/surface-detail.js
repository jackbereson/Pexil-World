import * as THREE from 'three';

const SETTINGS = [
  { subdivisions: 3, radius: 0.38, refresh: 0.14, preload: 16, fadeNear: 4, fadeFar: 10, offset: 0.002, order: 1 },
  { subdivisions: 8, radius: 0.13, refresh: 0.055, preload: 5, fadeNear: 1.0, fadeFar: 2.6, offset: 0.004, order: 2 },
];

/** Surface overlays use the same cube-face cells and parent elevations as the globe. */
export class SurfaceDetails {
  constructor(parent, surface, resolution, radius, direction, hash, seed) {
    this.parent = parent;
    this.surface = surface;
    this.resolution = resolution;
    this.radius = radius;
    this.direction = direction;
    this.hash = hash;
    this.seed = seed;
    this.layers = SETTINGS.map((settings) => ({ settings, center: null, mesh: null, pending: null }));
  }

  dispose() {
    for (const layer of this.layers) {
      if (layer.mesh) {
        this.parent.remove(layer.mesh);
        layer.mesh.geometry.dispose();
        layer.mesh.material.dispose();
      }
      layer.pending = null;
    }
  }

  start(layer, focus) {
    const settings = layer.settings;
    const limit = Math.cos(settings.radius);
    const cells = [];
    for (const [face, tiles] of this.surface.entries()) for (const [i, tile] of tiles.entries()) {
      if (tile.normal.dot(focus) > limit) cells.push({ face, i, tile });
    }
    // Allocate once; bounded chunks populate a new patch while the prior one remains visible.
    const vertexCount = cells.length * settings.subdivisions ** 2 * 6;
    layer.pending = { center: focus.clone(), cells, cursor: 0, offset: 0, positions: new Float32Array(vertexCount * 3), colors: new Float32Array(vertexCount * 3) };
  }

  writeCell(layer, cell) {
    const job = layer.pending, settings = layer.settings;
    const { face, i, tile } = cell;
    const cellStep = 2 / this.resolution;
    const u = -1 + i % this.resolution * cellStep, v = -1 + Math.floor(i / this.resolution) * cellStep;
    const step = cellStep / settings.subdivisions;
    const radius = this.radius + tile.elevation + settings.offset;
    for (let y = 0; y < settings.subdivisions; y++) for (let x = 0; x < settings.subdivisions; x++) {
      const a = u + x * step, b = v + y * step;
      const corners = [[a, b], [a + step, b], [a + step, b + step], [a, b + step]].map(([s, t]) => this.direction(face, s, t).multiplyScalar(radius));
      const noise = this.hash(i * 31 + x, face * 53 + y, settings.subdivisions, this.seed);
      const fleck = this.hash(i, x + y * settings.subdivisions, face + 7, this.seed + 117);
      const color = tile.color.clone().multiplyScalar(0.86 + Math.floor(noise * 6) * 0.048);
      if (!tile.land && fleck > 0.93) color.lerp(new THREE.Color('#7bb9c9'), 0.15);
      if (tile.land && fleck > 0.925) color.multiplyScalar(0.79);
      for (const point of [corners[0], corners[1], corners[2], corners[0], corners[2], corners[3]]) {
        job.positions.set([point.x, point.y, point.z], job.offset);
        job.colors.set([color.r, color.g, color.b], job.offset);
        job.offset += 3;
      }
    }
  }

  finish(layer) {
    const job = layer.pending;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(job.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(job.colors, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, opacity: 0 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = layer.settings.order;
    this.parent.add(mesh);
    if (layer.mesh) {
      layer.mesh.geometry.dispose();
      layer.mesh.material.dispose();
      this.parent.remove(layer.mesh);
    }
    layer.mesh = mesh;
    layer.center = job.center;
    layer.pending = null;
  }

  update(focus, targetFocus, altitude, targetAltitude) {
    let mustFinish = false;
    const deadline = performance.now() + 3;
    for (const layer of this.layers) {
      const settings = layer.settings;
      // Prewarm the final target before reaching the detail threshold during a camera flight.
      if (Math.min(altitude, targetAltitude) < settings.preload) {
        const desired = targetFocus;
        if ((!layer.center || layer.center.angleTo(desired) > settings.refresh) && (!layer.pending || layer.pending.center.angleTo(desired) > settings.refresh)) this.start(layer, desired);
      }
      if (layer.pending) {
        while (layer.pending.cursor < layer.pending.cells.length && performance.now() < deadline) {
          this.writeCell(layer, layer.pending.cells[layer.pending.cursor++]);
        }
        if (layer.pending.cursor === layer.pending.cells.length) this.finish(layer);
        else mustFinish = true;
      }
      if (layer.mesh) {
        let target = 1 - THREE.MathUtils.smoothstep(altitude, settings.fadeNear, settings.fadeFar);
        const finer = this.layers[1];
        if (layer !== finer && finer.mesh && finer.center.angleTo(focus) < finer.settings.radius * 0.65) target *= 1 - finer.mesh.material.opacity;
        const inside = layer.center.angleTo(focus) < settings.radius * 0.78;
        const difference = (inside ? target : 0) - layer.mesh.material.opacity;
        layer.mesh.material.opacity += difference * 0.15;
        if (Math.abs(difference) > 0.008) mustFinish = true;
        layer.mesh.visible = layer.mesh.material.opacity >= 0.012;
      }
    }
    return mustFinish;
  }
}
