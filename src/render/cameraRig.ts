import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CutState, ViewPreset } from '../types';

/**
 * 四个登记视点。每个视点同时记录剖切状态,切换时相机走平滑
 * 三次缓动路径,剖切位置随视点一起恢复。
 */
export const VIEW_PRESETS: ViewPreset[] = [
  {
    id: 'mouth',
    name: '墓道口正视',
    camera: { position: [0, 0.6, -13.5], target: [0, 0.4, -2] },
    cut: {
      mode: 'longitudinal',
      longitudinalX: 0,
      longitudinalKeep: 'positive',
      transverseZ: 2,
      transverseKeep: 'positive',
    },
  },
  {
    id: 'topdown',
    name: '室内俯视',
    camera: { position: [0.2, 11.5, 2.5], target: [0, 0, 2.5] },
    cut: {
      mode: 'none',
      longitudinalX: 0,
      longitudinalKeep: 'positive',
      transverseZ: 2,
      transverseKeep: 'positive',
    },
  },
  {
    id: 'transverse',
    name: '横剖侧看',
    camera: { position: [8.5, 2.6, 2.2], target: [0, 1.4, 2.2] },
    cut: {
      mode: 'transverse',
      longitudinalX: 0,
      longitudinalKeep: 'positive',
      transverseZ: 2.2,
      transverseKeep: 'positive',
    },
  },
  {
    id: 'dome',
    name: '穹窿顶仰视',
    camera: { position: [0, 0.9, 3.2], target: [0, 4.6, 3.0] },
    cut: {
      mode: 'none',
      longitudinalX: 0,
      longitudinalKeep: 'positive',
      transverseZ: 2,
      transverseKeep: 'positive',
    },
  },
];

const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export class CameraRig {
  readonly controls: OrbitControls;
  private tween: {
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    start: number;
    duration: number;
  } | null = null;
  /** 视点切换过程中剖切状态的插值回调(切点平滑跟随) */
  onCutInterp: ((cut: CutState, t: number) => void) | null = null;
  private cutFrom: CutState | null = null;
  private cutTo: CutState | null = null;

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement) {
    this.controls = new OrbitControls(camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxDistance = 26;
    this.controls.minDistance = 0.8;
    this.controls.maxPolarAngle = Math.PI * 0.92;
    this.controls.target.set(0, 0.6, 0);
  }

  flyTo(preset: ViewPreset, durationMs = 1100): { cut: CutState } {
    const cam = this.controls.object as THREE.PerspectiveCamera;
    this.tween = {
      fromPos: cam.position.clone(),
      toPos: new THREE.Vector3(...preset.camera.position),
      fromTarget: this.controls.target.clone(),
      toTarget: new THREE.Vector3(...preset.camera.target),
      start: performance.now(),
      duration: durationMs,
    };
    return { cut: structuredClone(preset.cut) };
  }

  /** 带切点插值的飞行;from 为当前剖切状态。 */
  flyToWithCut(preset: ViewPreset, current: CutState, durationMs = 1100): CutState {
    this.cutFrom = structuredClone(current);
    this.cutTo = structuredClone(preset.cut);
    this.flyTo(preset, durationMs);
    return structuredClone(preset.cut);
  }

  update(): void {
    if (this.tween) {
      const t = Math.min(1, (performance.now() - this.tween.start) / this.tween.duration);
      const k = easeInOutCubic(t);
      const cam = this.controls.object as THREE.PerspectiveCamera;
      cam.position.lerpVectors(this.tween.fromPos, this.tween.toPos, k);
      this.controls.target.lerpVectors(this.tween.fromTarget, this.tween.toTarget, k);
      if (this.onCutInterp && this.cutFrom && this.cutTo) {
        const interp: CutState = {
          ...this.cutTo,
          mode: t < 0.5 ? this.cutFrom.mode : this.cutTo.mode,
          longitudinalX: THREE.MathUtils.lerp(this.cutFrom.longitudinalX, this.cutTo.longitudinalX, k),
          transverseZ: THREE.MathUtils.lerp(this.cutFrom.transverseZ, this.cutTo.transverseZ, k),
        };
        this.onCutInterp(interp, t);
      }
      if (t >= 1) {
        this.tween = null;
        this.cutFrom = null;
        this.cutTo = null;
      }
    }
    this.controls.update();
  }

  get flying(): boolean {
    return this.tween !== null;
  }

  dispose(): void {
    this.controls.dispose();
  }
}
