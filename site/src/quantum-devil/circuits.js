// The fifty circuits of Quantum Devil, in play order: five map divisions of ten.
// Difficulty and photon speed rise a little with every circuit. In each division the 3rd, 6th
// and 10th circuits are interference circuits; the rest are routing circuits.

export const PER_DIVISION = 10;
export const CIRCUIT_COUNT = 50;

const lerp = (a, b, t) => a + (b - a) * t;

function circuit(i) {
  const t = i / (CIRCUIT_COUNT - 1);
  const slot = i % PER_DIVISION;
  if (slot === 2 || slot === 5 || slot === 9) {
    const modes = i < 6 ? 2 : i < 26 ? 4 : 6;
    const columns = Math.round(lerp(3, 8, t));
    return {
      type: "interfere",
      modes,
      columns,
      speed: lerp(7, 11.5, t),
      lossy: Math.round(lerp(0, modes * columns * 0.22, t)),
      locked: lerp(0, 0.25, t),
      splits: columns >= 6 ? 2 : 1,
    };
  }
  const modes = 2 * Math.round(lerp(1, 5, t ** 0.6));
  const columns = Math.round(lerp(2, 10, t ** 0.7));
  return {
    type: "route",
    modes,
    columns,
    speed: lerp(5.5, 12.5, t),
    lossy: Math.round(modes * columns * lerp(0.2, 0.4, t)),
    locked: t < 0.12 ? 0 : lerp(0.1, 0.3, t),
    drift: t < 0.3 ? 0 : lerp(0.08, 0.3, t),
    pickups: 1 + Math.round(5 * t),
  };
}

export const CIRCUITS = Array.from({ length: CIRCUIT_COUNT }, (_, i) => circuit(i));

export const circuitSummary = (i) => {
  const spec = CIRCUITS[i];
  const kind = spec.type === "interfere" ? "Interference" : "Routing";
  return `${kind} · ${spec.modes} waveguides × ${spec.columns} stages`;
};
