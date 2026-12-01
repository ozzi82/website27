import { useMemo } from "react";
import * as THREE from "three";
import { mmToWorld } from "./realSize";
import { SPACER_DIAMETER_MM, SPACER_LENGTH_MM, STUD_DIAMETER_MM, STUD_LENGTH_MM, TAPE_PAD_MM, TAPE_THICKNESS_MM, spacerPoints } from "./spacers";

interface SpacersProps {
  shapes: THREE.Shape[];
  /** Height of the artwork in world units. */
  height: number;
  /** The real size of the sign's larger side, in inches (see realSize.ts). */
  sizeIn: number;
}

const VISUAL_THICKNESS = 2;

/** The white standoff spacers between the wall and the back of the letter (z from the wall up to 0). */
export default function Spacers({ shapes, height, sizeIn }: SpacersProps) {
  const points = useMemo(() => spacerPoints(shapes, height, sizeIn), [shapes, height, sizeIn]);
  const length = mmToWorld(SPACER_LENGTH_MM, sizeIn);
  // Drawn about twice as thick as the real 0.4" spacers, or they would vanish at the preview's distance; the length is true.
  const radius = (mmToWorld(SPACER_DIAMETER_MM, sizeIn) / 2) * VISUAL_THICKNESS;
  const geometry = useMemo(() => new THREE.CylinderGeometry(radius, radius, length, 20, 1), [radius, length]);
  return (
    <>
      {points.map((p, i) => (
        // A cylinder runs along Y; turn it to run along Z, from the wall to the back of the letter.
        <mesh key={i} geometry={geometry} position={[p.x, p.y, -length / 2]} rotation={[Math.PI / 2, 0, 0]}>
          <meshStandardMaterial color="#f4f4f2" roughness={0.45} metalness={0} />
        </mesh>
      ))}
    </>
  );
}

/**
 * The mounting studs: steel rods from the back of each letter into the wall, at the same places as the spacers (they
 * run through them). In the wall from the front; seen once the view is turned behind the sign and the wall hides
 * itself (owner, 2026-12-01: "i dont see the studs?").
 */
export function Studs({ shapes, height, sizeIn }: SpacersProps) {
  const points = useMemo(() => spacerPoints(shapes, height, sizeIn), [shapes, height, sizeIn]);
  const length = mmToWorld(STUD_LENGTH_MM, sizeIn);
  // Drawn a little thicker than the real rod so it reads at the preview's distance, but thinner than a spacer.
  const radius = (mmToWorld(STUD_DIAMETER_MM, sizeIn) / 2) * 1.5;
  const geometry = useMemo(() => new THREE.CylinderGeometry(radius, radius, length, 12, 1), [radius, length]);
  return (
    <>
      {points.map((p, i) => (
        <mesh key={i} geometry={geometry} position={[p.x, p.y, -length / 2]} rotation={[Math.PI / 2, 0, 0]} userData={{ part: "stud" }}>
          <meshStandardMaterial color="#b9bdc2" roughness={0.35} metalness={0.9} />
        </mesh>
      ))}
    </>
  );
}

/**
 * VHB tape on the back of a flat cutout letter: grey foam pads where the letter is wide enough, seen from behind once
 * the wall hides itself. No studs on these letters.
 */
export function Tape({ shapes, height, sizeIn }: SpacersProps) {
  const points = useMemo(() => spacerPoints(shapes, height, sizeIn, 10), [shapes, height, sizeIn]);
  // A pad no wider than the tube a spot was found for, so it never hangs over the letter's edge.
  const side = Math.min(mmToWorld(TAPE_PAD_MM, sizeIn), mmToWorld(SPACER_DIAMETER_MM, sizeIn) * 1.4);
  const thick = mmToWorld(TAPE_THICKNESS_MM, sizeIn);
  const geometry = useMemo(() => new THREE.BoxGeometry(side, side, thick), [side, thick]);
  return (
    <>
      {points.map((p, i) => (
        <mesh key={i} geometry={geometry} position={[p.x, p.y, -thick / 2]} userData={{ part: "tape" }}>
          <meshStandardMaterial color="#8d9196" roughness={0.9} metalness={0} />
        </mesh>
      ))}
    </>
  );
}
