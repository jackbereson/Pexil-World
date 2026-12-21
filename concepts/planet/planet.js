import * as THREE from 'three';
import { PlanetCamera, tangentBasis, zoomLevels } from './camera.js';
import { SurfaceDetails } from './surface-detail.js';

const RADIUS = 10;
const RESOLUTION = 96;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#080d19');
const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false });
const nativePixelRatio = Math.min(devicePixelRatio, 1.3);
renderer.setPixelRatio(nativePixelRatio);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.domElement.setAttribute('aria-label', 'Drag to rotate the planet and scroll to zoom');
document.querySelector('#scene').append(renderer.domElement);
const camera = new THREE.PerspectiveCamera(40, 1, 0.005, 330);
const navigation = new PlanetCamera(camera, renderer.domElement, RADIUS, (normal) => {
  const tile = tileAt(normal);
  const city = settlements.find((settlement) => settlement.normal.angleTo(normal) < settlement.size * 0.0092);
  return Math.max(tile.elevation, city?.grade ?? 0);
});
const sun = new THREE.DirectionalLight('#fff3d9', 2.05);
const ambient = new THREE.HemisphereLight('#b5dfff', '#394053', 0.74);
scene.add(sun, ambient);
const planet = new THREE.Group();
scene.add(planet);
let terrain, cloudCover, cityMeshes, surveyOrbit, atmosphere, surface, settlements = [];
let details;
let needsRender = true;
let previousFrame = 0;
let movingRenderScale = 0.8;
let slowFrames = 0;
let lastScaleChange = 0;
let lastMovement = 0;
let lightingMode = 'day';
let worldSeed = 831729;
const byId = (id) => document.getElementById(id);
function setText(id, value) {
  const element = byId(id);
  if (element.textContent !== value) element.textContent = value;
}

const faces = [
  { normal: [1, 0, 0], right: [0, 0, -1], up: [0, 1, 0] },
  { normal: [-1, 0, 0], right: [0, 0, 1], up: [0, 1, 0] },
  { normal: [0, 1, 0], right: [1, 0, 0], up: [0, 0, -1] },
  { normal: [0, -1, 0], right: [1, 0, 0], up: [0, 0, 1] },
  { normal: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0] },
  { normal: [0, 0, -1], right: [-1, 0, 0], up: [0, 1, 0] },
];

function hash(x, y, z, seed) {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177) ^ Math.imul(seed, -1640531527);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function lerp(a, b, t) { return a + (b - a) * t; }
function fade(t) { return t * t * (3 - 2 * t); }

function noise(x, y, z, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = fade(x - ix), fy = fade(y - iy), fz = fade(z - iz);
  const lower = lerp(lerp(hash(ix, iy, iz, seed), hash(ix + 1, iy, iz, seed), fx), lerp(hash(ix, iy + 1, iz, seed), hash(ix + 1, iy + 1, iz, seed), fx), fy);
  const upper = lerp(lerp(hash(ix, iy, iz + 1, seed), hash(ix + 1, iy, iz + 1, seed), fx), lerp(hash(ix, iy + 1, iz + 1, seed), hash(ix + 1, iy + 1, iz + 1, seed), fx), fy);
  return lerp(lower, upper, fz);
}

function fbm(v, scale, seed, octaves = 4) {
  let result = 0, norm = 0, amplitude = 1;
  for (let i = 0; i < octaves; i++) {
    result += amplitude * noise(v.x * scale, v.y * scale, v.z * scale, seed + i * 101);
    norm += amplitude;
    amplitude *= 0.48;
    scale *= 2.06;
  }
  return result / norm;
}

function direction(face, u, v) {
  const f = faces[face];
  return new THREE.Vector3(
    f.normal[0] + f.right[0] * u + f.up[0] * v,
    f.normal[1] + f.right[1] * u + f.up[1] * v,
    f.normal[2] + f.right[2] * u + f.up[2] * v,
  ).normalize();
}

