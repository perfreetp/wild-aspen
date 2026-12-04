// three.js 场景控制器：负责所有 3D 对象的构建、渲染循环、交互拾取/拖拽、相机视角。
// 状态来自 engine；几何数据来自 engine.sim（netModel）；分析标记来自 engine.analysis。
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { engine } from '../core/engine';
import { SURVEY_PHOTOS, VEGETATION, VEG_CLASS_STYLE, TERRAIN_CONTROL_POINTS, getProduct } from '../core/surveyData';
import { terrainHeight, supportAnchorY, vegetationBlockBounds, invertMap, coonsSample, sagDrop } from '../core/netModel';
import { renderPatternCanvas } from '../core/pattern';
import { createPhotoCamera } from '../core/photos';
import type { SurveyPhoto } from '../core/types';

interface HudRefs {
  compass: HTMLElement | null;
  viewBadge: HTMLElement | null;
  lightBadge: HTMLElement | null;
  manifoldDot: HTMLElement | null;
  selectionChip: HTMLElement | null;
}

interface FlyTween {
  t0: number;
  dur: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  fromFov: number;
  toFov: number;
  onDone?: () => void;
}

const KIND_COLOR: Record<string, number> = {
  'poke-ridge': 0xd83a2e,
  'compact-contact': 0xe08a1e,
  'edge-near': 0x2f6fb0,
  clear: 0x8a9384,
};

export class SceneController {
  private root: HTMLElement;
  private mount: HTMLElement;
  private labelLayer: HTMLElement;
  private hud: HudRefs;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private raf = 0;
  private ro: ResizeObserver;
  private unsub: () => void;
  private clock = new THREE.Clock();

  private terrainMesh!: THREE.Mesh;
  private sun!: THREE.DirectionalLight;
  private hemi!: THREE.HemisphereLight;
  private ambient!: THREE.AmbientLight;

  private vegGroup = new THREE.Group();
  private vegMeshes = new Map<string, THREE.Mesh>();
  private vegLabels = new Map<string, HTMLDivElement>();
  private supportGroup = new THREE.Group();
  private supportPickables: THREE.Object3D[] = [];
  private supportLabels = new Map<string, HTMLDivElement>();
  private netGroup = new THREE.Group();
  private ridgeGroup = new THREE.Group();
  private contactGroup = new THREE.Group();
  private heatGroup = new THREE.Group();
  private photoStationGroup = new THREE.Group();
  private selectionBox: THREE.Box3Helper;

  private texCache = new Map<string, THREE.CanvasTexture>();
  private pulseMarkers: THREE.Mesh[] = [];

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private drag: { id: string; moved: boolean; startX: number; startY: number } | null = null;
  private fly: FlyTween | null = null;
  private lastViewKey = '';
  private disposed = false;

  constructor(root: HTMLElement) {
    this.root = root;
    this.mount = root.querySelector('.three-mount') as HTMLElement;
    this.labelLayer = root.querySelector('.label-layer') as HTMLElement;
    this.hud = {
      compass: root.querySelector('[data-hud="compass"]'),
      viewBadge: root.querySelector('[data-hud="view-badge"]'),
      lightBadge: root.querySelector('[data-hud="light-badge"]'),
      manifoldDot: root.querySelector('[data-hud="manifold-dot"]'),
      selectionChip: root.querySelector('[data-hud="selection-chip"]'),
    };

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(this.mount.clientWidth || 800, this.mount.clientHeight || 600);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.mount.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.touchAction = 'none';

    this.camera = new THREE.PerspectiveCamera(
      50,
      (this.mount.clientWidth || 800) / (this.mount.clientHeight || 600),
      0.1,
      500,
    );
    this.camera.position.set(8.8, 7.4, 10.8);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 1.8, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 48;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.update();

    this.scene.background = new THREE.Color(0xb9d4ee);
    this.scene.fog = new THREE.Fog(0xb9d4ee, 55, 130);

    this.selectionBox = new THREE.Box3Helper(new THREE.Box3(), 0xffd24a);
    (this.selectionBox.material as THREE.LineBasicMaterial).depthTest = false;
    this.selectionBox.visible = false;
    this.scene.add(this.selectionBox);

    this.buildLights();
    this.buildTerrain();
    this.buildVegetation();
    this.buildPhotoStations();
    this.scene.add(this.vegGroup, this.supportGroup, this.netGroup, this.ridgeGroup, this.contactGroup, this.heatGroup, this.photoStationGroup);
    this.buildLabels();

    this.bindPointer();
    this.ro = new ResizeObserver(() => this.onResize());
    this.ro.observe(this.mount);

    this.unsub = engine.subscribe((reason) => this.onEngine(reason));
    this.syncView(true);
    this.updateLighting();
    this.rebuildSupports();
    this.rebuildNet();
    this.rebuildRidges();
    this.rebuildContactMarkers();
    this.updateHeat();
    this.animate();
  }

