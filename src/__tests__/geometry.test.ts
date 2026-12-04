import { describe, expect, it, beforeAll } from 'vitest';
import Module from 'manifold-3d/manifold';
import { SolidFactory, toMeshData } from '../geometry/solids';
import { buildTomb } from '../geometry/tombBuilder';
import { cutMesh } from '../cut/cutter';
import type { CutState, ManifoldInstance, MeshData } from '../types';

let M: ManifoldInstance;
let F: SolidFactory;

beforeAll(async () => {
  const mod = (await Module()) as unknown as ManifoldInstance;
  mod.setup();
  M = mod;
  F = new SolidFactory(mod);
});

/** 权威水密判定:manifold 能接受即无悬空边/非流形边。 */
function expectManifold(mesh: MeshData, name: string) {
  const mf = M.Manifold.ofMesh({
    numProp: 3,
    vertProperties: mesh.vertices.slice(),
    triVerts: mesh.triangles.slice(),
  });
  expect(mf.status(), `${name} 应为无错误流形体`).toBe('NoError');
  const fCount = mesh.triangles.length / 3;
  const edgeSet = new Set<string>();
  for (let i = 0; i < mesh.triangles.length; i += 3) {
    const [a, b, c] = [mesh.triangles[i], mesh.triangles[i + 1], mesh.triangles[i + 2]];
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      edgeSet.add(u < v ? `${u}_${v}` : `${v}_${u}`);
    }
  }
  const v = mesh.vertices.length / 3;
  const euler = v - edgeSet.size + fCount;
  expect(euler, `${name} 闭合实体欧拉示性数应为偶数`).toBeGreaterThanOrEqual(-2);
  expect(euler % 2, `${name} 欧拉示性数奇偶`).toBe(0);
}

describe('manifold 实体水密性', () => {
  it('盒子水密', () => {
    expectManifold(F.box([-1, -1, -1], [1, 1, 1]), 'box');
  });

  it('筒拱券壳水密(半环截面挤出)', () => {
    expectManifold(
      F.barrelVault({ z0: 0, z1: 4, springY: 2, innerR: 2, thickness: 0.4, segments: 24 }),
      'barrelVault',
    );
  });

  it('穹窿壳水密(球差+半空间,含鼓圈)', () => {
    expectManifold(
      F.dome({ centerY: 2.6, centerZ: 3, innerR: 2.2, thickness: 0.45, drumHeight: 0.4, segments: 28 }),
      'dome',
    );
  });

  it('坡道管壳水密(错切+顶口削平)', () => {
    expectManifold(
      F.slopedTube({
        z0: -10,
        z1: 0,
        floorStartY: -1.6,
        floorEndY: 0,
        topY: 3.4,
        outerHalfW: 1.45,
        innerHalfW: 1.1,
      }),
      'slopedTube',
    );
  });

  it('矩形环管水密(带门洞墙段)', () => {
    expectManifold(
      F.ringBox({
        z0: -0.35,
        z1: 0,
        outer: { x0: -1.45, x1: 1.45, y0: -1.95, y1: 3.4 },
        inner: { x0: -1.1, x1: 1.1, y0: -1.6, y1: 3.35 },
      }),
      'ringBox',
    );
  });
});

describe('manifold 布尔剖切', () => {
  const bounds = {
    min: [-3, -3, -11] as [number, number, number],
    max: [4, 6, 8] as [number, number, number],
  };

  it('纵剖后断面被实心封盖,结果仍为流形', () => {
    const box = F.box([-2, 0, 0], [2, 3, 6]);
    const cut: CutState = {
      mode: 'longitudinal',
      longitudinalX: 0,
      longitudinalKeep: 'positive',
      transverseZ: 2,
      transverseKeep: 'positive',
    };
    const r = cutMesh(M, box, cut, bounds);
    expect(r.empty).toBe(false);
    expect(r.capTriangles.length).toBeGreaterThan(0);
    const merged: MeshData = {
      vertices: r.vertices,
      triangles: new Uint32Array(r.surfaceTriangles.length + r.capTriangles.length),
    };
    merged.triangles.set(r.surfaceTriangles, 0);
    merged.triangles.set(r.capTriangles, r.surfaceTriangles.length);
    expectManifold(merged, 'cut-box');
    for (let i = 0; i < r.vertices.length; i += 3) {
      expect(r.vertices[i]).toBeGreaterThanOrEqual(-0.002);
    }
  });

  it('双剖得到四分之一实体,两类断口都存在', () => {
    const box = F.box([-2, 0, 0], [2, 3, 6]);
    const cut: CutState = {
      mode: 'both',
      longitudinalX: 0,
      longitudinalKeep: 'positive',
      transverseZ: 3,
      transverseKeep: 'positive',
    };
    const r = cutMesh(M, box, cut, bounds);
    expect(r.capAxis).toBe('both');
    expect(r.capTriangles.length).toBeGreaterThan(0);
  });

  it('切在实体之外返回空结果而不抛异常', () => {
    const box = F.box([-2, 0, 0], [2, 3, 6]);
    const cut: CutState = {
      mode: 'longitudinal',
      longitudinalX: 100,
      longitudinalKeep: 'negative',
      transverseZ: 2,
      transverseKeep: 'positive',
    };
    const r = cutMesh(M, box, cut, bounds);
    expect(r.empty).toBe(true);
  });

  it('toMeshData 往返保留三角索引', () => {
    const cube = M.Manifold.cube(2, true);
    const mesh = toMeshData(cube);
    expect(mesh.triangles.length).toBe(36);
    expectManifold(mesh, 'roundtrip');
  });

  it('全部墓室实体均可被 manifold 接受并剖切(无退化网格)', async () => {
    const tomb = await buildTomb(M);
    const cut: CutState = {
      mode: 'both',
      longitudinalX: 0,
      longitudinalKeep: 'positive',
      transverseZ: 2,
      transverseKeep: 'positive',
    };
    let tested = 0;
    let nonEmpty = 0;
    let intersected = 0;
    const errors: string[] = [];
    for (const layer of Object.values(tomb.layers)) {
      for (const e of layer.meshes) {
        try {
          const r = cutMesh(M, e.mesh, cut, tomb.bounds);
          tested++;
          if (!r.empty) {
            nonEmpty++;
            // 实体包围盒与切平面相交,就必须产出实心封盖;
            // 完全落在保留象限内部的实体不产生断口属正常
            const v = e.mesh.vertices;
            let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
            for (let i = 0; i < v.length; i += 3) {
              minX = Math.min(minX, v[i]);
              maxX = Math.max(maxX, v[i]);
              minZ = Math.min(minZ, v[i + 2]);
              maxZ = Math.max(maxZ, v[i + 2]);
            }
            const crosses =
              (minX < cut.longitudinalX && maxX > cut.longitudinalX) ||
              (minZ < cut.transverseZ && maxZ > cut.transverseZ);
            if (crosses) {
              intersected++;
              expect(r.capTriangles.length, `${e.id} 与切面相交却无封盖`).toBeGreaterThan(0);
            }
          }
        } catch (err) {
          errors.push(`${e.id}: ${(err as Error).message}`);
        }
      }
    }
    expect(errors, `剖切失败实体: ${errors.join('; ')}`).toEqual([]);
    expect(tested).toBeGreaterThan(30);
    expect(nonEmpty).toBeGreaterThan(0);
    expect(intersected).toBeGreaterThan(0);
  }, 30000);
});