const palette = {
  abyss: new THREE.Color('#153954'), ocean: new THREE.Color('#246989'), coast: new THREE.Color('#3ca8ac'),
  beach: new THREE.Color('#c5b37e'), grass: new THREE.Color('#80a967'), forest: new THREE.Color('#497c66'),
  desert: new THREE.Color('#c3a36e'), highland: new THREE.Color('#9c8d73'), rock: new THREE.Color('#746e74'),
  snow: new THREE.Color('#e4e8dc'), ice: new THREE.Color('#a5cbd2'),
};

function terrainAt(v, seed) {
  const warped = v.clone().addScaledVector(new THREE.Vector3(
    fbm(v, 3.2, seed + 11) - 0.5,
    fbm(v, 3.2, seed + 29) - 0.5,
    fbm(v, 3.2, seed + 57) - 0.5,
  ), 0.38);
  const broad = fbm(warped, 2.5, seed, 5);
  const detail = fbm(v, 12, seed + 205, 3);
  const continent = broad + (detail - 0.5) * 0.105 - 0.525;
  const moisture = fbm(v, 5.6, seed + 311, 4);
  const ridge = 1 - Math.abs(2 * fbm(v, 6.9, seed + 117, 3) - 1);
  const latitude = Math.abs(v.y);
  const iceLine = 0.955 + (moisture - 0.5) * 0.09;
  const land = continent > 0;
  const hill = land ? Math.max(0, continent * 1.12 + Math.max(0, ridge - 0.78) * 0.32 + (detail - 0.45) * 0.05) : 0;
  const elevation = land ? Math.max(0.024, Math.floor(Math.min(hill, 0.32) / 0.024) * 0.024 + 0.024) : 0;
  let color;
  if (latitude > iceLine || (land && elevation > 0.24 && latitude > 0.68)) color = land ? palette.snow.clone() : palette.ice.clone();
  else if (!land) color = continent < -0.04 ? palette.abyss.clone().lerp(palette.ocean, THREE.MathUtils.clamp((continent + 0.22) / 0.21, 0, 1)) : palette.ocean.clone().lerp(palette.coast, THREE.MathUtils.clamp((continent + 0.04) / 0.04, 0, 1));
  else if (continent < 0.012) color = palette.beach.clone();
  else if (elevation > 0.223) color = palette.rock.clone().lerp(palette.snow, Math.min(0.5, (elevation - 0.223) * 2));
  else if (elevation > 0.152) color = palette.highland.clone().lerp(palette.rock, Math.min(0.45, (elevation - 0.152) * 4));
  else if (moisture < 0.39 && latitude < 0.63) color = palette.desert.clone().lerp(palette.beach, (1 - detail) * 0.25);
  else color = palette.grass.clone().lerp(palette.forest, THREE.MathUtils.clamp((moisture - 0.37) * 2.1, 0, 0.85));
  // Discrete color variations keep the terrain legible as tiny voxel tiles.
  color.multiplyScalar(0.9 + Math.floor(detail * 7) * 0.034);
  return { land, elevation, color, continent, moisture };
}

class MeshBuilder {
  positions = [];
  colors = [];
  quad(a, b, c, d, color) {
    for (const p of [a, b, c, a, c, d]) {
      this.positions.push(p.x, p.y, p.z);
      this.colors.push(color.r, color.g, color.b);
    }
  }
  geometry() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }
}

function cubeFaceIndex(v) {
  const ax = Math.abs(v.x), ay = Math.abs(v.y), az = Math.abs(v.z);
  if (ax >= ay && ax >= az) return v.x >= 0 ? 0 : 1;
  if (ay >= ax && ay >= az) return v.y >= 0 ? 2 : 3;
  return v.z >= 0 ? 4 : 5;
}

function tileAt(v) {
  const face = cubeFaceIndex(v), f = faces[face];
  const component = (a) => v.x * a[0] + v.y * a[1] + v.z * a[2];
  const major = component(f.normal);
  const x = THREE.MathUtils.clamp(Math.floor((component(f.right) / major + 1) * RESOLUTION / 2), 0, RESOLUTION - 1);
  const y = THREE.MathUtils.clamp(Math.floor((component(f.up) / major + 1) * RESOLUTION / 2), 0, RESOLUTION - 1);
  return surface[face][y * RESOLUTION + x];
}

