import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

/**
 * 全局状态:角色、资料库(内存态)。
 * 资料状态机: pending(待审) -> annotated(已标注) -> archived(已归档)
 */
export const STATUS = {
  pending: { key: 'pending', label: '待审', color: '#b45309' },
  annotated: { key: 'annotated', label: '已标注', color: '#1d4ed8' },
  archived: { key: 'archived', label: '已归档', color: '#4b5563' },
};

export const ROLES = {
  supervisor: { key: 'supervisor', label: '赛事主管' },
  referee: { key: 'referee', label: '裁判' },
};

export const PROJECTS = ['障碍竞速', '定向越野', '团队协作赛', '射击模拟', '水上救援'];

let seq = 1;
const nextId = () => `doc_${Date.now().toString(36)}_${seq++}`;

const StoreCtx = createContext(null);

export function StoreProvider({ children }) {
  const [role, setRole] = useState('referee');
  const [docs, setDocs] = useState([]);
  // 大文件二进制不放 state,避免无谓渲染;用 ref 存
  const buffersRef = useRef(new Map()); // id -> ArrayBuffer

  const addDocument = useCallback((meta, buffer) => {
    const id = nextId();
    const doc = {
      id,
      name: meta.name,
      type: meta.type, // 'pdf' | 'sheet'
      project: meta.project || PROJECTS[0],
      status: 'pending',
      uploadedAt: Date.now(),
      annotations: [],
      lastModifiedBy: null,
      lastModifiedAt: null,
      meta: meta.meta || {}, // pdf: {numPages}; sheet: {rows, cols, headers}
    };
    buffersRef.current.set(id, buffer);
    setDocs((prev) => [doc, ...prev]);
    return id;
  }, []);

  const getBuffer = useCallback((id) => buffersRef.current.get(id), []);

  const addAnnotation = useCallback((docId, ann, authorLabel) => {
    setDocs((prev) =>
      prev.map((d) => {
        if (d.id !== docId) return d;
        return {
          ...d,
          annotations: [...d.annotations, { ...ann, id: `ann_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`, author: authorLabel, time: Date.now() }],
          status: d.status === 'pending' ? 'annotated' : d.status,
          lastModifiedBy: authorLabel,
          lastModifiedAt: Date.now(),
        };
      })
    );
  }, []);

  const removeAnnotation = useCallback((docId, annId, authorLabel) => {
    setDocs((prev) =>
      prev.map((d) => {
        if (d.id !== docId) return d;
        return { ...d, annotations: d.annotations.filter((a) => a.id !== annId), lastModifiedBy: authorLabel, lastModifiedAt: Date.now() };
      })
    );
  }, []);

  const setStatus = useCallback((docId, status, authorLabel) => {
    setDocs((prev) =>
      prev.map((d) => (d.id === docId ? { ...d, status, lastModifiedBy: authorLabel, lastModifiedAt: Date.now() } : d))
    );
  }, []);

  const setProject = useCallback((docId, project) => {
    setDocs((prev) => prev.map((d) => (d.id === docId ? { ...d, project } : d)));
  }, []);

  const setDocMeta = useCallback((docId, meta) => {
    setDocs((prev) => prev.map((d) => (d.id === docId ? { ...d, meta: { ...d.meta, ...meta } } : d)));
  }, []);

  const value = useMemo(
    () => ({ role, setRole, docs, addDocument, getBuffer, addAnnotation, removeAnnotation, setStatus, setProject, setDocMeta }),
    [role, docs, addDocument, getBuffer, addAnnotation, removeAnnotation, setStatus, setProject, setDocMeta]
  );
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  return useContext(StoreCtx);
}

export function fmtTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
