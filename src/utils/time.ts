/** 帧 <-> 时间码 换算,时间码格式 HH:MM:SS:FF */

export function frameToTimecode(frame: number, fps: number): string {
  if (frame < 0) return '-' + frameToTimecode(-frame, fps);
  const totalSeconds = Math.floor(frame / fps);
  const ff = frame % fps;
  const ss = totalSeconds % 60;
  const mm = Math.floor(totalSeconds / 60) % 60;
  const hh = Math.floor(totalSeconds / 3600);
  return [hh, mm, ss].map((n) => String(n).padStart(2, '0')).join(':') +
    ':' + String(ff).padStart(2, '0');
}

export function timecodeToFrame(tc: string, fps: number): number | null {
  const m = tc.trim().match(/^(\d+):(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/);
  if (!m) return null;
  const [, h, mm, ss, ff] = m;
  return Number(h) * 3600 * fps + Number(mm) * 60 * fps + Number(ss) * fps +
    (ff ? Number(ff) : 0);
}

export function formatFrameLabel(frame: number, fps: number): string {
  return `${frameToTimecode(frame, fps)} (f${frame})`;
}

/** 把任意输入解析成帧数:纯数字按帧,否则按时间码 */
export function parseFrameInput(input: string, fps: number): number | null {
  const trimmed = input.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return timecodeToFrame(trimmed, fps);
}