function generateSurface(seed) {
  const step = 2 / RESOLUTION;
  surface = faces.map((_, face) => Array.from({ length: RESOLUTION * RESOLUTION }, (_, i) => {
    const x = i % RESOLUTION, y = Math.floor(i / RESOLUTION);
    const normal = direction(face, -1 + (x + 0.5) * step, -1 + (y + 0.5) * step);
    return { normal, ...terrainAt(normal, seed) };
  }));
  terrain = new THREE.Group();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  let water = 0, weightedArea = 0;
  for (let face = 0; face < 6; face++) {
    const mesh = new MeshBuilder();
    for (let y = 0; y < RESOLUTION; y++) for (let x = 0; x < RESOLUTION; x++) {
      const tile = surface[face][y * RESOLUTION + x];
      const u = -1 + x * step, v = -1 + y * step;
      const corners = [direction(face, u, v), direction(face, u + step, v), direction(face, u + step, v + step), direction(face, u, v + step)];
      const radius = RADIUS + tile.elevation;
      const top = corners.map((point) => point.clone().multiplyScalar(radius));
      mesh.quad(...top, tile.color);
      const area = Math.pow(Math.max(Math.abs(tile.normal.x), Math.abs(tile.normal.y), Math.abs(tile.normal.z)), 3);
      weightedArea += area;
      if (!tile.land) water += area;
      // Side walls connect terrace heights, including between adjacent cube faces.
      const neighbors = [[u + step / 2, v - step / 2], [u + step * 1.5, v + step / 2], [u + step / 2, v + step * 1.5], [u - step / 2, v + step / 2]];
      for (let edge = 0; edge < 4; edge++) {
        const other = tileAt(direction(face, ...neighbors[edge]));
        if (other.elevation >= tile.elevation) continue;
        const next = (edge + 1) % 4;
        const bottomRadius = RADIUS + other.elevation;
        mesh.quad(top[next], top[edge], corners[edge].clone().multiplyScalar(bottomRadius), corners[next].clone().multiplyScalar(bottomRadius), tile.color.clone().multiplyScalar(0.65));
      }
    }
    terrain.add(new THREE.Mesh(mesh.geometry(), material));
  }
  planet.add(terrain);
  byId('water').textContent = `${Math.round(water / weightedArea * 100)}%`;
  byId('tiles').textContent = (6 * RESOLUTION * RESOLUTION).toLocaleString('en-US');
}

function generateClouds(seed) {
  const mesh = new MeshBuilder(), size = 64, step = 2 / size;
  const tint = new THREE.Color('#deedf5');
  for (let face = 0; face < 6; face++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = -1 + x * step, v = -1 + y * step;
    const center = direction(face, u + step / 2, v + step / 2);
    const cloud = fbm(center, 7.7, seed + 590, 3);
    const band = 0.014 * Math.sin(center.y * 22 + center.z * 3);
    if (cloud + band < 0.646) continue;
    const radius = RADIUS + 0.58;
    mesh.quad(...[[u, v], [u + step, v], [u + step, v + step], [u, v + step]].map(([p, q]) => direction(face, p, q).multiplyScalar(radius)), tint.clone().multiplyScalar(0.8 + (cloud - 0.62) * 1.3));
  }
  cloudCover = new THREE.Mesh(mesh.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.54, depthWrite: false, side: THREE.FrontSide }));
  cloudCover.renderOrder = 2;
  planet.add(cloudCover);
}

const dummy = new THREE.Object3D();
function basis(normal) {
  return tangentBasis(normal);
}

function siteScore(tile, wanted) {
  if (!tile.land || Math.abs(tile.normal.y) > 0.76 || tile.elevation < 0.025 || tile.elevation > 0.16) return -10;
  return tile.normal.dot(wanted) - Math.abs(tile.elevation - 0.075) * 0.6 + (tile.moisture - 0.4) * 0.08;
}

