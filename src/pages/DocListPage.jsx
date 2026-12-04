import React, { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PROJECTS, ROLES, STATUS, fmtTime, useStore } from '../store.jsx';
import { buildSamplePdf } from '../samplePdf.js';
import { buildSampleSheet } from '../sampleData.js';

const ACCEPT = '.pdf,.xlsx,.xls,.csv';

export default function DocListPage() {
  const { docs, addDocument, setStatus, setProject, role } = useStore();
  const navigate = useNavigate();
  const fileRef = useRef(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [projectFilter, setProjectFilter] = useState('all');
  const [busy, setBusy] = useState('');

  const filtered = useMemo(
    () =>
      docs.filter(
        (d) =>
          (statusFilter === 'all' || d.status === statusFilter) &&
          (projectFilter === 'all' || d.project === projectFilter)
      ),
    [docs, statusFilter, projectFilter]
  );

  const onFiles = (files) => {
    for (const f of files) {
      const isPdf = /\.pdf$/i.test(f.name);
      const isSheet = /\.(xlsx|xls|csv)$/i.test(f.name);
      if (!isPdf && !isSheet) continue;
      f.arrayBuffer().then((buf) => {
        addDocument(
          { name: f.name, type: isPdf ? 'pdf' : 'sheet', project: PROJECTS[0], meta: isPdf ? {} : {} },
          buf
        );
      });
    }
  };

  const makeSamples = async () => {
    setBusy('正在生成 220 页示例手册…');
    await new Promise((r) => setTimeout(r, 30));
    const pdfBytes = buildSamplePdf(220);
    addDocument(
      { name: '2026夏季营地对抗赛-对战手册.pdf', type: 'pdf', project: '障碍竞速', meta: { numPages: 220, corruptPages: [87] } },
      pdfBytes.buffer
    );
    setBusy('正在生成 3 万行示例战绩表…');
    await new Promise((r) => setTimeout(r, 30));
    const sheetBuf = buildSampleSheet(30000);
    addDocument(
      { name: '选手战绩明细-30000行.xlsx', type: 'sheet', project: '团队协作赛', meta: { rows: 30000 } },
      sheetBuf
    );
    setBusy('');
  };

  const openDoc = (d) => navigate(d.type === 'pdf' ? `/pdf/${d.id}` : `/sheet/${d.id}`);

  return (
    <div className="page">
      <div className="panel toolbar">
        <button className="btn primary" onClick={() => fileRef.current?.click()}>
          ＋ 上传资料(PDF / 表格)
        </button>
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPT}
          multiple
          style={{ display: 'none' }}
          onChange={(e) => {
            onFiles([...e.target.files]);
            e.target.value = '';
          }}
        />
        <button className="btn" onClick={makeSamples} disabled={!!busy}>
          生成示例数据
        </button>
        {busy && <span className="muted">{busy}</span>}
        <span className="spacer" />
        <label className="muted">状态</label>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">全部</option>
          {Object.values(STATUS).map((s) => (
            <option key={s.key} value={s.key}>{s.label}</option>
          ))}
        </select>
        <label className="muted">项目</label>
        <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
          <option value="all">全部项目</option>
          {PROJECTS.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
      </div>

      {docs.length === 0 ? (
        <div className="panel empty">
          <div className="icon">🗂️</div>
          <div>资料库为空。上传对战手册 PDF 与战绩明细表格,或点击「生成示例数据」体验。</div>
        </div>
      ) : (
        <div className="doc-grid">
          {filtered.map((d) => {
            const st = STATUS[d.status];
            return (
              <div key={d.id} className="panel doc-card">
                <div className="doc-card-head">
                  <div className={`doc-type-icon ${d.type}`}>{d.type === 'pdf' ? '📕' : '📊'}</div>
                  <div style={{ minWidth: 0 }}>
                    <div className="doc-name">{d.name}</div>
                    <div className="doc-sub">
                      {d.type === 'pdf' ? '对战手册' : '战绩明细'} · 上传于 {fmtTime(d.uploadedAt)}
                    </div>
                  </div>
                </div>
                <div className="doc-card-meta">
                  <span className={`tag ${st.key}`}>{st.label}</span>
                  <span>批注 {d.annotations.length} 条</span>
                  <span>最后修改:{d.lastModifiedBy || '—'}</span>
                  <span>{fmtTime(d.lastModifiedAt)}</span>
                </div>
                <div className="doc-card-foot">
                  <select value={d.project} onChange={(e) => setProject(d.id, e.target.value)} title="所属项目">
                    {PROJECTS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                  <span className="spacer" style={{ flex: 1 }} />
                  {d.status !== 'archived' && role === 'supervisor' && (
                    <button
                      className="btn small"
                      onClick={() => setStatus(d.id, 'archived', ROLES[role].label)}
                      title="归档后不再出现在待办中"
                    >
                      归档
                    </button>
                  )}
                  {d.status === 'archived' && role === 'supervisor' && (
                    <button className="btn small" onClick={() => setStatus(d.id, d.annotations.length ? 'annotated' : 'pending', ROLES[role].label)}>
                      取消归档
                    </button>
                  )}
                  <button className="btn small primary" onClick={() => openDoc(d)}>
                    打开审阅
                  </button>
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="panel empty" style={{ gridColumn: '1 / -1' }}>
              <div className="icon">🔍</div>
              <div>当前筛选条件下没有资料</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
