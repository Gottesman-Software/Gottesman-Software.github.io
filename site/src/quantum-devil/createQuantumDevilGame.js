import * as THREE from "three";
import { CIRCUITS } from "./circuits.js";
import { createScenery } from "./scenery.js";

// Quantum Devil, circuit edition.
// The player is a photon travelling through a mesh of Mach-Zehnder interferometers (MZIs).
// Each MZI is either "bar" (phase 0, stay on your waveguide) or "cross" (phase pi, swap to
// the neighbouring waveguide). Routing chips use that simplified rule for a single path.
// Interference chips carry complex amplitudes on every waveguide: each MZI is a tunable
// beam splitter with phase 0, pi/2, pi or 3pi/2, and the light is detected over many shots.

const SPACING = 2.4; // lateral distance between waveguides
const GAP_HALF = 0.17; // half the waveguide separation inside a coupler
const LEAD_IN = 9;
const MZI_LENGTH = 10;
const GAP_LENGTH = 7;
const LOCK_T = 0.75; // point inside an MZI where its setting is applied
const LOSS_PER_SEGMENT = 34;

const DRIFT_PERIOD = 1.5; // seconds between flips of an unstable interferometer

const SHOTS = 100; // photons sent through an interference chip
const PASS_SHOTS = 70; // clicks needed at the target detector
const LOSS_KEEP = 0.5; // share of the light that survives a lossy waveguide on an interference chip
const PHASE_NAMES = ["0", "π/2", "π", "3π/2"];
const PHASE_COLORS = [0xe7a941, 0x2dd4bf, 0xff7a1a, 0xa78bfa];
const PLAN_STRETCH = 2.2; // interference chips are drawn wider so the top view reads like a diagram

// The circuits themselves (size, speed, loss, locked and drifting shares) are in circuits.js.
const LEVELS = CIRCUITS;

const COLORS = {
  background: 0x070b14,
  substrate: 0x0a1120,
  guide: 0x8fdcff,
  guideGlow: 0x38bdf8,
  loss: 0xf43f5e,
  gold: 0xe7a941,
  locked: 0x8b93a7,
  drift: 0xd946ef,
  pickup: 0xfde047,
  goldHot: 0xff7a1a,
  panel: 0x1b2145,
  panelEdge: 0x4f56c8,
  panelActive: 0x22d3ee,
  detector: 0x0f3b2c,
  detectorEdge: 0x34d399,
  target: 0xfacc15,
};

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// 1 where the two waveguides of an MZI sit side by side (the two couplers), 0 elsewhere.
function pinch(t) {
  if (t < 0.5) return smooth(0.05, 0.2, t) * (1 - smooth(0.3, 0.45, t));
  return smooth(0.55, 0.7, t) * (1 - smooth(0.8, 0.95, t));
}

function meshPairs(modes, columns) {
  const pairs = [];
  for (let c = 0; c < columns; c += 1) {
    const offset = modes === 2 ? 0 : c % 2;
    const columnPairs = [];
    for (let a = offset; a + 1 < modes; a += 2) columnPairs.push(a);
    pairs.push(columnPairs);
  }
  return pairs;
}