function buildSettlement(name, wanted, seed, size) {
  const candidates = surface.flat().filter((tile, i) => i % 3 === 0 && settlements.every((existing) => existing.normal.dot(tile.normal) < 0.93));
  candidates.sort((a, b) => siteScore(b, wanted) - siteScore(a, wanted));
  let site = candidates[0], score = -10;
  for (const tile of candidates.slice(0, 190)) {
    const { east, north } = basis(tile.normal);
    let roughness = 0;
    for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) for (const y of [-0.6, -0.3, 0, 0.3, 0.6]) {
      const sampled = tileAt(tile.normal.clone().multiplyScalar(RADIUS).addScaledVector(east, x).addScaledVector(north, y).normalize());
      roughness += sampled.land ? Math.abs(sampled.elevation - tile.elevation) : 0.18;
    }
    const nextScore = siteScore(tile, wanted) - roughness / 25 * 2.9;
    if (nextScore > score) {
      site = tile;
      score = nextScore;
    }
  }
  const normal = site.normal.clone();
  const { east, north } = basis(normal);
  const spacing = 0.092;
  const plots = [];
  let grade = site.elevation;
  for (let y = -size; y <= size; y++) for (let x = -size; x <= size; x++) {
    if (Math.hypot(x, y) > size + 0.2) continue;
    const n = normal.clone().multiplyScalar(RADIUS).addScaledVector(east, x * spacing).addScaledVector(north, y * spacing).normalize();
    const tile = tileAt(n);
    if (!tile.land || tile.elevation > 0.3) continue;
    plots.push({ x, y, n, tile });
    grade = Math.max(grade, tile.elevation);
  }
  const parts = [], lamps = [], streetParts = [], streetLamps = [];
  const urban = ['#29425b', '#334f65', '#617c8d', '#a99e8a', '#bab6a4', '#1e344d'];
  function add(array, n, base, dx, dy, dz, width, height, depth, color) {
    const local = basis(n);
    const matrix = new THREE.Matrix4().makeBasis(local.east, n, local.north.clone().negate());
    dummy.quaternion.setFromRotationMatrix(matrix);
    dummy.position.copy(n).multiplyScalar(base + dy + height / 2).addScaledVector(local.east, dx).addScaledVector(local.north, dz);
    dummy.scale.set(width, height, depth);
    dummy.updateMatrix();
    array.push({ matrix: dummy.matrix.clone(), color: new THREE.Color(color) });
  }
  for (const { x, y, n, tile } of plots) {
    const base = RADIUS + grade + 0.0035;
    const ground = RADIUS + tile.elevation;
    add(parts, n, ground, 0, 0, 0, spacing * 1.035, base - ground, spacing * 1.035, '#89917e');
    const random = hash(x, y, size, seed);
    const road = x % 4 === 0 || y % 4 === 0;
    if (road) {
      add(parts, n, base, 0, 0, 0, spacing * 1.05, 0.009, spacing * 1.05, '#363947');
      if (x % 4 === 0 && y % 4 !== 0) add(lamps, n, base, 0, 0.009, 0, 0.003, 0.001, 0.028, '#f6d38d');
      if (y % 4 === 0 && x % 4 !== 0) add(lamps, n, base, 0, 0.009, 0, 0.028, 0.001, 0.003, '#f6d38d');
      if (x % 4 === 0 && y % 4 === 0) {
        for (let band = -2; band <= 2; band++) {
          for (const side of [-1, 1]) {
            add(streetLamps, n, base, band * 0.012, 0.01, side * 0.035, 0.007, 0.001, 0.012, '#dddcd2');
            add(streetLamps, n, base, side * 0.035, 0.01, band * 0.012, 0.012, 0.001, 0.007, '#dddcd2');
          }
        }
      } else if (random > 0.29) {
        const northSouth = x % 4 === 0;
        const side = random > 0.65 ? 1 : -1;
        const carColor = ['#e4804e', '#61c4bb', '#c7c0b0', '#ebbb65'][Math.floor(hash(x, y, 19, seed) * 4) % 4];
        const dx = northSouth ? 0.018 * side : 0.016 * (random - 0.5);
        const dz = northSouth ? 0.016 * (random - 0.5) : 0.018 * side;
        add(streetParts, n, base, dx, 0.01, dz, northSouth ? 0.018 : 0.032, 0.009, northSouth ? 0.032 : 0.018, carColor);
        add(streetParts, n, base, dx, 0.019, dz, northSouth ? 0.014 : 0.019, 0.006, northSouth ? 0.019 : 0.014, '#244358');
        add(streetLamps, n, base, dx + (northSouth ? 0 : 0.014), 0.014, dz + (northSouth ? 0.014 : 0), northSouth ? 0.013 : 0.002, 0.003, northSouth ? 0.002 : 0.013, '#fff1be');
      }
      continue;
    }
    const core = Math.max(0.12, 1 - Math.hypot(x, y) / (size + 0.5));
    const height = 0.025 + Math.floor(random * (3 + core * 12)) * 0.025;
    const width = 0.036 + random * 0.017;
    const color = urban[Math.floor(hash(x, y, 4, seed) * urban.length) % urban.length];
    add(parts, n, base, 0, 0, 0, 0.082, 0.006, 0.082, '#8c9589');
    if (random < 0.1) {
      add(parts, n, base, 0, 0.006, 0, 0.071, 0.003, 0.071, '#728f62');
      for (const side of [-1, 1]) {
        add(streetParts, n, base, side * 0.021, 0.009, 0, 0.008, 0.021, 0.008, '#765a42');
        add(streetParts, n, base, side * 0.021, 0.025, 0, 0.023, 0.022, 0.023, '#49845d');
      }
      add(streetParts, n, base, 0, 0.009, 0, 0.012, 0.003, 0.065, '#c7bfa3');
      continue;
    }
    add(parts, n, base, 0, 0.006, 0, width, height, width, color);
    const roof = random > 0.72 ? '#df9759' : random < 0.21 ? '#56b9a9' : '#c7b995';
    add(parts, n, base, 0, height + 0.006, 0, width * 1.1, 0.008, width * 1.1, roof);
    if (height > 0.16) {
      add(parts, n, base, 0, height + 0.014, 0, width * 0.62, 0.031, width * 0.62, '#334658');
      add(parts, n, base, 0, height + 0.045, 0, width * 0.66, 0.006, width * 0.66, roof);
    }
    add(streetParts, n, base, width * 0.22, height + 0.015, -width * 0.15, width * 0.22, 0.007, width * 0.28, '#465e70');
    for (let row = 0.025; row < height - 0.01; row += 0.029) {
      for (const side of [-1, 1]) {
        add(lamps, n, base, side * (width / 2 + 0.001), row, 0, 0.0025, 0.007, width * 0.63, '#e5ba75');
        add(lamps, n, base, 0, row, side * (width / 2 + 0.001), width * 0.63, 0.007, 0.0025, '#66c5ca');
      }
    }
  }
  function makeDetailGroup(geometryParts, lightParts) {
    const group = new THREE.Group();
    for (const [list, material] of [[geometryParts, new THREE.MeshLambertMaterial()], [lightParts, new THREE.MeshBasicMaterial()]]) {
      const instances = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, list.length);
      list.forEach((part, i) => { instances.setMatrixAt(i, part.matrix); instances.setColorAt(i, part.color); });
      instances.instanceMatrix.needsUpdate = true;
      instances.computeBoundingSphere();
      group.add(instances);
    }
    return group;
  }
  const mesh = makeDetailGroup(parts, lamps);
  const street = makeDetailGroup(streetParts, streetLamps);
  cityMeshes.add(mesh, street);
  street.visible = false;
  return { name, normal, labelPosition: normal.clone().multiplyScalar(RADIUS + grade + 0.31), size, street, grade };
}

