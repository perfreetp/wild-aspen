import * as pc from 'playcanvas';

/**
 * 自实现的轨道相机:左键(空白处)旋转,右键/中键平移,滚轮缩放。
 * 俯仰限制在略高于地平线到接近正俯视之间。
 */
export class OrbitCamera {
  target = new pc.Vec3(0, 0.6, 0);
  yaw = 35;        // 度
  pitch = 38;      // 度
  distance = 9;

  private dragging = false;
  private panning = false;
  private lastX = 0;
  private lastY = 0;

  constructor(private entity: pc.Entity, private canvas: HTMLCanvasElement) {
    canvas.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    this.apply();
  }

  /** 由交互层决定:本次按下是否让相机处理(返回 false 表示场景已开始拖拽器物) */
  canOrbit: (e: PointerEvent) => boolean = () => true;

  private onDown = (e: PointerEvent) => {
    if (e.button === 0 && this.canOrbit(e)) { this.dragging = true; }
    else if (e.button === 1 || e.button === 2) { this.panning = true; }
    else return;
    this.lastX = e.clientX; this.lastY = e.clientY;
    this.canvas.setPointerCapture(e.pointerId);
  };

  private onMove = (e: PointerEvent) => {
    const dx = e.clientX - this.lastX, dy = e.clientY - this.lastY;
    this.lastX = e.clientX; this.lastY = e.clientY;
    if (this.dragging) {
      this.yaw -= dx * 0.35;
      this.pitch = pc.math.clamp(this.pitch + dy * 0.3, 8, 85);
      this.apply();
    } else if (this.panning) {
      const k = this.distance * 0.0016;
      const yawRad = this.yaw * pc.math.DEG_TO_RAD;
      const right = new pc.Vec3(Math.cos(yawRad), 0, -Math.sin(yawRad));
      const fwd = new pc.Vec3(-Math.sin(yawRad), 0, -Math.cos(yawRad));
      this.target.add(right.mulScalar(-dx * k)).add(fwd.mulScalar(dy * k));
      this.apply();
    }
  };

  private onUp = () => { this.dragging = false; this.panning = false; };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.distance = pc.math.clamp(this.distance * (e.deltaY > 0 ? 1.12 : 0.89), 2.2, 24);
    this.apply();
  };

  /** 预设视角 */
  view(yaw: number, pitch: number, distance: number, tx = 0, ty = 0.6, tz = 0) {
    this.yaw = yaw; this.pitch = pitch; this.distance = distance;
    this.target.set(tx, ty, tz);
    this.apply();
  }

  apply() {
    const yawRad = this.yaw * pc.math.DEG_TO_RAD;
    const pitchRad = this.pitch * pc.math.DEG_TO_RAD;
    const cp = Math.cos(pitchRad);
    const pos = new pc.Vec3(
      this.target.x + this.distance * cp * Math.sin(yawRad),
      this.target.y + this.distance * Math.sin(pitchRad),
      this.target.z + this.distance * cp * Math.cos(yawRad),
    );
    this.entity.setPosition(pos);
    this.entity.lookAt(this.target);
  }
}
