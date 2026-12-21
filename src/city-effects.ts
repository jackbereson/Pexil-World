import * as T from "three";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import {
  ApplyForce,
  BatchedRenderer,
  Bezier,
  ColorOverLife,
  ConeEmitter,
  ConstantColor,
  ConstantValue,
  Gradient,
  IntervalValue,
  ParticleSystem,
  PiecewiseBezier,
  PointEmitter,
  RenderMode,
  SizeOverLife,
  SphereEmitter,
  Vector3,
  Vector3Function,
  Vector4,
  type Particle,
  type ParticleSystemParameters,
} from "three.quarks";
import { isWeather, type WeatherKind, type WorldEvents } from "./world-events";

// Small hand-pixelled masks, sampled with nearest filtering. Quarks batches each
// shared material so a city's individual incidents need only a few draw calls.
function pixelTexture(
  rows: string[],
  palette: Record<string, [number, number, number, number]>,
) {
  const width = rows[0].length,
    height = rows.length;
  const pixels = new Uint8Array(width * height * 4);
  rows.forEach((row, y) => {
    for (let x = 0; x < width; x++) {
      const rgba = palette[row[x]];
      if (rgba) pixels.set(rgba, ((height - y - 1) * width + x) * 4);
    }
  });
  const texture = new T.DataTexture(pixels, width, height);
  texture.magFilter = texture.minFilter = T.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

const masks = {
  rain: pixelTexture(["1", "2", "2", "3", "3", "4", "4", "3"], {
    1: [255, 255, 255, 35],
    2: [255, 255, 255, 90],
    3: [255, 255, 255, 170],
    4: [255, 255, 255, 240],
  }),
  snow: pixelTexture(["..1..", ".111.", "11111", ".111.", "..1.."], {
    1: [255, 255, 255, 255],
  }),
  spark: pixelTexture([".1.", "111", ".1."], { 1: [255, 255, 255, 255] }),
  flame: pixelTexture(
    [
      ".....1....",
      "....11....",
      "....12....",
      "...122.1..",
      "...12311..",
      "..112321..",
      ".11233211.",
      ".12343321.",
      "1123443211",
      "1234443221",
      "1234444321",
      ".12344321.",
    ],
    {
      1: [232, 69, 32, 225],
      2: [255, 125, 38, 255],
      3: [255, 194, 60, 255],
      4: [255, 243, 171, 255],
    },
  ),
  fireball: pixelTexture(
    [
      "....1111....",
      "..11222211..",
      ".1223333221.",
      "122344443221",
      "123445543321",
      "123455554321",
      "123455554321",
      "123444443321",
      ".1223333221.",
      "..11222211..",
      "....1111....",
    ],
    {
      1: [195, 43, 17, 105],
      2: [244, 74, 21, 235],
      3: [255, 145, 30, 255],
      4: [255, 214, 84, 255],
      5: [255, 248, 182, 255],
    },
  ),
  smoke: pixelTexture(
    [
      "....1111....",
      "..11222211..",
      ".1223333221.",
      "122344433221",
      "123444443321",
      "123444443321",
      "122344433221",
      ".1223333221.",
      "..11222211..",
      "....1111....",
    ],
    {
      1: [180, 180, 180, 45],
      2: [210, 210, 210, 112],
      3: [235, 235, 235, 185],
      4: [255, 255, 255, 228],
    },
  ),
};

const value = (n: number) => new ConstantValue(n);
const interval = (a: number, b: number) => new IntervalValue(a, b);
const color = (hex: number, opacity = 1) =>
  new Vector4(
    ((hex >> 16) & 255) / 255,
    ((hex >> 8) & 255) / 255,
    (hex & 255) / 255,
    opacity,
  );
function gradient(
  colors: Array<[number, number]>,
  alpha: Array<[number, number]>,
) {
  return new ColorOverLife(
    new Gradient(
      colors.map(([hex, at]) => {
        const c = color(hex);
        return [new Vector3(c.x, c.y, c.z), at];
      }),
      alpha,
    ),
  );
}
const scaleLife = (a: number, b: number, c: number, d: number) =>
  new SizeOverLife(new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]));
function material(map: T.Texture, depthTest = true) {
  return new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    depthTest,
    alphaTest: 0.01,
  });
}
function system(
  renderer: BatchedRenderer,
  parent: T.Object3D,
  options: ParticleSystemParameters,
) {
  const particles = new ParticleSystem({
    looping: true,
    prewarm: true,
    duration: 3,
    worldSpace: true,
    renderMode: RenderMode.BillBoard,
    ...options,
  });
  parent.add(particles.emitter);
  renderer.addSystem(particles);
  return particles;
}

// The simulation's render clock freezes on pause. Large skips only need one
// bounded presentation step, rather than replaying all elapsed particles.
class VfxClock {
  private previous?: number;
  step(seconds: number) {
    const delta = Math.min(
      0.1,
      Math.max(0, seconds - (this.previous ?? seconds)),
    );
    this.previous = seconds;
    return delta;
  }
}