function generateCities(seed) {
  cityMeshes = new THREE.Group();
  planet.add(cityMeshes);
  settlements = [];
  const definitions = [
    ['Neon Bay', [0.25, 0.08, 1], 8], ['Helix Port', [-0.8, 0.28, 0.72], 6],
    ['Aurora', [0.7, 0.36, 0.55], 5], ['Kestrel', [0.4, -0.3, -1], 6], ['Tidehaven', [-0.8, -0.22, -0.45], 5],
  ];
  for (const [name, coords, size] of definitions) settlements.push(buildSettlement(name, new THREE.Vector3(...coords).normalize(), seed + size * 19, size));
  byId('map-labels').replaceChildren();
  byId('settlement-list').replaceChildren();
  for (const city of settlements) {
    const label = document.createElement('button');
    label.className = 'map-label';
    label.textContent = city.name;
    label.addEventListener('click', () => focusCity(city));
    byId('map-labels').append(label);
    city.label = label;
    const entry = document.createElement('button');
    entry.className = 'settlement-button';
    entry.innerHTML = `${city.name}<span>↗</span>`;
    entry.addEventListener('click', () => focusCity(city));
    byId('settlement-list').append(entry);
  }
  byId('settlements').textContent = String(settlements.length);
}

function generateWoodlands(seed) {
  const trees = [];
  for (const [face, tiles] of surface.entries()) for (const [i, tile] of tiles.entries()) {
    if (!tile.land || tile.elevation > 0.145 || tile.moisture < 0.48 || Math.abs(tile.normal.y) > 0.83) continue;
    if (settlements.some((city) => city.normal.dot(tile.normal) > 0.992)) continue;
    const value = hash(i, face, 17, seed);
    if (value > 0.44) continue;
    const { east, north } = basis(tile.normal);
    const n = tile.normal.clone().multiplyScalar(RADIUS).addScaledVector(east, (value - 0.22) * 0.14).addScaledVector(north, (hash(i, face, 18, seed) - 0.5) * 0.08).normalize();
    const ground = tileAt(n);
    if (!ground.land) continue;
    const treeHeight = 0.025 + hash(i, face, 19, seed) * 0.034;
    trees.push({ n, ground: RADIUS + ground.elevation, treeHeight, value });
  }
  const trunks = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial({ color: '#7b5945' }), trees.length);
  const canopies = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), trees.length * 2);
  trees.forEach(({ n, ground, treeHeight, value }, i) => {
    const { east, north } = basis(n);
    dummy.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(east, n, north.clone().negate()));
    dummy.position.copy(n).multiplyScalar(ground + treeHeight * 0.24);
    dummy.scale.set(treeHeight * 0.18, treeHeight * 0.5, treeHeight * 0.18);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    for (let layer = 0; layer < 2; layer++) {
      dummy.position.copy(n).multiplyScalar(ground + treeHeight * (0.52 + layer * 0.29));
      const width = treeHeight * (0.78 - layer * 0.3);
      dummy.scale.set(width, treeHeight * 0.36, width);
      dummy.updateMatrix();
      const index = i * 2 + layer;
      canopies.setMatrixAt(index, dummy.matrix);
      canopies.setColorAt(index, new THREE.Color(layer ? '#56865b' : '#396e57').multiplyScalar(0.83 + value * 0.65));
    }
  });
  trunks.computeBoundingSphere();
  canopies.computeBoundingSphere();
  planet.add(trunks, canopies);
}

