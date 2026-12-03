import { describe, expect, it } from 'vitest';
import { importProjectJson, importShotsCsv } from '../src/importers';

describe('导入器(功能 1 数据入口)', () => {
  it('JSON 导入:补全缺省安全边距并过滤孤儿块', () => {
    const data = importProjectJson(JSON.stringify({
      name: 'p',
      fps: 25,
      shots: [{ id: 's1', code: 'SC-01', name: 'a', startFrame: 0, endFrame: 25, width: 1920, height: 1080 }],
      blocks: [
        { id: 'b1', shotId: 's1', kind: 'narration', text: '旁白' },
        { id: 'b2', shotId: 'ghost', kind: 'subtitle', text: '孤儿' },
      ],
    }));
    expect(data.shots[0].safeMarginX).toBe(192);
    expect(data.blocks).toHaveLength(1);
    expect(data.blocks[0].maxLines).toBe(3);
  });

  it('JSON 导入对坏数据抛错而不是崩溃', () => {
    expect(() => importProjectJson('{')).toThrow();
    expect(() => importProjectJson('{}')).toThrow(/shots/);
  });

  it('CSV 导入:同 code 多行归入同一镜头,时间码与帧号都可解析', () => {
    const csv = [
      'code,name,start,end,camera,text,kind,character',
      'SC-01,开场,0,00:00:01:00,push-in,你好世界,subtitle,林夏',
      'SC-01,开场,0,00:00:01:00,push-in,这是旁白,narration,',
      'SC-02,转场,25,50,static,提示文字,ui-hint,',
    ].join('\n');
    const { shots, blocks } = importShotsCsv(csv, 25);
    expect(shots).toHaveLength(2);
    expect(shots[0].endFrame).toBe(25);
    expect(blocks).toHaveLength(3);
    expect(blocks[0].shotId).toBe(shots[0].id);
    expect(blocks[2].kind).toBe('ui-hint');
  });

  it('CSV 缺少必需列时抛错', () => {
    expect(() => importShotsCsv('a,b\n1,2', 25)).toThrow(/start/);
  });

  it('CSV 支持引号包裹的逗号字段', () => {
    const csv = 'code,start,end,text\nSC-01,0,25,"你好,世界"';
    const { blocks } = importShotsCsv(csv, 25);
    expect(blocks[0].text).toBe('你好,世界');
  });
});
