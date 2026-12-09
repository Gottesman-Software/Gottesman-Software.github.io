import * as THREE from "three";

// Quantum Devil, circuit edition.
// The player is a photon travelling through a mesh of Mach-Zehnder interferometers (MZIs).
// Each MZI is either "bar" (phase 0, stay on your waveguide) or "cross" (phase pi, swap to
// the neighbouring waveguide). This is a simplified routing rule, not an interference model.

const SPACING = 2.4; // lateral distance between waveguides
const GAP_HALF = 0.17; // half the waveguide separation inside a coupler
const LEAD_IN = 9;
const MZI_LENGTH = 10;
const GAP_LENGTH = 7;
const LOCK_T = 0.75; // point inside an MZI where its setting is applied
const LOSS_PER_SEGMENT = 34;

const DRIFT_PERIOD = 1.5; // seconds between flips of an unstable interferometer
const BOOST = 1.9;
const BRAKE = 0.55;

// locked / drift are the share of interferometers that are fixed or unstable.
const LEVELS = [
  { modes: 2, columns: 2, speed: 5.5, lossy: 1, locked: 0, drift: 0, pickups: 1 },
  { modes: 4, columns: 3, speed: 6.5, lossy: 3, locked: 0, drift: 0, pickups: 2 },
  { modes: 4, columns: 5, speed: 7.5, lossy: 6, locked: 0.18, drift: 0, pickups: 2 },
  { modes: 6, columns: 5, speed: 8, lossy: 9, locked: 0.2, drift: 0.12, pickups: 3 },
  { modes: 8, columns: 5, speed: 8.5, lossy: 13, locked: 0.22, drift: 0.15, pickups: 3 },
  { modes: 8, columns: 7, speed: 9.5, lossy: 20, locked: 0.25, drift: 0.2, pickups: 4 },
  { modes: 8, columns: 9, speed: 10.5, lossy: 28, locked: 0.3, drift: 0.25, pickups: 5 },
  { modes: 10, columns: 10, speed: 11.5, lossy: 40, locked: 0.3, drift: 0.3, pickups: 6 },
];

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

function makeLayout(levelIndex) {
  const spec = LEVELS[levelIndex];
  const { modes, columns } = spec;
  const pairs = [];
  for (let c = 0; c < columns; c += 1) {
    const offset = modes === 2 ? 0 : c % 2;
    const columnPairs = [];
    for (let a = offset; a + 1 < modes; a += 2) columnPairs.push(a);
    pairs.push(columnPairs);
  }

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
  return { ...spec, pairs, lossy, pickups, startMode, target, initialCross, kinds };
}

const columnStart = (c) => LEAD_IN + c * (MZI_LENGTH + GAP_LENGTH);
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

