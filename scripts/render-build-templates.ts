import * as T from "three";
import { plot } from "../city";
import { environment } from "../src/lighting";

// Render the same procedural models used by the city, with a consistent
// isometric camera and neutral daylight for the construction catalog.
export function renderBuildTemplates(specs: [string, number, number][]) {
  const renderer = new T.WebGLRenderer({
    alpha: true,
    preserveDrawingBuffer: true,
    antialias: false,
  });
  renderer.setSize(160, 120);
  renderer.setClearColor(0x201f29, 0);
  const scene = new T.Scene();
  const { material, sun, sky } = environment(scene, 12);
  for (const object of scene.children.slice()) {
    if (object instanceof T.Mesh) {
      scene.remove(object);
      object.geometry.dispose();
      (object.material as T.Material).dispose();
    }
  }
  sun.position.set(-480, 640, 360);
  sun.color.set(0xfff2dc);
  sun.intensity = 3.2;
  sky.color.set(0xe3ddff);
  sky.intensity = 1.52;
  const camera = new T.OrthographicCamera(-41, 41, 30.75, -30.75, 1, 500);
  const images: Record<string, string> = {};
  for (const [name, kind, levels] of specs) {
    const data = plot(
      { kind, levels, variant: 0, locked: false },
      1842,
      0,
      0,
      1,
    );
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.BufferAttribute(data.positions, 3));
    geometry.setAttribute("normal", new T.BufferAttribute(data.normals, 3));
    geometry.setAttribute("color", new T.BufferAttribute(data.colors, 3));
    geometry.setIndex(new T.BufferAttribute(data.indices, 1));
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox!;
    const center = bounds.getCenter(new T.Vector3());
    const height = bounds.max.y - bounds.min.y;
    const scale = Math.max(1, height / 45);
    camera.left = -41 * scale;
    camera.right = 41 * scale;
    camera.top = 30.75 * scale;
    camera.bottom = -30.75 * scale;
    camera.position.set(center.x + 100, center.y + 81.7, center.z + 100);
    camera.lookAt(center);
    camera.updateProjectionMatrix();
    const model = new T.Mesh(geometry, material);
    scene.add(model);
    renderer.render(scene, camera);
    images[name] = renderer.domElement.toDataURL("image/webp", 0.92);
    scene.remove(model);
    geometry.dispose();
  }
  material.dispose();
  renderer.dispose();
  return images;
}
