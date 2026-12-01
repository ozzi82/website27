import { describe, expect, it } from "vitest";
import { configurations } from "../../../data/configurations";
import { glowParts } from "../glowParts";

const parts = (id: string) => {
  const c = configurations.find((x) => x.id === id)!;
  return glowParts(c.light, c.profile);
};

describe("glowParts: what glows in the 3D scene", () => {
  it("LP 11-FS lights the face AND the front half of the side wall, flush (no wall halo); LP 11-BS the back half", () => {
    expect(parts("lp-11-fs-front-side-lit")).toEqual({ face: true, side: "partial-front", sideBand: 0.5, wallSpill: "none", back: false });
    expect(parts("lp-11-bs-back-side-lit")).toMatchObject({ side: "partial-back", sideBand: 0.5 });
  });

  it("face, side and wall light are independent: each lighting code adds its own part", () => {
    expect(parts("lp-11-f-face-lit")).toMatchObject({ face: true, side: "none", wallSpill: "none" });
    expect(parts("lp-11-b-back-lit")).toMatchObject({ face: false, side: "none", wallSpill: "standoff" });
    expect(parts("lp-11-fb-face-halo")).toMatchObject({ face: true, side: "none", wallSpill: "standoff" });
    expect(parts("lp-11-bs-back-side-lit")).toMatchObject({ face: false, side: "partial-back", wallSpill: "flush" });
    expect(parts("lp-11-s-side-lit")).toMatchObject({ face: false, side: "full", wallSpill: "none" });
    expect(parts("lp-11-c-conical")).toMatchObject({ face: true, side: "none" });
  });

  it("the faux-neon letter lights its face and the front half of the side wall; the unlit LP 1 glows nowhere", () => {
    expect(parts("lp-11-n-faux-neon")).toMatchObject({ face: true, side: "partial-front", sideBand: 0.5 });
    expect(parts("lp-1-flat-cutout")).toEqual({ face: false, side: "none", sideBand: null, wallSpill: "none", back: false });
  });

  it("the back of the letter is lit acrylic on halo letters and a back band, and closed (blockout) on the others (owner, 2026-12-01)", () => {
    const lit = ["lp-3-1-standoff-halo", "lp-3-2-flush-mount", "lp-11-b-back-lit", "lp-11-fb-face-halo", "lp-11-bs-back-side-lit"];
    const closed = ["lp-5-trimless-face-lit", "lp-11-f-face-lit", "lp-11-fs-front-side-lit", "lp-11-n-faux-neon", "lp-11-c-conical", "lp-11-s-side-lit", "lp-1-flat-cutout"];
    for (const id of [...lit, ...closed]) expect(configurations.some((c) => c.id === id), id).toBe(true);
    expect(lit.filter((id) => !parts(id).back)).toEqual([]);
    expect(closed.filter((id) => parts(id).back)).toEqual([]);
  });

  it("a face glow in the data always reaches the scene (no configuration with a lit face loses it to a side band)", () => {
    for (const c of configurations) expect(glowParts(c.light, c.profile).face, c.id).toBe(c.light.face === "glow");
  });
});