function labelSprite(texture, height) {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  sprite.scale.set(height * texture.userData.aspect, height, 1);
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
  const width = layout.modes * SPACING + 6;

  const substrate = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 30, length + 60),
    new THREE.MeshBasicMaterial({ color: COLORS.substrate }),
  );
  substrate.rotation.x = -Math.PI / 2;
  substrate.position.set(0, -0.02, -length / 2);
  chip.add(substrate);

  const dots = [];
  for (let x = -width / 2 - 12; x <= width / 2 + 12; x += 1.2) {
    for (let z = 20; z >= -length - 30; z -= 1.2) dots.push(x, 0, z);
  }
  const dotGeometry = new THREE.BufferGeometry();
  dotGeometry.setAttribute("position", new THREE.Float32BufferAttribute(dots, 3));
  chip.add(
    new THREE.Points(
      dotGeometry,
      new THREE.PointsMaterial({ color: 0x24304f, size: 0.07, sizeAttenuation: true }),
    ),
  );

  const guideMaterial = new THREE.MeshBasicMaterial({ color: COLORS.guide });
  const glowMaterial = new THREE.MeshBasicMaterial({
    color: COLORS.guideGlow,
    transparent: true,
    opacity: 0.16,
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

  const textures = {
    free: [labelTexture("θ 0  straight", "#9fb4d6"), labelTexture("θ π  cross", "#ffb36b")],
    locked: [labelTexture("locked  straight", "#aab2c5"), labelTexture("locked  cross", "#aab2c5")],
    drift: [labelTexture("drifting  straight", "#f0abfc"), labelTexture("drifting  cross", "#f0abfc")],
  };
  const mzis = [];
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
      const label = labelSprite(barTexture, 0.85);
      label.position.set(centerX, 1.3, centerZ - 3.4);
      chip.add(label);

      mzis.push({
        column: c,
        left: a,
        cross: layout.initialCross[c][index],
        kind,
        phaseOffset: Math.random() * DRIFT_PERIOD,
        panel,
        edge,
        heaterMaterial,
        label,
        barTexture,
        crossTexture,
      });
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

    const name = labelSprite(labelTexture(`d${m}`, isTarget ? "#facc15" : "#34d399"), 0.8);
    name.position.set(x, 1.6, z);
    chip.add(name);

    let beacon = null;
    if (isTarget) {
      beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5, 0.9, 16, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: COLORS.target,
          transparent: true,
          opacity: 0.2,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      beacon.position.set(x, 8, z);
      chip.add(beacon);
    }
    detectors.push({ body, beacon });
  }

  return { chip, mzis, detectors, pickups };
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
    throttle: 1,
    elapsed: 0,
    bonus: 0,
  };
  const held = { fast: false, slow: false };
  let layout = null;
  let built = null;
  let disposed = false;
  let lastEmit = "";
  const cameraPosition = new THREE.Vector3();
  const cameraTarget = new THREE.Vector3();

  function emit() {
    const payload = {
      level: state.level + 1,
      levels: LEVELS.length,
      target: layout ? `d${layout.target}` : "",
      mode: `d${state.mode}`,
      brightness: Math.max(0, Math.round(state.brightness)),
      speed: state.throttle.toFixed(1),
      score: Math.round(state.score),
      lost: state.lost,
      phase: state.phase,
      message: state.message,
      completed: state.phase === "done",
    };
    const key = JSON.stringify(payload);
    if (key !== lastEmit) {
      lastEmit = key;
      callbacks.onState?.(payload);
    }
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
    const active = state.phase === "run" || state.phase === "intro" ? nextMzi() : null;
    built?.mzis.forEach((mzi) => applyMziLook(mzi, mzi === active));
  }

  function resetRun() {
    state.u = -4;
    state.mode = layout.startMode;
    state.x = lateral(layout, state.mode);
    state.brightness = 100;
    state.throttle = 1;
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
    state.message = `Chip ${state.level + 1} of ${LEVELS.length}. Reach detector d${layout.target}.`;
    refreshMzis();
    emit();
  }

  function loadLevel(index) {
    if (built) {
      scene.remove(built.chip);
      disposeTree(built.chip);
    }
    state.level = index;
    layout = makeLayout(index);
    built = buildChip(layout);
    scene.add(built.chip);
    resetRun();
  }

  function startRun() {
    if (state.phase !== "intro") return;
    state.phase = "run";
    state.message = "";
    emit();
  }

  function finish(phase, message) {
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
    if (side === "toggle") {
      mzi.cross = !mzi.cross;
    } else {
      const wanted = side === "left" ? mzi.left : mzi.left + 1;
      mzi.cross = wanted !== state.mode;
    }
    refreshMzis();
  }

  function restart() {
    if (state.phase === "done") {
      state.score = 0;
      state.lost = 0;
      loadLevel(0);
    } else {
      resetRun();
    }
  }

  function receive(action, pressed = true) {
    if (action === "fast" || action === "slow") {
      held[action] = pressed;
      if (pressed && state.phase === "intro") startRun();
      return;
    }
    if (!pressed) return;
    if (action === "left" || action === "right" || action === "toggle") setExit(action);
    else if (action === "restart") restart();
    else if (action === "start") {
      if (state.phase === "done") restart();
      else startRun();
    }
  }

  function step(dt) {
    state.timer += dt;
    if (state.phase === "intro") {
      if (state.timer > 4) startRun();
      return;
    }
    if (state.phase === "hit") {
      if (state.timer > 1.8) {
        if (state.level + 1 < LEVELS.length) loadLevel(state.level + 1);
        else finish("done", `All ${LEVELS.length} chips routed. Score ${Math.round(state.score)}.`);
      }
      return;
    }
    if (state.phase === "miss") {
      if (state.timer > 2) resetRun();
      return;
    }
    if (state.phase !== "run") return;

    const wanted = held.fast && !held.slow ? BOOST : held.slow && !held.fast ? BRAKE : 1;
    state.throttle += (wanted - state.throttle) * Math.min(1, dt * 4);
    state.elapsed += dt;

    let drifted = false;
    built.mzis.forEach((mzi) => {
      if (mzi.kind !== "drift") return;
      const before = Math.floor((state.elapsed - dt + mzi.phaseOffset) / DRIFT_PERIOD);
      const after = Math.floor((state.elapsed + mzi.phaseOffset) / DRIFT_PERIOD);
      if (after !== before) {
        mzi.cross = !mzi.cross;
        drifted = true;
      }
    });
    if (drifted) refreshMzis();

    const previousU = state.u;
    state.u += layout.speed * state.throttle * dt;

    built.pickups.forEach((pickup) => {
      if (pickup.taken || pickup.mode !== state.mode) return;
      if (previousU < pickup.u && state.u >= pickup.u) {
        pickup.taken = true;
        pickup.mesh.visible = false;
        state.score += 50;
        state.brightness = Math.min(100, state.brightness + 15);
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
        const par = (chipLength(layout) + 5) / layout.speed;
        state.bonus = Math.max(0, Math.round((par - state.elapsed) * 25));
        state.score += 100 * (state.level + 1) + state.brightness + state.bonus;
        finish(
          "hit",
          state.bonus > 0
            ? `Click. Detected at d${layout.target}. Speed bonus +${state.bonus}.`
            : `Click. Detected at d${layout.target}.`,
        );
      } else {
        state.lost += 1;
        finish("miss", `Wrong detector: d${state.mode}. Target was d${layout.target}.`);
      }
      return;
    }
    emit();
  }

  function draw(dt, time) {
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
    const fov = 55 + (state.phase === "run" ? (state.throttle - 1) * 16 : 0);
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * Math.min(1, dt * 5);
      camera.updateProjectionMatrix();
    }
    const pulse = 0.5 + 0.5 * Math.sin(time * 4);
    built.detectors.forEach((detector) => {
      if (detector.beacon) detector.beacon.material.opacity = 0.12 + 0.16 * pulse;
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
    const followTarget = new THREE.Vector3(state.x * 0.8, 0, -state.u - 11);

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
    ArrowUp: "fast",
    w: "fast",
    W: "fast",
    ArrowDown: "slow",
    s: "slow",
    S: "slow",
    r: "restart",
    R: "restart",
    Enter: "start",
  };
  function onKeyDown(event) {
    const action = keyMap[event.key];
    if (!action || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    if (!event.repeat) receive(action, true);
  }
  function onKeyUp(event) {
    const action = keyMap[event.key];
    if (action === "fast" || action === "slow") receive(action, false);
  }
  function onBlur() {
    held.fast = false;
    held.slow = false;
  }

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  renderer.domElement.addEventListener("pointerdown", () => receive("start"));

  loadLevel(0);
  resize();
  cameraPosition.set(0, 20, 10);

  let previous = performance.now();
  function frame(now) {
    if (disposed) return;
    const dt = Math.min(0.05, (now - previous) / 1000);
    previous = now;
    step(dt);
    draw(dt, now / 1000);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  callbacks.onReady?.();

  return {
    destroy() {
      disposed = true;
      observer.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      if (built) disposeTree(built.chip);
      disposeTree(photon);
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
    debug: () => ({ ...state, target: layout.target, mzis: built.mzis.map((m) => ({ c: m.column, left: m.left, cross: m.cross, kind: m.kind })), lossy: layout.lossy }),
  };
}
