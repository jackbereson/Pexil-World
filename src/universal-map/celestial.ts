import * as T from "three";
import { stellar } from "./stellar";
import { outerBelt, type Celestial } from "./catalog";

const tau = Math.PI * 2;
function stone(seed: number, detail: number) {
  const g = new T.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const r =
      0.84 +
      0.14 * Math.sin(4 * x + seed) * Math.cos(y * 6) +
      0.08 * Math.sin(z * 9 + x * 6) +
      0.04 * Math.cos(y * 15 - z * 8);
    p.setXYZ(i, r * x, r * y * 0.79, r * z * 0.86);
  }
  g.computeVertexNormals();
  return g;
}

// Local, quantized strata remain fixed on each rock as the camera turns.
function surface(color: T.Color, style: number) {
  return new T.ShaderMaterial({
    uniforms: {
      tint: { value: color },
      style: { value: style },
      opacity: { value: 1 },
    },
    vertexShader: `
 varying vec3 p,n;
 varying float rockSeed;
 void main(){
 p=position;
 vec4 local=vec4(position,1.);
 rockSeed=0.;
 #ifdef USE_INSTANCING
   rockSeed=fract(float(gl_InstanceID)*.618034);
   local=instanceMatrix*local;
   n=normalMatrix*mat3(instanceMatrix)*normal;
 #else
   n=normalMatrix*normal;
 #endif
 gl_Position=projectionMatrix*modelViewMatrix*local;
 }`,
    fragmentShader: `
 varying vec3 p,n;
 varying float rockSeed;
 uniform vec3 tint;
 uniform float opacity;
 uniform int style;
 float hash(vec3 x){
 x=fract(x*.1031); x+=dot(x,x.yzx+33.33);return fract((x.x+x.y)*x.z);
 }
 float noise(vec3 x){
 vec3 a=floor(x),u=smoothstep(vec3(0.),vec3(1.),fract(x));
 vec3 X=vec3(1,0,0),Y=X.zxy,Z=X.yzx;
 return mix(mix(mix(hash(a),hash(a+X),u.x),mix(hash(a+Y),hash(a+Y+X),u.x),u.y),
 mix(mix(hash(a+Z),hash(a+X+Z),u.x),mix(hash(a+Y+Z),hash(a+1.),u.x),u.y),u.z);
 }
 void main(){
 vec3 q=floor(p*126.)/126.+rockSeed*37.;
 float m=noise(q*5.+1.6),d=noise(q*23.),grain=hash(q*126.);
 float h=floor((.61*m+.29*d+.10*grain)*10.)*.1;
 float L=.13+floor(8.*max(0.,dot(normalize(n),normalize(vec3(-.7,.7,.52)))))*.135;
 vec3 c=tint*(.24+1.41*h);
 vec3 glow=vec3(0.);
 float edge=abs(m+.14*d-.56);
 if(style<=2 || style>=11){
   // Rock-local cells keep pits and mineral seams locked to each tumbling fragment.
   vec3 cell=q*3.6;
   vec3 pit=fract(cell)-.5;
   float radius=.17+.18*hash(floor(cell));
   float rim=length(pit)-radius;
   float relief=1.-.62*step(rim,0.)+.44*step(0.,rim)*step(rim,.051);
   float seam=1.-smoothstep(.009,.047,abs(noise(q*3.7)+.16*d-.54));
   float strata=floor((noise(q*vec3(4.,15.,4.)+m*1.8)+.25*d)*5.)*.2;
   vec3 shale=mix(vec3(.048,.044,.064),tint,clamp(.62*h+.53*strata,0.,1.));
   if(style==0){
     c=shale*relief+vec3(.24,.17,.11)*seam;
   }else if(style==1){
     c=mix(shale*.64,tint*1.38,step(.57,h))*relief+vec3(.86,.56,.18)*seam;
   }else if(style==2){
     c=mix(vec3(.012,.096,.21),tint,h)*(.46+.87*strata);
     c+=vec3(.63,.9,1.)*seam+vec3(.13,.22,.24)*step(.73,d);
   }else if(style==11){
     c=shale*relief*(.53+.72*strata);
   }else{
     c=vec3(.14,.066,.048)*relief*(.4+h);
     glow=tint*seam*(.55+.85*d)+vec3(.9,.45,.08)*step(.74,h);
   }
   c*=.74+.54*grain;
   #ifdef USE_INSTANCING
     c*=.64+.81*rockSeed;
   #endif
 }else if(style==3||style==5||style==8){
   c=mix(vec3(.012,.16,.38),vec3(.01,.63,.79),h);
   if(h>.39)c=vec3(.88,.75,.37);
   if(h>.49)c=mix(vec3(.04,.28,.061),vec3(.57,.83,.12),d);
   if(style==5){
    float radius=length(p.xz);
    if(abs(fract(radius*5.)-.5)<.044||min(abs(p.x),abs(p.z))<.013){
     c=vec3(.17,.24,.31); glow=vec3(.32,.94,.8)*step(.52,grain);
    }
   }
 }else if(style==4||style==6){
   c=vec3(.32,.16,.119)*h;
   glow=vec3(1.,.18,.018)*(1.-smoothstep(.0,.026,edge));
 }else if(style==7){
   c=mix(vec3(.016,.17,.42),vec3(.9,1.,1.),h);
   c*=.36+.64*step(.018,edge);
 }else if(style==9){
   float r=length(p.xy)+.024*d;
   c=mix(vec3(.16,.086,.08),tint*.48,step(.42,r));
   glow=tint*(.22+step(r,.35)+.41*step(.82,sin(r*49.+m)));
 }else if(style==10){
   c=vec3(.12,.077,.1)*(.5+h+step(.72,sin(q.y*52.+m)));
 }
 gl_FragColor=vec4(c*L+glow,opacity);
 #include <colorspace_fragment>
 }`,
  });
}

