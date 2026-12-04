import * as pc from 'playcanvas';
import { ARTIFACTS, MURAL_SAFE_DISTANCE, MURALS, TOMB, type ArtifactRecord } from '../data/excavation';
import { angleDiff, store } from '../state/store';
import { nearestMural, placedList } from './analysis';
import { OrbitCamera } from './orbit-camera';

const MATERIAL_COLORS: Record<ArtifactRecord['material'], number> = {
  '陶': 0xb0603f,
  '漆': 0x6e1f24,
  '铜': 0x7d744f,
};

function std(color: number, opts: { opacity?: number; emissive?: number; cull?: number } = {}): pc.StandardMaterial {
  const m = new pc.StandardMaterial();
  m.diffuse = new pc.Color().fromString(`#${color.toString(16).padStart(6, '0')}`);
  if (opts.emissive !== undefined) {
    m.emissive = new pc.Color().fromString(`#${opts.emissive.toString(16).padStart(6, '0')}`);
  }
  if (opts.opacity !== undefined) {
    m.opacity = opts.opacity;
    m.blendType = pc.BLEND_NORMAL;
    m.depthWrite = false;
  }
  m.cull = opts.cull ?? pc.CULLFACE_BACK;
  m.update();
  return m;
}

interface ArtifactNode {
  root: pc.Entity;
  body: pc.Entity;
  material: pc.StandardMaterial;
  label: HTMLDivElement;
}

export class TombScene {
  private app: pc.Application;
  private camera!: pc.Entity;
  private orbit!: OrbitCamera;
  private nodes = new Map<string, ArtifactNode>();
  private gizmo!: pc.Entity;          // 方位角 gizmo(第二屏)
  private needleCurrent!: pc.Entity;
  private needleRecorded!: pc.Entity;
  private recordedRing!: pc.Entity;   // 记录位置标记(第一屏)
  private sectionBox!: pc.Entity;     // 剖切面可视化
  private drag: { id: string; mode: 'move' | 'rotate'; startX: number; startAz: number } | null = null;