// The fixed-size camera-local precipitation field follows the viewport, an
// approach also used by Factory's isometric rain. Positions are display pixels.
class WeatherField extends PointEmitter {
  constructor(
    private readonly width: number,
    private readonly height: number,
    private readonly wind: number,
    private readonly fall: number,
  ) {
    super();
  }
  override initialize(p: Particle) {
    p.position.set(
      (Math.random() - 0.5) * (this.width + 90),
      (Math.random() - 0.5) * (this.height + 90),
      0,
    );
    p.velocity.set(this.wind * p.startSpeed, this.fall * p.startSpeed, 0);
  }
}

type WeatherLayer = {
  mask: keyof typeof masks;
  density: number; // particles per megapixel
  life: [number, number];
  size: [number, number]; // display pixels, horizontal then vertical
  velocity: [number, number]; // pixels per second
  tint: number;
  opacity: number;
  angle?: number;
};
type WeatherPreset = {
  tint: number;
  haze: number;
  fog: number;
  layers: WeatherLayer[];
};
const rain = (strong: boolean): WeatherLayer => ({
  mask: "rain",
  density: strong ? 540 : 295,
  life: [0.65, 1.3],
  size: strong ? [1.8, 21] : [1.5, 15],
  velocity: strong ? [-170, -450] : [-90, -350],
  tint: strong ? 0xd6e5f0 : 0xc8ddeb,
  opacity: strong ? 0.72 : 0.6,
  angle: strong ? -0.36 : -0.25,
});
const mist = (tint: number, opacity: number): WeatherLayer => ({
  mask: "smoke",
  density: 19,
  life: [3.5, 5.5],
  size: [215, 68],
  velocity: [28, 2],
  tint,
  opacity,
});
const dust = (tint: number, density: number, wind: number): WeatherLayer => ({
  mask: "snow",
  density,
  life: [1.1, 2.4],
  size: [3.2, 2],
  velocity: [wind, -12],
  tint,
  opacity: 0.46,
});
const weatherPresets: Record<WeatherKind, WeatherPreset> = {
  clear_weather: { tint: 0xffffff, haze: 0, fog: 0, layers: [] },
  light_rain: { tint: 0x8096a6, haze: 0.1, fog: 0.1, layers: [rain(false)] },
  heavy_rain: {
    tint: 0x637d91,
    haze: 0.16,
    fog: 0.4,
    layers: [rain(true), mist(0xc6d5df, 0.08)],
  },
  thunderstorm: {
    tint: 0x4b637c,
    haze: 0.22,
    fog: 0.52,
    layers: [rain(true), mist(0xc7d9e9, 0.12)],
  },
  marine_storm: {
    tint: 0x587b8b,
    haze: 0.19,
    fog: 0.5,
    layers: [rain(true), mist(0xc5e0e8, 0.13)],
  },
  fog: { tint: 0xcbd7d9, haze: 0.12, fog: 1, layers: [mist(0xe1ebed, 0.24)] },
  snow_ice: {
    tint: 0xa5bfd9,
    haze: 0.09,
    fog: 0.25,
    layers: [
      {
        mask: "snow",
        density: 170,
        life: [2, 4],
        size: [3.5, 3.5],
        velocity: [-25, -57],
        tint: 0xf2f9ff,
        opacity: 0.75,
      },
      {
        mask: "snow",
        density: 65,
        life: [2, 4],
        size: [6, 6],
        velocity: [-37, -90],
        tint: 0xf9fcff,
        opacity: 0.85,
      },
    ],
  },
  high_winds: {
    tint: 0xb3ad92,
    haze: 0.04,
    fog: 0.08,
    layers: [dust(0xd6c4a0, 96, 180)],
  },
  heat_wave: {
    tint: 0xf0ad62,
    haze: 0.08,
    fog: 0.1,
    layers: [mist(0xf7dca0, 0.08)],
  },
  cold_spell: {
    tint: 0xb1d8e7,
    haze: 0.08,
    fog: 0.15,
    layers: [mist(0xe6f5ff, 0.07)],
  },
  drought: {
    tint: 0xe7be80,
    haze: 0.1,
    fog: 0.16,
    layers: [dust(0xe3bc83, 65, 72)],
  },
  martian_dust_storm: {
    tint: 0xb98265,
    haze: 0.18,
    fog: 0.78,
    layers: [dust(0xedbc8b, 285, 200), mist(0xd19b75, 0.22)],
  },
  thermal_extremes: {
    tint: 0xd5a477,
    haze: 0.11,
    fog: 0.1,
    layers: [mist(0xf4cc9e, 0.08)],
  },
};
const smogPreset: WeatherPreset = {
  tint: 0xb5ae83,
  haze: 0.12,
  fog: 0.5,
  layers: [mist(0xc4ba93, 0.18)],
};

