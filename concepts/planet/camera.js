import * as THREE from 'three';

const MIN_ALTITUDE = 0.30;
const MAX_ALTITUDE = 75;
const UP = new THREE.Vector3(0, 1, 0);

export const zoomLevels = [
  { name: 'Planet', altitude: 29, threshold: 15, map: 'L3' },
  { name: 'Continent', altitude: 8, threshold: 4, map: 'L3' },
  { name: 'Region', altitude: 2.8, threshold: 1.1, map: 'L2' },
  { name: 'City', altitude: 0.95, threshold: 0.52, map: 'L1' },
  { name: 'Street', altitude: MIN_ALTITUDE, threshold: 0, map: 'L1' },
];

export function tangentBasis(normal) {
  const axis = Math.abs(normal.y) > 0.998 ? new THREE.Vector3(0, 0, 1) : UP;
  const east = new THREE.Vector3().crossVectors(axis, normal).normalize();
  const north = new THREE.Vector3().crossVectors(normal, east).normalize();
  return { east, north };
}

export class PlanetCamera {
  constructor(camera, canvas, radius, getElevation) {
    this.camera = camera;
    this.canvas = canvas;
    this.radius = radius;
    this.getElevation = getElevation;
    this.focus = new THREE.Vector3(0, 0, 1);
    this.targetFocus = this.focus.clone();
    this.logAltitude = Math.log(zoomLevels[0].altitude);
    this.targetLog = this.logAltitude;
    this.ground = radius;
    this.previousTime = 0;
    this.pointers = new Map();
    this.raycaster = new THREE.Raycaster();
    this.autoRotate = false;
    this.attachInput();
  }

  get altitude() { return Math.exp(this.logAltitude); }
  get level() { return zoomLevels.find((level) => this.altitude >= level.threshold) ?? zoomLevels.at(-1); }
  get sliderValue() { return 100 * (Math.log(MAX_ALTITUDE) - this.logAltitude) / Math.log(MAX_ALTITUDE / MIN_ALTITUDE); }
  get moving() { return this.autoRotate || this.pointers.size > 0 || Math.abs(this.targetLog - this.logAltitude) > 0.00025 || this.focus.angleTo(this.targetFocus) > 0.00006; }

  zoomTo(altitude) { this.targetLog = Math.log(THREE.MathUtils.clamp(altitude, MIN_ALTITUDE, MAX_ALTITUDE)); }
  zoomBy(factor) { this.zoomTo(Math.exp(this.targetLog) * factor); }
  fromSlider(value) { this.zoomTo(MAX_ALTITUDE * Math.pow(MIN_ALTITUDE / MAX_ALTITUDE, value / 100)); }

  flyTo(normal, altitude) {
    this.targetFocus.copy(normal);
    this.zoomTo(altitude);
    this.autoRotate = false;
  }

  reset(normal, immediate = false) {
    this.flyTo(normal, zoomLevels[0].altitude);
    if (immediate) {
      this.focus.copy(this.targetFocus);
      this.logAltitude = this.targetLog;
      this.ground = this.radius + this.getElevation(this.focus);
      this.updatePose(1);
    }
  }

  pointAt(x, y) {
    const rect = this.canvas.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2((x - rect.left) / rect.width * 2 - 1, -(y - rect.top) / rect.height * 2 + 1), this.camera);
    const point = this.raycaster.ray.intersectSphere(new THREE.Sphere(new THREE.Vector3(), this.radius + 0.045), new THREE.Vector3());
    return point?.normalize();
  }

  attachInput() {
    this.canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 17 : event.deltaMode === 2 ? this.canvas.clientHeight : 1);
      if (delta < 0) {
        const pointer = this.pointAt(event.clientX, event.clientY);
        if (pointer) this.targetFocus.lerp(pointer, Math.min(0.42, Math.abs(delta) * 0.0018)).normalize();
      }
      this.zoomBy(Math.exp(THREE.MathUtils.clamp(delta, -500, 500) * 0.0026));
    }, { passive: false });
    this.canvas.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      this.canvas.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    });
    this.canvas.addEventListener('pointermove', (event) => {
      const previous = this.pointers.get(event.pointerId);
      if (!previous) return;
      const current = { x: event.clientX, y: event.clientY };
      if (this.pointers.size === 2) {
        const other = [...this.pointers].find(([id]) => id !== event.pointerId)?.[1];
        if (other) {
          const before = Math.hypot(previous.x - other.x, previous.y - other.y);
          const after = Math.hypot(current.x - other.x, current.y - other.y);
          if (before > 4 && after > 4) this.zoomBy(before / after);
        }
      } else {
        const { east, north } = tangentBasis(this.targetFocus);
        const sensitivity = Math.min(0.006, Math.max(0.000025, this.altitude / this.radius / this.canvas.clientHeight * 1.5));
        this.targetFocus.addScaledVector(east, (previous.x - current.x) * sensitivity).addScaledVector(north, (current.y - previous.y) * sensitivity).normalize();
      }
      this.pointers.set(event.pointerId, current);
    });
    const release = (event) => this.pointers.delete(event.pointerId);
    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('pointercancel', release);
    this.canvas.addEventListener('lostpointercapture', release);
  }

  update(now) {
    const delta = this.previousTime ? Math.min(0.065, Math.max(0, (now - this.previousTime) / 1000)) : 1 / 60;
    this.previousTime = now;
    if (this.autoRotate && !this.pointers.size && this.altitude > 4) this.targetFocus.applyAxisAngle(UP, delta * 0.08);
    const altitudeBlend = 1 - Math.exp(-delta * 8.5);
    const focusBlend = 1 - Math.exp(-delta * (this.pointers.size ? 17 : 7));
    this.logAltitude += THREE.MathUtils.clamp((this.targetLog - this.logAltitude) * altitudeBlend, -delta * 3.1, delta * 3.1);
    if (Math.abs(this.targetLog - this.logAltitude) < 0.0002) this.logAltitude = this.targetLog;
    const rotation = new THREE.Quaternion().setFromUnitVectors(this.focus, this.targetFocus);
    this.focus.applyQuaternion(new THREE.Quaternion().slerp(rotation, focusBlend)).normalize();
    this.ground += (this.radius + this.getElevation(this.focus) - this.ground) * altitudeBlend;
    this.updatePose(altitudeBlend);
  }

  updatePose(blend) {
    const alt = this.altitude;
    const { north } = tangentBasis(this.focus);
    const tilt = (1 - THREE.MathUtils.smoothstep(alt, 0.65, 5.8)) * 0.68;
    const surface = this.focus.clone().multiplyScalar(this.ground);
    this.camera.position.copy(surface).addScaledVector(this.focus, alt).addScaledVector(north, -alt * Math.tan(tilt));
    this.camera.up.copy(north);
    this.camera.lookAt(surface);
    const targetFov = 40 - (1 - THREE.MathUtils.smoothstep(alt, 0.3, 1.2)) * 9;
    this.camera.fov += (targetFov - this.camera.fov) * blend;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }
}