function makeAtmosphere() {
  atmosphere = new THREE.Mesh(new THREE.SphereGeometry(RADIUS + 0.64, 96, 64), new THREE.ShaderMaterial({
    uniforms: { glowColor: { value: new THREE.Color('#4e9ed7') }, },
    vertexShader: `varying vec3 worldNormal; varying vec3 worldPosition; void main() { worldNormal = normalize(mat3(modelMatrix) * normal); worldPosition = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 worldNormal; varying vec3 worldPosition; uniform vec3 glowColor; void main() { vec3 view = normalize(cameraPosition - worldPosition); float rim = pow(clamp(1.0 - abs(dot(normalize(worldNormal), view)), 0.0, 1.0), 3.8); gl_FragColor = vec4(glowColor, rim * 0.39); }`,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.BackSide,
  }));
  planet.add(atmosphere);
}

function makeOrbit() {
  surveyOrbit = new THREE.Group();
  const points = [];
  for (let i = 0; i <= 300; i++) {
    const angle = i / 300 * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(angle) * 12.5, 0, Math.sin(angle) * 12.5));
  }
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineDashedMaterial({ color: '#4fa8a8', dashSize: 0.24, gapSize: 0.19, transparent: true, opacity: 0.44 }));
  line.computeLineDistances();
  surveyOrbit.add(line);
  const satellite = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.21), new THREE.MeshLambertMaterial({ color: '#d9c59b' }));
  const panels = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.025, 0.13), new THREE.MeshBasicMaterial({ color: '#5c9dbf' }));
  satellite.add(box, panels);
  satellite.position.copy(points[28]);
  surveyOrbit.add(satellite);
  surveyOrbit.rotation.set(0.31, 0, -0.29);
  planet.add(surveyOrbit);
}

