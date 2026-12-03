import { DEFAULT_STYLE, NARRATION_STYLE, UI_HINT_STYLE } from './constants';
import type {
  BlockKind,
  BlockStyle,
  ProjectData,
  Shot,
  SubtitleBlock,
  TransitionConfig,
} from './types';
import { parseFrameInput } from './utils/time';
import { uid } from './utils/misc';

/** 导入 JSON 分镜/镜头表并做容错校验 */
export function importProjectJson(raw: string): ProjectData {
  const data = JSON.parse(raw) as Partial<ProjectData>;
  if (!Array.isArray(data.shots)) throw new Error('JSON 中缺少 shots 数组');
  const fps = typeof data.fps === 'number' && data.fps > 0 ? data.fps : 25;

  const shots: Shot[] = data.shots.map((s, i) => normalizeShot(s, i));
  const knownShotIds = new Set(shots.map((s) => s.id));

  const rawBlocks = Array.isArray(data.blocks) ? data.blocks : [];
  const blocks: SubtitleBlock[] = rawBlocks
    .filter((b) => b && knownShotIds.has(b.shotId))
    .map((b) => normalizeBlock(b, shots, fps));

  return {
    name: typeof data.name === 'string' && data.name ? data.name : '导入的项目',
    fps,
    shots,
    blocks,
  };
}

function normalizeShot(s: Partial<Shot>, index: number): Shot {
  const width = numOr(s.width, 1920);
  const height = numOr(s.height, 1080);
  const startFrame = numOr(s.startFrame, 0);
  const endFrame = Math.max(startFrame + 1, numOr(s.endFrame, startFrame + 25));
  return {
    id: typeof s.id === 'string' ? s.id : uid('shot'),
    code: strOr(s.code, `SC-${String(index + 1).padStart(2, '0')}`),
    name: strOr(s.name, `镜头 ${index + 1}`),
    startFrame,
    endFrame,
    width,
    height,
    safeMarginX: numOr(s.safeMarginX, Math.round(width * 0.1)),
    safeMarginY: numOr(s.safeMarginY, Math.round(height * 0.1)),
    camera: s.camera ?? 'static',
    cameraAmount: numOr(s.cameraAmount, 0.12),
    transition: normalizeTransition(s.transition),
  };
}

function normalizeBlock(b: Partial<SubtitleBlock>, shots: Shot[], fps: number): SubtitleBlock {
  const shot = shots.find((s) => s.id === b.shotId)!;
  const kind: BlockKind = b.kind === 'narration' || b.kind === 'ui-hint' ? b.kind : 'subtitle';
  const baseStyle =
    kind === 'narration' ? NARRATION_STYLE : kind === 'ui-hint' ? UI_HINT_STYLE : DEFAULT_STYLE;
  const style: BlockStyle = { ...baseStyle, ...(b.style ?? {}) };
  const startFrame = clampNum(numOr(b.startFrame, shot.startFrame), shot.startFrame, shot.endFrame - 1);
  const endFrame = clampNum(numOr(b.endFrame, Math.min(shot.endFrame, startFrame + fps)), startFrame + 1, shot.endFrame);
  return {
    id: typeof b.id === 'string' ? b.id : uid('blk'),
    shotId: shot.id,
    kind,
    character: b.character,
    text: strOr(b.text, ''),
    startFrame,
    endFrame,
    x: numOr(b.x, shot.safeMarginX),
    y: numOr(b.y, shot.height - shot.safeMarginY - 80),
    width: numOr(b.width, shot.width - shot.safeMarginX * 2),
    style,
    offsetFrames: numOr(b.offsetFrames, 0),
    locked: Boolean(b.locked),
    maxLines: kind === 'narration' ? 3 : numOr(b.maxLines, 2),
    transition: b.transition ? normalizeTransition(b.transition) : undefined,
  };
}

function normalizeTransition(t?: Partial<TransitionConfig>): TransitionConfig {
  return {
    type: t?.type ?? 'fade',
    inFrames: numOr(t?.inFrames, 8),
    outFrames: numOr(t?.outFrames, 8),
  };
}

