import * as THREE from 'three';
import type { CutMeshResult, LayerId, MeshData } from '../types';
import { makeBrickCapTexture, makeOrthoTexture, makePlasterTexture, makeSoilTexture } from './textures';
import type { FragmentSpec } from '../types';

export interface LayerStyle {
  surface: THREE.Material;
  cap: THREE.Material;
}

/** 每个被剖切实体的渲染句柄。 */
export interface EntityHandle {
  meshId: string;
  layer: LayerId;
  source: MeshData;
  object: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  /** 未剖切时的基准几何,显隐与复位复用 */
  baseGeometry: THREE.BufferGeometry;
  /** 是否被当前剖切移除(切到保留象限之外)。与图层/分组可见性独立。 */
  cutAway: boolean;
  fragment?: FragmentSpec;
}

const CAP_TEX_REPEAT = 0.55; // 每米纹理重复次数,控制断口砖纹尺度

function toGeometry(mesh: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(mesh.vertices, 3));
  g.setIndex(new THREE.BufferAttribute(mesh.triangles, 1));
  g.computeVertexNormals();
  return g;
}

/**
 * 断口几何:surface / cap 两个 group 各用各的材质;
 * UV 按断口法向轴做世界坐标平面投影,砖缝在世界尺度上对齐,
 * 相邻实体的断口砖纹不会错位。
 */
function toCutGeometry(result: CutMeshResult): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(result.vertices, 3));
  const n = result.vertices.length / 3;
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = result.vertices[i * 3];
    const y = result.vertices[i * 3 + 1];
    const z = result.vertices[i * 3 + 2];
    // 纵剖断口(法向 X):投影到 ZY;横剖断口(法向 Z):投影到 XY
    if (result.capAxis === 'x') {
      uv[i * 2] = z * CAP_TEX_REPEAT;
      uv[i * 2 + 1] = y * CAP_TEX_REPEAT;
    } else {
      uv[i * 2] = x * CAP_TEX_REPEAT;
      uv[i * 2 + 1] = y * CAP_TEX_REPEAT;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const merged = new Uint32Array(result.surfaceTriangles.length + result.capTriangles.length);
  merged.set(result.surfaceTriangles, 0);
  merged.set(result.capTriangles, result.surfaceTriangles.length);
  g.setIndex(new THREE.BufferAttribute(merged, 1));
  g.clearGroups();
  g.addGroup(0, result.surfaceTriangles.length, 0);
  g.addGroup(result.surfaceTriangles.length, result.capTriangles.length, 1);
  g.computeVertexNormals();
  return g;
}

export class TombScene {
  readonly scene = new THREE.Scene();
  readonly layerRoots: Record<LayerId, THREE.Group>;
  private styles: Record<LayerId, LayerStyle>;
  private handles = new Map<string, EntityHandle>();
  private baseGeometries = new Map<string, THREE.BufferGeometry>();
  readonly cutLineHelpers: THREE.Group;