  // ------------------------------------------------------------ 场景构建

  private buildLights(): void {
    this.hemi = new THREE.HemisphereLight(0xdcebf7, 0x5d6640, 0.9);
    this.scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.22);
    this.scene.add(this.ambient);
    this.sun = new THREE.DirectionalLight(0xfff2d8, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 80;
    const b = 17;
    this.sun.shadow.camera.left = -b;
    this.sun.shadow.camera.right = b;
    this.sun.shadow.camera.top = b;
    this.sun.shadow.camera.bottom = -b;
    this.sun.shadow.bias = -0.0006;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
  }

  private buildTerrain(): void {
    const size = 30;
    const seg = 150;
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array((seg + 1) * (seg + 1) * 3);
    const colors = new Float32Array((seg + 1) * (seg + 1) * 3);
    const indices: number[] = [];
    const cLow = new THREE.Color('#71804c');
    const cMid = new THREE.Color('#8b945c');
    const cHigh = new THREE.Color('#9c9668');
    const cEarth = new THREE.Color('#8a7a55');
    let vi = 0;
    for (let j = 0; j <= seg; j++) {
      const n = -size / 2 + (size * j) / seg;
      for (let i = 0; i <= seg; i++) {
        const e = -size / 2 + (size * i) / seg;
        const h = terrainHeight(e, n);
        positions[vi * 3] = e;
        positions[vi * 3 + 1] = h;
        positions[vi * 3 + 2] = -n;
        const t = THREE.MathUtils.clamp((h + 0.9) / 1.8, 0, 1);
        const col = cLow.clone().lerp(cMid, Math.min(1, t * 1.4));
        if (t > 0.62) col.lerp(cHigh, (t - 0.62) / 0.38);
        const patch = 0.5 + 0.5 * Math.sin(e * 1.7 + Math.cos(n * 1.3) * 2);
        if (patch > 0.82) col.lerp(cEarth, (patch - 0.82) * 2.2);
        colors[vi * 3] = col.r;
        colors[vi * 3 + 1] = col.g;
        colors[vi * 3 + 2] = col.b;
        vi++;
      }
    }
    for (let j = 0; j < seg; j++) {
      for (let i = 0; i < seg; i++) {
        const a = j * (seg + 1) + i;
        const b = a + 1;
        const c = a + (seg + 1);
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
    this.terrainMesh = new THREE.Mesh(geo, mat);
    this.terrainMesh.receiveShadow = true;
    this.terrainMesh.userData.terrain = true;
    this.scene.add(this.terrainMesh);

    // 远处基底平面，遮住地形边缘外的虚空
    const base = new THREE.Mesh(
      new THREE.PlaneGeometry(220, 220),
      new THREE.MeshStandardMaterial({ color: 0x5d6642, roughness: 1 }),
    );
    base.rotation.x = -Math.PI / 2;
    base.position.y = -1.6;
    this.scene.add(base);

    // RTK 测量网格线（贴地形）
    const linePts: number[] = [];
    for (const g of [-12, -6, 0, 6, 12]) {
      for (let k = -14; k < 14; k += 1) {
        const h1 = terrainHeight(g, k) + 0.04;
        const h2 = terrainHeight(g, k + 1) + 0.04;
        linePts.push(g, h1, -k, g, h2, -(k + 1));
        const h3 = terrainHeight(k, g) + 0.04;
        const h4 = terrainHeight(k + 1, g) + 0.04;
        linePts.push(k, h3, -g, k + 1, h4, -g);
      }
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
    const lines = new THREE.LineSegments(
      lg,
      new THREE.LineBasicMaterial({ color: 0x33402a, transparent: true, opacity: 0.32 }),
    );
    lines.name = 'survey-grid';
    this.scene.add(lines);

    // 测量控制点标桩
    const stakeGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.34, 6);
    const stakeMat = new THREE.MeshStandardMaterial({ color: 0xe8e4d0, roughness: 0.8 });
    const gridIds = new Set(['TC01', 'TC02', 'TC03', 'TC04', 'TC05', 'TC06', 'TC07', 'TC08', 'TC09', 'TC10', 'TC11', 'TC12', 'TC13', 'TC14', 'TC15', 'TC16', 'TC17', 'TC18', 'TC19', 'TC20', 'TC21', 'TC22', 'TC23', 'TC24', 'TC25']);
    for (const cp of TERRAIN_CONTROL_POINTS) {
      if (!gridIds.has(cp.id) && cp.id !== 'TC30' && cp.id !== 'TC31') continue;
      const stake = new THREE.Mesh(stakeGeo, stakeMat);
      stake.position.set(cp.e, cp.h + 0.17, -cp.n);
      this.scene.add(stake);
    }
  }

  private buildVegetation(): void {
    for (const veg of VEGETATION) {
      const style = VEG_CLASS_STYLE[veg.cls];
      const b = vegetationBlockBounds(veg);
      const sx = b.max[0] - b.min[0];
      const sy = b.max[1] - b.min[1];
      const sz = b.max[2] - b.min[2];
      const geo = new THREE.BoxGeometry(sx, sy, sz);
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(style.color),
        transparent: true,
        // 乔木冠块更通透，避免背景色块连成绿墙；灌木块保持较高不透明度
        opacity: veg.cls.startsWith('shrub') ? style.blockOpacity : style.blockOpacity * 0.5,
        roughness: 0.95,
        metalness: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
      mesh.userData.vegId = veg.id;
      mesh.renderOrder = 2;
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ color: new THREE.Color(style.color).multiplyScalar(0.7), transparent: true, opacity: 0.95 }),
      );
      mesh.add(edges);
      this.vegGroup.add(mesh);
      this.vegMeshes.set(veg.id, mesh);
    }
  }

  private buildPhotoStations(): void {
    for (const photo of SURVEY_PHOTOS) {
      const g = new THREE.Group();
      const ground = terrainHeight(photo.camE, photo.camN);
      const camY = ground + photo.camHeightAGL;
      const theta = THREE.MathUtils.degToRad(photo.bearing);
      const dir = new THREE.Vector3(Math.sin(theta), 0, -Math.cos(theta));
      // 相机标体（小锥，指向拍摄方位）
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.22, 0.55, 12),
        new THREE.MeshStandardMaterial({ color: 0x3d6ea8, emissive: 0x16324f, emissiveIntensity: 0.4, roughness: 0.6 }),
      );
      cone.position.set(photo.camE, camY + 0.35, -photo.camN);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      g.add(cone);
      // 方位射线
      const len = 9;
      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(photo.camE, camY + 0.2, -photo.camN),
        new THREE.Vector3(photo.camE + dir.x * len, camY + 0.2, -photo.camN + dir.z * len),
      ]);
      const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x3d6ea8, transparent: true, opacity: 0.55 }));
      g.add(line);
      this.photoStationGroup.add(g);
    }
  }

  private buildLabels(): void {
    for (const veg of VEGETATION) {
      const div = document.createElement('div');
      div.className = 'map-label veg-label';
      div.textContent = `${veg.id} ${veg.name.replace(/（.*/, '')}`;
      this.labelLayer.appendChild(div);
      this.vegLabels.set(veg.id, div);
    }
    for (const s of engine.state.supports) {
      const div = document.createElement('div');
      div.className = 'map-label support-label';
      this.labelLayer.appendChild(div);
      this.supportLabels.set(s.id, div);
    }
  }

  // ------------------------------------------------------------ 动态重建

  private getTexture(productId: string): THREE.CanvasTexture {
    let tex = this.texCache.get(productId);
    if (!tex) {
      const canvas = renderPatternCanvas(getProduct(productId), 512);
      tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      this.texCache.set(productId, tex);
    }
    return tex;
  }

  private clearGroup(group: THREE.Group, disposeMat = true): void {
    for (const child of [...group.children]) {
      group.remove(child);
      child.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (disposeMat && mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            // 纹理缓存共享，不在这里 dispose
            m.dispose();
          }
        }
      });
    }
  }

  rebuildNet(): void {
    this.clearGroup(this.netGroup);
    const sim = engine.sim;
    if (!sim) return;
    const productId = engine.state.productId;
    const tex = this.getTexture(productId);
    const layerTint = [0xffffff, 0xe9f2df, 0xdce9cf];
    const matByLayer = new Map<number, THREE.MeshStandardMaterial>();
    for (const layer of engine.state.layers) {
      if (!layer.enabled) continue;
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        color: new THREE.Color(layerTint[layer.index - 1] ?? 0xffffff),
        alphaTest: 0.32,
        side: THREE.DoubleSide,
        roughness: 0.88,
        metalness: 0,
        vertexColors: true,
      });
      matByLayer.set(layer.index, mat);
    }
    for (const panel of sim.panels) {
      const mat = matByLayer.get(panel.layerIndex);
      if (!mat) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(panel.positions, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(panel.uvs, 2));
      const vCount = panel.positions.length / 3;
      const col = new Float32Array(vCount * 3);
      for (let k = 0; k < vCount; k++) {
        const c = panel.compaction[k] ?? 0;
        col[k * 3] = 1 - 0.42 * c;
        col[k * 3 + 1] = 1 - 0.5 * c;
        col[k * 3 + 2] = 1 - 0.38 * c;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setIndex(new THREE.BufferAttribute(panel.indices, 1));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.panel = true;
      this.netGroup.add(mesh);
    }
  }

  rebuildSupports(): void {
    this.clearGroup(this.supportGroup);
    this.supportPickables = [];
    for (const s of engine.state.supports) {
      const ground = terrainHeight(s.e, s.n);
      const anchorY = supportAnchorY(s, engine.state);
      const poleH = Math.max(0.8, anchorY - ground);
      const g = new THREE.Group();
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x4a5540, roughness: 0.7, metalness: 0.25 });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, poleH, 10), poleMat);
      pole.position.set(s.e, ground + poleH / 2, -s.n);
      pole.castShadow = true;
      pole.userData.supportId = s.id;
      g.add(pole);
      // 顶部挂点环 + 球
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.13, 0.025, 8, 20),
        new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0x8a6a10, emissiveIntensity: 0.6, roughness: 0.4, metalness: 0.6 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(s.e, anchorY, -s.n);
      ring.userData.supportId = s.id;
      g.add(ring);
      const topBall = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0x6b5208, emissiveIntensity: 0.5 }),
      );
      topBall.position.set(s.e, anchorY + 0.02, -s.n);
      topBall.userData.supportId = s.id;
      g.add(topBall);
      this.supportPickables.push(pole, ring, topBall);
      // 拉线（3 根地锚）
      const guyPts: number[] = [];
      for (let k = 0; k < 3; k++) {
        const ang = (k / 3) * Math.PI * 2 + 0.5;
        const ge = s.e + Math.cos(ang) * 1.1;
        const gn = s.n + Math.sin(ang) * 1.1;
        guyPts.push(s.e, anchorY - 0.05, -s.n, ge, terrainHeight(ge, gn) + 0.05, -gn);
      }
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.Float32BufferAttribute(guyPts, 3));
      g.add(new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: 0xd8d2b8, transparent: true, opacity: 0.7 })));
      this.supportGroup.add(g);

      const label = this.supportLabels.get(s.id);
      if (label) label.textContent = `${s.id} · H${(poleH).toFixed(2)}m`;
    }
  }

  rebuildRidges(): void {
    this.clearGroup(this.ridgeGroup);
    const sim = engine.sim;
    if (!sim) return;
    for (const mark of sim.ridgeMarks) {
      const pts = mark.points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
      if (pts.length < 2) continue;
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 40, 0.035, 7, false),
        new THREE.MeshBasicMaterial({ color: 0xff5a3c }),
      );
      this.ridgeGroup.add(tube);
      const glow = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 40, 0.08, 7, false),
        new THREE.MeshBasicMaterial({ color: 0xff8a5c, transparent: true, opacity: 0.28, depthWrite: false }),
      );
      this.ridgeGroup.add(glow);
    }
  }

  rebuildContactMarkers(): void {
    this.clearGroup(this.contactGroup);
    this.pulseMarkers = [];
    const analysis = engine.analysis;
    if (!analysis) return;
    for (const c of analysis.contacts) {
      if (c.kind === 'clear') continue;
      const veg = VEGETATION.find((v) => v.id === c.vegId);
      if (!veg) continue;
      const b = vegetationBlockBounds(veg);
      const y = b.max[1] + 0.1;
      const color = KIND_COLOR[c.kind] ?? 0x888888;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.22, 0.34, 28),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthTest: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(c.contactE, y, -c.contactN);
      ring.renderOrder = 10;
      ring.userData.pulse = true;
      this.contactGroup.add(ring);
      this.pulseMarkers.push(ring);
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 12, 10),
        new THREE.MeshBasicMaterial({ color, depthTest: false }),
      );
      dot.position.set(c.contactE, y + 0.05, -c.contactN);
      dot.renderOrder = 10;
      this.contactGroup.add(dot);
    }
  }

  updateHeat(): void {
    this.clearGroup(this.heatGroup);
    const analysis = engine.analysis;
    const sim = engine.sim;
    if (!analysis || !sim || !engine.state.showHeatmap) {
      this.heatGroup.visible = false;
      return;
    }
    this.heatGroup.visible = true;
    // 热力点贴到 L1 网面名义高度（反解 Coons 参数）
    const yAt = (e: number, n: number): number => {
      const uv = invertMap(sim.paths, { e, n });
      if (uv) {
        const b = coonsSample(sim.paths, uv.u, uv.v);
        return b.y - sagDrop(uv.u, uv.v, 1.0) + 0.06;
      }
      return terrainHeight(e, n) + engine.state.heightM + 0.1;
    };
    const makePoints = (pts: Array<{ e: number; n: number }>, color: number, size: number) => {
      const arr: number[] = [];
      for (const p of pts) arr.push(p.e, yAt(p.e, p.n), -p.n);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      const mat = new THREE.PointsMaterial({ color, size, sizeAttenuation: true, transparent: true, opacity: 0.9, depthTest: false });
      const points = new THREE.Points(geo, mat);
      points.renderOrder = 9;
      this.heatGroup.add(points);
    };
    makePoints(analysis.coverage.gapPoints, 0xe5483d, 0.34);
    makePoints(analysis.coverage.seamPoints, 0xffc93c, 0.26);
  }

  // ------------------------------------------------------------ 光照/视角

  private updateLighting(): void {
    const photoId = engine.state.lightingPhotoId;
    const photo: SurveyPhoto | undefined = SURVEY_PHOTOS.find((p) => p.id === photoId);
    if (photo) {
      const az = THREE.MathUtils.degToRad(photo.lighting.sunAz);
      const el = THREE.MathUtils.degToRad(photo.lighting.sunEl);
      const dir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
      this.sun.position.copy(dir.multiplyScalar(38));
      this.sun.target.position.set(0, 0, 0);
      if (photo.lighting.weather === '阴') {
        this.sun.intensity = 0.45;
        this.sun.color.set(0xdfe6ee);
        this.hemi.intensity = 1.15;
        this.ambient.intensity = 0.35;
        const bg = new THREE.Color(0xc3ccd2);
        this.scene.background = bg;
        (this.scene.fog as THREE.Fog).color.copy(bg);
      } else if (photo.lighting.weather === '多云') {
        this.sun.intensity = 1.35;
        this.sun.color.set(0xfff0d8);
        this.hemi.intensity = 1.0;
        this.ambient.intensity = 0.28;
        const bg = new THREE.Color(0xcdd9e4);
        this.scene.background = bg;
        (this.scene.fog as THREE.Fog).color.copy(bg);
      } else {
        this.sun.intensity = 2.2;
        this.sun.color.set(0xfff2d8);
        this.hemi.intensity = 0.9;
        this.ambient.intensity = 0.22;
        const bg = new THREE.Color(0xb9d4ee);
        this.scene.background = bg;
        (this.scene.fog as THREE.Fog).color.copy(bg);
      }
      if (this.hud.lightBadge) {
        this.hud.lightBadge.textContent = `光照跟随 ${photo.id}：${photo.lighting.weather} ${photo.lighting.time} · 太阳方位 ${photo.lighting.sunAz}°/高度 ${photo.lighting.sunEl}°`;
      }
    }
    if (this.hud.manifoldDot) {
      const st = engine.state.manifoldStatus;
      this.hud.manifoldDot.className = `hud-dot ${st}`;
      this.hud.manifoldDot.title = st === 'ready' ? 'manifold-3d WASM 布尔分析就绪' : st === 'loading' ? 'manifold-3d 加载中…' : 'manifold-3d 不可用（几何回退）';
    }
  }

  private syncView(force = false): void {
    const st = engine.state;
    const key = `${st.view}:${st.photoViewId ?? ''}`;
    if (!force && key === this.lastViewKey) return;
    this.lastViewKey = key;
    if (st.view === 'top') {
      this.camera.up.set(0, 0, -1);
      this.flyTo(new THREE.Vector3(0.01, 22, 0.01), new THREE.Vector3(0, 0, 0), 50, 800);
      if (this.hud.viewBadge) this.hud.viewBadge.textContent = '俯视布置图';
    } else if (st.view === 'photo' && st.photoViewId) {
      const photo = SURVEY_PHOTOS.find((p) => p.id === st.photoViewId) ?? SURVEY_PHOTOS[0];
      const aspect = (this.mount.clientWidth || 800) / (this.mount.clientHeight || 600);
      const pc = createPhotoCamera(photo, aspect);
      const dir = pc.getWorldDirection(new THREE.Vector3());
      const target = pc.position.clone().add(dir.multiplyScalar(25));
      this.camera.up.set(0, 1, 0);
      this.flyTo(pc.position.clone(), target, pc.fov, 900);
      if (this.hud.viewBadge) this.hud.viewBadge.textContent = `方位对照 ${photo.id} · 拍摄方位 ${String(photo.bearing).padStart(3, '0')}° · 机高 ${photo.camHeightAGL}m`;
    } else {
      this.camera.up.set(0, 1, 0);
      this.flyTo(new THREE.Vector3(8.8, 7.4, 10.8), new THREE.Vector3(0, 1.8, 0), 50, 800);
      if (this.hud.viewBadge) this.hud.viewBadge.textContent = '全景透视（可拖拽支撑点）';
    }
  }

  private flyTo(pos: THREE.Vector3, target: THREE.Vector3, fov: number, dur: number): void {
    this.fly = {
      t0: performance.now(),
      dur,
      fromPos: this.camera.position.clone(),
      toPos: pos,
      fromTarget: this.controls.target.clone(),
      toTarget: target,
      fromFov: this.camera.fov,
      toFov: fov,
    };
    this.controls.enabled = false;
  }

  // ------------------------------------------------------------ 拾取/拖拽

  private setPointer(ev: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private bindPointer(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  private pickSupport(): string | null {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.supportPickables, false);
    return hits.length > 0 ? (hits[0].object.userData.supportId as string) : null;
  }

  private pickVeg(): string | null {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const meshes = [...this.vegMeshes.values()];
    const hits = this.raycaster.intersectObjects(meshes, false);
    return hits.length > 0 ? (hits[0].object.userData.vegId as string) : null;
  }

  private onPointerDown = (ev: PointerEvent): void => {
    if (ev.button !== 0) return;
    this.setPointer(ev);
    const sid = this.pickSupport();
    if (sid) {
      this.drag = { id: sid, moved: false, startX: ev.clientX, startY: ev.clientY };
      this.controls.enabled = false;
      this.renderer.domElement.setPointerCapture(ev.pointerId);
      engine.selectSupport(sid);
      ev.stopPropagation();
    }
  };

  private onPointerMove = (ev: PointerEvent): void => {
    this.setPointer(ev);
    if (this.drag) {
      const dx = ev.clientX - this.drag.startX;
      const dy = ev.clientY - this.drag.startY;
      if (Math.hypot(dx, dy) > 4) this.drag.moved = true;
      // 与地形求交定位
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hit = this.raycaster.intersectObject(this.terrainMesh, false)[0];
      if (hit) {
        const e = hit.point.x;
        const n = -hit.point.z;
        engine.moveSupport(this.drag.id, e, n);
      }
      return;
    }
    const sid = this.pickSupport();
    if (sid) {
      this.renderer.domElement.style.cursor = 'grab';
      return;
    }
    const vid = this.pickVeg();
    this.renderer.domElement.style.cursor = vid ? 'pointer' : 'default';
  };

  private onPointerUp = (ev: PointerEvent): void => {
    if (!this.drag) {
      // 点击植被/空白选择
      this.setPointer(ev);
      const vid = this.pickVeg();
      if (vid) {
        engine.selectVeg(vid);
        engine.setTab('analysis');
      } else {
        engine.selectVeg(null);
      }
      return;
    }
    const drag = this.drag;
    this.drag = null;
    this.controls.enabled = true;
    try {
      this.renderer.domElement.releasePointerCapture(ev.pointerId);
    } catch {
      /* ignore */
    }
    if (!drag.moved) {
      engine.setTab('rig');
    }
  };

  // ------------------------------------------------------------ 引擎事件

  private onEngine(reason: string): void {
    if (this.disposed) return;
    if (reason === 'geometry') {
      this.rebuildNet();
      this.rebuildSupports();
      this.rebuildRidges();
      this.updateHeat();
    } else if (reason === 'analysis') {
      this.rebuildContactMarkers();
      this.updateHeat();
    } else if (reason === 'state' || reason === 'manifold') {
      this.syncView();
      this.updateLighting();
      this.updateVisibility();
      this.updateSelection();
      this.updateChip();
    }
  }

  private updateVisibility(): void {
    const st = engine.state;
    this.vegGroup.visible = st.showVegetation;
    this.photoStationGroup.visible = st.showLabels;
    this.contactGroup.visible = st.showAnalysis;
    this.ridgeGroup.visible = st.showAnalysis;
    const grid = this.scene.getObjectByName('survey-grid');
    if (grid) grid.visible = st.showTerrainGrid;
    this.labelLayer.style.display = st.showLabels ? 'block' : 'none';
    this.heatGroup.visible = st.showHeatmap && !!engine.analysis;
  }

  private updateSelection(): void {
    const vid = engine.state.selectedVegId;
    if (vid) {
      const veg = VEGETATION.find((v) => v.id === vid);
      if (veg) {
        const b = vegetationBlockBounds(veg);
        this.selectionBox.box.set(
          new THREE.Vector3(b.min[0] - 0.05, b.min[1] - 0.05, b.min[2] - 0.05),
          new THREE.Vector3(b.max[0] + 0.05, b.max[1] + 0.05, b.max[2] + 0.05),
        );
        this.selectionBox.visible = true;
      }
    } else {
      this.selectionBox.visible = false;
    }
    for (const [id, div] of this.vegLabels) {
      div.classList.toggle('selected', id === vid);
    }
    for (const [id, div] of this.supportLabels) {
      div.classList.toggle('selected', id === engine.state.selectedSupportId);
    }
  }

  private updateChip(): void {
    if (!this.hud.selectionChip) return;
    const vid = engine.state.selectedVegId;
    const sid = engine.state.selectedSupportId;
    if (vid) {
      const v = VEGETATION.find((x) => x.id === vid);
      this.hud.selectionChip.textContent = v ? `已选 ${v.id} ${v.name} — 右侧/勘察面板可见数据` : '';
      this.hud.selectionChip.hidden = !v;
    } else if (sid) {
      const s = engine.state.supports.find((x) => x.id === sid);
      this.hud.selectionChip.textContent = s ? `已选 ${s.id} ${s.label} — 可直接拖拽或在架设面板输入坐标` : '';
      this.hud.selectionChip.hidden = !s;
    } else {
      this.hud.selectionChip.hidden = true;
      this.hud.selectionChip.textContent = '';
    }
  }

  // ------------------------------------------------------------ 帧循环

  private updateLabels(): void {
    const w = this.mount.clientWidth;
    const h = this.mount.clientHeight;
    const place = (div: HTMLDivElement, x: number, y: number, z: number, dy = -10) => {
      const v = new THREE.Vector3(x, y, z).project(this.camera);
      const visible = v.z < 1 && v.z > -1;
      if (!visible) {
        div.style.opacity = '0';
        return;
      }
      const px = (v.x * 0.5 + 0.5) * w;
      const py = (-v.y * 0.5 + 0.5) * h + dy;
      div.style.opacity = '1';
      div.style.transform = `translate(${px}px, ${py}px) translate(-50%, -100%)`;
    };
    for (const veg of VEGETATION) {
      const div = this.vegLabels.get(veg.id);
      if (!div) continue;
      const b = vegetationBlockBounds(veg);
      place(div, veg.e, b.max[1] + 0.4, -veg.n, -6);
    }
    for (const s of engine.state.supports) {
      const div = this.supportLabels.get(s.id);
      if (!div) continue;
      const ay = supportAnchorY(s, engine.state);
      place(div, s.e, ay + 0.55, -s.n, -4);
    }
    // 罗盘
    if (this.hud.compass) {
      const dir = this.camera.getWorldDirection(new THREE.Vector3());
      const camAz = Math.atan2(dir.x, -dir.z);
      this.hud.compass.style.transform = `rotate(${-THREE.MathUtils.radToDeg(camAz)}deg)`;
    }
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.animate);
    const now = performance.now();
    const dt = Math.min(0.05, this.clock.getDelta());

    if (this.fly) {
      const f = this.fly;
      const t = Math.min(1, (now - f.t0) / f.dur);
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      this.camera.position.lerpVectors(f.fromPos, f.toPos, e);
      this.controls.target.lerpVectors(f.fromTarget, f.toTarget, e);
      this.camera.fov = f.fromFov + (f.toFov - f.fromFov) * e;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.controls.target);
      if (t >= 1) {
        this.fly = null;
        this.controls.enabled = true;
        this.controls.update();
        f.onDone?.();
      }
    } else {
      this.controls.update();
    }

    for (const m of this.pulseMarkers) {
      const s = 1 + 0.18 * Math.sin(now / 260 + m.id);
      m.scale.setScalar(s);
      (m.material as THREE.MeshBasicMaterial).opacity = 0.65 + 0.3 * Math.sin(now / 260);
    }

    this.updateLabels();
    this.renderer.render(this.scene, this.camera);
    void dt;
  };

  private onResize(): void {
    const w = this.mount.clientWidth;
    const h = this.mount.clientHeight;
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    if (engine.state.view === 'photo' && engine.state.photoViewId) {
      const photo = SURVEY_PHOTOS.find((p) => p.id === engine.state.photoViewId);
      if (photo) {
        this.camera.fov = THREE.MathUtils.radToDeg(
          2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(photo.fov / 2)) / (w / h)),
        );
      }
    }
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.unsub();
    this.controls.dispose();
    this.clearGroup(this.netGroup);
    this.clearGroup(this.supportGroup);
    this.clearGroup(this.vegGroup);
    this.clearGroup(this.ridgeGroup);
    this.clearGroup(this.contactGroup);
    this.clearGroup(this.heatGroup);
    this.texCache.forEach((t) => t.dispose());
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labelLayer.innerHTML = '';
    window.removeEventListener('pointerup', this.onPointerUp);
  }
}
