import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { TextLayer } from 'pdfjs-dist';
import { getPageText, loadPdf } from '../pdfService.js';
import { ROLES, STATUS, useStore } from '../store.jsx';

function countOccurrences(text, kw) {
  if (!kw) return 0;
  const t = text.toLowerCase();
  const k = kw.toLowerCase();
  let n = 0, i = 0;
  while ((i = t.indexOf(k, i)) >= 0) {
    n++;
    i += k.length;
  }
  return n;
}

/* ---------------- 单页渲染槽:canvas + 文本层 + 批注层 ---------------- */
function PdfPageSlot({ pdf, pageNum, scale, active, forceBroken, onTextLayerReady, onBroken, children }) {
  const canvasRef = useRef(null);
  const textRef = useRef(null);
  const wrapRef = useRef(null);
  const taskRef = useRef(null);
  const [state, setState] = useState('loading');

  useEffect(() => {
    if (forceBroken) {
      setState('error');
      return;
    }
    let cancelled = false;
    setState('loading');
    (async () => {
      try {
        const page = await pdf.getPage(pageNum);
        if (cancelled) return;
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        const ctx = canvas.getContext('2d');
        const task = page.render({
          canvasContext: ctx,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null,
        });
        taskRef.current = task;
        await task.promise;
        if (cancelled) return;
        const tc = await page.getTextContent();
        if (cancelled) return;
        const tlDiv = textRef.current;
        tlDiv.innerHTML = '';
        wrapRef.current.style.setProperty('--scale-factor', scale);
        const tl = new TextLayer({ textContentSource: tc, container: tlDiv, viewport });
        await tl.render();
        if (cancelled) return;
        setState('ok');
        onTextLayerReady?.(pageNum, tlDiv);
      } catch (e) {
        if (cancelled || e?.name === 'RenderingCancelledException') return;
        console.warn(`第 ${pageNum} 页渲染失败`, e);
        setState('error');
        onBroken?.(pageNum, e);
      }
    })();
    return () => {
      cancelled = true;
      taskRef.current?.cancel?.();
    };
  }, [pdf, pageNum, scale, forceBroken]);

  return (
    <div className={active ? 'pdf-page-slot active' : 'pdf-page-slot'}>
      {state === 'error' ? (
        <div className="page-error">
          <div style={{ fontSize: 34 }}>⚠️</div>
          <div style={{ fontWeight: 700 }}>第 {pageNum} 页内容损坏,无法渲染</div>
          <div className="muted">已自动跳过该页,其余页面不受影响,可继续翻页浏览。</div>
        </div>
      ) : (
        <div className="pdf-page" ref={wrapRef}>
          <canvas ref={canvasRef} className="page-canvas" />
          <div ref={textRef} className="textLayer" />
          {state === 'ok' && children}
          {state === 'loading' && (
            <div className="page-loading" style={{ position: 'absolute', inset: 0 }}>
              第 {pageNum} 页渲染中…
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- 左侧缩略图 ---------------- */
function Thumb({ pdf, pageNum, active, hitCount, broken, onClick, itemRef }) {
  const rootRef = useRef(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (broken) return;
    const el = rootRef.current;
    if (!el) return;
    let cancelled = false;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach(async (en) => {
          if (!en.isIntersecting) return;
          io.disconnect();
          try {
            const page = await pdf.getPage(pageNum);
            if (cancelled) return;
            const vp = page.getViewport({ scale: 0.23 });
            const canvas = document.createElement('canvas');
            canvas.width = Math.floor(vp.width);
            canvas.height = Math.floor(vp.height);
            await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
            if (cancelled) return;
            const wrap = el.querySelector('.thumb-canvas-wrap');
            wrap.innerHTML = '';
            wrap.appendChild(canvas);
          } catch (e) {
            if (!cancelled && e?.name !== 'RenderingCancelledException') setFailed(true);
          }
        });
      },
      { root: el.closest('.thumb-pane'), rootMargin: '300px' }
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [pdf, pageNum, broken]);

  return (
    <div
      ref={(node) => {
        rootRef.current = node;
        itemRef?.(pageNum, node);
      }}
      className={active ? 'thumb-item current' : 'thumb-item'}
      onClick={onClick}
    >
      <div className="thumb-canvas-wrap">
        {(broken || failed) && <div className="thumb-broken">⚠ 损坏</div>}
      </div>
      <div className="thumb-page-no">{pageNum}</div>
      {hitCount > 0 && <span className="thumb-hit-dot" title={`${hitCount} 处命中`}>{hitCount}</span>}
    </div>
  );
}

/* ---------------- 批注层 ---------------- */
function AnnotationLayer({ annotations, canDraw, drawMode, onCreate, onView }) {
  const layerRef = useRef(null);
  const [draft, setDraft] = useState(null);

  const toFrac = (e) => {
    const rect = layerRef.current.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
    };
  };

  const onDown = (e) => {
    if (!drawMode) return;
    e.preventDefault();
    const p = toFrac(e);
    setDraft({ x: p.x, y: p.y, w: 0, h: 0 });
  };
  const onMove = (e) => {
    if (!draft) return;
    const p = toFrac(e);
    setDraft((d) => ({
      x: Math.min(d.x, p.x),
      y: Math.min(d.y, p.y),
      w: Math.abs(p.x - d.x),
      h: Math.abs(p.y - d.y),
    }));
  };
  const onUp = () => {
    if (!draft) return;
    if (draft.w > 0.02 && draft.h > 0.02) onCreate(draft);
    setDraft(null);
  };

  const pct = (v) => `${(v * 100).toFixed(3)}%`;
  return (
    <div
      ref={layerRef}
      className={drawMode ? 'ann-layer draw-mode' : 'ann-layer'}
      style={{ pointerEvents: drawMode ? 'auto' : 'none' }}
      onMouseDown={onDown}
      onMouseMove={onMove}
      onMouseUp={onUp}
    >
      {annotations.map((a) => (
        <div
          key={a.id}
          className="ann-rect"
          style={{ left: pct(a.x), top: pct(a.y), width: pct(a.w), height: pct(a.h), pointerEvents: 'auto' }}
          title={`${a.author}:${a.text}`}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onView(a);
          }}
        />
      ))}
      {draft && (
        <div
          className="ann-rect draft"
          style={{ left: pct(draft.x), top: pct(draft.y), width: pct(draft.w), height: pct(draft.h) }}
        />
      )}
    </div>
  );
}

/* ---------------- 主页面 ---------------- */
export default function PdfViewerPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { docs, getBuffer, role, addAnnotation, removeAnnotation, setDocMeta } = useStore();
  const doc = docs.find((d) => d.id === id);

  const [pdf, setPdf] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [loadState, setLoadState] = useState({ phase: '解析文档结构…', pct: 0.1, error: null });
  const [currentPage, setCurrentPage] = useState(1);
  const [scale, setScale] = useState(1.25);
  const [brokenPages, setBrokenPages] = useState(() => new Set());

  // 搜索
  const [keyword, setKeyword] = useState('');
  const [searching, setSearching] = useState(null); // {done,total}
  const [hits, setHits] = useState([]); // [{page,count}]
  const [matchIdx, setMatchIdx] = useState(0);
  const searchCancel = useRef(0);

  // 批注
  const [drawMode, setDrawMode] = useState(false);
  const [editing, setEditing] = useState(null); // {x,y,w,h}
  const [viewing, setViewing] = useState(null); // annotation
  const [annText, setAnnText] = useState('');

  const textLayersRef = useRef(new Map());
  const [textTick, setTextTick] = useState(0);
  const thumbPaneRef = useRef(null);
  const thumbRefs = useRef(new Map());
  const pageOriginRef = useRef('nav'); // 'nav' | 'spy'
  const stageRef = useRef(null);

  const totalMatches = useMemo(() => hits.reduce((s, h) => s + h.count, 0), [hits]);
  const hitMap = useMemo(() => new Map(hits.map((h) => [h.page, h.count])), [hits]);
  const canAnnotate = role === 'referee';
  // 示例数据中登记的损坏页 + 渲染时真实发现的损坏页
  const declaredBroken = useMemo(() => new Set(doc?.meta?.corruptPages || []), [doc]);
  const allBrokenPages = useMemo(() => new Set([...declaredBroken, ...brokenPages]), [declaredBroken, brokenPages]);

  /* 加载文档 */
  useEffect(() => {
    let alive = true;
    setLoadState({ phase: '解析文档结构…', pct: 0.15, error: null });
    const buf = getBuffer(id);
    if (!buf) {
      setLoadState({ phase: '', pct: 0, error: '找不到文件数据,请返回资料库重新上传。' });
      return;
    }
    loadPdf(id, buf)
      .then(async ({ pdf }) => {
        if (!alive) return;
        setLoadState({ phase: '读取页面目录…', pct: 0.6 });
        setPdf(pdf);
        setNumPages(pdf.numPages);
        setDocMeta(id, { numPages: pdf.numPages });
        // 预取首页尺寸用于计算合适缩放
        try {
          const p1 = await pdf.getPage(1);
          const vp = p1.getViewport({ scale: 1 });
          const stageW = stageRef.current?.clientWidth || 900;
          setScale(Math.max(0.5, Math.min(2.2, (stageW - 80) / vp.width)));
        } catch {
          /* 首页损坏时使用默认缩放 */
        }
        if (!alive) return;
        setLoadState({ phase: '完成', pct: 1 });
      })
      .catch((e) => {
        if (alive) setLoadState({ phase: '', pct: 0, error: `文档解析失败:${e?.message || e}` });
      });
    return () => {
      alive = false;
    };
  }, [id]);

  /* 当前页变化 → 缩略图跟随滚动(spy 来源除外) */
  useEffect(() => {
    if (pageOriginRef.current === 'spy') {
      pageOriginRef.current = 'nav';
      return;
    }
    const el = thumbRefs.current.get(currentPage);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [currentPage]);

  /* 缩略图滚动 → 高亮并定位到可视区中间的页 */
  const spyTimer = useRef(null);
  const onThumbScroll = () => {
    clearTimeout(spyTimer.current);
    spyTimer.current = setTimeout(() => {
      const pane = thumbPaneRef.current;
      if (!pane || !numPages) return;
      const first = thumbRefs.current.get(1);
      if (!first) return;
      const itemH = first.offsetHeight + 10; // margin-bottom
      const idx = Math.floor((pane.scrollTop + pane.clientHeight / 2) / itemH) + 1;
      const page = Math.max(1, Math.min(numPages, idx));
      if (page !== currentPage) {
        pageOriginRef.current = 'spy';
        setCurrentPage(page);
      }
    }, 180);
  };

  /* 全文搜索:逐页提取文本,可取消 */
  const runSearch = async () => {
    const kw = keyword.trim();
    if (!kw || !pdf) return;
    const token = ++searchCancel.current;
    setHits([]);
    setMatchIdx(0);
    setSearching({ done: 0, total: numPages });
    const newHits = [];
    for (let p = 1; p <= numPages; p++) {
      if (searchCancel.current !== token) return;
      if (declaredBroken.has(p)) continue; // 损坏页跳过
      try {
        const text = await getPageText(id, p);
        const c = countOccurrences(text, kw);
        if (c > 0) newHits.push({ page: p, count: c });
      } catch {
        /* 损坏页跳过 */
      }
      if (p % 5 === 0 || p === numPages) setSearching({ done: p, total: numPages });
      if (p % 20 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    if (searchCancel.current !== token) return;
    setHits(newHits);
    setSearching(null);
    if (newHits.length > 0) {
      setMatchIdx(0);
      setCurrentPage(newHits[0].page);
    }
  };

  const goToMatch = (idx) => {
    if (!hits.length) return;
    const wrapped = ((idx % totalMatches) + totalMatches) % totalMatches;
    setMatchIdx(wrapped);
    let acc = 0;
    for (const h of hits) {
      if (wrapped < acc + h.count) {
        if (h.page !== currentPage) setCurrentPage(h.page);
        break;
      }
      acc += h.count;
    }
  };

  /* 文本层就绪回调 */
  const onTextLayerReady = useCallback((pageNum, el) => {
    textLayersRef.current.set(pageNum, el);
    setTextTick((t) => t + 1);
  }, []);

  const onBroken = useCallback((pageNum) => {
    setBrokenPages((prev) => (prev.has(pageNum) ? prev : new Set(prev).add(pageNum)));
  }, []);

  /* 在当前页文本层上高亮命中词 */
  useEffect(() => {
    const container = textLayersRef.current.get(currentPage);
    if (!container) return;
    // 清除旧高亮
    container.querySelectorAll('mark').forEach((m) => m.replaceWith(document.createTextNode(m.textContent)));
    container.normalize();
    const kw = keyword.trim();
    if (!kw || !hits.length) return;
    const pageHitIdx = hits.findIndex((h) => h.page === currentPage);
    if (pageHitIdx < 0) return;
    const offset = hits.slice(0, pageHitIdx).reduce((s, h) => s + h.count, 0);
    const currentLocal = matchIdx - offset;
    const k = kw.toLowerCase();
    let local = 0;
    let currentEl = null;
    for (const span of container.querySelectorAll('span')) {
      const text = span.textContent;
      const lower = text.toLowerCase();
      if (!lower.includes(k)) continue;
      const nodes = [];
      let pos = 0, idx;
      while ((idx = lower.indexOf(k, pos)) >= 0) {
        nodes.push(document.createTextNode(text.slice(pos, idx)));
        const mark = document.createElement('mark');
        mark.textContent = text.slice(idx, idx + kw.length);
        if (local === currentLocal) {
          mark.className = 'hit-current';
          currentEl = mark;
        }
        local++;
        nodes.push(mark);
        pos = idx + kw.length;
      }
      nodes.push(document.createTextNode(text.slice(pos)));
      span.replaceChildren(...nodes);
    }
    currentEl?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [currentPage, matchIdx, hits, keyword, textTick]);

  const jumpTo = (p) => {
    const page = Math.max(1, Math.min(numPages, p));
    setCurrentPage(page);
  };

  const saveAnnotation = () => {
    if (!editing || !annText.trim()) return;
    addAnnotation(id, { page: currentPage, ...editing, text: annText.trim() }, ROLES[role].label);
    setEditing(null);
    setAnnText('');
    setDrawMode(false);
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

  if (!pdf) {
    return (
      <div className="page">
        <div className="panel empty">
          <div className="icon">📕</div>
          <div style={{ width: 320 }}>
            <div className="progress-wrap">
              <div className="progress-bar">
                <div className="progress-fill" style={{ width: `${loadState.pct * 100}%` }} />
              </div>
              <span className="progress-text">{loadState.phase}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const slots = [currentPage - 1, currentPage, currentPage + 1].filter((p) => p >= 1 && p <= numPages);
  const pageAnns = doc.annotations.filter((a) => a.page === currentPage);
  const st = STATUS[doc.status];

  return (
    <div className="page" style={{ padding: 0, gap: 0 }}>
      <div className="pdf-layout">
        {/* 缩略图导航 */}
        <div className="thumb-pane" ref={thumbPaneRef} onScroll={onThumbScroll}>
          {Array.from({ length: numPages }, (_, i) => i + 1).map((p) => (
            <Thumb
              key={p}
              pdf={pdf}
              pageNum={p}
              active={p === currentPage}
              hitCount={hitMap.get(p) || 0}
              broken={allBrokenPages.has(p)}
              onClick={() => setCurrentPage(p)}
              itemRef={(num, node) => {
                if (node) thumbRefs.current.set(num, node);
                else thumbRefs.current.delete(num);
              }}
            />
          ))}
        </div>

        <div className="pdf-main">
          {/* 工具栏 */}
          <div className="pdf-toolbar">
            <button className="btn small" onClick={() => navigate('/docs')}>← 返回</button>
            <strong style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {doc.name}
            </strong>
            <span className={`tag ${st.key}`}>{st.label}</span>
            <span className="sep" />
            <button className="btn small" onClick={() => jumpTo(currentPage - 1)} disabled={currentPage <= 1}>‹ 上一页</button>
            <div className="page-jump">
              <input
                type="number"
                min={1}
                max={numPages}
                value={currentPage}
                onChange={(e) => jumpTo(Number(e.target.value) || 1)}
              />
              <span className="muted">/ {numPages} 页</span>
            </div>
            <button className="btn small" onClick={() => jumpTo(currentPage + 1)} disabled={currentPage >= numPages}>下一页 ›</button>
            <span className="sep" />
            <button className="btn small" onClick={() => setScale((s) => Math.max(0.5, s - 0.2))}>－</button>
            <span className="muted">{Math.round(scale * 100)}%</span>
            <button className="btn small" onClick={() => setScale((s) => Math.min(3, s + 0.2))}>＋</button>
            <span className="sep" />
            <div className="search-box">
              <input
                type="text"
                placeholder="本文档内搜索关键词…"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && runSearch()}
              />
              <button className="btn small primary" onClick={runSearch} disabled={!!searching || !keyword.trim()}>
                搜索
              </button>
              {searching && (
                <span className="search-info">搜索中 {searching.done}/{searching.total} 页…</span>
              )}
              {!searching && hits.length > 0 && (
                <>
                  <span className="search-info">
                    第 {matchIdx + 1}/{totalMatches} 条 · 命中 {hits.length} 页
                  </span>
                  <button className="btn small" onClick={() => goToMatch(matchIdx - 1)}>↑ 上一条</button>
                  <button className="btn small" onClick={() => goToMatch(matchIdx + 1)}>↓ 下一条</button>
                </>
              )}
              {!searching && keyword && hits.length === 0 && totalMatches === 0 && (
                <span className="search-info">无命中</span>
              )}
            </div>
            <span className="sep" />
            {canAnnotate ? (
              <button
                className={drawMode ? 'btn small primary' : 'btn small'}
                onClick={() => setDrawMode((v) => !v)}
                title="在页面上拖拽框选区域添加批注"
              >
                ✎ 框选批注{drawMode ? '(拖拽框选)' : ''}
              </button>
            ) : (
              <span className="muted" style={{ fontSize: 12 }}>主管身份可查看批注,切换到「裁判」可框选批注</span>
            )}
          </div>

          {/* 页面渲染区:仅渲染当前页与邻近页 */}
          <div className="pdf-stage" ref={stageRef}>
            {slots.map((p) => (
              <PdfPageSlot
                key={`${p}_${scale.toFixed(2)}`}
                pdf={pdf}
                pageNum={p}
                scale={scale}
                active={p === currentPage}
                forceBroken={declaredBroken.has(p)}
                onTextLayerReady={onTextLayerReady}
                onBroken={onBroken}
              >
                {p === currentPage && (
                  <>
                    <AnnotationLayer
                      annotations={pageAnns}
                      drawMode={drawMode && canAnnotate}
                      onCreate={(rect) => {
                        setEditing(rect);
                        setAnnText('');
                      }}
                      onView={(a) => setViewing(a)}
                    />
                    {editing && (
                      <div
                        className="ann-pop"
                        style={{
                          left: `min(${(editing.x * 100).toFixed(1)}%, 60%)`,
                          top: `${Math.min(editing.y + editing.h + 0.01, 0.75) * 100}%`,
                        }}
                      >
                        <textarea
                          autoFocus
                          placeholder="输入批注内容…"
                          value={annText}
                          onChange={(e) => setAnnText(e.target.value)}
                        />
                        <div className="row">
                          <button className="btn small" onClick={() => setEditing(null)}>取消</button>
                          <button className="btn small primary" onClick={saveAnnotation} disabled={!annText.trim()}>
                            保存批注
                          </button>
                        </div>
                      </div>
                    )}
                    {viewing && (
                      <div
                        className="ann-view"
                        style={{
                          left: `min(${(viewing.x * 100).toFixed(1)}%, 55%)`,
                          top: `${Math.min(viewing.y + viewing.h + 0.01, 0.8) * 100}%`,
                        }}
                      >
                        <div className="who">
                          {viewing.author} · 第 {viewing.page} 页
                        </div>
                        <div className="txt">{viewing.text}</div>
                        <div className="row" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                          <button className="btn small danger" onClick={() => { removeAnnotation(id, viewing.id, ROLES[role].label); setViewing(null); }}>
                            删除
                          </button>
                          <button className="btn small" onClick={() => setViewing(null)}>关闭</button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </PdfPageSlot>
            ))}
          </div>
        </div>

        {/* 批注列表 */}
        <div className="ann-pane">
          <div className="ann-pane-head">
            <span>批注({doc.annotations.length})</span>
            {doc.lastModifiedBy && (
              <span className="muted" style={{ fontSize: 11, fontWeight: 400 }}>最后:{doc.lastModifiedBy}</span>
            )}
          </div>
          <div className="ann-list">
            {doc.annotations.length === 0 && (
              <div className="muted" style={{ padding: 12, textAlign: 'center' }}>
                暂无批注。{canAnnotate ? '点击工具栏「框选批注」开始标注。' : '裁判标注后将在此显示。'}
              </div>
            )}
            {[...doc.annotations].reverse().map((a) => (
              <div
                key={a.id}
                className="ann-item"
                onClick={() => {
                  setCurrentPage(a.page);
                  setViewing(a);
                }}
              >
                <div className="meta">
                  <span>第 {a.page} 页</span>
                  <span>{a.author}</span>
                </div>
                <div className="txt">{a.text}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
