import type { CutMeshResult, CutState, ManifoldInstance, ManifoldMeshInput, MeshData, Vec3 } from '../types';

interface HalfSpace {
  axis: 0 | 2;
  plane: number;
  keep: 'positive' | 'negative';
}

/**
 * 用覆盖包围盒的实体盒与目标做交集实现平面剖切:
 * Manifold 交集会自动沿切面生成水密封盖,断口是实心面而非空壳。
 */
export function cutMesh(
  M: ManifoldInstance,
  mesh: MeshData,
  cut: CutState,
  bounds: { min: Vec3; max: Vec3 },
): CutMeshResult {
  const spaces: HalfSpace[] = [];
  if (cut.mode === 'longitudinal' || cut.mode === 'both') {
    spaces.push({ axis: 0, plane: cut.longitudinalX, keep: cut.longitudinalKeep });
  }
  if (cut.mode === 'transverse' || cut.mode === 'both') {
    spaces.push({ axis: 2, plane: cut.transverseZ, keep: cut.transverseKeep });
  }
  if (spaces.length === 0) {
    return {
      vertices: mesh.vertices,
      surfaceTriangles: mesh.triangles,
      capTriangles: new Uint32Array(0),
      capAxis: 'both',
      empty: false,
    };
  }

  const input: ManifoldMeshInput = {
    numProp: 3,
    vertProperties: mesh.vertices.slice(),
    triVerts: mesh.triangles.slice(),
  };
  let solid = M.Manifold.ofMesh(input);

  const pad = 0.5;
  const span: Vec3 = [
    bounds.max[0] - bounds.min[0] + pad * 2,
    bounds.max[1] - bounds.min[1] + pad * 2,
    bounds.max[2] - bounds.min[2] + pad * 2,
  ];
  for (const hs of spaces) {
    const size: Vec3 = [span[0], span[1], span[2]];
    const center: Vec3 = [
      (bounds.min[0] + bounds.max[0]) / 2,
      (bounds.min[1] + bounds.max[1]) / 2,
      (bounds.min[2] + bounds.max[2]) / 2,
    ];
    // 保留侧:把盒子在该轴上平移,使盒壁恰好落在剖切平面
    const half = size[hs.axis] / 2;
    if (hs.keep === 'positive') {
      center[hs.axis] = hs.plane + half;
    } else {
      center[hs.axis] = hs.plane - half;
    }
    const box = M.Manifold.cube(size, true).translate(center);
    solid = solid.intersect(box);
  }

  if (solid.numTri() === 0) {
    return {
      vertices: new Float32Array(0),
      surfaceTriangles: new Uint32Array(0),
      capTriangles: new Uint32Array(0),
      capAxis: spaces.some((s) => s.axis === 0) && spaces.some((s) => s.axis === 2) ? 'both' : spaces[0].axis === 0 ? 'x' : 'z',
      empty: true,
    };
  }

  const out = solid.getMesh();
  const vertexCount = out.vertProperties.length / out.numProp;
  const vertices = new Float32Array(vertexCount * 3);
  for (let i = 0; i < vertexCount; i++) {
    vertices[i * 3] = out.vertProperties[i * out.numProp];
    vertices[i * 3 + 1] = out.vertProperties[i * out.numProp + 1];
    vertices[i * 3 + 2] = out.vertProperties[i * out.numProp + 2];
  }
  const allTris = out.triVerts;

  // 断口分类:三角片中心落在任一剖切平面上(容差 2mm)即为封盖
  const eps = 0.002;
  const surface: number[] = [];
  const caps: number[] = [];
  const capAxes = new Set<'x' | 'z'>();
  for (let i = 0; i < allTris.length; i += 3) {
    const ia = allTris[i];
    const ib = allTris[i + 1];
    const ic = allTris[i + 2];
    const cx = (vertices[ia * 3] + vertices[ib * 3] + vertices[ic * 3]) / 3;
    const cz = (vertices[ia * 3 + 2] + vertices[ib * 3 + 2] + vertices[ic * 3 + 2]) / 3;
    let isCap = false;
    for (const hs of spaces) {
      const v = hs.axis === 0 ? cx : cz;
      if (Math.abs(v - hs.plane) <= eps) {
        isCap = true;
        capAxes.add(hs.axis === 0 ? 'x' : 'z');
        break;
      }
    }
    if (isCap) caps.push(ia, ib, ic);
    else surface.push(ia, ib, ic);
  }
  const capAxis: CutMeshResult['capAxis'] =
    capAxes.size > 1 ? 'both' : capAxes.has('x') ? 'x' : 'z';
  return {
    vertices,
    surfaceTriangles: new Uint32Array(surface),
    capTriangles: new Uint32Array(caps),
    capAxis,
    empty: false,
  };
}
