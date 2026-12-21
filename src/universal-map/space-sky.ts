import * as T from "three";

// Slow, bounded offsets in noise coordinates. The broad gas and finer wisps
// follow different paths, with periods of roughly two to three minutes.
export function cloudDrift(offset: T.Vector4, seconds: number) {
  const t = Math.max(0, seconds);
  offset.set(
    0.054 * Math.sin(t * 0.039),
    0.044 * Math.sin(t * 0.032),
    -0.076 * Math.sin(t * 0.052),
    0.067 * Math.sin(t * 0.046),
  );
}

export const cloudNoise = `
      uniform vec4 drift;
      float hash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      float cloud(vec2 p) {
        float v = 0., a = .52;
        for (int i=0; i<5; i++) {
          v += a * noise(p);
          p = mat2(1.64,1.23,-1.23,1.64)*p + 7.;
          a *= .5;
        }
        return v;
      }
`;

// A single screen-space streak behind the map, independent of camera motion.
class ShootingStar {
  private wait = 12 + Math.random() * 18;
  private age = 0;
  private duration = 0;
  private start = new T.Vector2();
  private velocity = new T.Vector2();
  readonly mesh = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      uniforms: {
        head: { value: new T.Vector2() },
        direction: { value: new T.Vector2() },
        aspect: { value: 1 },
        opacity: { value: 0 },
      },
      vertexShader: `
        uniform vec2 head, direction;
        uniform float aspect;
        varying vec2 local;
        void main() {
          local = vec2(position.x * .16 - .13, position.y * .025);
          vec2 delta = mat2(direction, vec2(-direction.y, direction.x)) * local;
          gl_Position = vec4(head + delta / vec2(aspect,1.), 1., 1.);
        }
      `,
      fragmentShader: `
        uniform float opacity;
        varying vec2 local;
        void main() {
          float y = local.y / max(fwidth(local.y), .0016);
          float tail = smoothstep(-.29, 0., local.x) * (1.-smoothstep(0.,.004,local.x));
          float trail = tail * tail * (.65*exp2(-1.3*y*y) + .11*exp2(-.1*y*y));
          float r = length(local);
          float glow = exp2(-r*r*8500.)*.48 + exp2(-r*r*180000.);
          gl_FragColor = vec4(vec3(.48,.79,1.)*trail + vec3(.88,.96,1.)*glow, opacity);
        }
      `,
    }),
  );

  constructor() {
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }

  // Count only time spent viewing space. Never queue events while hidden.
  update(dt: number, enabled: boolean, aspect: number) {
    const wasVisible = this.mesh.visible;
    if (!enabled || this.wait > 0) {
      if (enabled) this.wait -= dt;
      if (wasVisible) this.wait = 24 + Math.random() * 36;
      this.mesh.visible = false;
      return wasVisible;
    }
    const uniforms = this.mesh.material.uniforms;
    if (!wasVisible) {
      this.age = 0;
      this.duration = 0.85 + Math.random() * 0.55;
      const sign = Math.random() < 0.5 ? -1 : 1;
      const angle = 0.2 + Math.random() * 0.5;
      uniforms.direction.value.set(sign * Math.cos(angle), -Math.sin(angle));
      this.velocity
        .copy(uniforms.direction.value)
        .multiplyScalar((0.72 + Math.random() * 0.44) * Math.min(1, aspect));
      this.velocity.x /= aspect;
      this.start
        .set(Math.random() - 0.5, Math.random() * 0.83 - 0.18)
        .addScaledVector(this.velocity, -0.5);
    }
    this.age += dt;
    const t = this.age / this.duration;
    this.mesh.visible = t < 1;
    if (!this.mesh.visible) this.wait = 24 + Math.random() * 36;
    uniforms.aspect.value = aspect;
    uniforms.head.value.copy(this.start).addScaledVector(this.velocity, t);
    uniforms.opacity.value =
      T.MathUtils.smoothstep(t, 0, 0.18) *
      (1 - T.MathUtils.smoothstep(t, 0.52, 1));
    return true;
  }
}