/** A second orthographic pass keeps fine precipitation consistent at every city zoom. */
export class WeatherEffects {
  private readonly overlay = new T.Scene();
  private readonly camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  private readonly batch = new BatchedRenderer();
  private readonly clock = new VfxClock();
  private readonly fog = new T.Fog(0xc5d6e0, 100, 1800);
  private readonly reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  );
  private readonly tint = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      opacity: 0,
    }),
  );
  private readonly boltGeometry = new LineSegmentsGeometry().setPositions(
    new Float32Array(17 * 6),
  );
  private readonly bolt = new LineSegments2(
    this.boltGeometry,
    new LineMaterial({
      color: 0xe5f5ff,
      linewidth: 2,
      transparent: true,
      opacity: 0.8,
      depthTest: false,
      depthWrite: false,
    }),
  );
  private readonly boltGlow = new LineSegments2(
    this.boltGeometry,
    new LineMaterial({
      color: 0x8eabff,
      linewidth: 5,
      transparent: true,
      opacity: 0.2,
      depthTest: false,
      depthWrite: false,
    }),
  );
  private readonly materials = Object.fromEntries(
    Object.entries(masks).map(([key, texture]) => [
      key,
      material(texture, false),
    ]),
  ) as Record<keyof typeof masks, T.MeshBasicMaterial>;
  private active: ParticleSystem[] = [];
  private key = "";
  private strike = -1;
  private visible = false;
  constructor(private readonly scene: T.Scene) {
    this.camera.position.z = 10;
    this.tint.position.z = -1;
    this.tint.renderOrder = -10;
    this.bolt.renderOrder = 21;
    this.boltGlow.renderOrder = 20;
    this.bolt.frustumCulled = this.boltGlow.frustumCulled = false;
    this.bolt.visible = this.boltGlow.visible = false;
    this.overlay.add(this.batch, this.tint, this.boltGlow, this.bolt);
  }

  update(
    events: WorldEvents | undefined,
    distance: number,
    width: number,
    height: number,
    pixelSize: number,
    seconds: number,
  ) {
    const condition = events?.events.find(
      (e) => e.phase === "active" && isWeather(e.kind),
    )?.kind as WeatherKind | undefined;
    const smog =
      (!condition || condition === "clear_weather") &&
      events?.events.some((e) => e.kind === "smog" && e.phase === "active");
    const preset = smog
      ? smogPreset
      : weatherPresets[condition ?? "clear_weather"];
    const reduced = this.reducedMotion.matches;
    const key = `${smog ? "smog" : (condition ?? "")}:${width}:${height}:${pixelSize}:${reduced}`;
    const reconfigured = key !== this.key;
    this.visible = preset.haze > 0;
    this.tint.visible = this.visible;
    this.tint.material.color.setHex(preset.tint);
    this.tint.material.opacity = preset.haze;
    this.fog.color.setHex(
      condition === "martian_dust_storm" ? 0xbc896d : 0xb7c8d2,
    );
    this.fog.near = distance * T.MathUtils.lerp(0.92, 0.35, preset.fog);
    this.fog.far = distance * T.MathUtils.lerp(9, 2.25, preset.fog);
    this.scene.fog = preset.fog > 0 ? this.fog : null;
    if (reconfigured) {
      this.key = key;
      this.strike = -1;
      for (const p of this.active) p.dispose();
      this.active = [];
      this.camera.left = -width / 2;
      this.camera.right = width / 2;
      this.camera.top = height / 2;
      this.camera.bottom = -height / 2;
      this.camera.updateProjectionMatrix();
      this.tint.scale.set(width, height, 1);
      if (!reduced)
        for (const layer of preset.layers) {
          const area = (width * height) / 1_000_000;
          const count = Math.min(950, Math.round(layer.density * area));
          const rate = count / ((layer.life[0] + layer.life[1]) * 0.5);
          this.active.push(
            system(this.batch, this.overlay, {
              shape: new WeatherField(width, height, ...layer.velocity),
              material: this.materials[layer.mask],
              duration: layer.life[1],
              startLife: interval(...layer.life),
              startSpeed: interval(0.8, 1.2),
              startSize: new Vector3Function(
                interval(
                  Math.max(pixelSize, layer.size[0] * 0.7),
                  Math.max(pixelSize * 1.2, layer.size[0] * 1.2),
                ),
                interval(layer.size[1] * 0.7, layer.size[1] * 1.2),
                value(1),
              ),
              startRotation: value(layer.angle ?? 0),
              startColor: new ConstantColor(color(layer.tint, layer.opacity)),
              emissionOverTime: value(rate),
              behaviors: [
                gradient(
                  [
                    [0xffffff, 0],
                    [0xffffff, 1],
                  ],
                  [
                    [0, 0],
                    [1, 0.15],
                    [1, 0.75],
                    [0, 1],
                  ],
                ),
              ],
              renderOrder: 5,
            }),
          );
        }
    }
    const storm = condition === "thunderstorm" || condition === "marine_storm";
    const strike = Math.floor((seconds + 4.2) / 11.7);
    const phase = (seconds + 4.2) % 11.7;
    this.bolt.visible = !reduced && storm && phase < 0.12;
    this.boltGlow.visible = this.bolt.visible;
    this.bolt.material.opacity = Math.max(0, 0.85 * (1 - phase / 0.12));
    this.boltGlow.material.opacity = this.bolt.material.opacity * 0.28;
    if (this.bolt.visible) {
      if (strike !== this.strike) {
        this.strike = strike;
        this.makeLightning(width, height, strike);
      }
      this.tint.material.opacity = Math.max(0, preset.haze - 0.1);
    }
    const delta = this.clock.step(seconds);
    if (reconfigured || delta > 0) this.batch.update(delta);
    const particles = this.active.reduce((sum, p) => sum + p.particleNum, 0);
    this.visible ||= particles > 0 || this.bolt.visible;
    const wetness =
      condition === "light_rain"
        ? 0.45
        : condition === "heavy_rain" || storm
          ? 1
          : 0;
    return {
      condition: condition ?? "",
      particles,
      wetness,
      motionTime: reduced ? 0 : seconds,
      lightning: this.bolt.visible,
    };
  }

  /** A short forked channel with a varied strike origin, inspired by the
   * RainSystemThreeJS lightning tree. The flash is localized and bounded. */
  private makeLightning(width: number, height: number, strike: number) {
    let seed = (strike + 7127) >>> 0;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const segments: number[] = [];
    const origin = new T.Vector2(
      (random() - 0.5) * width * 0.75,
      height * 0.45,
    );
    const length = Math.min(215, height * 0.28);
    const point = origin.clone();
    for (let i = 0; i < 9; i++) {
      const next = point
        .clone()
        .add(new T.Vector2((random() - 0.5) * 35, -length / 9));
      segments.push(point.x, point.y, 1, next.x, next.y, 1);
      if (i === 2 || i === 5) {
        const sign = i === 2 ? -1 : 1;
        const fork = next.clone();
        for (let j = 0; j < 4; j++) {
          const end = fork
            .clone()
            .add(
              new T.Vector2(sign * (10 + random() * 14), -9 - random() * 10),
            );
          segments.push(fork.x, fork.y, 1, end.x, end.y, 1);
          fork.copy(end);
        }
      }
      point.copy(next);
    }
    const positions = this.boltGeometry.getAttribute(
      "instanceStart",
    ) as T.InterleavedBufferAttribute;
    positions.data.array.set(segments);
    positions.data.needsUpdate = true;
  }
  render(renderer: T.WebGLRenderer) {
    if (!this.visible) return;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.overlay, this.camera);
    renderer.autoClear = autoClear;
  }
}