function shuffle(items) {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

// Propagates one photon's amplitudes through the mesh. phaseOf(column, index) is 0..3, the
// MZI phase in units of pi/2; the MZI acts as [[cos, i sin], [i sin, cos]] of half that phase.
// pre[s] / post[s] are the per-waveguide probabilities after s columns, before / after the
// loss in the waveguides that follow that column.
function simulate(layout, phaseOf) {
  const { modes, columns } = layout;
  const re = new Array(modes).fill(0);
  const im = new Array(modes).fill(0);
  re[layout.startMode] = 1;
  const probabilities = () => re.map((value, m) => value * value + im[m] * im[m]);
  const pre = [probabilities()];
  const post = [probabilities()];
  const keep = Math.sqrt(LOSS_KEEP);
  for (let c = 0; c < columns; c += 1) {
    layout.pairs[c].forEach((a, index) => {
      const half = (phaseOf(c, index) * Math.PI) / 4;
      const cos = Math.cos(half);
      const sin = Math.sin(half);
      const ar = re[a];
      const ai = im[a];
      const br = re[a + 1];
      const bi = im[a + 1];
      re[a] = cos * ar - sin * bi;
      im[a] = cos * ai + sin * br;
      re[a + 1] = cos * br - sin * ai;
      im[a + 1] = cos * bi + sin * ar;
    });
    pre.push(probabilities());
    for (let m = 0; m < modes; m += 1) {
      if (layout.lossy[c][m]) {
        re[m] *= keep;
        im[m] *= keep;
      }
    }
    post.push(probabilities());
  }
  return { pre, post };
}

function makeInterfereLayout(spec) {
  const { modes, columns } = spec;
  const pairs = meshPairs(modes, columns);
  const indexAt = (c, mode) => pairs[c].findIndex((left) => left === mode || left + 1 === mode);
  let fallback = null;

  for (let attempt = 0; attempt < 60; attempt += 1) {
    const startMode = Math.floor(Math.random() * modes);
    const solutionK = pairs.map((columnPairs) => columnPairs.map(() => null));
    const kinds = pairs.map((columnPairs) => columnPairs.map(() => "free"));
    const safe = Array.from({ length: columns }, () => new Set());
    let mode = startMode;
    let splitsLeft = spec.splits;
    let c = 0;
    while (c < columns) {
      const index = indexAt(c, mode);
      if (index < 0) {
        safe[c].add(mode);
        c += 1;
        continue;
      }
      const a = pairs[c][index];
      const force = columns - c <= 3 * splitsLeft + 1;
      if (splitsLeft > 0 && c + 2 < columns && (force || Math.random() < 0.5)) {
        // A locked 50:50 splitter, one column where both halves travel on, and a recombiner.
        kinds[c][index] = "locked";
        solutionK[c][index] = 1;
        [a, a + 1].forEach((m) => {
          const neighbour = indexAt(c + 1, m);
          if (neighbour >= 0) solutionK[c + 1][neighbour] = 0;
          safe[c].add(m);
          safe[c + 1].add(m);
        });
        const exit = Math.random() < 0.5 ? a : a + 1;
        solutionK[c + 2][indexAt(c + 2, a)] = exit !== mode ? 1 : 3;
        mode = exit;
        safe[c + 2].add(mode);
        splitsLeft -= 1;
        c += 3;
      } else {
        const cross = Math.random() < 0.5;
        solutionK[c][index] = cross ? 2 : 0;
        if (cross) mode = mode === a ? a + 1 : a;
        safe[c].add(mode);
        c += 1;
      }
    }
    if (splitsLeft === spec.splits) continue;
    const target = mode;

    const lossy = Array.from({ length: columns }, () => new Array(modes).fill(false));
    const candidates = [];
    for (let column = 0; column < columns; column += 1) {
      for (let m = 0; m < modes; m += 1) {
        if (!safe[column].has(m) && !(column === columns - 1 && m === target)) candidates.push([column, m]);
      }
    }
    shuffle(candidates)
      .slice(0, spec.lossy)
      .forEach(([column, m]) => {
        lossy[column][m] = true;
      });

    const lockedK = pairs.map((columnPairs, column) =>
      columnPairs.map((_, index) => {
        if (kinds[column][index] === "locked") return solutionK[column][index];
        if (solutionK[column][index] === null && Math.random() < spec.locked) {
          kinds[column][index] = "locked";
          return [0, 1, 2][Math.floor(Math.random() * 3)];
        }
        return null;
      }),
    );
    const layout = { ...spec, type: "interfere", pairs, lossy, pickups: [], startMode, target, kinds, solutionK };
    const solved = simulate(layout, (column, index) => solutionK[column][index] ?? lockedK[column][index] ?? 0);
    if (solved.post[columns][target] < 0.99) continue;

    // Start from settings that are clearly not a solution yet.
    for (let tries = 0; tries < 40; tries += 1) {
      layout.initialK = pairs.map((columnPairs, column) =>
        columnPairs.map((_, index) => lockedK[column][index] ?? Math.floor(Math.random() * 4)),
      );
      const start = simulate(layout, (column, index) => layout.initialK[column][index]);
      fallback = layout;
      if (start.post[columns][target] < 0.45) return layout;
    }
  }
  return fallback;
}

function makeLayout(levelIndex) {
  const spec = LEVELS[levelIndex];
  if (spec.type === "interfere") return makeInterfereLayout(spec);
  const { modes, columns } = spec;
  const pairs = meshPairs(modes, columns);

  // Walk one random route so that a loss-free solution always exists.
  let mode = Math.floor(Math.random() * modes);
  const startMode = mode;
  const safe = [];
  const solution = new Map(); // "column:left" -> cross state used by the safe route
  for (let c = 0; c < columns; c += 1) {
    const a = pairs[c].find((left) => left === mode || left + 1 === mode);
    if (a !== undefined) {
      const cross = Math.random() < 0.5;
      solution.set(`${c}:${a}`, cross);
      if (cross) mode = mode === a ? a + 1 : a;
    }
    safe.push(mode);
  }
  const target = mode;

  const lossy = Array.from({ length: columns }, () => new Array(modes).fill(false));
  const candidates = [];
  for (let c = 0; c < columns; c += 1) {
    for (let m = 0; m < modes; m += 1) {
      const isTargetArm = c === columns - 1 && m === target;
      if (safe[c] !== m && !isTargetArm) candidates.push([c, m]);
    }
  }
  for (let i = candidates.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  candidates.slice(0, spec.lossy).forEach(([c, m]) => {
    lossy[c][m] = true;
  });

  const pickups = candidates
    .slice(spec.lossy)
    .filter(([c, m]) => !(c === columns - 1 && m !== target))
    .slice(0, spec.pickups);

  const initialCross = pairs.map((columnPairs) => columnPairs.map(() => Math.random() < 0.5));
  // kind: "free" (player sets it), "locked" (fixed), "drift" (flips on a timer).
  const kinds = pairs.map((columnPairs, c) =>
    columnPairs.map((a, index) => {
      const roll = Math.random();
      if (roll < spec.locked) {
        const key = `${c}:${a}`;
        if (solution.has(key)) initialCross[c][index] = solution.get(key);
        return "locked";
      }
      return roll < spec.locked + spec.drift ? "drift" : "free";
    }),
  );
  return { ...spec, type: "route", pairs, lossy, pickups, startMode, target, initialCross, kinds };
}

const columnStart = (c) => LEAD_IN + c * (MZI_LENGTH + GAP_LENGTH);
const lockPoint = (c) => columnStart(c) + MZI_LENGTH * LOCK_T;
const lateral = (layout, mode) => (mode - (layout.modes - 1) / 2) * SPACING;
const chipLength = (layout) => columnStart(layout.columns);

function guideX(layout, mode, u) {
  const base = lateral(layout, mode);
  const span = MZI_LENGTH + GAP_LENGTH;
  const c = Math.floor((u - LEAD_IN) / span);
  if (u < LEAD_IN || c < 0 || c >= layout.columns) return base;
  const t = (u - columnStart(c)) / MZI_LENGTH;
  if (t > 1) return base;
  const a = layout.pairs[c].find((left) => left === mode || left + 1 === mode);
  if (a === undefined) return base;
  const direction = mode === a ? 1 : -1;
  return base + direction * pinch(t) * (SPACING / 2 - GAP_HALF);
}

function labelTexture(text, color, size = 64) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const font = `700 ${size}px "Roboto Mono", ui-monospace, Menlo, monospace`;
  context.font = font;
  canvas.width = Math.ceil(context.measureText(text).width) + 32;
  canvas.height = size + 28;
  context.font = font;
  context.textBaseline = "middle";
  context.fillStyle = color;
  context.fillText(text, 16, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.userData.aspect = canvas.width / canvas.height;
  return texture;
}

// stretch undoes the sideways scale of the chip a label sits on.
function labelSprite(texture, height, stretch = 1) {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  sprite.scale.set((height * texture.userData.aspect) / stretch, height, 1);
  return sprite;
}

function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.25, "rgba(160,230,255,0.75)");
  gradient.addColorStop(1, "rgba(56,189,248,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function disposeTree(root) {
  root.traverse((node) => {
    node.geometry?.dispose();
    const materials = Array.isArray(node.material) ? node.material : node.material ? [node.material] : [];
    materials.forEach((material) => {
      material.map?.dispose();
      material.dispose();
    });
  });
}

function tube(points, radius, material, radialSegments = 8) {
  const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
  const geometry = new THREE.TubeGeometry(curve, Math.max(8, points.length * 2), radius, radialSegments, false);
  return new THREE.Mesh(geometry, material);
}

function guidePoints(layout, mode, from, to, y = 0.08) {
  const points = [];
  const steps = Math.max(2, Math.ceil((to - from) / 0.3));
  for (let i = 0; i <= steps; i += 1) {
    const u = from + ((to - from) * i) / steps;
    points.push(new THREE.Vector3(guideX(layout, mode, u), y, -u));
  }
  return points;
}

function buildChip(layout) {
  const chip = new THREE.Group();
  const length = chipLength(layout);
  // The chip is a dark raised board; the city in scenery.js starts at its edge.
  const boardHalf = (layout.modes * SPACING) / 2 + (layout.type === "interfere" ? 1.2 : 1.7);
  const boardNear = 9;
  const boardFar = -(length + (layout.type === "interfere" ? 15 : 6));

  const interfere = layout.type === "interfere";
  const stretch = interfere ? PLAN_STRETCH : 1;
  const substrate = new THREE.Mesh(
    new THREE.BoxGeometry(boardHalf * 2, 0.4, boardNear - boardFar),
    new THREE.MeshBasicMaterial({ color: COLORS.substrate }),
  );
  substrate.position.set(0, -0.22, (boardNear + boardFar) / 2);
  const rim = new THREE.LineSegments(
    new THREE.EdgesGeometry(substrate.geometry),
    new THREE.LineBasicMaterial({ color: COLORS.panelActive }),
  );
  rim.position.copy(substrate.position);
  chip.add(rim);
  chip.add(substrate);

  const dots = [];
  for (let x = -boardHalf + 0.5; x <= boardHalf - 0.4; x += 1.2) {
    for (let z = boardNear - 0.6; z >= boardFar + 0.4; z -= 1.2) dots.push(x, 0, z);
  }
  const dotGeometry = new THREE.BufferGeometry();
  dotGeometry.setAttribute("position", new THREE.Float32BufferAttribute(dots, 3));
  chip.add(
    new THREE.Points(
      dotGeometry,
      new THREE.PointsMaterial({ color: 0x24304f, size: 0.07, sizeAttenuation: true }),
    ),
  );

  // On interference chips the waveguides are dim and the light in them is drawn on top.
  const guideMaterial = new THREE.MeshBasicMaterial({ color: interfere ? 0x2b4a63 : COLORS.guide });
  const glowMaterial = new THREE.MeshBasicMaterial({
    color: COLORS.guideGlow,
    transparent: true,
    opacity: interfere ? 0.05 : 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let m = 0; m < layout.modes; m += 1) {
    const points = guidePoints(layout, m, -6, length + 1.2);
    chip.add(tube(points, 0.07, guideMaterial));
    chip.add(tube(points, 0.2, glowMaterial, 6));
  }

  const lossMaterial = new THREE.MeshBasicMaterial({ color: COLORS.loss, transparent: true, opacity: 0.95 });
  const lossGlow = new THREE.MeshBasicMaterial({
    color: COLORS.loss,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  layout.lossy.forEach((row, c) => {
    row.forEach((isLossy, m) => {
      if (!isLossy) return;
      const from = columnStart(c) + MZI_LENGTH + 0.6;
      const to = columnStart(c + 1) - 0.6;
      const points = [];
      for (let u = from; u <= to; u += 0.35) {
        const wobble = Math.sin(u * 9) * 0.05;
        points.push(new THREE.Vector3(lateral(layout, m) + wobble, 0.09, -u));
      }
      chip.add(tube(points, 0.1, lossMaterial));
      chip.add(tube(points, 0.32, lossGlow, 6));
    });
  });

  const lights = [];
  if (interfere) {
    for (let s = 0; s <= layout.columns; s += 1) {
      const from = s === 0 ? -6 : lockPoint(s - 1);
      const to = s === layout.columns ? length + 1.2 : lockPoint(s);
      const row = [];
      for (let m = 0; m < layout.modes; m += 1) {
        const light = tube(
          guidePoints(layout, m, from, to, 0.12),
          0.2,
          new THREE.MeshBasicMaterial({ color: 0xc9f1ff, transparent: true, opacity: 0, depthWrite: false }),
          6,
        );
        light.visible = false;
        chip.add(light);
        row.push(light);
      }
      lights.push(row);
    }
  }

  const textures = interfere
    ? {
        free: PHASE_NAMES.map((name) => labelTexture(`θ ${name}`, "#e6f6ff")),
        locked: ["straight", "50:50", "cross", "50:50"].map((text) => labelTexture(text, "#aab2c5")),
      }
    : {
        free: [labelTexture("θ 0  straight", "#9fb4d6"), labelTexture("θ π  cross", "#ffb36b")],
        locked: [labelTexture("locked  straight", "#aab2c5"), labelTexture("locked  cross", "#aab2c5")],
        drift: [labelTexture("drifting  straight", "#f0abfc"), labelTexture("drifting  cross", "#f0abfc")],
      };
  const mzis = [];
  const grid = layout.pairs.map(() => []);
  layout.pairs.forEach((columnPairs, c) => {
    columnPairs.forEach((a, index) => {
      const centerX = (lateral(layout, a) + lateral(layout, a + 1)) / 2;
      const centerZ = -(columnStart(c) + MZI_LENGTH / 2);
      const panelGeometry = new THREE.BoxGeometry(SPACING * 2 - 0.5, 0.04, MZI_LENGTH - 0.6);
      const panel = new THREE.Mesh(
        panelGeometry,
        new THREE.MeshBasicMaterial({ color: COLORS.panel, transparent: true, opacity: 0.55 }),
      );
      panel.position.set(centerX, 0.0, centerZ);
      chip.add(panel);
      const edge = new THREE.LineSegments(
        new THREE.EdgesGeometry(panelGeometry),
        new THREE.LineBasicMaterial({ color: COLORS.panelEdge }),
      );
      edge.position.copy(panel.position);
      chip.add(edge);

      // Heater over the left arm, with two contact pads.
      const heaterMaterial = new THREE.MeshBasicMaterial({ color: COLORS.gold });
      const heater = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 2.2), heaterMaterial);
      heater.position.set(lateral(layout, a), 0.24, centerZ);
      chip.add(heater);
      [-0.8, 0.8].forEach((dz) => {
        const stem = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), heaterMaterial);
        stem.scale.set(12, 1, 1);
        stem.position.set(lateral(layout, a) - 0.45, 0.24, centerZ + dz);
        chip.add(stem);
        const pad = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.34), heaterMaterial);
        pad.position.set(lateral(layout, a) - 0.82, 0.24, centerZ + dz);
        chip.add(pad);
      });

      const kind = layout.kinds[c][index];
      const [barTexture, crossTexture] = textures[kind];
      const labelHeight = !interfere ? 0.85 : kind === "locked" ? 2.2 : 2.6;
      const label = labelSprite(barTexture, labelHeight, stretch);
      label.position.set(centerX, 1.3, interfere ? centerZ : centerZ - 3.4);
      chip.add(label);

      const mzi = {
        column: c,
        left: a,
        index,
        cross: interfere ? false : layout.initialCross[c][index],
        k: interfere ? layout.initialK[c][index] : 0,
        labelHeight,
        textures: textures[kind],
        kind,
        phaseOffset: Math.random() * DRIFT_PERIOD,
        panel,
        edge,
        heaterMaterial,
        label,
        barTexture,
        crossTexture,
      };
      mzis.push(mzi);
      grid[c][index] = mzi;
    });
  });

  const pickupMaterial = new THREE.MeshBasicMaterial({ color: COLORS.pickup });
  const pickups = layout.pickups.map(([c, m]) => {
    const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), pickupMaterial);
    const u = columnStart(c) + MZI_LENGTH + GAP_LENGTH / 2;
    mesh.position.set(lateral(layout, m), 0.55, -u);
    chip.add(mesh);
    return { column: c, mode: m, u, mesh, taken: false };
  });

  const detectors = [];
  for (let m = 0; m < layout.modes; m += 1) {
    const isTarget = m === layout.target;
    const x = lateral(layout, m);
    const z = -(length + 2.4);
    const geometry = new THREE.BoxGeometry(SPACING - 0.5, 0.5, 3);
    const body = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color: isTarget ? 0x4a3a08 : COLORS.detector,
        transparent: true,
        opacity: 0.85,
      }),
    );
    body.position.set(x, 0.25, z);
    chip.add(body);
    const edge = new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry),
      new THREE.LineBasicMaterial({ color: isTarget ? COLORS.target : COLORS.detectorEdge }),
    );
    edge.position.copy(body.position);
    chip.add(edge);

    // Meander on top of the detector.
    const meander = [];
    for (let i = 0; i <= 8; i += 1) {
      const side = i % 2 === 0 ? -0.55 : 0.55;
      meander.push(new THREE.Vector3(x - 0.6 + i * 0.15, 0.52, z + side));
      meander.push(new THREE.Vector3(x - 0.6 + (i + 1) * 0.15, 0.52, z + side));
    }
    chip.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(meander),
        new THREE.LineBasicMaterial({ color: isTarget ? 0xfff1a8 : 0xc7d2fe }),
      ),
    );

    const nameHeight = interfere ? 2.4 : 0.8;
    const name = labelSprite(labelTexture(`d${m}`, isTarget ? "#facc15" : "#34d399"), nameHeight, stretch);
    name.position.set(x, 1.6, interfere ? z - 6.5 : z);
    chip.add(name);

    let beacon = null;
    if (isTarget && !interfere) {
      beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5, 0.9, 16, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: COLORS.target,
          transparent: true,
          opacity: 0.2,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      beacon.position.set(x, 8, z);
      chip.add(beacon);
    }
    detectors.push({ body, beacon, name, nameHeight, nameZ: name.position.z, text: `d${m}` });
  }

  chip.scale.x = stretch;
  const board = { half: boardHalf * stretch, near: boardNear, far: boardFar };
  return { chip, mzis, grid, lights, detectors, pickups, board };
}