  constructor(fragments: FragmentSpec[]) {
    this.scene.background = new THREE.Color(0x1c1f24);
    this.scene.fog = new THREE.Fog(0x1c1f24, 22, 46);

    const hemi = new THREE.HemisphereLight(0xdfe8f2, 0x3a3128, 0.85);
    const key = new THREE.DirectionalLight(0xfff2dd, 1.5);
    key.position.set(6, 12, -4);
    const fill = new THREE.DirectionalLight(0x9db8d8, 0.5);
    fill.position.set(-7, 5, 8);
    this.scene.add(hemi, key, fill);

    const grid = new THREE.GridHelper(30, 30, 0x4a5560, 0x33393f);
    grid.position.y = -2.62;
    this.scene.add(grid);

    const soilTex = makeSoilTexture();
    const plasterTex = makePlasterTexture();
    const brickSurface = new THREE.MeshStandardMaterial({
      color: 0x9c6b46,
      roughness: 0.92,
      metalness: 0,
    });
    const brickCapX = new THREE.MeshStandardMaterial({
      map: makeBrickCapTexture('x'),
      roughness: 0.95,
      side: THREE.DoubleSide,
    });
    const brickCapZ = new THREE.MeshStandardMaterial({
      map: makeBrickCapTexture('z'),
      roughness: 0.95,
      side: THREE.DoubleSide,
    });
    const capFor = (layer: LayerId): THREE.Material => {
      if (layer === 'pit') {
        return new THREE.MeshStandardMaterial({ map: soilTex, roughness: 1, side: THREE.DoubleSide });
      }
      if (layer === 'plaster') {
        return new THREE.MeshStandardMaterial({ map: plasterTex, roughness: 0.9, side: THREE.DoubleSide });
      }
      if (layer === 'fragments') {
        return new THREE.MeshStandardMaterial({ color: 0xb59a72, roughness: 0.9, side: THREE.DoubleSide });
      }
      if (layer === 'goods') {
        return new THREE.MeshStandardMaterial({ color: 0x6d5638, roughness: 0.85, side: THREE.DoubleSide });
      }
      return brickCapX;
    };
    this.styles = {
      pit: {
        surface: new THREE.MeshStandardMaterial({ map: soilTex, color: 0xb09066, roughness: 1 }),
        cap: capFor('pit'),
      },
      brick: { surface: brickSurface, cap: brickCapX },
      plaster: {
        surface: new THREE.MeshStandardMaterial({ map: plasterTex, color: 0xf0ead9, roughness: 0.9 }),
        cap: capFor('plaster'),
      },
      fragments: {
        surface: new THREE.MeshStandardMaterial({ color: 0xcbb48f, roughness: 0.85 }),
        cap: capFor('fragments'),
      },
      goods: {
        surface: new THREE.MeshStandardMaterial({ color: 0x8a5f3c, roughness: 0.7, metalness: 0.08 }),
        cap: capFor('goods'),
      },
    };
    // 横剖断口单独纹理由实体按需切换,先缓存
    this.brickCapZ = brickCapZ;

    this.layerRoots = {
      pit: new THREE.Group(),
      brick: new THREE.Group(),
      plaster: new THREE.Group(),
      fragments: new THREE.Group(),
      goods: new THREE.Group(),
    };
    for (const [id, root] of Object.entries(this.layerRoots)) {
      root.name = id;
      this.scene.add(root);
    }

    // 残片正射影像材质(每块一张,挂到对应实体)
    this.fragmentMaterials = new Map();
    for (const f of fragments) {
      const tex = makeOrthoTexture(f);
      this.fragmentMaterials.set(f.id, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
    }

    this.cutLineHelpers = new THREE.Group();
    this.cutLineHelpers.name = 'cut-lines';
    this.scene.add(this.cutLineHelpers);
  }

  private brickCapZ: THREE.Material;
  private fragmentMaterials: Map<string, THREE.Material>;

  addEntity(layer: LayerId, meshId: string, mesh: MeshData, fragment?: FragmentSpec): EntityHandle {
    const geometry = toGeometry(mesh);
    this.baseGeometries.set(meshId, geometry);
    let surfaceMat = this.styles[layer].surface;
    if (layer === 'fragments' && fragment) {
      surfaceMat = this.fragmentMaterials.get(fragment.id) ?? surfaceMat;
    }
    const object = new THREE.Mesh(geometry, [surfaceMat, this.styles[layer].cap]);
    object.name = meshId;
    this.layerRoots[layer].add(object);
    const handle: EntityHandle = {
      meshId,
      layer,
      source: mesh,
      object,
      geometry,
      baseGeometry: geometry,
      cutAway: false,
      fragment,
    };
    this.handles.set(meshId, handle);
    return handle;
  }

  /** 应用一整轮剖切结果;只更新几何与 cutAway 标记,不直接改 object.visible(可见性由图层/分组统一裁决)。 */
  applyCuts(results: Map<string, CutMeshResult>, capAxisOverride?: 'x' | 'z'): void {
    for (const [meshId, handle] of this.handles) {
      const result = results.get(meshId);
      // 未出现在结果表中(不剖模式)→ 恢复基准、标记存活
      if (!result) {
        if (handle.geometry !== handle.baseGeometry) {
          handle.geometry.dispose();
          handle.geometry = handle.baseGeometry;
          handle.object.geometry = handle.geometry;
        }
        handle.cutAway = false;
        continue;
      }
      if (result.empty) {
        if (handle.geometry !== handle.baseGeometry) {
          handle.geometry.dispose();
          handle.geometry = handle.baseGeometry;
          handle.object.geometry = handle.geometry;
        }
        handle.cutAway = true;
        continue;
      }
      handle.cutAway = false;
      const next = toCutGeometry(result);
      if (handle.geometry !== handle.baseGeometry) handle.geometry.dispose();
      handle.geometry = next;
      handle.object.geometry = next;
      // 券砖层按剖切朝向换砖纹投影
      const mats = handle.object.material as THREE.Material[];
      if (handle.layer === 'brick') {
        const axis: 'x' | 'z' = capAxisOverride ?? (result.capAxis === 'z' ? 'z' : 'x');
        mats[1] = axis === 'z' ? this.brickCapZ : this.styles.brick.cap;
      }
    }
  }

  /**
   * 实体级可见性裁决:剖切存活 ∧ 分组过滤。
   * 图层总开关由 layerRoots[layer].visible 正交控制,两者共同决定最终显示。
   */
  refreshVisibility(isFilteredOut?: (meshId: string) => boolean): void {
    for (const handle of this.handles.values()) {
      const filtered = isFilteredOut?.(handle.meshId) ?? false;
      handle.object.visible = !handle.cutAway && !filtered;
    }
  }

  setLayerVisible(layer: LayerId, visible: boolean): void {
    this.layerRoots[layer].visible = visible;
  }

  /** 残片归位微调后,重建其基准几何(由外部重新生成网格后送入)。 */
  replaceSource(meshId: string, mesh: MeshData): void {
    const handle = this.handles.get(meshId);
    if (!handle) return;
    handle.source = mesh;
    const g = toGeometry(mesh);
    if (handle.geometry === handle.baseGeometry) {
      handle.geometry.dispose();
      handle.geometry = g;
      handle.object.geometry = g;
    }
    handle.baseGeometry.dispose();
    handle.baseGeometry = g;
  }

  getHandles(): IterableIterator<EntityHandle> {
    return this.handles.values();
  }

  getHandle(meshId: string): EntityHandle | undefined {
    return this.handles.get(meshId);
  }

  /** 剖切控制线:两条发光线框,纵剖红色沿 Z,横剖蓝色沿 X。 */
  updateCutLineHelpers(cut: {
    mode: string;
    longitudinalX: number;
    transverseZ: number;
    bounds: { min: [number, number, number]; max: [number, number, number] };
  }): void {
    this.cutLineHelpers.clear();
    const b = cut.bounds;
    const mkLine = (pts: THREE.Vector3[], color: number) => {
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 }),
      );
      this.cutLineHelpers.add(line);
    };
    if (cut.mode === 'longitudinal' || cut.mode === 'both') {
      const x = cut.longitudinalX;
      mkLine(
        [
          new THREE.Vector3(x, b.min[1], b.min[2]),
          new THREE.Vector3(x, b.max[1], b.min[2]),
          new THREE.Vector3(x, b.max[1], b.max[2]),
          new THREE.Vector3(x, b.min[1], b.max[2]),
          new THREE.Vector3(x, b.min[1], b.min[2]),
        ],
        0xff5a4a,
      );
    }
    if (cut.mode === 'transverse' || cut.mode === 'both') {
      const z = cut.transverseZ;
      mkLine(
        [
          new THREE.Vector3(b.min[0], b.min[1], z),
          new THREE.Vector3(b.max[0], b.min[1], z),
          new THREE.Vector3(b.max[0], b.max[1], z),
          new THREE.Vector3(b.min[0], b.max[1], z),
          new THREE.Vector3(b.min[0], b.min[1], z),
        ],
        0x4aa8ff,
      );
    }
  }

  dispose(): void {
    for (const h of this.handles.values()) {
      if (h.geometry !== h.baseGeometry) h.geometry.dispose();
      h.baseGeometry.dispose();
    }
    for (const root of Object.values(this.layerRoots)) {
      root.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => m.dispose());
        }
      });
    }
    this.fragmentMaterials.forEach((m) => {
      const mat = m as THREE.MeshStandardMaterial;
      mat.map?.dispose();
      mat.dispose();
    });
  }
}