function roofPosition(mesh: T.Mesh) {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const box = mesh.geometry.boundingBox!;
  return new T.Vector3(
    mesh.position.x + (box.min.x + box.max.x) * 0.5,
    mesh.position.y + box.max.y,
    mesh.position.z + (box.min.z + box.max.z) * 0.5,
  );
}

type FireEmitter = {
  systems: ParticleSystem[];
  burning: boolean;
  position: T.Vector3;
};
/** World-space flame, rolling smoke and embers attach to actual incident roofs. */
export class FireEffects {
  private readonly batch = new BatchedRenderer();
  private readonly clock = new VfxClock();
  private readonly flame = material(masks.flame);
  private readonly smoke = material(masks.smoke);
  private readonly spark = material(masks.spark);
  private readonly fires = new Map<string, FireEmitter>();
  private readonly bursts = new Map<string, ParticleSystem[]>();
  private readonly lights: T.PointLight[];
  private previousTick = -1;
  private city = "";
  private readonly reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  );
  constructor(private readonly scene: T.Object3D) {
    this.lights = Array.from(
      { length: 4 },
      () => new T.PointLight(0xff8139, 95, 38, 2),
    );
    for (const light of this.lights) light.visible = false;
    this.scene.add(this.batch, ...this.lights);
  }

  private emitter(position: T.Vector3, burning: boolean) {
    const systems: ParticleSystem[] = [];
    const add = (options: ParticleSystemParameters) => {
      const p = system(this.batch, this.scene, options);
      p.emitter.position.copy(position);
      // ConeEmitter's local forward axis is +Z; rotate upward for a plume.
      p.emitter.rotation.x = -Math.PI / 2;
      p.emitter.updateWorldMatrix(true, false);
      systems.push(p);
    };
    if (burning) {
      add({
        material: this.flame,
        shape: new ConeEmitter({ radius: 3.2, angle: 0.22 }),
        duration: 1.3,
        startLife: interval(0.65, 1.2),
        startSpeed: interval(5, 11),
        startSize: new Vector3Function(
          interval(4, 7),
          interval(6, 11),
          value(1),
        ),
        startRotation: interval(-0.17, 0.17),
        emissionOverTime: value(14),
        startColor: new ConstantColor(color(0xffffff)),
        behaviors: [
          scaleLife(0.65, 1.5, 1, 0.4),
          gradient(
            [
              [0xffffff, 0],
              [0xfff2be, 0.4],
              [0xff9e55, 1],
            ],
            [
              [0.65, 0],
              [1, 0.12],
              [0.9, 0.68],
              [0, 1],
            ],
          ),
        ],
        renderOrder: 6,
      });
      add({
        material: this.spark,
        shape: new ConeEmitter({ radius: 2.5, angle: 0.45 }),
        duration: 2.3,
        startLife: interval(0.9, 2),
        startSpeed: interval(9, 18),
        startSize: interval(0.6, 1.3),
        emissionOverTime: value(11),
        startColor: new ConstantColor(color(0xffd58a)),
        behaviors: [
          new ApplyForce(new Vector3(0.7, 0, 0.3), value(2)),
          gradient(
            [
              [0xffffff, 0],
              [0xff6c35, 1],
            ],
            [
              [0.8, 0],
              [1, 0.2],
              [0, 1],
            ],
          ),
        ],
        renderOrder: 7,
      });
    }
    add({
      material: this.smoke,
      shape: new ConeEmitter({ radius: 2.2, angle: 0.25 }),
      duration: 4.5,
      startLife: interval(2.8, 4.4),
      startSpeed: interval(5, 8),
      startSize: interval(5, 8),
      emissionOverTime: value(burning ? 8 : 4),
      startRotation: interval(-0.55, 0.55),
      startColor: new ConstantColor(color(burning ? 0x65606a : 0xa0a2a7)),
      behaviors: [
        new ApplyForce(new Vector3(0.8, 0, 0.35), value(2.3)),
        scaleLife(0.7, 1.4, 2, 2.7),
        gradient(
          [
            [0xa8a3a8, 0],
            [0xc4c4ca, 0.5],
            [0xf1f1f1, 1],
          ],
          [
            [0.25, 0],
            [0.79, 0.18],
            [0.5, 0.55],
            [0, 1],
          ],
        ),
      ],
      renderOrder: 5,
    });
    return { systems, burning, position };
  }
  private disposeFire(fire: FireEmitter) {
    for (const p of fire.systems) p.dispose();
  }

  private impact(position: T.Vector3, ignition: boolean) {
    const systems: ParticleSystem[] = [];
    const emit = (options: ParticleSystemParameters, count: number) => {
      const p = system(this.batch, this.scene, {
        duration: 0.2,
        looping: false,
        prewarm: false,
        emissionOverTime: value(0),
        emissionBursts: [
          {
            time: 0,
            count: value(count),
            cycle: 1,
            interval: 0,
            probability: 1,
          },
        ],
        ...options,
      });
      p.emitter.position.copy(position);
      p.emitter.rotation.x = -Math.PI / 2;
      p.emitter.updateWorldMatrix(true, false);
      systems.push(p);
    };
    if (ignition) {
      emit(
        {
          material: this.flame,
          shape: new ConeEmitter({ radius: 2, angle: 0.6 }),
          startLife: interval(0.3, 0.7),
          startSpeed: interval(7, 17),
          startSize: interval(4, 7),
          startColor: new ConstantColor(color(0xffe8aa)),
          behaviors: [
            scaleLife(0.8, 1.7, 1.3, 0.1),
            gradient(
              [
                [0xffffff, 0],
                [0xff7b32, 1],
              ],
              [
                [0.85, 0],
                [1, 0.3],
                [0, 1],
              ],
            ),
          ],
          renderOrder: 6,
        },
        8,
      );
      emit(
        {
          material: this.spark,
          shape: new ConeEmitter({ radius: 2, angle: 1.0 }),
          startLife: interval(0.65, 1.6),
          startSpeed: interval(12, 25),
          startSize: interval(0.7, 1.5),
          startColor: new ConstantColor(color(0xffd078)),
          behaviors: [
            new ApplyForce(new Vector3(0, -1, 0), value(14)),
            gradient(
              [
                [0xffffff, 0],
                [0xf86933, 1],
              ],
              [
                [1, 0],
                [0.85, 0.45],
                [0, 1],
              ],
            ),
          ],
          renderOrder: 7,
        },
        20,
      );
    } else {
      emit(
        {
          material: this.smoke,
          shape: new ConeEmitter({ radius: 7, angle: 0.95 }),
          startLife: interval(1.2, 2.7),
          startSpeed: interval(7, 16),
          startSize: interval(5, 10),
          startColor: new ConstantColor(color(0xb59b85)),
          behaviors: [
            scaleLife(0.65, 1.9, 2, 2.5),
            gradient(
              [
                [0xffffff, 0],
                [0xdbc8b5, 1],
              ],
              [
                [0.82, 0],
                [0.6, 0.45],
                [0, 1],
              ],
            ),
          ],
          renderOrder: 5,
        },
        24,
      );
    }
    return systems;
  }

  update(
    events: WorldEvents | undefined,
    tiles: Map<number, T.Mesh>,
    tick: number,
    seconds: number,
    city: string,
  ) {
    const delta = this.clock.step(seconds);
    if (city !== this.city || tick < this.previousTick) {
      for (const fire of this.fires.values()) this.disposeFire(fire);
      for (const burst of this.bursts.values())
        for (const p of burst) p.dispose();
      this.fires.clear();
      this.bursts.clear();
    }
    this.city = city;
    this.previousTick = tick;
    const visible = new Set<string>();
    const visibleBursts = new Set<string>();
    let lighting = 0;
    for (const light of this.lights) light.visible = false;
    for (const event of events?.events ?? []) {
      const burning = event.kind === "fire" && event.phase === "active";
      const settling =
        event.kind === "fire" &&
        event.phase === "resolved" &&
        event.ends !== null &&
        tick >= event.ends &&
        tick - event.ends < 60;
      if (burning || settling) {
        for (const site of event.sites) {
          const mesh = tiles.get(site);
          if (!mesh || visible.size >= 32) continue;
          const key = `${event.id}:${site}`;
          visible.add(key);
          const position = roofPosition(mesh);
          const previous = this.fires.get(key);
          if (
            !previous ||
            previous.burning !== burning ||
            previous.position.distanceToSquared(position) > 1
          ) {
            if (previous) this.disposeFire(previous);
            this.fires.set(key, this.emitter(position, burning));
          }
          if (burning && lighting < this.lights.length) {
            const light = this.lights[lighting++];
            light.visible = true;
            light.position.copy(position).add(new T.Vector3(0, 4, 0));
            light.intensity = 90 + 15 * Math.sin(seconds * 13 + site);
          }
          if (
            burning &&
            !this.reducedMotion.matches &&
            tick >= event.starts &&
            tick - event.starts < 20 &&
            visibleBursts.size < 16
          ) {
            const burstKey = `fire:${key}`;
            visibleBursts.add(burstKey);
            if (!this.bursts.has(burstKey))
              this.bursts.set(burstKey, this.impact(position, true));
          }
        }
      }
      // Real geological damage has an impact dust burst. Nothing is emitted
      // for a forecast or for an event that did not damage a structure.
      if (
        !this.reducedMotion.matches &&
        (event.kind === "earthquake" || event.kind === "landslide") &&
        event.phase === "active" &&
        event.condition_loss > 0 &&
        tick >= event.starts &&
        tick - event.starts < 55
      ) {
        for (const site of event.sites) {
          const mesh = tiles.get(site);
          if (!mesh || visibleBursts.size >= 16) continue;
          const key = `damage:${event.id}:${site}`;
          visibleBursts.add(key);
          if (!this.bursts.has(key)) {
            const pos = roofPosition(mesh);
            pos.y -= Math.min(
              8,
              (mesh.geometry.boundingBox!.max.y -
                mesh.geometry.boundingBox!.min.y) *
                0.5,
            );
            this.bursts.set(key, this.impact(pos, false));
          }
        }
      }
    }
    for (const [key, fire] of this.fires)
      if (!visible.has(key)) {
        this.disposeFire(fire);
        this.fires.delete(key);
      }
    for (const [key, particles] of this.bursts)
      if (!visibleBursts.has(key)) {
        for (const p of particles) p.dispose();
        this.bursts.delete(key);
      }
    this.batch.update(this.reducedMotion.matches ? 0 : delta);
    let flames = 0,
      smoke = 0,
      sparks = 0;
    for (const fire of this.fires.values()) {
      if (fire.burning) {
        flames += fire.systems[0].particleNum;
        sparks += fire.systems[1].particleNum;
      }
      smoke += fire.systems[fire.systems.length - 1].particleNum;
    }
    let bursts = 0,
      ignition = 0;
    for (const [key, particles] of this.bursts) {
      const count = particles.reduce((sum, p) => sum + p.particleNum, 0);
      if (key.startsWith("fire:")) ignition += count;
      else bursts += count;
    }
    return { flames, smoke, sparks, bursts, ignition };
  }
}

