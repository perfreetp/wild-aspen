// Three.js 三维云体: 与 Konva 同一网格的亮温高度场 + 伪彩 Canvas 贴图(UV 网格对齐),
// 云块边界用 Tube 描边 + 编号精灵贴合在表面; 冷低值区用加法混合高亮网格单独覆盖;
// 切面用垂直平面 + 可选 localClipping 剖切; 自研轻量轨道控制器。
import * as THREE from 'three';
import { engine } from '../core/engine';
import { DATA_W, DATA_H } from '../core/synth';
import { cutChord } from '../core/segment';
import { clamp } from '../core/rng';
import type { CloudBlock } from '../core/types';

const WORLD_W = 12;
const WORLD_D = 9;
const KW = WORLD_W / (DATA_W - 1);
const KD = WORLD_D / (DATA_H - 1);

/** 亮温 -> 云顶高度(世界单位), 与二维伪彩同源 */
function cloudHeight(bt: number): number {
  const t = clamp((250 - bt) / (250 - 190), 0, 1);
  const core = clamp((222 - bt) / 30, 0, 1);
  return 0.12 + Math.pow(t, 1.35) * (2.5 + 2.3 * core);
}

function gridToWorld(gx: number, gy: number, y?: number): THREE.Vector3 {
  const bt = engine.bt ? sampleBt(gx, gy) : 290;
  return new THREE.Vector3(
    (gx / (DATA_W - 1) - 0.5) * WORLD_W,
    y ?? cloudHeight(bt) + 0.05,
    (gy / (DATA_H - 1) - 0.5) * WORLD_D,
  );
}

function sampleBt(gx: number, gy: number): number {
  const d = engine.bt!;
  const x0 = Math.floor(gx), y0 = Math.floor(gy);
  const fx = gx - x0, fy = gy - y0;
  const cx0 = clamp(x0, 0, DATA_W - 1), cx1 = clamp(x0 + 1, 0, DATA_W - 1);
  const cy0 = clamp(y0, 0, DATA_H - 1), cy1 = clamp(y0 + 1, 0, DATA_H - 1);
  const v00 = d[cy0 * DATA_W + cx0], v10 = d[cy0 * DATA_W + cx1];
  const v01 = d[cy1 * DATA_W + cx0], v11 = d[cy1 * DATA_W + cx1];
  return (v00 + (v10 - v00) * fx) * (1 - fy) + (v01 + (v11 - v01) * fx) * fy;
}

