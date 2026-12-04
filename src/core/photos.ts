// 现地勘察照片：运行时按勘察数据“重绘”的纪实风格照片。
// 关键：照片相机的站位/方位/机高/视场与 SceneController 的“方位对照”相机完全一致
// （共用 createPhotoCamera），并把植被/地形投影为标注点，保证“翻照片对方位”时
// 照片上的地物与 3D 重建场景逐一对得上。
import * as THREE from 'three';
import { VEGETATION, VEG_CLASS_STYLE } from './surveyData';
import { terrainHeight } from './netModel';
import { seededRandom } from './pattern';
import type { PhotoMarker, SurveyPhoto, VegetationObject } from './types';

export const PHOTO_W = 1280;
export const PHOTO_H = 800;

/** 由照片记录构造 three 相机（方位/机高/视场），供照片绘制与 3D 方位对照共用 */
export function createPhotoCamera(photo: SurveyPhoto, aspect = PHOTO_W / PHOTO_H): THREE.PerspectiveCamera {
  const camGround = terrainHeight(photo.camE, photo.camN);
  const camY = camGround + photo.camHeightAGL;
  const cam = new THREE.PerspectiveCamera(
    THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(photo.fov / 2)) / aspect)),
    aspect,
    0.1,
    400,
  );
  cam.position.set(photo.camE, camY, -photo.camN);
  const theta = THREE.MathUtils.degToRad(photo.bearing);
  // 沿方位角前方 25m 取注视点，略俯视
  const tx = photo.camE + Math.sin(theta) * 25;
  const tn = photo.camN + Math.cos(theta) * 25;
  const ty = camY - 0.35;
  cam.lookAt(new THREE.Vector3(tx, ty, -tn));
  cam.updateProjectionMatrix();
  // 关键：立即更新世界矩阵与 matrixWorldInverse，供照片绘制中的投影计算使用
  cam.updateMatrixWorld(true);
  return cam;
}

interface Proj {
  x: number;
  y: number;
  /** 相机空间深度（沿视线） */
  depth: number;
  visible: boolean;
}

function project(cam: THREE.PerspectiveCamera, x: number, y: number, z: number): Proj {
  const v = new THREE.Vector3(x, y, z);
  const p = v.clone().project(cam);
  // 相机前方判定：用相机矩阵
  const camSpace = v.clone().applyMatrix4(cam.matrixWorldInverse);
  const depth = -camSpace.z;
  return {
    x: (p.x * 0.5 + 0.5) * PHOTO_W,
    y: (-p.y * 0.5 + 0.5) * PHOTO_H,
    depth,
    visible: depth > 0 && p.z < 1,
  };
}

function sunDirection(photo: SurveyPhoto): THREE.Vector3 {
  const az = THREE.MathUtils.degToRad(photo.lighting.sunAz);
  const el = THREE.MathUtils.degToRad(photo.lighting.sunEl);
  return new THREE.Vector3(
    Math.cos(el) * Math.sin(az),
    Math.sin(el),
    -Math.cos(el) * Math.cos(az),
  ).normalize();
}

