import { ref, watch } from 'vue';

/**
 * 表格勾选状态持久化：搭配区 / 对比表的勾选在路由切换、刷新、主题切换后都不丢。
 * key 由调用方按「页面 + 单据 + 版本」命名。
 */
export function usePersistentSet(storageKey) {
  const load = () => {
    try {
      const arr = JSON.parse(localStorage.getItem(storageKey) || '[]');
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  };
  const selected = ref(load());

  watch(selected, (set) => {
    try { localStorage.setItem(storageKey, JSON.stringify([...set])); } catch {}
  }, { deep: true });

  function toggle(id, force) {
    const next = new Set(selected.value);
    const has = next.has(id);
    const shouldAdd = force === undefined ? !has : force;
    if (shouldAdd) next.add(id); else next.delete(id);
    selected.value = next;
  }
  function setAll(ids, on) {
    const next = new Set(selected.value);
    for (const id of ids) { if (on) next.add(id); else next.delete(id); }
    selected.value = next;
  }
  function clear() { selected.value = new Set(); }
  function has(id) { return selected.value.has(id); }

  return { selected, toggle, setAll, clear, has };
}

/** 任意 JSON 表单草稿持久化（审核原因等） */
export function usePersistentObject(storageKey, initial) {
  const load = () => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? { ...initial, ...JSON.parse(raw) } : { ...initial };
    } catch {
      return { ...initial };
    }
  };
  const state = ref(load());
  watch(state, (v) => {
    try { localStorage.setItem(storageKey, JSON.stringify(v)); } catch {}
  }, { deep: true });
  return state;
}