/** A one-shot blast at the authoritative industrial accident origin. Re-entering
 * the viewport reconstructs the current age, never a fresh ignition. */
export class IndustrialExplosionEffects {
  private readonly batch = new BatchedRenderer();
  private readonly hot = material(masks.fireball);
  private readonly smoke = material(masks.smoke);
  private readonly spark = material(masks.spark);
  private readonly ring = new T.Mesh(
    new T.RingGeometry(0.94, 1, 64).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      color: 0xffedb5,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  );
  private readonly dustRing = new T.Mesh(
    new T.RingGeometry(0.87, 1, 48).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      color: 0xdcb69a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  );
  private readonly flash = new T.PointLight(0xffb85c, 0, 90, 2);
  private readonly reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  );
  private systems: ParticleSystem[] = [];
  private key = "";
  private age = 0;
  constructor(private readonly scene: T.Object3D) {
    this.ring.visible = this.dustRing.visible = this.flash.visible = false;
    this.ring.renderOrder = this.dustRing.renderOrder = 4;
    scene.add(this.batch, this.ring, this.dustRing, this.flash);
  }

  private clear() {
    for (const p of this.systems) p.dispose();
    this.systems = [];
    this.key = "";
    this.age = 0;
    this.batch.update(0);
  }

  private start(origin: T.Vector3) {
    const emit = (
      options: ParticleSystemParameters,
      count: number,
      upward = false,
    ) => {
      const p = system(this.batch, this.scene, {
        duration: 0.25,
        looping: false,
        prewarm: false,
        emissionOverTime: value(0),
        emissionBursts: [
          {
            time: 0,
            count: value(count),
            cycle: 1,
            interval: 0,
            probability: 1,
          },
        ],
        ...options,
      });
      p.emitter.position.copy(origin);
      if (upward) p.emitter.rotation.x = -Math.PI / 2;
      p.emitter.updateWorldMatrix(true, false);
      this.systems.push(p);
    };
    // Layered hot lobes expand from the blast center, cooling from white-yellow
    // to orange, followed by separate rising smoke and gravity-driven embers.
    emit(
      {
        material: this.hot,
        shape: new SphereEmitter({ radius: 5, thickness: 1 }),
        startLife: interval(0.55, 1.15),
        startSpeed: interval(12, 28),
        startSize: interval(14, 23),
        startColor: new ConstantColor(color(0xffffff)),
        behaviors: [
          scaleLife(0.65, 1.8, 1.65, 0.7),
          gradient(
            [
              [0xffffff, 0],
              [0xffc470, 0.48],
              [0xd45924, 1],
            ],
            [
              [0.85, 0],
              [1, 0.15],
              [0.8, 0.5],
              [0, 1],
            ],
          ),
        ],
        renderOrder: 7,
      },
      17,
    );
    emit(
      {
        material: this.hot,
        shape: new SphereEmitter({ radius: 1.5 }),
        startLife: interval(0.3, 0.55),
        startSpeed: interval(0, 3),
        startSize: interval(23, 30),
        startColor: new ConstantColor(color(0xfffaca)),
        behaviors: [
          scaleLife(0.8, 1.9, 1.3, 0.4),
          gradient(
            [
              [0xffffff, 0],
              [0xff7a22, 1],
            ],
            [
              [1, 0],
              [1, 0.2],
              [0, 1],
            ],
          ),
        ],
        renderOrder: 8,
      },
      3,
    );
    emit(
      {
        material: this.smoke,
        shape: new ConeEmitter({ radius: 9, angle: 0.65 }),
        startLife: interval(3.5, 6),
        startSpeed: interval(8, 16),
        startSize: interval(10, 18),
        startColor: new ConstantColor(color(0x76615b)),
        behaviors: [
          new ApplyForce(new Vector3(0.65, 0.15, 0.35), value(3)),
          scaleLife(0.65, 1.45, 2.3, 2.8),
          gradient(
            [
              [0x80706a, 0],
              [0xb2a3a0, 0.4],
              [0xdbd3d2, 1],
            ],
            [
              [0.35, 0],
              [0.83, 0.2],
              [0.58, 0.6],
              [0, 1],
            ],
          ),
        ],
        renderOrder: 5,
      },
      32,
      true,
    );
    emit(
      {
        material: this.spark,
        shape: new ConeEmitter({ radius: 4, angle: 1.15 }),
        startLife: interval(0.8, 2.4),
        startSpeed: interval(20, 52),
        startSize: interval(0.8, 1.7),
        startColor: new ConstantColor(color(0xffe087)),
        behaviors: [
          new ApplyForce(new Vector3(0, -1, 0), value(26)),
          gradient(
            [
              [0xffffff, 0],
              [0xff672b, 1],
            ],
            [
              [1, 0],
              [0.8, 0.4],
              [0, 1],
            ],
          ),
        ],
        renderOrder: 9,
      },
      48,
      true,
    );
  }

  update(
    events: WorldEvents | undefined,
    tiles: Map<number, T.Mesh>,
    tick: number,
    city: string,
  ) {
    const event = events?.events.find(
      (e) =>
        e.kind === "industrial_explosion" &&
        e.phase === "active" &&
        tick >= e.starts &&
        tick - e.starts < 65,
    );
    const mesh = event && tiles.get(event.sites[0]);
    this.ring.visible = this.dustRing.visible = this.flash.visible = false;
    if (!event || !mesh || this.reducedMotion.matches) {
      if (this.key) this.clear();
      return { fireball: 0, smoke: 0, sparks: 0, shockwave: false };
    }
    const age = 0.12 + (tick - event.starts) / 10;
    const key = `${city}:${event.id}`;
    const origin = roofPosition(mesh);
    origin.y += 2;
    if (key !== this.key || age < this.age) {
      this.clear();
      this.key = key;
      this.start(origin);
    }
    // Fast-forward newly visible systems to the event's current age in bounded
    // steps. Quarks itself caps simulation steps at a tenth of a second.
    let remaining = Math.min(6.6, age - this.age);
    while (remaining > 0.0001) {
      const step = Math.min(0.1, remaining);
      this.batch.update(step);
      remaining -= step;
    }
    this.age = age;
    if (age < 1.4) {
      const phase = age / 1.4;
      const radius = 15 + 72 * (1 - (1 - phase) ** 2);
      this.ring.position.copy(origin);
      this.ring.scale.setScalar(radius);
      this.ring.material.opacity = 0.85 * (1 - phase);
      this.ring.visible = true;
      this.dustRing.position.set(
        origin.x,
        mesh.position.y + mesh.geometry.boundingBox!.min.y + 0.8,
        origin.z,
      );
      this.dustRing.scale.setScalar(radius * 0.86);
      this.dustRing.material.opacity = 0.36 * (1 - phase);
      this.dustRing.visible = true;
    }
    if (age < 0.45) {
      this.flash.position.copy(origin).add(new T.Vector3(0, 5, 0));
      this.flash.intensity = 780 * (1 - age / 0.45);
      this.flash.visible = true;
    }
    return {
      fireball: this.systems[0].particleNum + this.systems[1].particleNum,
      smoke: this.systems[2].particleNum,
      sparks: this.systems[3].particleNum,
      shockwave: this.ring.visible,
    };
  }
}