export function createQuantumDevilGame(container, callbacks = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  } catch {
    callbacks.onError?.("This browser could not start 3D graphics (WebGL).");
    return { destroy() {}, input() {} };
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(COLORS.background);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 4 / 3, 0.1, 600);

  const glow = glowTexture();
  const photon = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 20, 14),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
  );
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glow,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    }),
  );
  halo.scale.set(2.6, 2.6, 1);
  photon.add(core, halo);
  scene.add(photon);

  // One glow per waveguide, used on interference chips where the light is spread out.
  const blobs = Array.from({ length: 12 }, () => {
    const blob = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glow,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
      }),
    );
    blob.visible = false;
    scene.add(blob);
    return blob;
  });
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  const TRAIL = 36;
  const trailPositions = new Float32Array(TRAIL * 3);
  const trailGeometry = new THREE.BufferGeometry();
  trailGeometry.setAttribute("position", new THREE.BufferAttribute(trailPositions, 3));
  const trail = new THREE.Line(
    trailGeometry,
    new THREE.LineBasicMaterial({ color: 0xbfeaff, transparent: true, opacity: 0.7 }),
  );
  trail.frustumCulled = false;
  scene.add(trail);

  const state = {
    level: 0,
    score: 0,
    lost: 0,
    phase: "intro", // intro | run | hit | miss | done
    timer: 0,
    u: -4,
    mode: 0,
    x: 0,
    brightness: 100,
    message: "",
    elapsed: 0,
    bonus: 0,
    paused: false,
    chance: 0,
    sel: null,
  };
  let layout = null;
  let built = null;
  let scenery = null;
  let sim = null;
  let title = "";
  const sound = callbacks.sound ?? null;
  let brightnessBefore = 100;
  let disposed = false;
  let lastEmit = "";
  const cameraPosition = new THREE.Vector3();
  const cameraTarget = new THREE.Vector3();

  function emit() {
    if (!layout) return;
    const payload = {
      level: state.level + 1,
      levels: LEVELS.length,
      target: layout ? `d${layout.target}` : "",
      mode: `d${state.mode}`,
      brightness: Math.max(0, Math.round(state.brightness)),
      score: Math.round(state.score),
      lost: state.lost,
      phase: state.phase,
      message: state.message,
      completed: state.phase === "done",
      kind: layout ? layout.type : "route",
      chance: state.chance,
      paused: state.paused,
    };
    const key = JSON.stringify(payload);
    if (key !== lastEmit) {
      lastEmit = key;
      callbacks.onState?.(payload);
    }
  }

  function applyInterfereLook(mzi, active) {
    const texture = mzi.textures[mzi.k];
    mzi.label.material.map = texture;
    mzi.label.scale.set((mzi.labelHeight * texture.userData.aspect) / PLAN_STRETCH, mzi.labelHeight, 1);
    mzi.label.material.opacity = 1;
    mzi.heaterMaterial.color.setHex(mzi.kind === "locked" ? COLORS.locked : PHASE_COLORS[mzi.k]);
    const idleEdge = mzi.kind === "locked" ? COLORS.locked : COLORS.panelEdge;
    mzi.edge.material.color.setHex(active ? COLORS.target : idleEdge);
    mzi.panel.material.opacity = active ? 0.95 : 0.55;
    mzi.panel.material.color.setHex(active ? 0x1d6f8f : COLORS.panel);
  }

  // Interferometers the wavefront has not reached yet and the player may still tune.
  function selectable() {
    return built.mzis.filter((mzi) => mzi.kind === "free" && lockPoint(mzi.column) > state.u);
  }

  function setDetectorText(m, text) {
    const detector = built.detectors[m];
    if (detector.text === text) return;
    detector.text = text;
    detector.name.material.map.dispose();
    const texture = labelTexture(text, m === layout.target ? "#facc15" : "#34d399");
    detector.name.material.map = texture;
    detector.name.scale.set(
      (detector.nameHeight * texture.userData.aspect) / PLAN_STRETCH,
      detector.nameHeight,
      1,
    );
  }

  // Re-runs the light through the chip with the current phases and redraws the prediction.
  function recompute() {
    sim = simulate(layout, (c, index) => built.grid[c][index].k);
    built.lights.forEach((row, s) => {
      row.forEach((light, m) => {
        const p = sim.pre[s][m];
        light.visible = p > 0.004;
        light.material.opacity = 0.12 + 0.88 * Math.min(1, p);
      });
    });
    const final = sim.post[layout.columns];
    final.forEach((p, m) => setDetectorText(m, `d${m} ${Math.round(p * 100)}%`));
    state.chance = Math.round(final[layout.target] * 100);
  }

  // Probability on each waveguide at the wavefront.
  function frontProbs() {
    let s = 0;
    while (s < layout.columns && lockPoint(s) <= state.u) s += 1;
    if (s === 0) return sim.pre[0];
    const through = Math.min(1, Math.max(0, (state.u - columnStart(s - 1) - MZI_LENGTH) / GAP_LENGTH));
    return sim.pre[s].map((p, m) => p + (sim.post[s][m] - p) * through);
  }

  function applyMziLook(mzi, active) {
    mzi.label.material.map = mzi.cross ? mzi.crossTexture : mzi.barTexture;
    const texture = mzi.label.material.map;
    mzi.label.scale.set(0.85 * texture.userData.aspect, 0.85, 1);
    mzi.label.material.opacity = active ? 1 : 0.45;
    mzi.heaterMaterial.color.setHex(mzi.cross ? COLORS.goldHot : COLORS.gold);
    const idleEdge =
      mzi.kind === "locked" ? COLORS.locked : mzi.kind === "drift" ? COLORS.drift : COLORS.panelEdge;
    mzi.edge.material.color.setHex(active && mzi.kind !== "locked" ? COLORS.panelActive : idleEdge);
    mzi.panel.material.opacity = active ? 0.9 : 0.55;
    mzi.panel.material.color.setHex(active ? 0x123a55 : COLORS.panel);
  }

  function nextMzi() {
    if (!built) return null;
    for (let c = 0; c < layout.columns; c += 1) {
      const lockU = columnStart(c) + MZI_LENGTH * LOCK_T;
      if (lockU <= state.u) continue;
      const found = built.mzis.find(
        (mzi) => mzi.column === c && (mzi.left === state.mode || mzi.left + 1 === state.mode),
      );
      if (found) return found;
    }
    return null;
  }

  function refreshMzis() {
    const live = state.phase === "run" || state.phase === "intro";
    if (layout.type === "interfere") {
      built.mzis.forEach((mzi) => applyInterfereLook(mzi, live && mzi === state.sel));
      return;
    }
    const active = live ? nextMzi() : null;
    built?.mzis.forEach((mzi) => applyMziLook(mzi, mzi === active));
  }

  // fresh = false keeps the player's phases and the clock (a retry of an interference chip).
  function resetRun(fresh = true) {
    state.u = -4;
    state.mode = layout.startMode;
    state.x = lateral(layout, state.mode);
    state.brightness = 100;
    brightnessBefore = 100;
    sound?.music(Math.floor(state.level / 10), "calm");
    state.paused = false;
    state.chance = 0;
    if (layout.type === "interfere") {
      if (fresh) {
        state.elapsed = 0;
        built.mzis.forEach((mzi) => {
          mzi.k = layout.initialK[mzi.column][mzi.index];
        });
      }
      state.sel = selectable()[0] ?? null;
      recompute();
      state.phase = "intro";
      state.timer = 0;
      state.message = `${title}. Tune the phases until the light meets at d${layout.target}.`;
      refreshMzis();
      emit();
      return;
    }
    state.sel = null;
    state.elapsed = 0;
    built.pickups.forEach((pickup) => {
      pickup.taken = false;
      pickup.mesh.visible = true;
    });
    built.mzis.forEach((mzi) => {
      const index = layout.pairs[mzi.column].indexOf(mzi.left);
      mzi.cross = layout.initialCross[mzi.column][index];
    });
    for (let i = 0; i < TRAIL; i += 1) {
      trailPositions[i * 3] = state.x;
      trailPositions[i * 3 + 1] = 0.3;
      trailPositions[i * 3 + 2] = -state.u;
    }
    state.phase = "intro";
    state.timer = 0;
    state.message = `${title}. Reach detector d${layout.target}.`;
    refreshMzis();
    emit();
  }

  function loadLevel(index) {
    if (built) {
      scene.remove(built.chip);
      disposeTree(built.chip);
      scene.remove(scenery.group);
      disposeTree(scenery.group);
    }
    state.level = index;
    layout = makeLayout(index);
    built = buildChip(layout);
    scene.add(built.chip);
    scenery = createScenery({ stop: index, name: title, board: built.board, fromAbove: layout.type === "interfere" });
    scene.add(scenery.group);
    scene.background = new THREE.Color(scenery.sky);
    // The top view of interference circuits is too far up for fog.
    const length = chipLength(layout);
    scene.fog = layout.type === "interfere" ? null : new THREE.Fog(scenery.sky, 70 + length * 0.5, 230 + length);
    resetRun();
  }

  function startRun() {
    if (state.phase !== "intro") return;
    state.phase = "run";
    state.message = "";
    sound?.launch();
    sound?.music(Math.floor(state.level / 10), "drive");
    emit();
  }

  function finish(phase, message) {
    sound?.stop();
    if (phase === "hit") sound?.hit();
    else if (phase === "miss") sound?.miss();
    state.phase = phase;
    state.timer = 0;
    state.message = message;
    refreshMzis();
    emit();
  }

  function setExit(side) {
    if (state.phase === "intro") startRun();
    if (state.phase !== "run") return;
    const mzi = nextMzi();
    if (!mzi || mzi.kind === "locked") return;
    sound?.step();
    if (side === "toggle") {
      mzi.cross = !mzi.cross;
    } else {
      const wanted = side === "left" ? mzi.left : mzi.left + 1;
      mzi.cross = wanted !== state.mode;
    }
    refreshMzis();
  }

  // Interference chips: move the selection or step the selected phase by pi/2.
  function tune(action) {
    if (state.phase !== "intro" && state.phase !== "run") return;
    const options = selectable();
    if (!options.length) return;
    const at = options.indexOf(state.sel);
    if (action === "toggle") {
      if (at < 0) state.sel = options[0];
      state.sel.k = (state.sel.k + 1) % 4;
      recompute();
      sound?.step();
    } else {
      const step = action === "left" ? -1 : 1;
      state.sel = options[at < 0 ? 0 : (at + step + options.length) % options.length];
    }
    refreshMzis();
    emit();
  }

  function setPaused(paused) {
    if (state.phase !== "intro" && state.phase !== "run") return;
    state.paused = paused;
    if (paused) sound?.losing(false);
    sound?.hold(paused);
    emit();
  }

  // Sends SHOTS photons through the tuned chip and counts the clicks.
  function measure() {
    const final = sim.post[layout.columns];
    const counts = new Array(layout.modes).fill(0);
    for (let i = 0; i < SHOTS; i += 1) {
      let r = Math.random();
      for (let m = 0; m < layout.modes; m += 1) {
        r -= final[m];
        if (r < 0) {
          counts[m] += 1;
          break;
        }
      }
    }
    counts.forEach((count, m) => setDetectorText(m, `d${m} ×${count}`));
    const clicks = counts[layout.target];
    if (clicks >= PASS_SHOTS) {
      const par = (chipLength(layout) + 5) / layout.speed + 5 * layout.columns;
      state.bonus = Math.max(0, Math.round((par - state.elapsed) * 10));
      state.score += 100 + 20 * state.level + clicks + state.bonus;
      const bonus = state.bonus > 0 ? ` Quick-solve bonus +${state.bonus}.` : "";
      finish("hit", `${clicks} of ${SHOTS} photons clicked at d${layout.target}.${bonus}`);
    } else {
      state.lost += 1;
      finish("miss", `Only ${clicks} of ${SHOTS} photons reached d${layout.target}. ${PASS_SHOTS} needed.`);
    }
  }

  function restart() {
    state.paused = false;
    sound?.hold(false);
    if (state.phase === "idle") return;
    if (state.phase === "done") play(state.level, title);
    else resetRun();
  }

  // Starts one circuit. The map decides which; the game reports back through onState.
  function play(index, name) {
    title = name || `Circuit ${index + 1}`;
    state.score = 0;
    state.lost = 0;
    lastEmit = "";
    loadLevel(index);
  }

  function stop() {
    sound?.hold(false);
    sound?.stop();
    state.paused = false;
    state.phase = "idle";
  }

  function receive(action, pressed = true) {
    if (action === "pause") {
      if (pressed) setPaused(!state.paused);
      return;
    }
    if (state.paused) {
      if (pressed && action === "restart") restart();
      else if (pressed && action === "start") setPaused(false);
      return;
    }
    const interfere = layout.type === "interfere";
    if (!pressed) return;
    if (action === "left" || action === "right" || action === "toggle") {
      if (interfere) tune(action);
      else setExit(action);
    } else if (action === "restart") restart();
    else if (action === "start") {
      if (state.phase === "done") restart();
      else startRun();
    }
  }

  function step(dt) {
    if (state.paused || state.phase === "idle") return;
    state.timer += dt;
    const interfere = layout.type === "interfere";
    if (state.phase === "intro") {
      // Interference chips wait for the player; the clock for the speed bonus runs meanwhile.
      if (interfere) {
        state.elapsed += dt;
        // Clear the briefing so it does not cover the chip while the player tunes it.
        if (state.timer > 5 && state.message) {
          state.message = "";
          emit();
        }
      } else if (state.timer > 4) startRun();
      return;
    }
    if (state.phase === "hit") {
      if (state.timer > 1.8) {
        finish("done", `${title} cleared. Score ${Math.round(state.score)}.`);
      }
      return;
    }
    if (state.phase === "miss") {
      if (state.timer > (interfere ? 3 : 2)) resetRun(!interfere);
      return;
    }
    if (state.phase !== "run") return;

    state.elapsed += dt;
    // Sound follows the photon: tension rises toward the detectors, crackle while light is lost.
    sound?.tension(Math.min(1, Math.max(0, state.u / chipLength(layout))));
    sound?.losing(state.brightness < brightnessBefore - 0.01);
    brightnessBefore = state.brightness;

    if (interfere) {
      state.u += layout.speed * dt;
      if (state.sel && lockPoint(state.sel.column) <= state.u) {
        state.sel = selectable()[0] ?? null;
        refreshMzis();
      }
      const probs = frontProbs();
      state.brightness = 100 * probs.reduce((sum, p) => sum + p, 0);
      state.mode = probs.indexOf(Math.max(...probs));
      if (state.u >= chipLength(layout) + 1.2) measure();
      else emit();
      return;
    }

    let drifted = false;
    built.mzis.forEach((mzi) => {
      // An unstable interferometer holds still once the photon is inside it, so the setting
      // the player sees on entry is the one that applies unless they change it.
      if (mzi.kind !== "drift" || columnStart(mzi.column) <= state.u) return;
      const before = Math.floor((state.elapsed - dt + mzi.phaseOffset) / DRIFT_PERIOD);
      const after = Math.floor((state.elapsed + mzi.phaseOffset) / DRIFT_PERIOD);
      if (after !== before) {
        mzi.cross = !mzi.cross;
        drifted = true;
      }
    });
    if (drifted) refreshMzis();

    const previousU = state.u;
    state.u += layout.speed * dt;

    built.pickups.forEach((pickup) => {
      if (pickup.taken || pickup.mode !== state.mode) return;
      if (previousU < pickup.u && state.u >= pickup.u) {
        pickup.taken = true;
        pickup.mesh.visible = false;
        state.score += 50;
        state.brightness = Math.min(100, state.brightness + 15);
        brightnessBefore = state.brightness;
        sound?.pickup();
      }
    });

    for (let c = 0; c < layout.columns; c += 1) {
      const lockU = columnStart(c) + MZI_LENGTH * LOCK_T;
      if (previousU < lockU && state.u >= lockU) {
        const mzi = built.mzis.find(
          (item) => item.column === c && (item.left === state.mode || item.left + 1 === state.mode),
        );
        if (mzi?.cross) state.mode = state.mode === mzi.left ? mzi.left + 1 : mzi.left;
        refreshMzis();
      }
      const gapFrom = columnStart(c) + MZI_LENGTH;
      const gapTo = columnStart(c + 1);
      if (layout.lossy[c][state.mode] && state.u > gapFrom && previousU < gapTo) {
        const travelled = Math.min(state.u, gapTo) - Math.max(previousU, gapFrom);
        state.brightness -= (LOSS_PER_SEGMENT * travelled) / GAP_LENGTH;
      }
    }

    if (state.brightness <= 0) {
      state.brightness = 0;
      state.lost += 1;
      finish("miss", "Photon absorbed. Too much loss on that route.");
      return;
    }

    if (state.u >= chipLength(layout) + 1.2) {
      if (state.mode === layout.target) {
        state.score += 100 + 20 * state.level + state.brightness;
        finish("hit", `Click. Detected at d${layout.target}.`);
      } else {
        state.lost += 1;
        finish("miss", `Wrong detector: d${state.mode}. Target was d${layout.target}.`);
      }
      return;
    }
    emit();
  }

  // Interference chips are seen from straight above, laid out like a circuit diagram.
  function drawInterfere(time) {
    photon.visible = false;
    trail.visible = false;
    const live = state.phase === "intro" || state.phase === "run";
    const probs = frontProbs();
    blobs.forEach((blob, m) => {
      const p = m < layout.modes ? probs[m] : 0;
      blob.visible = live && p > 0.01;
      if (!blob.visible) return;
      const size = 1.2 + 3.4 * Math.sqrt(p);
      blob.scale.set(size, size, 1);
      blob.position.set(guideX(layout, m, state.u) * PLAN_STRETCH, 0.4, -state.u);
    });
    const pulse = 0.5 + 0.5 * Math.sin(time * 4);
    built.detectors.forEach((detector) => {
      if (detector.beacon) detector.beacon.material.opacity = 0.3 + 0.2 * pulse;
    });

    const length = chipLength(layout);
    const landscape = camera.aspect >= 1;
    // Upright screens: leave room under the chip for the launch button, and stagger the
    // detector read-outs so neighbours do not overlap.
    const below = landscape ? 0 : (length + 26) * 0.22;
    const above = landscape ? 0 : 10; // clears the brightness bar
    const along = length + 26 + below + above;
    const across = layout.modes * SPACING * PLAN_STRETCH + 8;
    built.detectors.forEach((detector, m) => {
      detector.name.position.z = detector.nameZ - (!landscape && m % 2 ? 3.4 : 0);
    });
    if (camera.fov !== 55) {
      camera.fov = 55;
      camera.updateProjectionMatrix();
    }
    const reach = 2 * Math.tan((55 * Math.PI) / 360);
    const height = landscape
      ? Math.max(along / (reach * camera.aspect), across / reach)
      : Math.max(along / reach, across / (reach * camera.aspect));
    const centre = -(length + 10 - below + above) / 2;
    cameraPosition.set(0, height, centre);
    cameraTarget.set(0, 0, centre);
    camera.up.set(landscape ? -1 : 0, 0, landscape ? 0 : -1);
    camera.position.copy(cameraPosition);
    camera.lookAt(cameraTarget);
    renderer.render(scene, camera);
  }

  function draw(dt, time) {
    if (layout.type === "interfere") {
      drawInterfere(time);
      return;
    }
    blobs.forEach((blob) => {
      blob.visible = false;
    });
    trail.visible = true;
    camera.up.set(0, 1, 0);
    const targetX = guideX(layout, state.mode, state.u);
    state.x += (targetX - state.x) * Math.min(1, dt * 16);
    photon.position.set(state.x, 0.3, -state.u);
    const glowScale = 0.9 + 1.9 * (state.brightness / 100);
    halo.scale.set(glowScale, glowScale, 1);
    photon.visible = state.phase !== "miss" || state.timer < 0.25;

    trailPositions.copyWithin(3, 0, (TRAIL - 1) * 3);
    trailPositions[0] = photon.position.x;
    trailPositions[1] = photon.position.y;
    trailPositions[2] = photon.position.z;
    trailGeometry.attributes.position.needsUpdate = true;

    built.pickups.forEach((pickup) => {
      pickup.mesh.rotation.y = time * 2.4;
      pickup.mesh.position.y = 0.55 + 0.1 * Math.sin(time * 3 + pickup.u);
    });
    const pulse = 0.5 + 0.5 * Math.sin(time * 4);
    built.detectors.forEach((detector) => {
      if (detector.beacon) detector.beacon.material.opacity = 0.3 + 0.2 * pulse;
    });

    const aspect = camera.aspect;
    const narrow = aspect < 1 ? 1.6 : 1;
    const wide = 1 + Math.max(0, layout.modes - 4) * 0.09;
    const length = chipLength(layout);
    const followPosition = new THREE.Vector3(
      state.x * 0.6,
      8.2 * narrow * wide,
      -state.u + 7 * narrow * wide,
    );
    const followTarget = new THREE.Vector3(state.x * 0.8, 0, -state.u - 15);

    if (state.phase === "intro") {
      // Sweep from a view of the whole chip down to the photon.
      const k = smooth(1.2, 3.8, state.timer);
      const overviewPosition = new THREE.Vector3(0, length * 0.42 * narrow + 8, 6 + length * 0.12);
      const overviewTarget = new THREE.Vector3(0, 0, -length * 0.5);
      cameraPosition.lerpVectors(overviewPosition, followPosition, k);
      cameraTarget.lerpVectors(overviewTarget, followTarget, k);
    } else {
      cameraPosition.lerp(followPosition, Math.min(1, dt * 5));
      cameraTarget.lerp(followTarget, Math.min(1, dt * 5));
    }
    camera.position.copy(cameraPosition);
    camera.lookAt(cameraTarget);
    renderer.render(scene, camera);
  }

  function resize() {
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  const keyMap = {
    ArrowLeft: "left",
    a: "left",
    A: "left",
    ArrowRight: "right",
    d: "right",
    D: "right",
    " ": "toggle",
    r: "restart",
    R: "restart",
    p: "pause",
    P: "pause",
    Enter: "start",
  };
  function onKeyDown(event) {
    const action = keyMap[event.key];
    if (!action || event.metaKey || event.ctrlKey || event.altKey) return;
    // Keys belong to the page while the map, glossary or a text field is in use.
    if (!layout || state.phase === "idle" || event.target?.closest?.("input, textarea, select")) return;
    event.preventDefault();
    if (!event.repeat) receive(action, true);
  }
  function onBlur() {
    if (state.phase === "run") setPaused(true);
  }
  function onPointerDown(event) {
    if (layout.type !== "interfere") {
      receive("start");
      return;
    }
    if (state.paused || (state.phase !== "intro" && state.phase !== "run")) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2,
    );
    raycaster.setFromCamera(pointer, camera);
    const options = selectable();
    const hit = raycaster.intersectObjects(options.map((mzi) => mzi.panel), false)[0];
    if (!hit) return;
    state.sel = options.find((mzi) => mzi.panel === hit.object);
    tune("toggle");
  }

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("blur", onBlur);
  renderer.domElement.addEventListener("pointerdown", onPointerDown);

  state.phase = "idle";
  resize();
  cameraPosition.set(0, 20, 10);

  let previous = performance.now();
  function frame(now) {
    if (disposed) return;
    const dt = Math.min(0.05, (now - previous) / 1000);
    previous = now;
    step(dt);
    if (layout && state.phase !== "idle") {
      if (!state.paused) scenery.update(dt, now / 1000, -state.u);
      draw(dt, now / 1000);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  callbacks.onReady?.();

  return {
    destroy() {
      disposed = true;
      observer.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onBlur);
      if (built) {
        disposeTree(built.chip);
        disposeTree(scenery.group);
      }
      disposeTree(photon);
      blobs.forEach((blob) => blob.material.dispose());
      trailGeometry.dispose();
      trail.material.dispose();
      glow.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
    input(action, pressed = true) {
      receive(action, pressed);
    },
    // Used by automated checks only.
    debug: () => ({
      ...state,
      speed: layout.speed,
      sel: state.sel ? { c: state.sel.column, left: state.sel.left } : null,
      type: layout.type,
      target: layout.target,
      mzis: built.mzis.map((m) => ({ c: m.column, left: m.left, cross: m.cross, kind: m.kind, k: m.k })),
      lossy: layout.lossy,
    }),
    view: () => ({ scene, camera, renderer, scenery, photon }),
    play,
    stop,
    solve: () => {
      if (layout.type !== "interfere") return;
      built.mzis.forEach((mzi) => {
        const k = layout.solutionK[mzi.column][mzi.index];
        if (mzi.kind === "free" && k !== null) mzi.k = k;
      });
      recompute();
      refreshMzis();
      emit();
    },
  };
}
