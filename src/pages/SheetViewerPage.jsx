import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { parseSheet } from '../sampleData.js';
import { STATUS, useStore } from '../store.jsx';

const ROW_H = 33;
const HEAD_H = 37;
const OVERSCAN = 8;
const DEFAULT_W = 110;

export default function SheetViewerPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { docs, getBuffer, setDocMeta } = useStore();
  const doc = docs.find((d) => d.id === id);

  const [loadState, setLoadState] = useState({ pct: 0, phase: '准备解析…', error: null });
  const [data, setData] = useState(null); // {headers, rows}
  const [colWidths, setColWidths] = useState([]);
  const [projectFilter, setProjectFilter] = useState('all');
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(600);
  const viewportRef = useRef(null);
  const dragRef = useRef(null);

  /* 解析文件(带进度) */
  useEffect(() => {
    let alive = true;
    const buf = getBuffer(id);
    if (!buf) {
      setLoadState({ pct: 0, phase: '', error: '找不到文件数据,请返回资料库重新上传。' });
      return;
    }
    parseSheet(buf, (pct, phase) => {
      if (alive) setLoadState({ pct, phase });
    })
      .then((res) => {
        if (!alive) return;
        setData(res);
        setColWidths(res.headers.map((h) => Math.max(DEFAULT_W, String(h).length * 16 + 40)));
        setDocMeta(id, { rows: res.rows.length, cols: res.headers.length, headers: res.headers });
      })
      .catch((e) => {
        if (alive) setLoadState({ pct: 0, phase: '', error: `表格解析失败:${e?.message || e}` });
      });
    return () => {
      alive = false;
    };
  }, [id]);

  /* 视口尺寸监听 */
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewportH(el.clientHeight));
    ro.observe(el);
    setViewportH(el.clientHeight);
    return () => ro.disconnect();
  }, [data]);

  /* 项目列与筛选 */
  const projectColIdx = useMemo(() => {
    if (!data) return -1;
    return data.headers.findIndex((h) => h.includes('项目'));
  }, [data]);

  const projectOptions = useMemo(() => {
    if (!data || projectColIdx < 0) return [];
    const set = new Set();
    for (const r of data.rows) set.add(String(r[projectColIdx]));
    return [...set].sort();
  }, [data, projectColIdx]);

  const filteredRows = useMemo(() => {
    if (!data) return [];
    if (projectFilter === 'all' || projectColIdx < 0) return data.rows;
    return data.rows.filter((r) => String(r[projectColIdx]) === projectFilter);
  }, [data, projectFilter, projectColIdx]);

  /* 虚拟滚动窗口 */
  const start = Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN);
  const visibleCount = Math.ceil(viewportH / ROW_H) + OVERSCAN * 2;
  const end = Math.min(filteredRows.length, start + visibleCount);
  const totalH = filteredRows.length * ROW_H;
  const totalW = colWidths.reduce((s, w) => s + w, 0);

  /* 列宽拖拽 */
  const onResizeStart = (colIdx, e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = colWidths[colIdx];
    dragRef.current = colIdx;
    const onMove = (ev) => {
      const w = Math.max(50, startW + ev.clientX - startX);
      setColWidths((prev) => prev.map((v, i) => (i === colIdx ? w : v)));
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  if (!doc) {
    return (
      <div className="page">
        <div className="panel empty">
          <div className="icon">❓</div>
          <div>资料不存在或已被移除</div>
          <button className="btn" onClick={() => navigate('/docs')}>返回资料库</button>
        </div>
      </div>
    );
  }

  if (loadState.error) {
    return (
      <div className="page">
        <div className="panel empty">
          <div className="icon">🚫</div>
          <div>{loadState.error}</div>
          <button className="btn" onClick={() => navigate('/docs')}>返回资料库</button>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="page">
        <div className="panel empty">
          <div className="icon">📊</div>
          <div style={{ width: 340 }}>
            <div className="progress-wrap">
              <div className="progress-bar">
                <div className="progress-fill" style={{ width: `${loadState.pct * 100}%` }} />
              </div>
              <span className="progress-text">
                {loadState.phase} {Math.round(loadState.pct * 100)}%
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const st = STATUS[doc.status];

  return (
    <div className="page" style={{ padding: 0, gap: 0 }}>
      <div className="sheet-layout">
        <div className="sheet-toolbar">
          <button className="btn small" onClick={() => navigate('/docs')}>← 返回</button>
          <strong style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {doc.name}
          </strong>
          <span className={`tag ${st.key}`}>{st.label}</span>
          <span className="muted">
            共 {data.rows.length.toLocaleString()} 行 × {data.headers.length} 列
            {projectFilter !== 'all' && ` · 筛选后 ${filteredRows.length.toLocaleString()} 行`}
          </span>
          <span style={{ flex: 1 }} />
          {projectColIdx >= 0 && (
            <>
              <label className="muted">按项目筛选</label>
              <select value={projectFilter} onChange={(e) => { setProjectFilter(e.target.value); setScrollTop(0); if (viewportRef.current) viewportRef.current.scrollTop = 0; }}>
                <option value="all">全部项目</option>
                {projectOptions.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </>
          )}
        </div>

        <div
          className="sheet-viewport"
          ref={viewportRef}
          onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        >
          <div style={{ height: totalH + HEAD_H, width: totalW, position: 'relative' }}>
            <table className="sheet-table" style={{ position: 'sticky', top: 0, zIndex: 5, left: 0, width: totalW }}>
              <colgroup>
                {colWidths.map((w, i) => (
                  <col key={i} style={{ width: w }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  {data.headers.map((h, i) => (
                    <th key={i}>
                      <div className="th-inner">
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{h || `列${i + 1}`}</span>
                        <span
                          className={dragRef.current === i ? 'col-resizer dragging' : 'col-resizer'}
                          onMouseDown={(e) => onResizeStart(i, e)}
                        />
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
            </table>
            <table
              className="sheet-table"
              style={{ position: 'absolute', top: HEAD_H + start * ROW_H, left: 0, width: totalW }}
            >
              <colgroup>
                {colWidths.map((w, i) => (
                  <col key={i} style={{ width: w }} />
                ))}
              </colgroup>
              <tbody>
                {filteredRows.slice(start, end).map((row, ri) => (
                  <tr key={start + ri} className={(start + ri) % 2 ? 'row-odd' : ''}>
                    {data.headers.map((_, ci) => (
                      <td key={ci}>{String(row[ci] ?? '')}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