/** Damage fragments follow gravity and a damped ground bounce. They are purely
 * visual and never change a parcel, occupant, road, or condition value. */
export class DebrisEffects {
  private readonly chunks = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    new T.MeshLambertMaterial({ color: 0xffffff, flatShading: true }),
    128,
  );
  private readonly dummy = new T.Object3D();
  private readonly color = new T.Color();
  private readonly reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  );
  constructor(scene: T.Object3D) {
    this.chunks.count = 0;
    this.chunks.frustumCulled = false;
    this.chunks.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(this.chunks);
  }
  update(
    events: WorldEvents | undefined,
    tiles: Map<number, T.Mesh>,
    tick: number,
  ) {
    let count = 0;
    if (!this.reducedMotion.matches) {
      for (const event of events?.events ?? []) {
        if (
          (event.kind !== "earthquake" && event.kind !== "landslide") ||
          event.phase !== "active" ||
          event.condition_loss === 0
        )
          continue;
        if (tick < event.starts) continue;
        const age = Math.max(0, (tick - event.starts) / 10);
        const lifetime = 15;
        if (age > lifetime) continue;
        for (const site of event.sites) {
          const mesh = tiles.get(site);
          if (!mesh || count >= 128) continue;
          if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
          const box = mesh.geometry.boundingBox!;
          const x = mesh.position.x + (box.min.x + box.max.x) / 2;
          const z = mesh.position.z + (box.min.z + box.max.z) / 2;
          const height = Math.max(3, box.max.y - box.min.y);
          const pieces = 8;
          for (let i = 0; i < pieces && count < 128; i++) {
            const angle = (site * 0.618 + i * 2.399) % (Math.PI * 2);
            const velocity = 2.5 + (i % 4) * 2;
            const upward = 4 + (i % 3);
            const base = Math.min(height, 18 + i * 1.5);
            const gravity = 18;
            const contact =
              (upward + Math.sqrt(upward * upward + 2 * gravity * base)) /
              gravity;
            const flight = Math.min(age, contact);
            const bounce = Math.max(0, age - contact);
            const rise =
              bounce < 0.45 ? Math.max(0, 3 * bounce - 7 * bounce * bounce) : 0;
            const y =
              Math.max(
                0.8,
                base + upward * flight - (gravity * flight * flight) / 2,
              ) + rise;
            const spread = velocity * (flight + Math.min(0.45, bounce) * 0.3);
            this.dummy.position.set(
              x + Math.cos(angle) * (4 + spread),
              mesh.position.y + box.min.y + y,
              z + Math.sin(angle) * (4 + spread),
            );
            this.dummy.rotation.set(
              i + flight * 2,
              angle + flight,
              i * 0.3 + flight * 3,
            );
            this.dummy.scale.setScalar(
              (1.2 + (i % 3)) *
                Math.max(0.2, Math.min(1, (lifetime - age) / 3)),
            );
            this.dummy.updateMatrix();
            this.chunks.setMatrixAt(count, this.dummy.matrix);
            this.chunks.setColorAt(
              count++,
              this.color.setHex(i % 2 ? 0x9d8f85 : 0x655b54),
            );
          }
        }
      }
    }
    this.chunks.count = count;
    this.chunks.instanceMatrix.needsUpdate = count > 0;
    if (this.chunks.instanceColor)
      this.chunks.instanceColor.needsUpdate = count > 0;
    return { count };
  }
}
