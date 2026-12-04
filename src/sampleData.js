import * as XLSX from 'xlsx';
import { PROJECTS } from './store.jsx';

const SURNAMES = '李王张刘陈杨赵黄周吴徐孙马朱胡郭何林罗郑梁谢宋唐许韩冯邓曹彭'.split('');
const GIVEN = '伟强磊军洋勇杰涛明超刚平辉鹏华飞鑫波斌宇浩凯健俊杰毅志强文成龙'.split('');
const TEAMS = ['雷霆队', '猎鹰队', '山猫队', '巨浪队', '磐石队', '疾风队', '铁拳队', '星火队', '苍狼队', '赤霄队', '玄甲队', '破晓队'];

function pick(arr, i) {
  return arr[i % arr.length];
}

/** 生成 3 万行示例选手战绩 xlsx,返回 ArrayBuffer */
export function buildSampleSheet(rowCount = 30000) {
  const headers = ['编号', '姓名', '队伍', '项目', '场次', '得分', '用时(秒)', '命中/完成率', '判罚', '裁判'];
  const rows = [headers];
  for (let i = 0; i < rowCount; i++) {
    const name = pick(SURNAMES, i * 13 + 5) + pick(GIVEN, i * 7 + 1) + (i % 3 === 0 ? pick(GIVEN, i * 11 + 3) : '');
    rows.push([
      `A${String(100000 + i)}`,
      name,
      pick(TEAMS, i * 17 + 2),
      pick(PROJECTS, i * 23 + 7),
      (i % 12) + 1,
      40 + ((i * 37) % 61),
      60 + ((i * 53) % 540),
      `${35 + ((i * 29) % 65)}%`,
      (i * 31) % 17 === 0 ? '警告' : (i * 31) % 41 === 0 ? '扣分' : '无',
      `裁判${(i % 8) + 1}`,
    ]);
  }
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '战绩明细');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return out;
}

/** 解析 xlsx ArrayBuffer -> { headers, rows } (分块让出主线程,onProgress 0~1) */
export async function parseSheet(buffer, onProgress) {
  onProgress?.(0.05, '读取工作簿…');
  await tick();
  const wb = XLSX.read(buffer, { type: 'array' });
  onProgress?.(0.35, '解析工作表…');
  await tick();
  const ws = wb.Sheets[wb.SheetNames[0]];
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
  onProgress?.(0.8, '整理数据…');
  await tick();
  const headers = (aoa[0] || []).map(String);
  const rows = aoa.slice(1);
  onProgress?.(1, '完成');
  return { headers, rows };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
