import type { CutRequest, CutResponse, CutState, MeshData } from '../types';
import CutWorker from './cutWorker.ts?worker';

export interface CutEntry {
  meshId: string;
  source: MeshData;
}

/**
 * 剖切执行器:多 Worker 并行 + 结果缓存。
 * 只负责"把一批实体切完返回",不做帧合并与版本控制——
 * 单飞串行调度由 ViewerController 统一负责,避免双层合帧竞争。
 */
export class CutManager {
  private workers: Worker[] = [];
  private waiters = new Map<Worker, (r: CutResponse) => void>();
  private cache = new Map<string, CutResponse['result']>();
  readonly workerCount: number;

  constructor(workerCount = Math.max(2, Math.min(4, navigator.hardwareConcurrency - 2))) {
    this.workerCount = workerCount;
    for (let i = 0; i < workerCount; i++) {
      const w = new CutWorker();
      this.workers.push(w);
      w.onmessage = (ev: MessageEvent<CutResponse>) => {
        const resolve = this.waiters.get(w);
        if (resolve) {
          this.waiters.delete(w);
          resolve(ev.data);
        }
      };
    }
  }

  private static key(meshId: string, cut: CutState): string {
    return JSON.stringify([
      meshId,
      cut.mode,
      cut.longitudinalX.toFixed(4),
      cut.longitudinalKeep,
      cut.transverseZ.toFixed(4),
      cut.transverseKeep,
    ]);
  }

  private send(
    w: Worker,
    entry: CutEntry,
    cut: CutState,
    bounds: CutRequest['bounds'],
  ): Promise<CutResponse> {
    return new Promise((resolve, reject) => {
      this.waiters.set(w, resolve);
      const payload = {
        meshId: entry.meshId,
        mesh: {
          vertices: entry.source.vertices.slice(),
          triangles: entry.source.triangles.slice(),
        },
        cut,
        bounds,
      };
      w.onerror = (ev) => {
        this.waiters.delete(w);
        reject(new Error(`剖切 Worker 错误: ${ev.message}`));
      };
      w.postMessage(payload, [payload.mesh.vertices.buffer, payload.mesh.triangles.buffer]);
    });
  }

  /**
   * 执行一轮剖切:缓存命中的实体立即返回,其余在 worker 池上并行。
   * 返回的 Map 覆盖全部 entries(空结果实体带 empty 标记)。
   */
  async executeCut(
    entries: CutEntry[],
    cut: CutState,
    bounds: CutRequest['bounds'],
  ): Promise<Map<string, CutResponse['result']>> {
    if (cut.mode === 'none') return new Map();
    const tasks = entries.map((entry) => ({
      entry,
      key: CutManager.key(entry.meshId, cut),
    }));
    const need = tasks.filter((t) => !this.cache.has(t.key));
    const results = new Map<string, CutResponse['result']>();
    for (const t of tasks) {
      const hit = this.cache.get(t.key);
      if (hit) results.set(t.entry.meshId, hit);
    }
    let cursor = 0;
    const launch = async (w: Worker) => {
      // 原子取号,杜绝多 worker 抢同一任务
      for (;;) {
        const idx = cursor++;
        if (idx >= need.length) return;
        const task = need[idx];
        const resp = await this.send(w, task.entry, cut, bounds);
        this.cache.set(task.key, resp.result);
        results.set(task.entry.meshId, resp.result);
      }
    };
    await Promise.all(this.workers.map((w) => launch(w)));
    // 缓存膨胀控制:保留最近 300 个剖切结果
    if (this.cache.size > 300) {
      const drop = this.cache.size - 300;
      let i = 0;
      for (const k of this.cache.keys()) {
        if (i++ >= drop) break;
        this.cache.delete(k);
      }
    }
    return results;
  }

  /** 残片归位调整后,清掉该实体所有缓存。 */
  invalidate(meshIdPrefix: string): void {
    for (const k of [...this.cache.keys()]) {
      if (k.includes(meshIdPrefix)) this.cache.delete(k);
    }
  }

  dispose(): void {
    for (const w of this.workers) w.terminate();
    this.workers = [];
    this.waiters.clear();
    this.cache.clear();
  }
}
