/* 示例手册生成:手写最小 PDF,使用预定义 CID 字体 STSong-Light,     */
/* 无需嵌入字体即可显示中文(pdf.js 通过 /cmaps 解析 UniGB-UCS2-H)。 */
/* 独立成模块,不依赖 Vite 语法,便于 Node 侧自测。                  */

function utf16beHex(str) {
  let hex = '';
  for (let i = 0; i < str.length; i++) {
    hex += str.charCodeAt(i).toString(16).padStart(4, '0');
  }
  return hex.toUpperCase();
}

/**
 * 生成一份 numPages 页的示例对战手册 PDF,返回 Uint8Array。
 */
export function buildSamplePdf(numPages = 220, opts = {}) {
  const { title = '营地对抗竞技 · 对战手册' } = opts;
  const lines = [
    '第一章 总则与赛场规范',
    '第二章 障碍竞速项目细则',
    '第三章 定向越野打卡规则',
    '第四章 团队协作赛评分标准',
    '第五章 射击模拟安全条例',
    '第六章 争议申诉与裁判流程',
  ];
  const keywords = ['暂停', '申诉', '犯规', '加时', '弃权', '医疗'];

  const objects = []; // {id, body}
  const addObj = (body) => {
    objects.push(body);
    return objects.length; // 1-based object id
  };

  // 字体对象(所有页共享):FontDescriptor + CIDFont + Type0,均为间接对象
  const fontDescId = addObj(
    `<< /Type /FontDescriptor /FontName /STSong-Light /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 700 /StemV 80 >>`
  );
  const cidFontId = addObj(
    `<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 2 >> /FontDescriptor ${fontDescId} 0 R /DW 1000 >>`
  );
  const fontId = addObj(
    `<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [ ${cidFontId} 0 R ] >>`
  );

  const pageIds = [];
  const contentIds = [];
  // 先占位:Pages 对象与 Catalog 最后写
  for (let p = 1; p <= numPages; p++) {
    const pageLines = [];
    pageLines.push(`${title}`);
    pageLines.push(`第 ${p} 页 / 共 ${numPages} 页`);
    const chapter = lines[p % lines.length];
    pageLines.push(chapter);
    for (let i = 0; i < 14; i++) {
      const kw = keywords[(p * 7 + i * 3) % keywords.length];
      pageLines.push(
        `${p}.${i + 1} 参赛队伍须遵守赛场纪律,涉及${kw}情形时由当值裁判依据本章第 ${(p % 9) + 1} 条裁定,赛务组记录归档。`
      );
    }
    const parts = ['BT', '/F1 16 Tf', '72 780 Td', '16 TL'];
    pageLines.forEach((ln, idx) => {
      if (idx === 1) parts.push('/F1 11 Tf');
      if (idx === 3) parts.push('/F1 10 Tf');
      parts.push(`<${utf16beHex(ln)}> Tj`);
      parts.push('T*');
    });
    parts.push('ET');
    const stream = parts.join('\n');
    const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    contentIds.push(contentId);
    // Page 对象稍后补 parent,先记录 id
    const pageId = objects.length + 1;
    pageIds.push(pageId);
    objects.push(null); // 占位
  }

  const kids = pageIds.map((id) => `${id} 0 R`).join(' ');
  const pagesId = addObj(null); // 占位
  for (let i = 0; i < pageIds.length; i++) {
    objects[pageIds[i] - 1] =
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentIds[i]} 0 R >>`;
  }
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${kids}] /Count ${pageIds.length} >>`;
  const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  // 序列化 + xref
  let out = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefPos = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return new TextEncoder().encode(out);
}