export class CelestialModel {
  readonly root = new T.Group();
  readonly clock = { value: 0 };
  readonly phase = { value: 0 };
  private beltSun?: T.Group;
  private horizon?: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
  private spin = new T.Group();
  private pivot = new T.Group();
  private speed = 0.21;

  private streaks: T.Mesh[] = [];
  private seed = 1;
  private random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  constructor(
    readonly item?: Celestial,
    small = false,
  ) {
    this.root.add(this.pivot);
    this.pivot.add(this.spin);
    if (!item) {
      this.spin.add(stellar(-1, new T.Color(0xffbf46), this.phase, this.clock));
      return;
    }
    const { family, variant: v } = item;
    const color = new T.Color(item.color);
    for (const ch of item.id)
      this.seed = (Math.imul(this.seed, 31) + ch.charCodeAt(0)) >>> 0;
    const mesh = (g: T.BufferGeometry, m: T.Material, parent = this.spin) => {
      const node = new T.Mesh(g, m);
      parent.add(node);
      return node;
    };
    const solid = (c: T.Color | number) =>
      new T.MeshBasicMaterial({ color: c });
    const debris = (
      count: number,
      inner: number,
      width: number,
      tilt: number,
      clusters = false,
    ) => {
      const group = new T.InstancedMesh(
        stone(v, family === "Belts" ? 1 : 0),
        family === "Belts" || family === "Asteroids"
          ? surface(color, v)
          : new T.MeshLambertMaterial({ flatShading: true }),
        count,
      );
      const dummy = new T.Object3D();
      let used = 0;
      for (let i = 0; i < count; i++) {
        const a = this.random() * tau;
        if (clusters ? Math.cos(4 * a + 0.3) < -0.32 : Math.sin(6 * a) < -0.97)
          continue;
        const r = inner + width * this.random();
        dummy.position.set(
          r * Math.cos(a),
          0.085 * (this.random() - 0.5),
          r * Math.sin(a),
        );
        dummy.rotation.set(a, this.random() * tau, a * 0.5);
        const size = this.random() ** 4;
        dummy.scale.setScalar(
          family === "Belts" && (small || v === 0)
            ? 0.003 + 0.019 * size
            : 0.006 + 0.046 * size,
        );
        dummy.updateMatrix();
        group.setMatrixAt(used, dummy.matrix);
        if (group.material instanceof T.MeshLambertMaterial)
          group.setColorAt(
            used,
            color.clone().multiplyScalar(0.4 + this.random() * 1.7),
          );
        used++;
      }
      group.count = used;
      group.rotation.x = tilt;
      this.spin.add(group);
    };
    if (family === "Belts") {
      this.pivot.rotation.x = small ? 0 : 0.46;
      this.speed = 0.145;
      debris(
        small && v !== 0 ? 800 : 1320,
        v === 0 ? outerBelt.inner / outerBelt.scale : v === 1 ? 0.52 : 0.65,
        v === 0
          ? (outerBelt.outer - outerBelt.inner) / outerBelt.scale
          : v === 1
            ? 0.12
            : 0.26,
        0,
        v === 2,
      );
      if (v === 1) debris(small ? 220 : 700, 0.78, 0.14, 0.36);
      if (!small) {
        const star = new CelestialModel();
        star.root.scale.setScalar(0.32);
        this.beltSun = star.root;
        this.spin.add(star.root);
      }
    } else if (family === "Asteroids") {
      mesh(stone(v, small ? 1 : 7), surface(color, v)).rotation.z = 0.45;
      this.pivot.rotation.x = 0.32;
      this.speed = 0.49;
      debris(small ? 9 : 54, 0.83, 0.16, 0.48, true);
    } else if (family === "Discs") {
      this.pivot.rotation.x = 0.46;
      mesh(new T.CylinderGeometry(0.85, 0.81, 0.16, 64), surface(color, 10));
      const top = mesh(
        new T.CircleGeometry(0.85, 64).rotateX(-Math.PI / 2),
        surface(color, 3 + v),
      );
      top.position.y = 0.082;
      for (let i = 0; i < 5; i++) {
        const ledge = mesh(
          new T.CylinderGeometry(0.81 - i * 0.11, 0.7 - i * 0.11, 0.075, 48),
          surface(color, 10),
        );
        ledge.position.y = -0.11 - i * 0.073;
      }
      for (let i = 0; i < 3; i++) {
        const rim = mesh(
          new T.TorusGeometry(0.855 - i * 0.025, 0.009, 5, 72),
          solid(color),
        );
        rim.rotation.x = Math.PI / 2;
        rim.position.y = 0.07 - i * 0.067;
      }
      const outcrops = new T.InstancedMesh(
        v === 2
          ? new T.BoxGeometry(0.04, 1, 0.04)
          : new T.CylinderGeometry(
              v === 1 ? 0.078 : 0.029,
              v === 1 ? 0.087 : 0.052,
              1,
              6,
            ),
        solid(0xffffff),
        small ? 22 : 170,
      );
      const transform = new T.Matrix4();
      const rockColor = new T.Color();
      this.spin.add(outcrops);
      for (let i = 0; i < outcrops.count; i++) {
        const a = this.random() * tau,
          r = Math.sqrt(this.random()) * 0.78;
        const h =
          v === 0
            ? 0.024 + 0.12 * this.random() * (1 - r)
            : 0.04 + 0.24 * this.random() * (1 - r);
        const shade =
          v === 1
            ? i % 4
              ? 0x573b42
              : 0xfb8235
            : v === 0
              ? i % 3
                ? 0x609544
                : 0xaadd60
              : i % 3
                ? 0xd2eee8
                : 0x327a78;
        outcrops.setColorAt(i, rockColor.setHex(shade));
        transform
          .makeScale(1, h, 1)
          .setPosition(r * Math.cos(a), 0.08 + h * 0.5, r * Math.sin(a));
        outcrops.setMatrixAt(i, transform);
      }
      if (v === 0)
        for (let i = 0; i < 36; i++) {
          const a = (Math.floor(i / 6) * tau) / 6 + i * 0.015;
          const flow = mesh(
            new T.BoxGeometry(0.018, 0.32, 0.018),
            solid(i % 3 ? 0x39cffe : 0xb3ffff),
          );
          flow.position.set(0.86 * Math.cos(a), -0.065, 0.86 * Math.sin(a));
          this.streaks.push(flow);
        }
    } else if (family === "Split worlds") {
      this.pivot.rotation.z = -0.32;
      this.pivot.rotation.y = 0.3;
      this.speed = 0.13;
      for (const sign of [-1, 1]) {
        const half = new T.Group();
        this.spin.add(half);
        half.position.x = sign * 0.167;
        half.rotation.y = sign * 0.105;
        const crust = new T.SphereGeometry(0.69, 48, 32, -Math.PI / 2, Math.PI);
        crust.rotateY(sign > 0 ? Math.PI : 0);
        mesh(crust, surface(color, v + 6), half);
        const cap = new T.CircleGeometry(0.69, 64);
        const face = mesh(cap, surface(color, 9), half);
        face.rotation.y = (-sign * Math.PI) / 2;
      }
      debris(small ? 24 : 142, 0.32, 0.47, 0, true);
      this.spin.children[2].rotation.z = Math.PI / 2;
    } else if (family === "Meteors") {
      this.pivot.rotation.z = 0.43;
      this.speed = 0;
      if (v === 2 && !small) {
        const material = surface(color, 3);
        material.transparent = true;
        material.depthWrite = false;
        const horizon = new T.Mesh(
          new T.SphereGeometry(1.65, 64, 40),
          material,
        );
        this.horizon = horizon;
        this.root.add(horizon);
        horizon.position.set(0, -2.04, -0.65);
      }
      const meteor = surface(color, [11, 2, 12][v]);
      const head = mesh(stone(v, small ? 1 : 5), meteor);
      head.scale.setScalar(v === 0 ? 0.24 : 0.14);
      this.spin.position.x = -0.44;
      const trail = new T.InstancedMesh(
        new T.IcosahedronGeometry(1, 0),
        solid(0xffffff),
        small ? 65 : 420,
      );
      const piece = new T.Object3D();
      for (let i = 0; i < trail.count; i++) {
        const x = this.random(),
          w = 0.02 + (v === 1 ? 0.28 : 0.15) * x;
        piece.position.set(
          x * 1.2,
          (this.random() - 0.5) * w,
          (this.random() - 0.5) * w,
        );
        piece.scale
          .set(v === 1 ? 0.035 : 0.095, 0.011, 0.011)
          .multiplyScalar(1.1 - x * 0.81);
        piece.updateMatrix();
        trail.setMatrixAt(i, piece.matrix);
        trail.setColorAt(i, color.clone().multiplyScalar((1 - x) * 1.4));
      }
      this.spin.add(trail);
      for (let i = 0; i < 14; i++) {
        const chip = mesh(stone(i, 0), meteor);
        chip.scale.setScalar(0.009 + this.random() * 0.025);
        chip.position.set(this.random(), (this.random() - 0.5) * 0.36, 0.04);
        this.streaks.push(chip);
      }
    } else {
      const kind =
        v + (family === "Supernovae" ? 0 : family === "Neutron stars" ? 3 : 6);
      this.spin.add(stellar(kind, color, this.phase, this.clock));
    }
  }
  update(seconds: number, preview: boolean, reduced: boolean, zoom: number) {
    // The local horizon is scenery, not a second planet at the meteor's orbit.
    // Use continuous camera zoom so reversing the gesture restores the same view.
    if (this.horizon) {
      const opacity = 1 - T.MathUtils.smoothstep(zoom, 2, 2.18);
      this.horizon.visible = opacity > 0;
      this.horizon.material.uniforms.opacity.value = opacity;
    }
    if (this.beltSun) {
      // Unfold the inclined preview onto the actual orbital plane before handoff.
      const close = 1 - T.MathUtils.smoothstep(zoom, 2, 2.45);
      this.pivot.rotation.x = 0.46 * close;
      this.beltSun.visible = close > 0;
      this.beltSun.scale.setScalar(0.32 * close);
    }
    const t = reduced ? 0 : seconds;
    this.clock.value = t;
    if (this.item?.duration) {
      this.phase.value = preview
        ? Math.min(1, t / 5)
        : T.MathUtils.clamp(
            (seconds * 10 - this.item.start) / this.item.duration,
            0,
            1,
          );
    }
    this.spin.rotation.y = t * this.speed;
    if (this.item?.family === "Split worlds")
      this.spin.rotation.y = 0.52 * Math.sin(t * 0.63) - 0.24;
    if (this.item?.family === "Meteors") {
      this.spin.position.x = -0.28 - 0.4 * Math.sin(t * 1.25);
      this.spin.children[0].rotation.y = t * 1.1;
      this.streaks.forEach((m, i) => {
        m.position.x = (t * 0.65 + i * 0.183) % 1.08;
        m.rotation.x = t + i;
      });
    } else
      this.streaks.forEach((m, i) => {
        m.scale.y = 1 + 0.28 * Math.sin(t * 6 + i);
        m.position.y = 0.08 - 0.16 * m.scale.y;
      });
  }
}