// Keep the sky in screen space. Parent and child cameras swap during descent,
// so a sky attached to either camera would jump at integer zoom levels.
export class SpaceSky {
  readonly meteor = new ShootingStar();
  private readonly sector = new T.Vector3();
  private readonly system = new T.Vector3();
  private readonly sectorTarget = new T.Vector3();
  private readonly systemTarget = new T.Vector3();
  private key = "";
  private readonly mesh = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms: {
        sector: { value: this.sector },
        system: { value: this.system },
        aspect: { value: 1 },
        zoom: { value: 3 },
        drift: { value: new T.Vector4(0, 0, 0, 0) },
      },
      vertexShader: `
      varying vec2 v;
      void main() {
        v = position.xy;
        gl_Position = vec4(v, 1., 1.);
      }
    `,
      fragmentShader: `
      varying vec2 v;
      uniform vec3 sector, system;
      uniform float aspect, zoom;
      ${cloudNoise}
      vec3 veil(vec2 p, vec3 hue, float seed) {
        float a = dot(hue, vec3(2.7, -1.8, 1.2)) + seed;
        vec2 q = mat2(cos(a),sin(a),-sin(a),cos(a))*p;
        q += vec2(seed, .48);
        float warp = cloud(q*1.4 + drift.xy);
        float lane = q.y + (warp-.5)*1.35;
        float dust = cloud(q*3.1 + warp*2.2 + drift.zw);
        float density = max(0., warp*.7 + dust*.92 - .46);
        float mist = exp(-1.65*lane*lane) * density*density;
        return mix(hue,hue.brg,.35*dust)*mist;
      }
      void main() {
        vec2 p = v*vec2(aspect,1.);
        float broad = smoothstep(3.,4.,zoom);
        float farMap = smoothstep(4.,5.,zoom);
        vec3 gas = vec3(0.);
        if (zoom < 4.) gas += veil(p, system, 12.)*(1.-broad)*.38;
        if (zoom > 3. && zoom < 5.) gas += veil(vec2(-p.x-.32,p.y), sector, 3.)*broad*(1.-farMap)*.67;
        vec3 base = mix(vec3(.026,.044,.091),vec3(3.,7.,17.)/255.,farMap);
        vec2 grid = p*58.;
        vec2 cell = floor(grid);
        vec2 center = vec2(hash(cell),hash(cell+19.))*.7+.15;
        vec2 d = fract(grid)-center;
        float stars = pow(hash(cell+37.),14.) * exp2(-260.*dot(d,d));
        vec3 sky = base + gas + vec3(.5,.68,.84)*stars*(1.-farMap);
        gl_FragColor = vec4(mix(vec3(16.,20.,32.)/255.,sky,smoothstep(2.,3.,zoom)),1.);
      }
    `,
    }),
  );

  constructor() {
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
  }

  update(sector: number, system: string, dt: number, initial: boolean) {
    const key = sector + "/" + system;
    if (key !== this.key) {
      this.key = key;
      let hash = sector + 1;
      for (const c of system)
        hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
      const color = new T.Color();
      const set = (v: T.Vector3, hue: number) => {
        color.setHSL(hue, 0.76, 0.57);
        v.set(color.r, color.g, color.b);
      };
      set(this.sectorTarget, 0.96 + sector * 0.618034);
      set(
        this.systemTarget,
        system === "sol" ? 0.58 : (hash >>> 0) / 4294967296,
      );
    }
    const moving =
      this.sector.distanceToSquared(this.sectorTarget) +
        this.system.distanceToSquared(this.systemTarget) >
      0.00001;
    const blend = initial || !moving ? 1 : 1 - Math.exp(-dt * 9);
    this.sector.lerp(this.sectorTarget, blend);
    this.system.lerp(this.systemTarget, blend);
    return moving && !initial;
  }

  animate(seconds: number) {
    cloudDrift(this.mesh.material.uniforms.drift.value, seconds);
  }

  render(
    renderer: T.WebGLRenderer,
    scene: T.Scene,
    camera: T.PerspectiveCamera,
    zoom: number,
  ) {
    const localSky = zoom > 2 && zoom < 5;
    const streak = this.meteor.mesh;
    if (localSky) {
      this.mesh.material.uniforms.zoom.value = zoom;
      this.mesh.material.uniforms.aspect.value = camera.aspect;
      scene.add(this.mesh);
    }
    if (streak.visible) scene.add(streak);
    try {
      renderer.render(scene, camera);
    } finally {
      if (localSky) scene.remove(this.mesh);
      if (streak.visible) scene.remove(streak);
    }
  }

  dispose() {
    this.meteor.mesh.geometry.dispose();
    this.meteor.mesh.material.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.key = "";
  }
}