function paintSky(ctx: CanvasRenderingContext2D, photo: SurveyPhoto, cam: THREE.PerspectiveCamera): void {
  const l = photo.lighting;
  let top: string;
  let horizon: string;
  if (l.weather === '阴') {
    top = '#aeb8c0';
    horizon = '#d6dbde';
  } else if (l.weather === '多云') {
    top = '#7f9dbf';
    horizon = '#d7e2ec';
  } else {
    top = '#4f86c6';
    horizon = '#cfe2f3';
  }
  const g = ctx.createLinearGradient(0, 0, 0, PHOTO_H * 0.72);
  g.addColorStop(0, top);
  g.addColorStop(1, horizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, PHOTO_W, PHOTO_H);

  // 太阳与光晕（按光照方位投影）
  if (l.weather !== '阴') {
    const sunPos = cam.position.clone().add(sunDirection(photo).multiplyScalar(120));
    const sp = project(cam, sunPos.x, sunPos.y, sunPos.z);
    if (sp.visible) {
      const r = l.weather === '多云' ? 120 : 90;
      const glow = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, r);
      glow.addColorStop(0, 'rgba(255,246,214,0.95)');
      glow.addColorStop(0.18, 'rgba(255,240,190,0.55)');
      glow.addColorStop(1, 'rgba(255,240,190,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sp.x - r, sp.y - r, r * 2, r * 2);
      ctx.fillStyle = 'rgba(255,252,235,0.95)';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, l.weather === '多云' ? 16 : 22, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // 阴天云层亮带
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.ellipse(PHOTO_W * (0.1 + i * 0.14), 90 + (i % 3) * 46, 220, 34, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** 沿视向在指定距离采样地形高程，画山脊剪影 */
function paintRidge(
  ctx: CanvasRenderingContext2D,
  photo: SurveyPhoto,
  cam: THREE.PerspectiveCamera,
  distance: number,
  color: string,
  baseY: number,
  seed: string,
): void {
  const theta = THREE.MathUtils.degToRad(photo.bearing);
  const hHalf = THREE.MathUtils.degToRad(photo.fov / 2);
  const cols = 96;
  ctx.beginPath();
  ctx.moveTo(0, PHOTO_H);
  for (let i = 0; i <= cols; i++) {
    const t = -1 + (2 * i) / cols;
    const ang = theta + t * hHalf;
    const e = photo.camE + Math.sin(ang) * distance;
    const n = photo.camN + Math.cos(ang) * distance;
    const h = terrainHeight(e, n);
    // 叠加远处林冠起伏（勘察区背景林）
    const rnd = seededRandom(seed + i)();
    const canopy = 1.6 + rnd * 2.6;
    const p = project(cam, e, h + canopy, -n);
    const y = p.visible ? p.y : baseY;
    ctx.lineTo(p.x, Math.min(y, PHOTO_H * 0.8));
  }
  ctx.lineTo(PHOTO_W, PHOTO_H);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function paintGround(ctx: CanvasRenderingContext2D, photo: SurveyPhoto, cam: THREE.PerspectiveCamera): void {
  // 地面整体渐变（屏幕下半）
  const g = ctx.createLinearGradient(0, PHOTO_H * 0.42, 0, PHOTO_H);
  if (photo.lighting.weather === '阴') {
    g.addColorStop(0, '#7d8566');
    g.addColorStop(1, '#4c5538');
  } else {
    g.addColorStop(0, '#8a9459');
    g.addColorStop(1, '#55603a');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, PHOTO_H * 0.4, PHOTO_W, PHOTO_H * 0.6);

  // 地形测量网格线投影（淡），体现“照测量数据摆”
  ctx.strokeStyle = 'rgba(40,50,30,0.28)';
  ctx.lineWidth = 1;
  const gridVals = [-12, -6, 0, 6, 12];
  for (const gv of gridVals) {
    // 固定 e 的测线
    ctx.beginPath();
    let started = false;
    for (let n = -14; n <= 14; n += 1) {
      const h = terrainHeight(gv, n);
      const p = project(cam, gv, h + 0.02, -n);
      if (p.visible && p.y > PHOTO_H * 0.35) {
        if (!started) {
          ctx.moveTo(p.x, p.y);
          started = true;
        } else ctx.lineTo(p.x, p.y);
      } else started = false;
    }
    ctx.stroke();
    // 固定 n 的测线
    ctx.beginPath();
    started = false;
    for (let e = -14; e <= 14; e += 1) {
      const h = terrainHeight(e, gv);
      const p = project(cam, e, h + 0.02, -gv);
      if (p.visible && p.y > PHOTO_H * 0.35) {
        if (!started) {
          ctx.moveTo(p.x, p.y);
          started = true;
        } else ctx.lineTo(p.x, p.y);
      } else started = false;
    }
    ctx.stroke();
  }
}

/** 画一株植被的照片化形象（多圆簇），返回标注点 */
function paintVegetation(
  ctx: CanvasRenderingContext2D,
  cam: THREE.PerspectiveCamera,
  veg: VegetationObject,
): PhotoMarker[] {
  const style = VEG_CLASS_STYLE[veg.cls];
  const ground = terrainHeight(veg.e, veg.n);
  const isTree = !veg.cls.startsWith('shrub');
  const topY = isTree ? ground + (veg.crownCenterAGL ?? veg.height * 0.6) + (veg.crownRadiusY ?? veg.radius) : ground + veg.height;
  const midY = isTree ? ground + (veg.crownCenterAGL ?? veg.height * 0.6) : ground + veg.height * 0.55;
  const base = project(cam, veg.e, ground, -veg.n);
  const top = project(cam, veg.e, topY, -veg.n);
  const mid = project(cam, veg.e, midY, -veg.n);
  const depth = base.depth || 10;
  const scale = PHOTO_H / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * depth); // 像素/米
  const rnd = seededRandom(veg.id + 'photo');

  if (base.visible && top.visible) {
    // 落地阴影
    ctx.fillStyle = 'rgba(20,28,14,0.28)';
    ctx.beginPath();
    ctx.ellipse(base.x, base.y + 3, veg.radius * scale * 1.15, veg.radius * scale * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isTree) {
      // 树干
      const trunkH = (midY - ground) * scale;
      const trunkW = Math.max(3, 0.28 * scale);
      ctx.fillStyle = '#5a4632';
      ctx.fillRect(base.x - trunkW / 2, base.y - trunkH, trunkW, trunkH);
      // 树冠簇
      const crownR = (veg.crownRadiusY ?? veg.radius) * scale;
      const cx = mid.x;
      const cy = mid.y;
      const circles = 11;
      for (let i = 0; i < circles; i++) {
        const ang = rnd() * Math.PI * 2;
        const rr = rnd() * crownR * 0.7;
        const px = cx + Math.cos(ang) * rr * (veg.radius / (veg.crownRadiusY ?? veg.radius) || 1);
        const py = cy + Math.sin(ang) * rr * 0.8;
        const cr = crownR * (0.32 + rnd() * 0.3);
        const grad = ctx.createRadialGradient(px - cr * 0.3, py - cr * 0.3, cr * 0.1, px, py, cr);
        grad.addColorStop(0, style.photoLight);
        grad.addColorStop(1, style.photoDark);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, cr, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // 灌木：低矮多团簇
      const hPx = veg.height * scale;
      const wPx = veg.radius * scale * 1.5;
      const circles = 9;
      for (let i = 0; i < circles; i++) {
        const px = base.x + (rnd() - 0.5) * wPx * 1.5;
        const py = base.y - rnd() * hPx * 0.85;
        const cr = (0.28 + rnd() * 0.3) * Math.max(hPx, wPx * 0.5);
        const grad = ctx.createRadialGradient(px - cr * 0.3, py - cr * 0.35, cr * 0.1, px, py, cr);
        grad.addColorStop(0, style.photoLight);
        grad.addColorStop(1, style.photoDark);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, cr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const markers: PhotoMarker[] = [];
  if (top.visible) {
    markers.push({
      id: `${veg.id}-top`,
      label: `${veg.id} · 顶高 ${(topY - terrainHeight(veg.e, veg.n)).toFixed(1)}m`,
      x: top.x / PHOTO_W,
      y: top.y / PHOTO_H,
      refId: veg.id,
      kind: 'veg',
    });
  }
  if (base.visible) {
    markers.push({
      id: `${veg.id}-base`,
      label: `${veg.id} 基点`,
      x: base.x / PHOTO_W,
      y: base.y / PHOTO_H,
      refId: veg.id,
      kind: 'veg',
    });
  }
  return markers;
}

function addGrainAndVignette(ctx: CanvasRenderingContext2D, photo: SurveyPhoto): void {
  const rnd = seededRandom(photo.id + 'grain');
  const grain = photo.lighting.weather === '阴' ? 2600 : 1800;
  for (let i = 0; i < grain; i++) {
    const x = rnd() * PHOTO_W;
    const y = rnd() * PHOTO_H;
    const a = rnd() * 0.05;
    ctx.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    ctx.fillRect(x, y, 1.4, 1.4);
  }
  const v = ctx.createRadialGradient(
    PHOTO_W / 2, PHOTO_H / 2, PHOTO_H * 0.35,
    PHOTO_W / 2, PHOTO_H / 2, PHOTO_H * 0.85,
  );
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(10,15,8,0.32)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, PHOTO_W, PHOTO_H);
  // 光照色调统一
  if (photo.lighting.weather === '阴') {
    ctx.fillStyle = 'rgba(120,135,150,0.10)';
    ctx.fillRect(0, 0, PHOTO_W, PHOTO_H);
  } else if (photo.lighting.time >= '15:00') {
    ctx.fillStyle = 'rgba(255,190,110,0.07)';
    ctx.fillRect(0, 0, PHOTO_W, PHOTO_H);
  }
}

/** 渲染一张勘察照片并填充其标注点（幂等，缓存于 photo.canvas） */
export function ensurePhotoRendered(photo: SurveyPhoto): SurveyPhoto {
  if (photo.canvas) return photo;
  const canvas = document.createElement('canvas');
  canvas.width = PHOTO_W;
  canvas.height = PHOTO_H;
  const ctx = canvas.getContext('2d')!;
  const cam = createPhotoCamera(photo);

  paintSky(ctx, photo, cam);
  paintRidge(ctx, photo, cam, 62, 'rgba(122,146,158,0.55)', PHOTO_H * 0.5, photo.id + 'far');
  paintRidge(ctx, photo, cam, 34, 'rgba(96,122,96,0.75)', PHOTO_H * 0.55, photo.id + 'near');
  paintGround(ctx, photo, cam);

  // 植被按深度从远到近绘制
  const camPos = cam.position;
  const ordered = [...VEGETATION].sort((a, b) => {
    const da = Math.hypot(a.e - photo.camE, a.n - photo.camN);
    const db = Math.hypot(b.e - photo.camE, b.n - photo.camN);
    return db - da;
  });
  const markers: PhotoMarker[] = [];
  for (const veg of ordered) {
    markers.push(...paintVegetation(ctx, cam, veg));
  }
  // 中心方位十字标
  const center = project(cam, camPos.x + Math.sin(THREE.MathUtils.degToRad(photo.bearing)) * 25, camPos.y - 0.35, camPos.z - Math.cos(THREE.MathUtils.degToRad(photo.bearing)) * 25);
  if (center.visible) {
    markers.push({
      id: 'reticle',
      label: `拍摄方位 ${String(photo.bearing).padStart(3, '0')}°`,
      x: center.x / PHOTO_W,
      y: center.y / PHOTO_H,
      kind: 'reticle',
    });
  }
  addGrainAndVignette(ctx, photo);

  photo.canvas = canvas;
  photo.markers = markers;
  return photo;
}

/** 生成照片 dataURL（UI 缩略/查看用） */
export function photoDataUrl(photo: SurveyPhoto): string {
  ensurePhotoRendered(photo);
  return photo.canvas!.toDataURL('image/jpeg', 0.88);
}

const urlCache = new Map<string, string>();
/** 带缓存的照片 dataURL（面板频繁刷新时避免重复编码） */
export function photoThumbUrl(photo: SurveyPhoto): string {
  const cached = urlCache.get(photo.id);
  if (cached) return cached;
  const url = photoDataUrl(photo);
  urlCache.set(photo.id, url);
  return url;
}
