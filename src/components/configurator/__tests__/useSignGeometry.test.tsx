import { describe, it, expect, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import * as THREE from "three";
import { useSignGeometry } from "../useSignGeometry";

// A curved outline with a hole, so the bounding height depends on bezier points.
function curvedShape(scale = 1): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0, 2 * scale, 3 * scale, 2 * scale, 3 * scale, 0);
  s.lineTo(3 * scale, -1 * scale);
  s.lineTo(0, -1 * scale);
  s.closePath();
  const hole = new THREE.Path();
  hole.moveTo(0.5 * scale, -0.2 * scale);
  hole.lineTo(1.5 * scale, -0.2 * scale);
  hole.lineTo(1.5 * scale, -0.6 * scale);
  hole.closePath();
  s.holes.push(hole);
  return s;
}

describe("useSignGeometry", () => {
  it("extrudes to exactly the depth it is given, in world units (true scale: the depth does not follow the artwork's height)", () => {
    for (const scale of [1, 4]) {
      const shapes = [curvedShape(scale)];
      const { result } = renderHook(() => useSignGeometry(shapes, 0.03));
      result.current.computeBoundingBox();
      const bb = result.current.boundingBox!;
      expect(bb.max.z - bb.min.z).toBeCloseTo(0.03, 6);
    }
  });

  it("disposes the geometry on unmount", () => {
    const { result, unmount } = renderHook(() => useSignGeometry([curvedShape()], 0.1));
    const spy = vi.spyOn(result.current, "dispose");
    unmount();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("disposes the previous geometry when the shapes are replaced", () => {
    const first = [curvedShape()];
    const { result, rerender } = renderHook(({ s }) => useSignGeometry(s, 0.1), {
      initialProps: { s: first },
    });
    const old = result.current;
    const spy = vi.spyOn(old, "dispose");
    rerender({ s: [curvedShape(2)] });
    expect(result.current).not.toBe(old);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  describe("profiles", () => {
    function boundsOf(shapes: THREE.Shape[]) {
      const g = new THREE.ShapeGeometry(shapes);
      g.computeBoundingBox();
      return g.boundingBox!;
    }

    // x extent of the vertices lying on a given z plane
    function widthAtZ(geometry: THREE.BufferGeometry, z: number) {
      const pos = geometry.attributes.position;
      let min = Infinity;
      let max = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(pos.getZ(i) - z) < 1e-6) {
          min = Math.min(min, pos.getX(i));
          max = Math.max(max, pos.getX(i));
        }
      }
      return max - min;
    }

    it("treats flat like standard: a plain thin extrusion", () => {
      const shapes = [curvedShape()];
      const height = boundsOf(shapes).max.y - boundsOf(shapes).min.y;
      const { result } = renderHook(() => useSignGeometry(shapes, 0.02 * height, "flat"));
      result.current.computeBoundingBox();
      const bb = result.current.boundingBox!;
      expect(bb.min.z).toBeCloseTo(0, 6);
      expect(bb.max.z).toBeCloseTo(height * 0.02, 6);
    });

    it("conical: front face lands at the full depth and is visibly smaller than the base", () => {
      const shapes = [curvedShape()];
      const height = boundsOf(shapes).max.y - boundsOf(shapes).min.y;
      const { result } = renderHook(() => useSignGeometry(shapes, 0.2 * height, "conical"));
      const geometry = result.current;
      geometry.computeBoundingBox();
      const depth = height * 0.2;
      expect(geometry.boundingBox!.max.z).toBeCloseTo(depth, 6);
      const base = widthAtZ(geometry, 0);
      const front = widthAtZ(geometry, depth);
      expect(front).toBeGreaterThan(0);
      expect(front).toBeLessThan(base - 0.01);
    });

    it("conical: the taper below the wall plane is hidden behind the wall, never in front of it", () => {
      const shapes = [curvedShape()];
      const height = boundsOf(shapes).max.y - boundsOf(shapes).min.y;
      const { result } = renderHook(() => useSignGeometry(shapes, 0.2 * height, "conical"));
      result.current.computeBoundingBox();
      expect(result.current.boundingBox!.min.z).toBeLessThan(0);
    });

    it("tube: occupies exactly z in [0, depth] with a rounded (multi-segment) bevel", () => {
      const shapes = [curvedShape()];
      const height = boundsOf(shapes).max.y - boundsOf(shapes).min.y;
      const standard = renderHook(() => useSignGeometry(shapes, 0.2 * height, "standard")).result.current;
      const { result } = renderHook(() => useSignGeometry(shapes, 0.2 * height, "tube"));
      result.current.computeBoundingBox();
      const bb = result.current.boundingBox!;
      expect(bb.min.z).toBeCloseTo(0, 6);
      expect(bb.max.z).toBeCloseTo(height * 0.2, 6);
      expect(result.current.attributes.position.count).toBeGreaterThan(standard.attributes.position.count);
      // the front cap is inset relative to the widest part of the tube
      const front = widthAtZ(result.current, height * 0.2);
      const widest = (() => {
        const pos = result.current.attributes.position;
        let min = Infinity;
        let max = -Infinity;
        for (let i = 0; i < pos.count; i++) {
          min = Math.min(min, pos.getX(i));
          max = Math.max(max, pos.getX(i));
        }
        return max - min;
      })();
      expect(front).toBeLessThan(widest);
    });

    describe("thin strokes", () => {
      // A hairline circle logo: stroke is about 1% of the artwork height.
      function hairlineRing(): THREE.Shape {
        const pts = (r: number) =>
          Array.from({ length: 96 }, (_, i) => new THREE.Vector2(r * Math.cos((2 * Math.PI * i) / 96), r * Math.sin((2 * Math.PI * i) / 96)));
        const shape = new THREE.Shape(pts(1));
        shape.holes = [new THREE.Path(pts(0.98))];
        return shape;
      }

      it("degrades the tube to a plain straight extrusion rather than folding the outline", () => {
        const shapes = [hairlineRing()];
        const tube = renderHook(() => useSignGeometry(shapes, 0.4, "tube")).result.current;
        const standard = renderHook(() => useSignGeometry(shapes, 0.4, "standard")).result.current;
        expect(tube.attributes.position.count).toBe(standard.attributes.position.count);
        tube.computeBoundingBox();
        expect(tube.boundingBox!.min.z).toBeCloseTo(0, 6);
      });

      it("degrades the cone to a straight extrusion too (no taper behind the wall)", () => {
        const shapes = [hairlineRing()];
        const cone = renderHook(() => useSignGeometry(shapes, 0.4, "conical")).result.current;
        cone.computeBoundingBox();
        expect(cone.boundingBox!.min.z).toBeCloseTo(0, 6);
        expect(cone.boundingBox!.max.z).toBeCloseTo(0.4, 6);
      });
    });

    it("has the front face (0), the side walls (1) and the back (2) as material groups of their own, for every profile", () => {
      for (const profile of ["flat", "standard", "conical", "tube"] as const) {
        const { result } = renderHook(() => useSignGeometry([curvedShape()], 0.1, profile));
        const g = result.current;
        const indices = new Set(g.groups.map((x) => x.materialIndex));
        expect([...indices].sort()).toEqual([0, 1, 2]);
        // Every triangle belongs to exactly one group
        const count = g.index ? g.index.count : g.attributes.position.count;
        expect(g.groups.reduce((n, x) => n + x.count, 0)).toBe(count);
        // The front face's triangles look away from the wall, the back's towards it
        const pos = g.attributes.position;
        const at = (i: number) => (g.index ? g.index.getX(i) : i);
        const turn = (i: number) => {
          const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
          return (pos.getX(b) - pos.getX(a)) * (pos.getY(c) - pos.getY(a)) - (pos.getY(b) - pos.getY(a)) * (pos.getX(c) - pos.getX(a));
        };
        for (const x of g.groups) {
          if (x.materialIndex === 1) continue;
          for (let i = x.start; i < x.start + x.count; i += 3) expect(turn(i) < 0, `${profile} material ${x.materialIndex}`).toBe(x.materialIndex === 2);
        }
      }
    });

    it("rebuilds (and disposes the old geometry) when the profile changes", () => {
      const shapes = [curvedShape()];
      const { result, rerender } = renderHook(({ p }) => useSignGeometry(shapes, 0.1, p), {
        initialProps: { p: "standard" as "standard" | "tube" },
      });
      const old = result.current;
      const spy = vi.spyOn(old, "dispose");
      rerender({ p: "tube" });
      expect(result.current).not.toBe(old);
      expect(spy).toHaveBeenCalledTimes(1);
    });
  });
});

describe("useSignGeometry: the eased front edge of a standard letter", () => {
  const square = () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(1, 0);
    s.lineTo(1, 1);
    s.lineTo(0, 1);
    s.closePath();
    return [s];
  };

  it("keeps the letter's depth and outline, with a flat back on the wall, and adds edge faces", () => {
    const shapes = square();
    const g = renderHook(() => useSignGeometry(shapes, 0.1, "standard")).result.current;
    g.computeBoundingBox();
    expect(g.boundingBox!.min.z).toBeCloseTo(0, 6);
    expect(g.boundingBox!.max.z).toBeCloseTo(0.1, 6);
    expect(g.boundingBox!.max.x - g.boundingBox!.min.x).toBeCloseTo(1, 6);
    const flat = renderHook(() => useSignGeometry(shapes, 0.1, "flat")).result.current;
    expect(g.attributes.position.count).toBeGreaterThan(flat.attributes.position.count);
  });
});