function makeStars() {
  const points = [], colors = [];
  for (let i = 0; i < 2600; i++) {
    const phi = hash(i, 2, 4, 51) * Math.PI * 2;
    const y = hash(i, 3, 5, 71) * 2 - 1;
    const circle = Math.sqrt(1 - y * y);
    points.push(Math.cos(phi) * circle * 165, y * 165, Math.sin(phi) * circle * 165);
    const intensity = 0.21 + Math.pow(hash(i, 7, 4, 136), 5) * 0.43;
    colors.push(intensity * 0.7, intensity * 0.83, intensity);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(new THREE.Points(geo, new THREE.PointsMaterial({ vertexColors: true, size: 1.0, sizeAttenuation: false, transparent: true, opacity: 0.68 })));
}

function disposePlanet() {
  details?.dispose();
  planet.traverse((object) => {
    if (object.geometry) object.geometry.dispose();
    if (object.material) object.material.dispose();
  });
  planet.clear();
}

function updateVisibility() {
  needsRender = true;
  cloudCover.visible = byId('clouds').checked;
  atmosphere.visible = byId('atmosphere').checked;
  cityMeshes.visible = byId('cities').checked;
  if (!cityMeshes.visible) for (const city of settlements) city.label.hidden = true;
  surveyOrbit.visible = byId('orbit').checked;
  navigation.autoRotate = byId('rotate').checked;
}

function setLighting() {
  needsRender = true;
  lightingMode = byId('lighting').value;
  ambient.intensity = lightingMode === 'night' ? 0.17 : lightingMode === 'flat' ? 1.65 : 0.74;
  sun.intensity = lightingMode === 'night' ? 0.46 : lightingMode === 'flat' ? 0.62 : 2.05;
}

function resetView(immediate = false) {
  const start = settlements[0]?.normal ?? new THREE.Vector3(0, 0, 1);
  navigation.reset(start, immediate);
  byId('rotate').checked = false;
}

function generate(seed) {
  needsRender = true;
  worldSeed = seed;
  disposePlanet();
  generateSurface(seed);
  details = new SurfaceDetails(planet, surface, RESOLUTION, RADIUS, direction, hash, seed);
  generateClouds(seed);
  generateCities(seed);
  generateWoodlands(seed);
  makeAtmosphere();
  makeOrbit();
  updateVisibility();
  resetView(true);
  byId('status').textContent = `Seed ${worldSeed.toLocaleString('en-US')} · Procedural 3D terrain`;
}

function focusCity(city) {
  byId('rotate').checked = false;
  navigation.flyTo(city.normal, zoomLevels[3].altitude);
}

function updateControls() {
  const distance = camera.position.length(), alt = navigation.altitude;
  cloudCover.material.opacity = Math.min(0.47, Math.max(0, (alt - 4.4) / 8 * 0.47));
  cloudCover.visible = byId('clouds').checked && alt > 4.4;
  atmosphere.visible = byId('atmosphere').checked && alt > 2;
  surveyOrbit.visible = byId('orbit').checked && alt > 8;
  if (document.activeElement !== byId('zoom')) byId('zoom').value = String(Math.round(navigation.sliderValue));
  const span = 2 * alt * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const scale = alt < 1.1 ? `${(span / 0.092).toFixed(1)} blocks deep` : `${Math.round(alt / RADIUS * 6371).toLocaleString('en-US')} km · Concept scale`;
  setText('altitude', scale);
  const level = navigation.level;
  setText('scale-name', `${level.name.toUpperCase()} VIEW`);
  if (byId('active-level').textContent !== level.name) {
    setText('active-level', level.name);
    setText('level-eyebrow', `${level.name.toUpperCase()} VIEW · ${level.map}`);
    for (const button of byId('zoom-levels').children) button.setAttribute('aria-current', String(button.textContent === level.name));
  }
  setText('level-hint', alt < 1.1 ? 'Drag to pan across the surface · scroll to see streets or zoom back to orbit' : 'Drag to orbit · scroll or pinch to zoom · select a settlement to focus');
  const directionToCamera = camera.position.clone().normalize();
  const viewport = renderer.domElement.getBoundingClientRect();
  for (const city of settlements) {
    city.street.visible = alt < 1.7 && city.normal.dot(navigation.focus) > 0.985;
    const p = city.labelPosition.clone().project(camera);
    const facing = city.normal.dot(directionToCamera);
    const visible = alt > 1.1 && cityMeshes.visible && facing > (RADIUS / distance) + 0.012 && Math.abs(p.x) < 0.93 && Math.abs(p.y) < 0.91 && p.z < 1;
    city.label.hidden = !visible;
    if (visible) {
      city.label.style.left = `${(p.x + 1) / 2 * viewport.width}px`;
      city.label.style.top = `${(1 - p.y) / 2 * viewport.height - 7}px`;
    }
  }
}

function resize() {
  const viewport = byId('scene');
  const width = viewport.clientWidth, height = viewport.clientHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  needsRender = true;
}

for (const level of zoomLevels) {
  const button = document.createElement('button');
  button.textContent = level.name;
  button.setAttribute('aria-current', String(level.name === 'Planet'));
  button.addEventListener('click', () => navigation.zoomTo(level.altitude));
  byId('zoom-levels').append(button);
}
for (const id of ['clouds', 'atmosphere', 'cities', 'orbit', 'rotate']) byId(id).addEventListener('change', updateVisibility);
byId('lighting').addEventListener('change', setLighting);
byId('reset').addEventListener('click', () => resetView());
byId('zoom').addEventListener('input', (event) => navigation.fromSlider(Number(event.target.value)));
byId('zoom-in').addEventListener('click', () => navigation.zoomBy(0.68));
byId('zoom-out').addEventListener('click', () => navigation.zoomBy(1.45));
byId('generate').addEventListener('click', () => {
  const seed = Math.floor(Number(byId('seed').value));
  if (!Number.isFinite(seed) || seed < 1 || seed > 999999999) { byId('seed').value = String(worldSeed); return; }
  byId('status').textContent = 'Generating terrain…';
  requestAnimationFrame(() => { generate(seed); });
});
window.addEventListener('resize', resize);

function animate(now) {
  const interval = previousFrame ? now - previousFrame : 16.7;
  previousFrame = now;
  const wasMoving = navigation.moving;
  navigation.update(now);
  const refining = details.update(navigation.focus, navigation.targetFocus, navigation.altitude, Math.exp(navigation.targetLog));
  setText('status', refining ? `Seed ${worldSeed.toLocaleString('en-US')} · Refining surface detail…` : `Seed ${worldSeed.toLocaleString('en-US')} · Procedural 3D terrain`);
  if (wasMoving || refining) {
    lastMovement = now;
    slowFrames = interval > 42 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
    if (slowFrames > 2 && now - lastScaleChange > 300) {
      movingRenderScale = Math.max(0.45, movingRenderScale - 0.15);
      slowFrames = 0;
    }
  }
  const scale = now - lastMovement < 300 && lastMovement ? movingRenderScale : 1;
  const pixelRatio = nativePixelRatio * scale;
  if (Math.abs(renderer.getPixelRatio() - pixelRatio) > 0.05 && now - lastScaleChange > 150) {
    renderer.setPixelRatio(pixelRatio);
    lastScaleChange = now;
    needsRender = true;
  }
  const direction = camera.position.clone().normalize();
  const { east, north } = basis(direction);
  sun.position.copy(direction).multiplyScalar(lightingMode === 'night' ? -0.75 : lightingMode === 'flat' ? 1.2 : 0.8).addScaledVector(east, -0.72).addScaledVector(north, 0.78).multiplyScalar(30);
  updateControls();
  if (wasMoving || navigation.moving || refining || needsRender) {
    renderer.render(scene, camera);
    needsRender = false;
  }
  requestAnimationFrame(animate);
}

resize();
makeStars();
generate(worldSeed);
setLighting();
requestAnimationFrame(animate);