function makeBlockSprite(b: CloudBlock): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);
  ctx.fillStyle = 'rgba(6,12,28,0.82)';
  roundRect2(ctx, 18, 30, 220, 68, 18); ctx.fill();
  ctx.lineWidth = 6; ctx.strokeStyle = b.color; roundRect2(ctx, 18, 30, 220, 68, 18); ctx.stroke();
  ctx.fillStyle = b.color;
  ctx.beginPath(); ctx.arc(52, 64, 14, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 44px "Microsoft YaHei",sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(b.id, 80, 66);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 30px "Microsoft YaHei",sans-serif';
  ctx.fillText(`${b.minBt.toFixed(0)}K`, 150, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(1.35, 0.675, 1);
  const cw = b.centroid;
  const p = gridToWorld(cw[0], cw[1]);
  sp.position.set(p.x, p.y + 1.05, p.z);
  sp.userData.blockId = b.id;
  return sp;
}

function roundRect2(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

interface BlockVisual {
  id: string;
  core: THREE.Mesh;
  halo: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  sprite: THREE.Sprite;
}

export class CloudScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private raf = 0;
  private ro: ResizeObserver;
  private unsub: () => void;
  private disposed = false;
  available = false;
  autoRotate = false;

  private surfaceMat!: THREE.MeshStandardMaterial;
  private surfaceMesh!: THREE.Mesh;
  private coldMat!: THREE.MeshBasicMaterial;
  private coldMesh!: THREE.Mesh;
  private pseudoTex: THREE.CanvasTexture | null = null;
  private coldTex: THREE.CanvasTexture | null = null;
  private blockGroup = new THREE.Group();
  private blockVisuals = new Map<string, BlockVisual>();
  private sliceSheet!: THREE.Mesh;
  private sliceEdge!: THREE.LineSegments;
  private clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

  // 轨道状态
  private cur = { radius: 17.5, theta: 0.72, phi: 0.98 };
  private des = { ...this.cur };
  private target = new THREE.Vector3(0, 1.3, 0);
  private dragging = false;
  private lastX = 0; private lastY = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchDist = 0;

  constructor(container: HTMLElement) {
    this.container = container;
    this.camera = new THREE.PerspectiveCamera(50, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 200);
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(container.clientWidth, container.clientHeight, false);
      this.renderer.localClippingEnabled = true;
      this.available = true;
      container.appendChild(this.renderer.domElement);
    } catch (err) {
      console.error('[CloudScene] WebGL init failed', err);
      container.innerHTML = '<div class="three-fallback">当前环境未启用 WebGL,三维云体不可用;二维伪彩、分块与切面视图仍可使用。</div>';
      this.ro = new ResizeObserver(() => {});
      this.unsub = () => {};
      return;
    }
    const canvas = this.renderer.domElement;
    canvas.className = 'three-canvas';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';

    this.scene.background = new THREE.Color(0x05080f);
    this.scene.fog = new THREE.Fog(0x05080f, 26, 46);

    // 灯光(偏强环境光保证伪彩色准, 方向光给出云体起伏)
    this.scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x0a1020, 1.35));
    const sun = new THREE.DirectionalLight(0xffffff, 2.1);
    sun.position.set(7, 13, 8);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0x38bdf8, 0.8);
    rim.position.set(-9, 6, -7);
    this.scene.add(rim);

    // 参考地面网格
    const grid = new THREE.GridHelper(14, 14, 0x1e3a5f, 0x14243d);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.5;
    grid.position.y = 0;
    this.scene.add(grid);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 10.5),
      new THREE.MeshBasicMaterial({ color: 0x070d1c, transparent: true, opacity: 0.55 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    this.scene.add(ground);

    this.buildSurface();
    this.buildSliceSheet();
    this.scene.add(this.blockGroup);
    this.rebuildBlocks();
    this.updateSlicePlane();
    this.applyClipping();

    // 交互
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.unsub = engine.subscribe((e) => this.onEngineEvent(e));

    this.updateCamera(1);
    this.loop();
    engine.setThreeCaptureProvider(() => this.capture());
  }

  // ---------------- 几何构建 ----------------

  private buildSurface() {
    const W = DATA_W, H = DATA_H;
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(W * H * 3);
    const uvs = new Float32Array(W * H * 2);
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const k = j * W + i;
        const bt = engine.bt ? engine.bt[k] : 290;
        positions[k * 3] = (i / (W - 1) - 0.5) * WORLD_W;
        positions[k * 3 + 1] = cloudHeight(bt);
        positions[k * 3 + 2] = (j / (H - 1) - 0.5) * WORLD_D;
        uvs[k * 2] = i / (W - 1);
        uvs[k * 2 + 1] = 1 - j / (H - 1);
      }
    }
    const indices: number[] = [];
    for (let j = 0; j < H - 1; j++) {
      for (let i = 0; i < W - 1; i++) {
        const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    this.pseudoTex = new THREE.CanvasTexture(engine.pseudoCanvas ?? document.createElement('canvas'));
    this.pseudoTex.colorSpace = THREE.SRGBColorSpace;
    this.pseudoTex.anisotropy = 4;
    this.surfaceMat = new THREE.MeshStandardMaterial({
      map: this.pseudoTex, roughness: 0.92, metalness: 0.02,
      emissive: new THREE.Color(0x10244a), emissiveIntensity: 0.35,
      side: THREE.FrontSide,
    });
    this.surfaceMesh = new THREE.Mesh(geo, this.surfaceMat);
    this.surfaceMesh.name = 'cloud-surface';
    this.scene.add(this.surfaceMesh);

    // 冷值区高亮覆盖层(同高度场, 微抬升)
    const coldGeo = geo.clone();
    const posAttr = coldGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < W * H; k++) posAttr.setY(k, posAttr.getY(k) + 0.05);
    posAttr.needsUpdate = true;
    this.coldTex = new THREE.CanvasTexture(engine.coldCanvas ?? document.createElement('canvas'));
    this.coldTex.colorSpace = THREE.SRGBColorSpace;
    this.coldMat = new THREE.MeshBasicMaterial({
      map: this.coldTex, transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    });
    this.coldMesh = new THREE.Mesh(coldGeo, this.coldMat);
    this.coldMesh.renderOrder = 2;
    this.scene.add(this.coldMesh);
  }

  private buildSliceSheet() {
    const geo = new THREE.PlaneGeometry(WORLD_W * 1.05, 6.2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false,
    });
    this.sliceSheet = new THREE.Mesh(geo, mat);
    this.sliceSheet.renderOrder = 3;
    const edgeGeo = new THREE.EdgesGeometry(geo);
    this.sliceEdge = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.55 }));
    this.sliceSheet.add(this.sliceEdge);
    this.scene.add(this.sliceSheet);
  }

  private rebuildBlocks() {
    // 清理旧块
    for (const v of this.blockVisuals.values()) {
      this.blockGroup.remove(v.core, v.halo, v.sprite);
      v.core.geometry.dispose(); (v.core.material as THREE.Material).dispose();
      v.halo.geometry.dispose(); v.haloMat.dispose();
      v.sprite.material.map?.dispose(); v.sprite.material.dispose();
    }
    this.blockVisuals.clear();

    for (const b of engine.blocks) {
      const allPoints: THREE.Vector3[] = [];
      for (const loop of b.loops) {
        for (const [gx, gy] of loop) allPoints.push(gridToWorld(gx, gy));
      }
      if (allPoints.length < 8) continue;
      const curve = new THREE.CatmullRomCurve3(allPoints, true, 'catmullrom', 0.35);
      const seg = Math.min(220, allPoints.length * 2);
      const coreGeo = new THREE.TubeGeometry(curve, seg, 0.032, 6, true);
      const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(b.color) });
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.renderOrder = 4;
      const haloGeo = new THREE.TubeGeometry(curve, seg, 0.085, 6, true);
      const haloMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(b.color), transparent: true, opacity: 0.16, depthWrite: false,
      });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.renderOrder = 3;
      const sprite = makeBlockSprite(b);
      this.blockGroup.add(halo, core, sprite);
      this.blockVisuals.set(b.id, { id: b.id, core, halo, haloMat, sprite });
    }
    this.applySelection();
    this.applyClipping();
  }

  // ---------------- 事件 ----------------

  private onEngineEvent(e: string) {
    if (!this.available) return;
    switch (e) {
      case 'ready':
        this.updateTexture(this.pseudoTex, engine.pseudoCanvas);
        this.updateTexture(this.coldTex, engine.coldCanvas);
        this.rebuildBlocks();
        this.updateSlicePlane();
        this.applyLayerVisibility();
        break;
      case 'colormap':
      case 'enhance':
        this.updateTexture(this.pseudoTex, engine.pseudoCanvas);
        break;
      case 'cold':
        this.updateTexture(this.coldTex, engine.coldCanvas);
        this.applyLayerVisibility();
        break;
      case 'blocks':
        this.rebuildBlocks();
        break;
      case 'select':
        this.applySelection();
        break;
      case 'slice':
        this.updateSlicePlane();
        this.applyClipping();
        break;
      case 'layers':
        this.applyLayerVisibility();
        break;
      default:
        break;
    }
  }

  private updateTexture(tex: THREE.CanvasTexture | null, canvas: HTMLCanvasElement | null) {
    if (!tex || !canvas) return;
    tex.image = canvas;
    tex.needsUpdate = true;
  }

  private applyLayerVisibility() {
    this.coldMesh.visible = engine.layers.coldHighlight;
  }

  private applySelection() {
    const sel = engine.selectedId;
    for (const v of this.blockVisuals.values()) {
      const on = v.id === sel;
      v.haloMat.opacity = on ? 0.6 : 0.16;
      const s = on ? 1.28 : 1;
      v.sprite.scale.set(1.35 * s, 0.675 * s, 1);
      (v.core.material as THREE.MeshBasicMaterial).color.set(on ? '#ffffff' : (engine.blocks.find((b) => b.id === v.id)?.color || '#ffffff'));
    }
  }

  /** 根据切面状态更新垂直切面平面与薄板 */
  private updateSlicePlane() {
    const ep = cutChord(DATA_W, DATA_H, engine.slice.angleDeg, engine.slice.pos);
    const wd = new THREE.Vector3(ep.dx * KW, 0, ep.dy * KD).normalize();
    const wn = new THREE.Vector3(-wd.z, 0, wd.x).normalize();
    const midGx = (ep.x0 + ep.x1) / 2, midGy = (ep.y0 + ep.y1) / 2;
    const mid = new THREE.Vector3(
      (midGx / (DATA_W - 1) - 0.5) * WORLD_W, 2.6,
      (midGy / (DATA_H - 1) - 0.5) * WORLD_D,
    );
    this.clipPlane.normal.copy(wn);
    this.clipPlane.constant = -wn.dot(mid);
    // 薄板姿态: 局部 X 沿切面线, 局部 Y 沿世界 Y, 局部 Z 沿法线
    const up = new THREE.Vector3(0, 1, 0);
    const m = new THREE.Matrix4().makeBasis(wd, up, wn);
    this.sliceSheet.quaternion.setFromRotationMatrix(m);
    this.sliceSheet.position.copy(mid);
    this.sliceSheet.visible = true;
  }

  private applyClipping() {
    if (!this.renderer) return;
    const planes = engine.slice.clip3d ? [this.clipPlane] : [];
    this.surfaceMat.clippingPlanes = planes;
    this.coldMat.clippingPlanes = planes;
    for (const v of this.blockVisuals.values()) {
      (v.core.material as THREE.MeshBasicMaterial).clippingPlanes = planes;
      v.haloMat.clippingPlanes = planes;
      (v.sprite.material as THREE.SpriteMaterial).clippingPlanes = planes;
    }
    this.surfaceMat.needsUpdate = true;
    this.coldMat.needsUpdate = true;
  }

  resetView() {
    this.des = { radius: 17.5, theta: 0.72, phi: 0.98 };
    this.target.set(0, 1.3, 0);
  }
  setAutoRotate(v: boolean) { this.autoRotate = v; }

  // ---------------- 交互 ----------------

  private onPointerDown = (e: PointerEvent) => {
    if (!this.renderer) return;
    this.renderer.domElement.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 1) {
      this.dragging = true;
      this.lastX = e.clientX; this.lastY = e.clientY;
    } else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      this.dragging = false;
    }
  };
  private onPointerMove = (e: PointerEvent) => {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinchDist > 0) this.des.radius = clamp(this.des.radius * (this.pinchDist / d), 8, 28);
      this.pinchDist = d;
      return;
    }
    if (!this.dragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX; this.lastY = e.clientY;
    this.des.theta -= dx * 0.006;
    this.des.phi = clamp(this.des.phi - dy * 0.006, 0.22, 1.48);
  };
  private onPointerUp = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size === 0) this.dragging = false;
    if (this.pointers.size === 1) {
      const [p] = [...this.pointers.values()];
      this.lastX = p.x; this.lastY = p.y; this.dragging = true;
    }
  };
  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.des.radius = clamp(this.des.radius * Math.exp(e.deltaY * 0.0011), 7.5, 28);
  };

  private updateCamera(k: number) {
    this.cur.radius += (this.des.radius - this.cur.radius) * k;
    this.cur.theta += (this.des.theta - this.cur.theta) * k;
    this.cur.phi += (this.des.phi - this.cur.phi) * k;
    const { radius, theta, phi } = this.cur;
    this.camera.position.set(
      this.target.x + radius * Math.sin(phi) * Math.sin(theta),
      this.target.y + radius * Math.cos(phi),
      this.target.z + radius * Math.sin(phi) * Math.cos(theta),
    );
    this.camera.lookAt(this.target);
  }

  private resize() {
    if (!this.renderer || this.disposed) return;
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    // 右栏画布偏竖时加大垂直视场, 保证 12×9 的云体不被裁掉
    this.camera.fov = w / h < 1 ? 58 : 50;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    if (this.autoRotate && !this.dragging) this.des.theta += 0.0022;
    this.updateCamera(0.12);
    if (this.renderer) this.renderer.render(this.scene, this.camera);
  };

  capture(): HTMLCanvasElement | null {
    if (!this.renderer) return null;
    this.updateCamera(1);
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement;
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.unsub();
    const canvas = this.renderer?.domElement;
    canvas?.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    canvas?.removeEventListener('wheel', this.onWheel);
    engine.setThreeCaptureProvider(null);
    this.renderer?.dispose();
  }
}
