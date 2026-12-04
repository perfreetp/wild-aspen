// 底图（实物照片 / 厂商图纸）导入与坐标变换辅助
import type { ImageLayer, Vec } from './types';

export function readImageFile(file: File): Promise<{ dataUrl: string; naturalW: number; naturalH: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const img = new Image();
      img.onload = () => resolve({ dataUrl, naturalW: img.naturalWidth, naturalH: img.naturalHeight });
      img.onerror = () => reject(new Error('图片解析失败'));
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

let seq = 0;
export function nextImageId(): string {
  seq += 1;
  return `img-${Date.now().toString(36)}-${seq}`;
}

/** 新建底图图层的默认变换：高度约铺到 1100mm 世界坐标，水平居中于琴轴 x=0 */
export function defaultImageTransform(naturalW: number, naturalH: number): Pick<ImageLayer, 'x' | 'y' | 'mmPerPx' | 'rotation'> {
  const mmPerPx = 1100 / Math.max(1, naturalH);
  const wMm = naturalW * mmPerPx;
  return { x: -wMm / 2, y: -460, mmPerPx, rotation: 0 };
}

/** 图像像素坐标 -> 世界 mm 坐标（与 Pixi Sprite 的 position/scale/rotation 一致，锚点左上角） */
export function imagePixelToWorld(img: ImageLayer, px: number, py: number): Vec {
  const c = Math.cos(img.rotation);
  const s = Math.sin(img.rotation);
  const lx = px * img.mmPerPx;
  const ly = py * img.mmPerPx;
  return { x: img.x + c * lx - s * ly, y: img.y + s * lx + c * ly };
}

/** 世界 mm 坐标 -> 图像自然像素坐标（标定用） */
export function imageWorldToPixel(img: ImageLayer, w: Vec): Vec {
  const dx = w.x - img.x;
  const dy = w.y - img.y;
  const c = Math.cos(-img.rotation);
  const s = Math.sin(-img.rotation);
  const lx = c * dx - s * dy;
  const ly = s * dx + c * dy;
  return { x: lx / img.mmPerPx, y: ly / img.mmPerPx };
}
