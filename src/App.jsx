import React from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { ROLES, useStore } from './store.jsx';
import DocListPage from './pages/DocListPage.jsx';
import PdfViewerPage from './pages/PdfViewerPage.jsx';
import SheetViewerPage from './pages/SheetViewerPage.jsx';
import ReviewListPage from './pages/ReviewListPage.jsx';

export default function App() {
  const { role, setRole, docs } = useStore();
  const pendingCount = docs.filter((d) => d.status === 'pending').length;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">🏕️</span>
          <span className="brand-name">营地对抗赛 · 对战资料审阅台</span>
        </div>
        <nav className="nav">
          <NavLink to="/docs" className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>
            资料库
            {pendingCount > 0 && <span className="nav-badge">{pendingCount}</span>}
          </NavLink>
          <NavLink to="/review" className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>
            审阅清单
          </NavLink>
        </nav>
        <div className="role-switch">
          <span className="role-label">当前身份</span>
          <div className="role-seg">
            {Object.values(ROLES).map((r) => (
              <button
                key={r.key}
                className={role === r.key ? 'role-btn active' : 'role-btn'}
                onClick={() => setRole(r.key)}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </header>
      <main className="main">
        <Routes>
          <Route path="/" element={<Navigate to="/docs" replace />} />
          <Route path="/docs" element={<DocListPage />} />
          <Route path="/pdf/:id" element={<PdfViewerPage />} />
          <Route path="/sheet/:id" element={<SheetViewerPage />} />
          <Route path="/review" element={<ReviewListPage />} />
          <Route path="*" element={<Navigate to="/docs" replace />} />
        </Routes>
      </main>
    </div>
  );
}
