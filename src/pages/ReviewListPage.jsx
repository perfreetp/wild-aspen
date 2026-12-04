import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PROJECTS, STATUS, fmtTime, useStore } from '../store.jsx';

function exportCsv(rows) {
  const header = ['资料名称', '类型', '所属项目', '状态', '批注数量', '最后修改人', '最后修改时间', '上传时间'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [header.map(esc).join(',')];
  for (const d of rows) {
    lines.push(
      [
        d.name,
        d.type === 'pdf' ? '对战手册' : '战绩明细',
        d.project,
        STATUS[d.status].label,
        d.annotations.length,
        d.lastModifiedBy || '',
        d.lastModifiedAt ? fmtTime(d.lastModifiedAt) : '',
        fmtTime(d.uploadedAt),
      ]
        .map(esc)
        .join(',')
    );
  }
  // 加 BOM 让 Excel 正确识别 UTF-8
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `审阅清单_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ReviewListPage() {
  const { docs, role } = useStore();
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState('all');
  const [projectFilter, setProjectFilter] = useState('all');

  const filtered = useMemo(
    () =>
      docs.filter(
        (d) =>
          (statusFilter === 'all' || d.status === statusFilter) &&
          (projectFilter === 'all' || d.project === projectFilter)
      ),
    [docs, statusFilter, projectFilter]
  );

  const stats = useMemo(() => {
    const by = (k) => docs.filter((d) => d.status === k).length;
    return {
      total: docs.length,
      pending: by('pending'),
      annotated: by('annotated'),
      archived: by('archived'),
      anns: docs.reduce((s, d) => s + d.annotations.length, 0),
    };
  }, [docs]);

  return (
    <div className="page">
      <div className="stat-row">
        <div className="panel stat-card">
          <div className="muted">资料总数</div>
          <div className="stat-num">{stats.total}</div>
        </div>
        <div className="panel stat-card">
          <div className="muted">待审</div>
          <div className="stat-num" style={{ color: '#b45309' }}>{stats.pending}</div>
        </div>
        <div className="panel stat-card">
          <div className="muted">已标注</div>
          <div className="stat-num" style={{ color: '#1d4ed8' }}>{stats.annotated}</div>
        </div>
        <div className="panel stat-card">
          <div className="muted">已归档</div>
          <div className="stat-num" style={{ color: '#4b5563' }}>{stats.archived}</div>
        </div>
        <div className="panel stat-card">
          <div className="muted">批注总数</div>
          <div className="stat-num">{stats.anns}</div>
        </div>
      </div>

      <div className="panel toolbar">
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
        <span className="spacer" />
        {role === 'supervisor' ? (
          <button className="btn primary" onClick={() => exportCsv(filtered)} disabled={filtered.length === 0}>
            ⬇ 导出审阅清单(CSV, {filtered.length} 条)
          </button>
        ) : (
          <span className="muted" style={{ fontSize: 12 }}>切换到「赛事主管」身份可导出审阅清单</span>
        )}
      </div>

      <div className="panel review-table-wrap">
        {filtered.length === 0 ? (
          <div className="empty" style={{ minHeight: 200 }}>
            <div className="icon">📋</div>
            <div>暂无符合条件的资料</div>
          </div>
        ) : (
          <table className="review-table">
            <thead>
              <tr>
                <th>资料名称</th>
                <th>类型</th>
                <th>项目</th>
                <th>状态</th>
                <th>批注数量</th>
                <th>最后修改人</th>
                <th>最后修改时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((d) => (
                <tr key={d.id}>
                  <td style={{ maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.name}</td>
                  <td>{d.type === 'pdf' ? '对战手册' : '战绩明细'}</td>
                  <td>{d.project}</td>
                  <td><span className={`tag ${d.status}`}>{STATUS[d.status].label}</span></td>
                  <td>{d.annotations.length}</td>
                  <td>{d.lastModifiedBy || '—'}</td>
                  <td>{fmtTime(d.lastModifiedAt)}</td>
                  <td>
                    <button
                      className="btn small"
                      onClick={() => navigate(d.type === 'pdf' ? `/pdf/${d.id}` : `/sheet/${d.id}`)}
                    >
                      打开
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