/**
 * CSV 镜头表,表头示例:
 * code,name,start,end,width,height,camera,text,kind,character
 * start/end 支持帧号或 HH:MM:SS:FF 时间码
 */
export function importShotsCsv(raw: string, fps: number): { shots: Shot[]; blocks: SubtitleBlock[] } {
  const rows = parseCsv(raw);
  if (rows.length < 2) throw new Error('CSV 内容为空或缺少表头');
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const idx = (name: string) => header.indexOf(name);

  const iCode = idx('code');
  const iName = idx('name');
  const iStart = idx('start');
  const iEnd = idx('end');
  const iWidth = idx('width');
  const iHeight = idx('height');
  const iCamera = idx('camera');
  const iText = idx('text');
  const iKind = idx('kind');
  const iChar = idx('character');

  if (iStart === -1 || iEnd === -1) throw new Error('CSV 必须包含 start、end 两列');

  const shots: Shot[] = [];
  const blocks: SubtitleBlock[] = [];
  const shotIdByCode = new Map<string, string>();

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (row.every((c) => !c.trim())) continue;
    const code = iCode >= 0 ? row[iCode]?.trim() || `SC-${String(r).padStart(2, '0')}` : `SC-${String(r).padStart(2, '0')}`;
    let shotId = shotIdByCode.get(code);
    if (!shotId) {
      const startFrame = parseFrameInput(row[iStart] ?? '0', fps) ?? 0;
      const endFrame = Math.max(startFrame + 1, parseFrameInput(row[iEnd] ?? String(startFrame + fps), fps) ?? startFrame + fps);
      const width = Number(row[iWidth]) || 1920;
      const height = Number(row[iHeight]) || 1080;
      const shot: Shot = {
        id: uid('shot'),
        code,
        name: iName >= 0 ? row[iName]?.trim() || code : code,
        startFrame,
        endFrame,
        width,
        height,
        safeMarginX: Math.round(width * 0.1),
        safeMarginY: Math.round(height * 0.1),
        camera: (row[iCamera] as Shot['camera']) || 'static',
        cameraAmount: 0.12,
        transition: { type: 'fade', inFrames: 8, outFrames: 8 },
      };
      shots.push(shot);
      shotId = shot.id;
      shotIdByCode.set(code, shotId);
    }

    if (iText >= 0 && row[iText]?.trim()) {
      const shot = shots.find((s) => s.id === shotId)!;
      const kind: BlockKind =
        row[iKind]?.trim() === 'narration' ? 'narration' :
        row[iKind]?.trim() === 'ui-hint' ? 'ui-hint' : 'subtitle';
      const baseStyle = kind === 'narration' ? NARRATION_STYLE : kind === 'ui-hint' ? UI_HINT_STYLE : DEFAULT_STYLE;
      blocks.push({
        id: uid('blk'),
        shotId,
        kind,
        character: iChar >= 0 ? row[iChar]?.trim() || undefined : undefined,
        text: row[iText].trim(),
        startFrame: shot.startFrame,
        endFrame: shot.endFrame,
        x: shot.safeMarginX + (shot.width - shot.safeMarginX * 2) * 0.2,
        y: shot.height - shot.safeMarginY - 80,
        width: (shot.width - shot.safeMarginX * 2) * 0.6,
        style: { ...baseStyle },
        offsetFrames: 0,
        locked: false,
        maxLines: kind === 'narration' ? 3 : 2,
      });
    }
  }

  if (shots.length === 0) throw new Error('CSV 未解析出任何镜头');
  return { shots, blocks };
}

/** 极简 CSV 解析,支持双引号包裹与转义 "" */
function parseCsv(raw: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const text = raw.replace(/^﻿/, '');

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function exportProjectJson(data: ProjectData): string {
  return JSON.stringify(data, null, 2);
}

function numOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}
function strOr(v: unknown, fallback: string): string {
  return typeof v === 'string' && v ? v : fallback;
}
function clampNum(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