  constructor(private canvas: HTMLCanvasElement, private labelsEl: HTMLElement) {
    this.app = new pc.Application(canvas, {
      graphicsDeviceOptions: { antialias: true, alpha: false },
    });
    this.app.setCanvasFillMode(pc.FILLMODE_NONE);
    this.app.setCanvasResolution(pc.RESOLUTION_AUTO);
    this.app.scene.ambientLight = new pc.Color(0.32, 0.33, 0.36);

    this.buildCameraAndLights();
    this.buildTomb();
    this.buildMurals();
    this.buildGridAndPit();
    this.buildGizmos();
    this.buildSectionPlane();
    this.bindPointer();

    store.subscribe(() => this.sync());
    this.app.on('update', () => this.update());
    this.app.start();
    this.sync();

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = canvas.parentElement!;
      if (w > 0 && h > 0) this.app.resizeCanvas(w, h);
    };
    new ResizeObserver(resize).observe(canvas.parentElement!);
    resize();
  }

  // ---------- 场景搭建 ----------

  private buildCameraAndLights() {
    this.camera = new pc.Entity('camera');
    this.camera.addComponent('camera', {
      clearColor: new pc.Color(0.09, 0.10, 0.12),
      fov: 50, nearClip: 0.05, farClip: 200,
    });
    this.app.root.addChild(this.camera);
    this.orbit = new OrbitCamera(this.camera, this.canvas);
    this.orbit.canOrbit = e => !this.tryBeginDrag(e);

    const sun = new pc.Entity('sun');
    sun.addComponent('light', {
      type: 'directional', color: new pc.Color(1, 0.96, 0.88),
      intensity: 1.4, castShadows: true, shadowBias: 0.2, normalOffsetBias: 0.05,
      shadowDistance: 30, shadowResolution: 2048,
    });
    sun.setEulerAngles(55, 30, 0);
    this.app.root.addChild(sun);

    // 墓室内补光(模拟发掘照明)
    const fill = new pc.Entity('fill');
    fill.addComponent('light', { type: 'omni', intensity: 0.55, range: 12, castShadows: false });
    fill.setPosition(0, TOMB.wallHeight + 0.4, 0.5);
    this.app.root.addChild(fill);
  }

  private box(name: string, mat: pc.Material, pos: [number, number, number], size: [number, number, number], parent: pc.Entity = this.app.root): pc.Entity {
    const e = new pc.Entity(name);
    e.addComponent('render', { type: 'box', castShadows: true, receiveShadows: true });
    e.setLocalScale(size[0], size[1], size[2]);
    e.setPosition(pos[0], pos[1], pos[2]);
    (e.render!.meshInstances[0] as pc.MeshInstance).material = mat;
    parent.addChild(e);
    return e;
  }

  private buildTomb() {
    const { width: W, length: L, wallHeight: H, wallThickness: T, passage: P } = TOMB;
    const hw = W / 2, hl = L / 2;
    const brick = std(0x8a7a68);
    const floor = std(0x6f6257);
    const ground = std(0x2c2f33);

    // 地面参照面与墓室地板
    this.box('ground', ground, [0, -0.06, 0], [40, 0.1, 40]);
    this.box('floor', floor, [0, -0.05, 0], [W + 2 * T, 0.1, L + 2 * T]);

    // 四壁(南壁留墓道开口)
    this.box('wallE', brick, [hw + T / 2, H / 2, 0], [T, H, L + 2 * T]);
    this.box('wallW', brick, [-hw - T / 2, H / 2, 0], [T, H, L + 2 * T]);
    this.box('wallN', brick, [0, H / 2, -hl - T / 2], [W, H, T]);
    const segW = (W - P.width) / 2;
    this.box('wallS1', brick, [-(P.width / 2 + segW / 2), H / 2, hl + T / 2], [segW, H, T]);
    this.box('wallS2', brick, [P.width / 2 + segW / 2, H / 2, hl + T / 2], [segW, H, T]);
    const lintelH = H - 1.4;
    this.box('lintel', brick, [0, H - lintelH / 2, hl + T / 2], [P.width, lintelH, T]);

    // 墓道:斜坡 + 两侧矮墙
    const rampLen = Math.hypot(P.length, P.rise);
    const rampAng = -Math.atan2(P.rise, P.length) * pc.math.RAD_TO_DEG;
    const ramp = this.box('ramp', floor, [0, P.rise / 2 - 0.05, hl + P.length / 2], [P.width, 0.1, rampLen]);
    ramp.setLocalEulerAngles(rampAng, 0, 0);
    const pw1 = this.box('passageW1', brick, [-(P.width / 2 + T / 2), P.rise / 2 + 0.3, hl + P.length / 2], [T, 0.7, rampLen]);
    pw1.setLocalEulerAngles(rampAng, 0, 0);
    const pw2 = this.box('passageW2', brick, [P.width / 2 + T / 2, P.rise / 2 + 0.3, hl + P.length / 2], [T, 0.7, rampLen]);
    pw2.setLocalEulerAngles(rampAng, 0, 0);

    // 穹窿顶:抛物线拱(全站仪拟合),沿 Z 拉伸;半透明以便从外部看到室内
    const vaultMat = std(0x93816d, { cull: pc.CULLFACE_NONE, opacity: 0.38 });
    const vault = new pc.Entity('vault');
    vault.addComponent('render', { meshInstances: [new pc.MeshInstance(this.vaultMesh(), vaultMat)] });
    this.app.root.addChild(vault);

    // 南北山墙封住拱端
    const gableMat = std(0x8a7a68, { cull: pc.CULLFACE_NONE, opacity: 0.45 });
    for (const z of [-hl, hl]) {
      const g = new pc.Entity('gable');
      g.addComponent('render', { meshInstances: [new pc.MeshInstance(this.gableMesh(z), gableMat)] });
      this.app.root.addChild(g);
    }
  }

  /** 抛物线拱面:y = H + rise·(1-(x/hw)²) */
  private vaultMesh(): pc.Mesh {
    const { width: W, length: L, wallHeight: H, vaultRise: R } = TOMB;
    const hw = W / 2, hl = L / 2, N = 32;
    const positions: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i <= N; i++) {
      const x = -hw + (W * i) / N;
      const t = x / hw;
      const y = H + R * (1 - t * t);
      // 曲线切向 (1, dy/dx, 0),法向取外侧
      const dydx = -2 * R * x / (hw * hw);
      const n = new pc.Vec3(-dydx, 1, 0).normalize();
      for (const z of [-hl, hl]) {
        positions.push(x, y, z);
        normals.push(n.x, n.y, n.z);
      }
    }
    for (let i = 0; i < N; i++) {
      const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
      indices.push(a, b, c, b, d, c);
    }
    return pc.createMesh(this.app.graphicsDevice, positions, { normals, indices });
  }

  /** 拱端山墙(拱线与墙顶之间的竖直封口) */
  private gableMesh(z: number): pc.Mesh {
    const { width: W, wallHeight: H, vaultRise: R } = TOMB;
    const hw = W / 2, N = 32;
    const positions: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];
    const nz = Math.sign(z) || 1;
    for (let i = 0; i <= N; i++) {
      const x = -hw + (W * i) / N;
      const t = x / hw;
      const y = H + R * (1 - t * t);
      positions.push(x, H, z, x, y, z);
      normals.push(0, 0, nz, 0, 0, nz);
    }
    for (let i = 0; i < N; i++) {
      const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
      indices.push(a, b, c, b, d, c);
    }
    return pc.createMesh(this.app.graphicsDevice, positions, { normals, indices });
  }

  private buildMurals() {
    const { width: W, length: L } = TOMB;
    const hw = W / 2, hl = L / 2;
    for (const m of MURALS) {
      const alongC = (m.along[0] + m.along[1]) / 2;
      const alongL = m.along[1] - m.along[0];
      const hC = (m.height[0] + m.height[1]) / 2;
      const hL = m.height[1] - m.height[0];
      const mat = std(m.color, { opacity: 0.55, emissive: m.color });
      mat.emissiveIntensity = 0.25;
      mat.update();
      let size: [number, number, number];
      let pos: [number, number, number];
      if (m.wall === 'east') { size = [0.015, hL, alongL]; pos = [hw - 0.01, hC, alongC]; }
      else if (m.wall === 'west') { size = [0.015, hL, alongL]; pos = [-hw + 0.01, hC, alongC]; }
      else { size = [alongL, hL, 0.015]; pos = [alongC, hC, -hl + 0.01]; }
      const e = this.box(`mural-${m.name}`, mat, pos, size);
      e.render!.meshInstances[0].castShadow = false;
    }
  }

  private lineMesh(pairs: number[][], closed = false): pc.Mesh {
    const positions: number[] = [];
    const indices: number[] = [];
    pairs.forEach(p => positions.push(p[0], p[1], p[2]));
    const n = pairs.length;
    for (let i = 0; i < n - 1; i++) indices.push(i, i + 1);
    if (closed && n > 2) indices.push(n - 1, 0);
    const mesh = new pc.Mesh(this.app.graphicsDevice);
    mesh.setPositions(positions);
    mesh.setIndices(indices);
    mesh.update(pc.PRIMITIVE_LINES);
    return mesh;
  }

  private lines(name: string, mesh: pc.Mesh, color: number): pc.Entity {
    const mat = new pc.StandardMaterial();
    mat.diffuse = new pc.Color().fromString(`#${color.toString(16).padStart(6, '0')}`);
    mat.emissive = new pc.Color().fromString(`#${color.toString(16).padStart(6, '0')}`);
    mat.useLighting = false;
    mat.update();
    const e = new pc.Entity(name);
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, mat)], castShadows: false, receiveShadows: false });
    this.app.root.addChild(e);
    return e;
  }

  private buildGridAndPit() {
    const { width: W, length: L, wallThickness: T, pitMargin: M } = TOMB;
    const hw = W / 2, hl = L / 2;
    // 0.5 m 网格
    const pts: number[][] = [];
    for (let x = -hw; x <= hw + 1e-6; x += 0.5) pts.push([x, 0.005, -hl], [x, 0.005, hl]);
    for (let z = -hl; z <= hl + 1e-6; z += 0.5) pts.push([-hw, 0.005, z], [hw, 0.005, z]);
    const positions: number[] = [];
    const indices: number[] = [];
    pts.forEach(p => positions.push(p[0], p[1], p[2]));
    for (let i = 0; i < pts.length; i += 2) indices.push(i, i + 1);
    const mesh = new pc.Mesh(this.app.graphicsDevice);
    mesh.setPositions(positions);
    mesh.setIndices(indices);
    mesh.update(pc.PRIMITIVE_LINES);
    this.lines('grid', mesh, 0x4a5058);

    // 墓圹开口线(外扩 margin)
    const pw = hw + T + M, pl = hl + T + M;
    this.lines('pit', this.lineMesh([
      [-pw, 0.02, -pl], [pw, 0.02, -pl], [pw, 0.02, pl], [-pw, 0.02, pl],
    ], true), 0xc9a86a);
  }

  private circleMesh(r: number, y = 0, segments = 48): pc.Mesh {
    const pts: number[][] = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      pts.push([Math.sin(a) * r, y, -Math.cos(a) * r]);
    }
    return this.lineMesh(pts, true);
  }

  private buildGizmos() {
    // 记录位置标记(绿圈)
    this.recordedRing = this.lines('recordedRing', this.circleMesh(0.3, 0.02), 0x2ecc71);
    this.recordedRing.enabled = false;

    // 方位角 gizmo:底盘圆 + 当前朝向针(白) + 记录朝向针(绿)
    this.gizmo = new pc.Entity('azGizmo');
    this.app.root.addChild(this.gizmo);
    const ring = this.lines('azRing', this.circleMesh(0.5, 0), 0xdddddd);
    ring.reparent(this.gizmo);

    const white = std(0xffffff, { emissive: 0xffffff });
    const green = std(0x2ecc71, { emissive: 0x2ecc71 });
    this.needleCurrent = new pc.Entity('needleCur');
    this.needleCurrent.addComponent('render', { type: 'box', castShadows: false });
    this.needleCurrent.setLocalScale(0.03, 0.03, 0.5);
    this.needleCurrent.setPosition(0, 0, -0.25);
    (this.needleCurrent.render!.meshInstances[0] as pc.MeshInstance).material = white;
    this.gizmo.addChild(this.needleCurrent);

    this.needleRecorded = new pc.Entity('needleRec');
    this.needleRecorded.addComponent('render', { type: 'box', castShadows: false });
    this.needleRecorded.setLocalScale(0.02, 0.02, 0.44);
    this.needleRecorded.setPosition(0, 0, -0.22);
    (this.needleRecorded.render!.meshInstances[0] as pc.MeshInstance).material = green;
    this.gizmo.addChild(this.needleRecorded);
    this.gizmo.enabled = false;
  }

  private buildSectionPlane() {
    const mat = std(0xe67e22, { opacity: 0.18, emissive: 0xe67e22, cull: pc.CULLFACE_NONE });
    this.sectionBox = new pc.Entity('sectionPlane');
    this.sectionBox.addComponent('render', { type: 'box', castShadows: false, receiveShadows: false });
    (this.sectionBox.render!.meshInstances[0] as pc.MeshInstance).material = mat;
    this.app.root.addChild(this.sectionBox);
    this.sectionBox.enabled = false;
  }

  // ---------- 器物占位体 ----------

  private createArtifact(rec: ArtifactRecord): ArtifactNode {
    const root = new pc.Entity(rec.id);
    const material = std(MATERIAL_COLORS[rec.material]);

    const body = new pc.Entity(`${rec.id}-body`);
    const prim = rec.shape === 'box' ? 'box' : 'cylinder';
    body.addComponent('render', { type: prim, castShadows: true, receiveShadows: true });
    body.setLocalScale(rec.dims.w, rec.dims.h, rec.dims.d);
    (body.render!.meshInstances[0] as pc.MeshInstance).material = material;
    root.addChild(body);

    if (rec.shape === 'figure') {
      const head = new pc.Entity(`${rec.id}-head`);
      head.addComponent('render', { type: 'sphere', castShadows: true });
      head.setLocalScale(rec.dims.w * 0.7, rec.dims.w * 0.7, rec.dims.w * 0.7);
      head.setPosition(0, rec.dims.h / 2 + rec.dims.w * 0.3, 0);
      (head.render!.meshInstances[0] as pc.MeshInstance).material = material;
      root.addChild(head);
    }

    // 朝向指示鼻尖(局部 -Z 为正面)
    const nose = new pc.Entity(`${rec.id}-nose`);
    nose.addComponent('render', { type: 'cone', castShadows: false });
    const r = Math.max(rec.dims.w, rec.dims.d) / 2;
    nose.setLocalScale(0.07, 0.12, 0.07);
    nose.setLocalEulerAngles(-90, 0, 0);
    nose.setPosition(0, rec.dims.h / 2 + 0.02, -(r + 0.05));
    (nose.render!.meshInstances[0] as pc.MeshInstance).material = std(0xf1c40f, { emissive: 0xf1c40f });
    root.addChild(nose);

    this.app.root.addChild(root);

    const label = document.createElement('div');
    label.className = 'art-label';
    label.textContent = `${rec.shortId} ${rec.name}`;
    this.labelsEl.appendChild(label);

    return { root, body, material, label };
  }

  // ---------- 状态同步 ----------

  private sync() {
    const s = store.state;

    // 器物实体与状态对齐
    for (const rec of ARTIFACTS) {
      const a = s.artifacts[rec.id];
      let node = this.nodes.get(rec.id);
      if (a.placed && !node) {
        node = this.createArtifact(rec);
        this.nodes.set(rec.id, node);
      } else if (!a.placed && node) {
        node.root.destroy();
        node.label.remove();
        this.nodes.delete(rec.id);
        continue;
      }
      if (!node) continue;
      node.root.setPosition(a.x, a.y, a.z);
      node.root.setEulerAngles(0, -a.azimuth, 0);

      // 高亮:选中 > 壁画过近(第二屏) > 默认
      const selected = s.selectedId === rec.id;
      let emissive = 0x000000;
      if (s.screen === 'orient') {
        const near = nearestMural({ record: rec, state: a });
        if (near.tooClose && near.fragile) emissive = 0x7a0d0d;
        else if (near.tooClose) emissive = 0x5a2a08;
      }
      if (selected) emissive = 0x27485e;
      node.material.emissive = new pc.Color().fromString(`#${emissive.toString(16).padStart(6, '0')}`);
      node.material.update();
    }

    // 记录位置标记
    const sel = s.selectedId ? s.artifacts[s.selectedId] : null;
    const selRec = s.selectedId ? ARTIFACTS.find(r => r.id === s.selectedId)! : null;
    this.recordedRing.enabled = !!(sel?.placed && selRec && s.screen === 'place');
    if (this.recordedRing.enabled && selRec) {
      this.recordedRing.setPosition(selRec.recorded.x, 0.02, selRec.recorded.z);
    }

    // 方位角 gizmo
    this.gizmo.enabled = !!(sel?.placed && selRec && s.screen === 'orient');
    if (this.gizmo.enabled && sel && selRec) {
      this.gizmo.setPosition(sel.x, sel.y - selRec.dims.h / 2 + 0.03, sel.z);
      this.needleCurrent.setEulerAngles(0, -sel.azimuth, 0);
      this.needleRecorded.setEulerAngles(0, -selRec.recordedAzimuth, 0);
    }

    // 剖切
    const sec = s.section;
    this.sectionBox.enabled = sec.enabled;
    if (sec.enabled) {
      const H = TOMB.wallHeight + TOMB.vaultRise;
      if (sec.axis === 'x') {
        this.sectionBox.setLocalScale(0.02, H + 0.4, TOMB.length + 1.5);
        this.sectionBox.setPosition(sec.pos, H / 2, 0);
        this.camera.camera!.clippingPlanes = [new pc.Plane(new pc.Vec3(-1, 0, 0), sec.pos)];
      } else {
        this.sectionBox.setLocalScale(TOMB.width + 1.5, H + 0.4, 0.02);
        this.sectionBox.setPosition(0, H / 2, sec.pos);
        this.camera.camera!.clippingPlanes = [new pc.Plane(new pc.Vec3(0, 0, -1), sec.pos)];
      }
    } else {
      this.camera.camera!.clippingPlanes = [];
    }

    // 相机预设(切换屏幕时)
    if (this.lastScreen !== s.screen) {
      this.lastScreen = s.screen;
      if (s.screen === 'place') this.orbit.view(35, 42, 9);
      else if (s.screen === 'orient') this.orbit.view(30, 35, 6);
      else if (s.screen === 'section') this.orbit.view(s.section.axis === 'x' ? 90 : 0, 12, 8, 0, 0.9, 0);
      else if (s.screen === 'plate') this.orbit.view(0, 82, 11);
    }
  }

  private lastScreen: string = '';

  // ---------- 每帧更新(标签投影) ----------

  private update() {
    const cam = this.camera.camera!;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (w === 0 || h === 0) return;
    const camPos = this.camera.getPosition();
    const fwd = this.camera.forward;
    const v = new pc.Vec3();
    const s = store.state;

    for (const [id, node] of this.nodes) {
      const rec = ARTIFACTS.find(r => r.id === id)!;
      const a = s.artifacts[id];
      // 剖切时被切掉一侧的器物不显示标签
      if (s.section.enabled) {
        const along = s.section.axis === 'x' ? a.x : a.z;
        if (along > s.section.pos) { node.label.style.display = 'none'; continue; }
      }
      v.set(a.x, a.y + rec.dims.h / 2 + 0.16, a.z);
      const toPoint = v.clone().sub(camPos);
      if (toPoint.dot(fwd) < 0.2) { node.label.style.display = 'none'; continue; }
      const out = cam.worldToScreen(v, new pc.Vec3(), w, h);
      node.label.style.display = 'block';
      node.label.style.transform = `translate(-50%, -100%) translate(${out.x}px, ${out.y}px)`;

      // 标签着色:过近壁画=红,方位角偏差= amber,默认浅色
      let cls = 'art-label';
      if (s.selectedId === id) cls += ' selected';
      if (s.screen === 'orient') {
        const near = nearestMural({ record: rec, state: a });
        if (near.tooClose) cls += ' danger';
        else if (Math.abs(angleDiff(a.azimuth, rec.recordedAzimuth)) > s.snapStep / 2 + 1e-6) cls += ' warn';
      }
      node.label.className = cls;
    }
  }

  // ---------- 交互 ----------

  private rayFromEvent(e: PointerEvent): pc.Ray {
    const rect = this.canvas.getBoundingClientRect();
    const cam = this.camera.camera!;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    const p0 = cam.screenToWorld(sx, sy, 0.1, new pc.Vec3(), w, h);
    const p1 = cam.screenToWorld(sx, sy, 100, new pc.Vec3(), w, h);
    const dir = p1.clone().sub(p0).normalize();
    return new pc.Ray(p0.clone(), dir);
  }

  private pickArtifact(ray: pc.Ray): string | null {
    let best: string | null = null;
    let bestT = Infinity;
    const hit = new pc.Vec3();
    for (const [id, node] of this.nodes) {
      const mi = node.body.render!.meshInstances[0] as pc.MeshInstance;
      if (mi.aabb.intersectsRay(ray, hit)) {
        const t = hit.distance(ray.origin);
        if (t < bestT) { bestT = t; best = id; }
      }
    }
    return best;
  }

  /** 相机回调:若命中可操作器物则开始拖拽并返回 true(相机不旋转) */
  private tryBeginDrag(e: PointerEvent): boolean {
    const s = store.state;
    if (s.screen === 'plate') return false;
    const ray = this.rayFromEvent(e);
    const id = this.pickArtifact(ray);
    if (!id) return false;
    store.select(id);
    if (s.screen === 'orient') {
      this.drag = { id, mode: 'rotate', startX: e.clientX, startAz: s.artifacts[id].azimuth };
    } else {
      this.drag = { id, mode: 'move', startX: e.clientX, startAz: 0 };
      this.moveDrag(e);
    }
    return true;
  }

  private bindPointer() {
    window.addEventListener('pointermove', e => {
      if (!this.drag) return;
      if (this.drag.mode === 'move') this.moveDrag(e);
      else this.rotateDrag(e);
    });
    window.addEventListener('pointerup', () => { this.drag = null; });
  }

  private moveDrag(e: PointerEvent) {
    if (!this.drag) return;
    const s = store.state;
    const a = s.artifacts[this.drag.id];
    const ray = this.rayFromEvent(e);
    // 与过器物中心的水平面相交
    const dy = ray.direction.y;
    if (Math.abs(dy) < 1e-5) return;
    const t = (a.y - ray.origin.y) / dy;
    if (t < 0) return;
    const p = ray.origin.clone().add(ray.direction.clone().mulScalar(t));
    const hw = TOMB.width / 2 - 0.12, hl = TOMB.length / 2 - 0.12;
    store.moveTo(
      this.drag.id,
      pc.math.clamp(p.x, -hw, hw),
      pc.math.clamp(p.z, -hl, hl),
    );
  }

  private rotateDrag(e: PointerEvent) {
    if (!this.drag) return;
    const s = store.state;
    const step = s.snapStep;
    const raw = this.drag.startAz + (e.clientX - this.drag.startX) * 0.35;
    const snapped = Math.round(raw / step) * step;
    store.setAzimuth(this.drag.id, snapped);
  }
}
