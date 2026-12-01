import { useCallback, useEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { SideLight } from "../../data/configurations";
import { useNightEffect } from "./NightContext";
import { lerp } from "./nightFade";
import { BRONZE_TINT, BRUSHED_HEX } from "./swatches";
import { makeBrushedTextures } from "./lp1Textures";
import { getRoomEnvironment } from "./roomEnvironment";

// Painted metal / painted acrylic: slightly metallic with a soft clearcoat.
const PAINT = { metalness: 0.12, roughness: 0.36, clearcoat: 0.55, clearcoatRoughness: 0.22 } as const;

// How hard lit acrylic drives the emissive channel at night. Well above 1 so the surface is a light source: the bloom
// pass spreads it and the neutral tone mapper compresses the hottest part toward a whiter core, while a saturated red
// or blue keeps its hue (it is compressed, not clipped to white).
export const GLOW_INTENSITY = 1.5;

type Shader = { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string };

/**
 * What lit acrylic looks like with the LEDs off. The acrylic behind a white light of any colour temperature is plain
 * white (owner, 2026-11-30: "the acrylic itself appears to be more cream than white. our acrylic is white"): the light
 * is warm or cool, the plastic is not. A coloured glow (red, blue, green...) is pigmented acrylic and keeps its colour.
 * "Coloured" is judged by how far apart the colour's channels are, not by HSL saturation, which calls every pale tint
 * fully saturated.
 */
export function milkyTint(glow: string): THREE.Color {
  const target = new THREE.Color(glow);
  const hex = target.getHexString();
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const chroma = Math.max(r, g, b) - Math.min(r, g, b);
  const t = Math.min(1, Math.max(0, (chroma - 0.35) / 0.3)) * 0.97;
  const unlit = new THREE.Color(ACRYLIC_WHITE).lerp(target, t);
  // Keep strongly coloured acrylic a touch deeper than the glow itself, as pigmented acrylic looks in daylight.
  return t > 0.6 ? unlit.multiplyScalar(0.9) : unlit;
}

/** Opal white acrylic in daylight. */
export const ACRYLIC_WHITE = "#f6f6f4";

interface Attach {
  attach: string;
}

export function PaintedMaterial({ attach, color }: Attach & { color: string }) {
  if (color.toLowerCase() === BRUSHED_HEX) return <BrushedMaterial attach={attach} />;
  return <meshPhysicalMaterial attach={attach} color={color} {...PAINT} />;
}

/**
 * The bronze finish: a satin, warm metal with the fine grain of the brushing and only a soft reflection of the room
 * (it replaced the bright brushed stainless, which read as glossy).
 */
function BrushedMaterial({ attach }: Attach) {
  const gl = useThree((t) => t.gl);
  const textures = useMemo(() => makeBrushedTextures(), []);
  useEffect(
    () => () => {
      textures.map?.dispose();
      textures.roughnessMap?.dispose();
    },
    [textures]
  );
  const envMap = useMemo(() => getRoomEnvironment(gl), [gl]);
  const material = useRef<THREE.MeshPhysicalMaterial>(null);
  useNightEffect((n) => {
    if (material.current) material.current.envMapIntensity = lerp(BRONZE_ENV, 0.18, n);
  });
  // The grain map is a light grey: multiplied by the tint it gives bronze with the same fine brushing.
  return <meshPhysicalMaterial ref={material} attach={attach} map={textures.map} roughnessMap={textures.roughnessMap} envMap={envMap} envMapIntensity={BRONZE_ENV} color={BRONZE_TINT} metalness={0.9} roughness={1} />;
}

/** How much of the room the bronze reflects by day (the stainless had 1.3). */
const BRONZE_ENV = 0.6;

interface GlowMaterialProps extends Attach {
  glow: string;
  /** Dimmer, 0-1 (see brightnessFactor): scales how hard it glows at night. */
  level?: number;
}

/** Light-emitting acrylic: milky tinted acrylic by day, glowing in `glow` at night, fading between the two. */
export function GlowMaterial({ attach, glow, level = 1 }: GlowMaterialProps) {
  const material = useRef<THREE.MeshPhysicalMaterial>(null);
  // Lit, the surface is the glow colour itself; a milky diffuse base on top of the
  // emission would wash saturated colours out toward white.
  const milk = useMemo(() => milkyTint(glow), [glow]);
  const lit = useMemo(() => new THREE.Color(glow).multiplyScalar(0.15), [glow]);
  useNightEffect((n) => {
    const m = material.current;
    if (!m) return;
    m.color.copy(milk).lerp(lit, n);
    m.emissiveIntensity = lerp(0, GLOW_INTENSITY, n) * level;
  });
  return (
    <meshPhysicalMaterial
      ref={material}
      attach={attach}
      metalness={0}
      roughness={0.35}
      clearcoat={0.5}
      clearcoatRoughness={0.25}
      emissive={glow}
      emissiveIntensity={0}
    />
  );
}

const SIDE_MODE: Record<SideLight, number> = { none: 0, full: 1, "partial-back": 2, "partial-front": 3 };

interface SideLitMaterialProps extends Attach {
  color: string;
  glow: string;
  mode: SideLight;
  /** World-unit thickness of the lit band (partial modes). */
  band: number;
  /** Total letter depth in world units (front face z). */
  depth: number;
  /** Dimmer, 0-1 (see brightnessFactor): scales the band's night glow. */
  level?: number;
}

/**
 * Painted side wall with a lit band keyed to object-space z (back = 0, front = depth):
 * `full` lights the whole wall, `partial-back` / `partial-front` a band at that edge.
 * By day the band is milky acrylic; at night it also emits the glow colour, faded in with the night amount.
 */
export function SideLitMaterial({ attach, color, glow, mode, band, depth, level = 1 }: SideLitMaterialProps) {
  const uniforms = useMemo(
    () => ({
      uMode: { value: 0 },
      uBand: { value: 0 },
      uDepth: { value: 1 },
      uNight: { value: 0 },
      uDim: { value: 0 },
      uGlow: { value: new THREE.Color() },
      uGlowBase: { value: new THREE.Color() },
      uMilk: { value: new THREE.Color() },
    }),
    []
  );
  // Mutated in render on purpose: the shader holds these same objects, so the
  // lit band follows the controls without recompiling the program.
  uniforms.uMode.value = SIDE_MODE[mode];
  uniforms.uBand.value = band;
  uniforms.uDepth.value = depth;
  uniforms.uGlow.value.set(glow).multiplyScalar(GLOW_INTENSITY * level);
  uniforms.uMilk.value.copy(milkyTint(glow));
  // Dimmed all the way down at night the band goes dark like a switched-off LED: its milky base fades to the dark tinted base a lit band has.
  uniforms.uDim.value = 1 - level;
  uniforms.uGlowBase.value.set(glow).multiplyScalar(0.15);
  useNightEffect((n) => {
    uniforms.uNight.value = n;
  });

  const onBeforeCompile = useCallback(
    (shader: Shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying float vObjZ;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvObjZ = position.z;");
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          varying float vObjZ;
          uniform float uMode, uBand, uDepth, uNight, uDim;
          uniform vec3 uGlow, uGlowBase, uMilk;`
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          float lit = 0.0;
          float soft = max(uBand * 0.12, 0.002);
          if (uMode > 2.5) lit = smoothstep(uDepth - uBand - soft, uDepth - uBand, vObjZ);
          else if (uMode > 1.5) lit = 1.0 - smoothstep(uBand, uBand + soft, vObjZ);
          else if (uMode > 0.5) lit = 1.0;
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(uMilk, uGlowBase, uNight * uDim), lit);`
        )
        .replace(
          "#include <metalnessmap_fragment>",
          `#include <metalnessmap_fragment>
          metalnessFactor *= 1.0 - lit;`
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += uGlow * lit * uNight;`
        );
    },
    [uniforms]
  );

  return (
    <meshPhysicalMaterial
      attach={attach}
      color={color}
      {...PAINT}
      onBeforeCompile={onBeforeCompile}
      customProgramCacheKey={() => "side-lit"}
    />
  );
}
