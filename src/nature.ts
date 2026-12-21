import * as T from "three";
import { desertNoise } from "./lighting";
import type { Terrain } from "./terrain";

type Point = [number, number];
export type Clearance = {
  plots: number[];
  grid: number[];
  paths: [[Point, Point, Point], number][];
};
export type Survey = { cells: number[]; river: Point[] };
export type Landscape = {
  seed: number;
  size: number;
  site: string;
  body?: string;
  survey?: Survey | null;
  clearance?: Clearance | null;
  regional: boolean;
  streamedSurvey?: boolean;
  center?: [number, number];
  heights?: number[][];
};
export type NatureTile = {
  key: string;
  revision: number;
  indices: Uint16Array;
  vertices: Float32Array;
  colors: Float32Array;
  boxes: Float32Array;
  baseCount: number;
  trees: number;
  rocks: number;
};

export function compactSurvey(terrain?: Terrain | null): Survey | null {
  if (!terrain) return null;
  const wet = new Set(terrain.flooded);
  return {
    river: terrain.waterway,
    cells: terrain.cells.map(
      (cell, i) =>
        cell.elevation |
        (+cell.water << 8) |
        (+cell.floodplain << 9) |
        (+wet.has(i) << 10),
    ),
  };
}

// Each layer owns its worker until the next revision or scene eviction.
export class NaturalLand extends T.Group {
  private worker?: Worker;
  private signature = "";
  private current?: Landscape;
  private focusX = 0;
  private focusZ = 0;
  private frame = 0;

  // A tile spans eight plots. Ignore zoom and sub-tile movement.
  private detailed = true;
  focus(x: number, z: number, zoom: number) {
    const detailed = zoom >= 0.95;
    if (this.detailed !== detailed) {
      this.detailed = detailed;
      for (const tile of this.tiles.values()) {
        const mesh = tile.userData.instances;
        if (mesh)
          mesh.count = detailed
            ? mesh.instanceMatrix.count
            : tile.userData.baseCount;
      }
    }
    this.focusX = x;
    this.focusZ = z;
    const input = this.current;
    if (!input?.center || this.frame) return;
    const [a, b] = input.center;
    if (Math.max(Math.abs(x - a * 400), Math.abs(z - b * 400)) < 260) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.current) this.setLand(this.current);
    });
  }
  private identity = "";
  private tiles = new Map<string, T.Group>();
  private readonly cube = new T.BoxGeometry();
  private readonly material = new T.MeshLambertMaterial();
  private readonly soil = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  constructor(private redraw: () => void) {
    super();
    this.soil.onBeforeCompile = (shader) => {
      shader.vertexShader =
        "varying vec2 land;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n land=position.xz;",
        );
      shader.fragmentShader =
        "varying vec2 land;\n" +
        desertNoise +
        shader.fragmentShader.replace(
          "#include <color_fragment>",
          `
        #include <color_fragment>
        vec2 cell=floor(land*1.6);
        float grain=hash(cell);
        float band=terrain(cell*.027)+.28*terrain(cell*.115);
        diffuseColor.rgb*=.78+floor(band*6.)*.058+(grain>.94?.16:grain<.06?-.17:0.);
        `,
        );
    };
  }
  get busy() {
    return !!this.worker;
  }

  setLand(input?: Landscape) {
    if (input && !input.regional && input.size > 16) {
      input = {
        ...input,
        center: [Math.round(this.focusX / 400), Math.round(this.focusZ / 400)],
      };
    }
    // TerrainOverlay replaces the grid on rebuild. Avoid serializing up to
    // 66k floats on every management refresh.
    const sameGrid = this.current?.heights === input?.heights;
    this.current = input;
    const key = input ? JSON.stringify({ ...input, heights: undefined }) : "";
    if (sameGrid && key === this.signature) return;
    this.signature = key;
    this.worker?.terminate();
    this.worker = undefined;
    if (!input) {
      this.release();
      return;
    }
    const identity = [
      input.seed,
      input.site,
      input.body,
      input.size,
      !!input.survey,
      input.regional,
    ].join("/");
    if (identity !== this.identity) this.release();
    this.identity = identity;
    const worker = new Worker(new URL("./nature.worker.ts", import.meta.url), {
      type: "module",
    });
    this.worker = worker;
    this.redraw();
    let uploaded = 0;
    worker.onmessage = ({ data }: MessageEvent<NatureTile | null>) => {
      if (worker !== this.worker) return;
      if (!data) {
        worker.terminate();
        this.worker = undefined;
        if (input.center) {
          for (const [key, tile] of this.tiles) {
            const [x, z] = key.split(",").map(Number);
            if (
              Math.max(
                Math.abs(x + 16 - input.size * 2 - input.center[0] * 32),
                Math.abs(z + 16 - input.size * 2 - input.center[1] * 32),
              ) > 96
            ) {
              this.removeTile(tile);
              this.tiles.delete(key);
            }
          }
        }
        this.redraw();
        return;
      }
      const resume = () => {
        if (worker === this.worker) worker.postMessage(null);
      };
      if (++uploaded % 3 === 0) requestAnimationFrame(resume);
      else resume();
      const old = this.tiles.get(data.key);
      if (old) this.removeTile(old);
      const tile = new T.Group();
      this.tiles.set(data.key, tile);
      this.add(tile);
      const { vertices, colors, boxes } = data;
      if (vertices.length) {
        const ground = new T.BufferGeometry();
        ground.setAttribute("position", new T.BufferAttribute(vertices, 3));
        ground.setAttribute("color", new T.BufferAttribute(colors, 3));
        ground.setIndex(new T.BufferAttribute(data.indices, 1));
        ground.computeVertexNormals();
        tile.add(new T.Mesh(ground, this.soil));
      }
      if (boxes.length) {
        const mesh = new T.InstancedMesh(
          this.cube,
          this.material,
          boxes.length / 7,
        );
        const matrix = new T.Matrix4(),
          color = new T.Color();
        for (let i = 0; i < boxes.length; i += 7) {
          matrix.makeScale(boxes[i + 3], boxes[i + 4], boxes[i + 5]);
          matrix.setPosition(boxes[i], boxes[i + 1], boxes[i + 2]);
          mesh.setMatrixAt(i / 7, matrix);
          mesh.setColorAt(i / 7, color.setHex(boxes[i + 6]));
        }
        // Compute the full bound before hiding fine details at distance.
        mesh.computeBoundingSphere();
        if (!this.detailed) mesh.count = data.baseCount;
        tile.add(mesh);
        tile.userData.instances = mesh;
      }
      tile.userData = {
        instances: tile.userData.instances,
        baseCount: data.baseCount,
        trees: data.trees,
        rocks: data.rocks,
        revision: data.revision,
      };
      this.redraw();
    };
    worker.onerror = () => {
      worker.terminate();
      if (worker === this.worker) {
        this.worker = undefined;
        this.signature = "";
      }
    };
    worker.postMessage({
      ...input,
      revisions: Object.fromEntries(
        Array.from(this.tiles, ([key, tile]) => [key, tile.userData.revision]),
      ),
    });
  }

  private removeTile(tile: T.Group) {
    for (const part of tile.children) {
      if (part instanceof T.InstancedMesh) part.dispose();
      else if (part instanceof T.Mesh) part.geometry.dispose();
    }
    this.remove(tile);
  }

  private release() {
    for (const tile of this.tiles.values()) this.removeTile(tile);
    this.tiles.clear();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.setLand();
    this.cube.dispose();
    this.soil.dispose();
    this.material.dispose();
  }
}
