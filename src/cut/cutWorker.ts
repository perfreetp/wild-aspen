import Module from 'manifold-3d/manifold';
import type { CutRequest, CutResponse, ManifoldInstance } from '../types';
import { cutMesh } from './cutter';

/**
 * 剖切 Worker:manifold wasm 在工作线程初始化,主线程只收发
 * 转移型 ArrayBuffer,拖动控制线时不阻塞渲染。
 */
let manifold: ManifoldInstance | null = null;
let seq = 0;

async function ensure(): Promise<ManifoldInstance> {
  if (!manifold) {
    const mod = (await Module()) as unknown as ManifoldInstance;
    // 友好包装层(ofMesh/cube/getMesh 等)在 setup() 中安装
    mod.setup();
    manifold = mod;
  }
  return manifold;
}

self.onmessage = async (ev: MessageEvent<CutRequest>) => {
  const req = ev.data;
  const start = performance.now();
  const M = await ensure();
  let result;
  try {
    result = cutMesh(M, req.mesh, req.cut, req.bounds);
  } catch (err) {
    // 个别退化网格失败时退化为空,不拖垮整轮剖切
    console.warn('剖切失败,该实体本轮隐藏:', req.meshId, err);
    result = {
      vertices: new Float32Array(0),
      surfaceTriangles: new Uint32Array(0),
      capTriangles: new Uint32Array(0),
      capAxis: 'both' as const,
      empty: true,
    };
  }
  seq += 1;
  const res: CutResponse = {
    meshId: req.meshId,
    requestSeq: seq,
    result,
    elapsedMs: performance.now() - start,
  };
  (postMessage as (msg: CutResponse, transfer: Transferable[]) => void)(res, [
    res.result.vertices.buffer,
    res.result.surfaceTriangles.buffer,
    res.result.capTriangles.buffer,
  ]);
};
