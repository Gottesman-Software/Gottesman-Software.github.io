import * as THREE from "three";

// Cartoon city scenery beside the chip: streets with traffic, people on the pavements, parks,
// buildings and one landmark per stop on the world map. Everything is built from simple
// shapes. Still objects are merged into one mesh; only traffic, people, birds and balloons
// move. The landmarks are playful nods to each city, not models of real buildings.

const GROUND = -0.3;

const THEMES = [
  // Africa: warm evening
  {
    sky: 0xffa869, ground: 0xc79455, road: 0x4b4553, pavement: 0xe6c79c, grass: 0x8fa04b,
    walls: [0xe2725b, 0xf2b134, 0x2a9d8f, 0xf6e7cb, 0xd9544d, 0x7a5c99], height: [3, 10],
    roofs: ["flat", "flat", "dome"], trees: ["acacia", "palm"],
  },
  // Europe and the Middle East: clear morning
  {
    sky: 0x8ec9f5, ground: 0x7fb069, road: 0x51586b, pavement: 0xd9d5cb, grass: 0x5c9e4f,
    walls: [0xf4c095, 0xf7e1a0, 0xb8d8ba, 0xe8a598, 0xd9e4ec, 0xc9a7d8], height: [4, 8],
    roofs: ["gable", "gable", "flat"], trees: ["round", "pine"],
  },
  // Asia: neon dusk
  {
    sky: 0x7b5cc4, ground: 0x4f6d7a, road: 0x2f3046, pavement: 0x8d99ae, grass: 0x3f8f6b,
    walls: [0xff5d8f, 0x3a86ff, 0xffbe0b, 0x8338ec, 0x2ec4b6, 0xf1f1f6], height: [5, 15],
    roofs: ["flat", "flat", "sign"], trees: ["blossom", "round"],
  },
  // Pacific: bright midday
  {
    sky: 0x6fd6f2, ground: 0x8fd694, road: 0x57606f, pavement: 0xfbe8c8, grass: 0x55b06a,
    walls: [0xffffff, 0x7fdbda, 0xff8a5c, 0xffd166, 0xa0e7e5, 0xf7aef8], height: [3, 9],
    roofs: ["flat", "gable", "flat"], trees: ["palm", "palm", "round"],
  },
  // Americas: pink sunset
  {
    sky: 0xff8fa8, ground: 0x7d9471, road: 0x43424f, pavement: 0xcfc7c0, grass: 0x5a9367,
    walls: [0xb5523b, 0xd98e4a, 0x4f7cac, 0xefe0c9, 0x3b5266, 0xe9c46a], height: [4, 16],
    roofs: ["flat", "tank", "flat"], trees: ["round", "palm"],
  },
];

const SKIN = [0x8d5524, 0xc68642, 0xe0ac69, 0xf1c27d, 0xffdbac, 0x5c3a21];
const HAIR = [0x20150f, 0x3b2314, 0x7a4a21, 0xd8b04a, 0x9a9aa5, 0xa83a2a];
const CLOTHES = [0xe63946, 0x457b9d, 0xffb703, 0x2a9d8f, 0xf4f1de, 0x9b5de5, 0xf15bb5, 0x00bbf9, 0x43aa8b];
const CARS = [0xe63946, 0x00b4d8, 0xffd60a, 0xf8f9fa, 0x80ed99, 0xff7b00, 0x7b2cbf];

// Small seeded generator, so a city looks the same on every visit.
function seeded(seed) {
  let a = (seed + 1) * 0x9e3779b1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Collects coloured shapes into one flat-shaded geometry.
class Builder {
  constructor() {
    this.position = [];
    this.normal = [];
    this.color = [];
    this.ox = 0;
    this.oy = 0;
    this.oz = 0;
  }

  at(x, z, y = GROUND) {
    this.ox = x;
    this.oy = y;
    this.oz = z;
    return this;
  }

  add(geometry, color, matrix) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    flat.applyMatrix4(matrix);
    flat.translate(this.ox, this.oy, this.oz);
    flat.computeVertexNormals();
    const tint = new THREE.Color(color);
    const points = flat.attributes.position.array;
    const normals = flat.attributes.normal.array;
    for (let i = 0; i < points.length; i += 1) {
      this.position.push(points[i]);
      this.normal.push(normals[i]);
    }
    for (let i = 0; i < points.length; i += 3) this.color.push(tint.r, tint.g, tint.b);
    flat.dispose();
    geometry.dispose();
    return this;
  }

  place(geometry, color, x, y, z, { rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(sx, sy, sz),
    );
    return this.add(geometry, color, matrix);
  }

  // Boxes, cylinders and cones stand on y; balls are centred on it.
  box(w, h, d, color, x = 0, y = 0, z = 0, turn) {
    return this.place(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, turn);
  }

  cyl(top, bottom, h, color, x = 0, y = 0, z = 0, sides = 10, turn) {
    return this.place(new THREE.CylinderGeometry(top, bottom, h, sides), color, x, y + h / 2, z, turn);
  }

  cone(r, h, color, x = 0, y = 0, z = 0, sides = 10, turn) {
    return this.cyl(0, r, h, color, x, y, z, sides, turn);
  }

  ball(r, color, x = 0, y = 0, z = 0, turn) {
    return this.place(new THREE.SphereGeometry(r, 10, 7), color, x, y, z, turn);
  }

  beam(from, to, thickness, color) {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const length = a.distanceTo(b);
    const turn = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      b.clone().sub(a).normalize(),
    );
    const matrix = new THREE.Matrix4().compose(a.add(b).multiplyScalar(0.5), turn, new THREE.Vector3(1, 1, 1));
    return this.add(new THREE.BoxGeometry(thickness, length, thickness), color, matrix);
  }

  geometry() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(this.normal, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.color, 3));
    return geometry;
  }
}

const TREES = {
  round(b) {
    b.cyl(0.16, 0.22, 1.3, 0x7a5230).ball(1, 0x4fa64f, 0, 2, 0).ball(0.7, 0x66bd5f, 0.5, 2.5, 0.2);
  },
  pine(b) {
    b.cyl(0.14, 0.2, 0.8, 0x6b4528);
    b.cone(1.1, 1.5, 0x2f7d4f, 0, 0.7, 0, 8).cone(0.85, 1.3, 0x38935c, 0, 1.6, 0, 8).cone(0.6, 1.1, 0x45a96b, 0, 2.4, 0, 8);
  },
  palm(b) {
    b.cyl(0.12, 0.2, 3, 0x9c6b3f, 0.1, 0, 0, 6, { rz: -0.1 });
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2;
      b.box(1.7, 0.07, 0.42, i % 2 ? 0x3fae5a : 0x57c46b, 0.25 + Math.cos(a) * 0.75, 2.8, Math.sin(a) * 0.75, { ry: -a, rz: -0.35 });
    }
    b.ball(0.16, 0x7a4a21, 0.3, 2.8, 0.15);
  },
  acacia(b) {
    b.cyl(0.12, 0.2, 2, 0x7a5230).beam([0, 1.4, 0], [0.8, 2.3, 0.2], 0.12, 0x7a5230);
    b.ball(1.5, 0x8aa13c, 0, 2.5, 0, { sy: 0.28 }).ball(1, 0x9fb84a, 0.8, 2.8, 0.2, { sy: 0.28 });
  },
  blossom(b) {
    b.cyl(0.14, 0.2, 1.3, 0x5c4033);
    b.ball(0.95, 0xff9ebb, 0, 2, 0).ball(0.7, 0xffc2d4, 0.6, 2.2, 0.2).ball(0.65, 0xff86a8, -0.5, 2.3, -0.2);
  },
};

function tower(b, w, h, color, x = 0, z = 0, y = 0) {
  b.box(w, h, w, color, x, y, z);
  for (let level = 0.7; level < h - 0.8; level += 1.1) {
    for (const s of [-0.28, 0.28]) {
      b.box(w * 0.28, 0.5, 0.06, 0xffe9a3, x + s * w, y + level, z + w / 2);
      b.box(0.06, 0.5, w * 0.28, 0xffe9a3, x - w / 2, y + level, z + s * w);
      b.box(0.06, 0.5, w * 0.28, 0xffe9a3, x + w / 2, y + level, z + s * w);
    }
  }
}

function giraffe(b, x, z, size) {
  const coat = 0xf0b64a;
  b.ball(0.8 * size, coat, x, 2 * size, z, { sx: 1.35, sy: 0.75, sz: 0.75 });
  for (const [dx, dz] of [[-0.6, -0.3], [-0.6, 0.3], [0.6, -0.3], [0.6, 0.3]]) {
    b.cyl(0.1 * size, 0.1 * size, 1.8 * size, coat, x + dx * size, 0, z + dz * size, 6);
  }
  b.beam([x + 0.8 * size, 2.2 * size, z], [x + 1.5 * size, 4.4 * size, z], 0.28 * size, coat);
  b.ball(0.32 * size, coat, x + 1.7 * size, 4.5 * size, z, { sx: 1.5 });
  for (let i = 0; i < 5; i += 1) {
    b.ball(0.2 * size, 0x9a5b24, x + (i - 2) * 0.38 * size, (2 + (i % 2) * 0.25) * size, z + 0.5 * size, { sz: 0.4 });
  }
}

function bridge(b, color) {
  for (const x of [-5, 5]) {
    b.box(0.5, 9, 0.5, color, x, 0, -1).box(0.5, 9, 0.5, color, x, 0, 1);
    b.box(0.6, 0.5, 2.5, color, x, 8, 0).box(0.6, 0.5, 2.5, color, x, 5, 0);
  }
  b.box(22, 0.4, 2.6, 0x555b6e, 0, 2.4, 0);
  for (const z of [-1, 1]) {
    for (let i = -10; i < 10; i += 1) {
      const sag = (x) => (Math.abs(x) <= 5 ? 3.6 + (x * x) / 5.4 : 8.6 - (Math.abs(x) - 5) * 1.15);
      b.beam([i, sag(i), z], [i + 1, sag(i + 1), z], 0.16, color);
      b.box(0.07, Math.max(0.1, sag(i) - 2.6), 0.07, color, i, 2.6, z);
    }
  }
}

const LANDMARKS = {
  tableMountain(b) {
    b.cyl(8, 12, 7, 0x7d8f5f, 0, 0, -4, 8, { sz: 0.5 }).cyl(7.8, 8, 0.6, 0x9fb07a, 0, 7, -4, 8, { sz: 0.5 });
    for (const x of [-4, -1, 2.5, 5]) b.ball(1.5, 0xffffff, x, 8.2, -4, { sy: 0.4 });
  },
  needle(b) {
    b.cyl(0.45, 0.95, 10, 0xe9ecef).cyl(2.2, 1.1, 1.1, 0xff6b6b, 0, 8, 0, 14).cyl(1.5, 2.2, 0.6, 0xf8f9fa, 0, 9.1, 0, 14);
    b.cone(0.3, 3.4, 0xced4da, 0, 10, 0);
  },
  lighthouse(b) {
    b.ball(4, 0x8d99ae, 0, 0, 0, { sy: 0.35 });
    for (let i = 0; i < 5; i += 1) b.cyl(1.2 - i * 0.12, 1.32 - i * 0.12, 1.5, i % 2 ? 0xffffff : 0xe63946, 0, 1 + i * 1.5, 0, 12);
    b.cyl(0.6, 0.6, 1, 0xfff3b0, 0, 8.5, 0).cone(0.95, 0.9, 0xe63946, 0, 9.5, 0);
  },
  giraffes(b) {
    giraffe(b, -3, 0, 1.35);
    giraffe(b, 2, 1.5, 1);
  },
  hills(b) {
    b.ball(6, 0x6ba368, -4, -1, -3, { sy: 0.8 }).ball(7, 0x86bb6b, 4, -1.5, -4, { sy: 0.85 }).ball(5, 0x9ccc7c, 0, -1.5, 1, { sy: 0.6 });
    [[-4, 3.2, 1], [-1, 1.5, 4], [3, 3.6, 1.2], [6, 2.4, 2]].forEach(([x, y, z], i) => {
      b.box(1.2, 0.9, 1.2, [0xffffff, 0xffd166, 0xf28482, 0xcaf0f8][i], x, y, z).cone(1.05, 0.7, 0xc8553d, x, y + 0.9, z, 4, { ry: Math.PI / 4 });
    });
  },
  greyBridge: (b) => bridge(b, 0xe9ecef),
  redBridge: (b) => bridge(b, 0xe4572e),
  arch(b) {
    b.box(2, 6, 2.4, 0xead7b5, -2.8, 0, 0).box(2, 6, 2.4, 0xead7b5, 2.8, 0, 0);
    b.box(8.2, 1.6, 2.8, 0xf3e3c3, 0, 6, 0).box(6.4, 0.8, 2.2, 0xead7b5, 0, 7.6, 0);
    b.cone(0.8, 1.4, 0xffd166, 0, 8.4, 0, 5);
  },
  minaret(b) {
    b.box(9, 3, 5, 0xf5ead0, 2, 0, 0).box(2.6, 9, 2.6, 0xeadbb5, -3.6, 0, 0);
    b.box(2.9, 0.7, 2.9, 0x2a9d8f, -3.6, 8.2, 0).box(1.4, 1.8, 1.4, 0xf5ead0, -3.6, 9, 0).cone(1.1, 1.1, 0x2a9d8f, -3.6, 10.8, 0, 4, { ry: Math.PI / 4 });
    for (const x of [0, 2, 4]) b.box(1, 1.9, 0.1, 0x2a9d8f, x, 0, 2.5);
  },
  pyramids(b) {
    const turn = { ry: Math.PI / 4 };
    b.cone(7, 7.5, 0xe9c46a, 1, 0, -4, 4, turn).cone(4.6, 5, 0xf4d58d, -6, 0, 1, 4, turn).cone(2.8, 3, 0xe9c46a, 6.5, 0, 2, 4, turn);
  },
  domes(b) {
    b.box(9, 3, 7, 0xe5e5ef).ball(3, 0x7f9cb5, 0, 3.2, 0).ball(1.4, 0x7f9cb5, -3.2, 3, 2).ball(1.4, 0x7f9cb5, 3.2, 3, 2);
    b.cone(0.16, 1.4, 0xffd166, 0, 6.1, 0);
    for (const [x, z] of [[-5.6, 3.6], [5.6, 3.6], [-5.6, -3.6], [5.6, -3.6]]) {
      b.cyl(0.35, 0.42, 8, 0xf4f4f8, x, 0, z, 8).cyl(0.6, 0.6, 0.25, 0xd0d0dc, x, 5.6, z, 8).cone(0.45, 1.7, 0x5f7d95, x, 8, z, 8);
    }
  },
  arena(b) {
    for (let tier = 0; tier < 3; tier += 1) {
      for (let i = 0; i < 20; i += 1) {
        if (tier === 2 && i > 8 && i < 15) continue;
        const a = (i / 20) * Math.PI * 2;
        b.box(0.75, 1.9, 0.7, 0xe0c097, Math.cos(a) * 6, tier * 2.3, Math.sin(a) * 4.4, { ry: -a });
        b.box(0.9, 0.45, 2, 0xf0d6ae, Math.cos(a) * 6, tier * 2.3 + 1.9, Math.sin(a) * 4.4, { ry: -a });
      }
    }
  },
  clockTower(b) {
    b.box(8, 3.4, 3.4, 0xd9b26f, 4, 0, 0).box(2.4, 9, 2.4, 0xe3bd78, -2, 0, 0).box(2.8, 2.4, 2.8, 0xd9b26f, -2, 8.4, 0);
    b.cyl(0.95, 0.95, 0.12, 0xffffff, -2, 9.54, 1.45, 18, { rx: Math.PI / 2 });
    b.box(0.1, 0.8, 0.06, 0x222222, -2, 9.6, 1.56).box(0.55, 0.1, 0.06, 0x222222, -1.75, 9.55, 1.56);
    b.cone(2, 3, 0x4a6274, -2, 10.8, 0, 4, { ry: Math.PI / 4 });
    for (let x = 1; x < 8; x += 1.4) b.box(0.6, 1.4, 0.1, 0x5b4a33, x, 1, 1.7);
  },
  volcano(b) {
    b.cyl(1.7, 9, 8, 0x6d5a54, 0, 0, -3, 12).cyl(1.5, 1.7, 0.4, 0xff5400, 0, 8, -3, 12);
    b.beam([1, 8, -1.6], [2.6, 4, 1.6], 0.6, 0xff6d00).beam([-0.8, 8, -1.6], [-1.6, 5, 0.6], 0.5, 0xff8500);
    b.ball(1.2, 0xf1f1f1, 0.4, 9.8, -3).ball(1.6, 0xffffff, 1.4, 11.4, -3).ball(2, 0xf8f9fa, 3, 13.4, -3);
  },
  spires(b) {
    b.box(4, 4, 8, 0xc98f6d, 0, 0, -3).cone(3.4, 2.4, 0x4d7c6f, 0, 4, -3, 4, { ry: Math.PI / 4, sz: 1.5 });
    for (const x of [-2.2, 2.2]) b.box(1.9, 6.5, 1.9, 0xd9a07d, x, 0, 2).cone(1.35, 5, 0x3f6f63, x, 6.5, 2, 8);
    b.cyl(0.8, 0.8, 0.1, 0xbde0fe, 0, 2.2, 1.1, 14, { rx: Math.PI / 2 });
  },
  onionDomes(b) {
    b.box(8, 2.4, 5, 0xc8553d);
    [[-3, 1, 3.4, 0x43aa8b], [0, 0, 6, 0xffd166], [3, 1, 4, 0x4d96ff], [-1.6, 2.2, 2.6, 0xf15bb5], [1.6, 2.2, 3, 0x9b5de5]].forEach(([x, z, h, color]) => {
      b.cyl(0.75, 0.85, h, 0xf3e9dc, x, 2.4, z, 10).ball(1.1, color, x, 3.1 + h, z, { sy: 1.1 }).cone(0.5, 1.5, color, x, 4 + h, z, 8);
    });
  },
  skyGap(b) {
    b.beam([-2.6, 0, 0], [-1.3, 10, 0], 1.5, 0x74c0fc).beam([2.6, 0, 0], [1.3, 10, 0], 1.5, 0x74c0fc);
    b.box(4.2, 1, 1.6, 0xa5d8ff, 0, 5.6, 0).box(4, 0.8, 1.5, 0xd0ebff, 0, 10, 0);
  },
  snowPeaks(b) {
    [[-6, 8, 5, -5], [0, 11, 6.4, -7], [6.5, 9, 5.6, -5]].forEach(([x, h, r, z]) => {
      b.cone(r, h, 0x6c7a99, x, 0, z, 7).cone(r * 0.4, h * 0.4, 0xffffff, x, h * 0.605, z, 7);
    });
    [-4, -1.5, 1.5, 4].forEach((x) => b.cone(1, 2.6, 0x2f7d4f, x, 0, 1.5, 7));
  },
  stupa(b) {
    const gold = 0xffc300;
    b.cyl(4, 4.6, 1, 0xf8f4e3, 0, 0, 0, 14).cyl(2.6, 3.4, 1.4, gold, 0, 1, 0, 14).ball(2.3, gold, 0, 2.8, 0).cone(1, 6, 0xffd60a, 0, 4.6, 0, 10);
    for (const x of [-5.4, 5.4]) b.cyl(1.2, 1.4, 1, 0xf8f4e3, x, 0, 0).ball(1.1, gold, x, 1.6, 0).cone(0.5, 3, 0xffd60a, x, 2.4, 0, 8);
  },
  skyDeck(b) {
    for (const x of [-4, 0, 4]) tower(b, 2.1, 9, 0xdee2e6, x, 0);
    b.box(12.5, 0.8, 2.8, 0xf8f9fa, 0.4, 9, 0).box(12, 0.15, 2.4, 0x52b788, 0.4, 9.8, 0);
    for (const x of [-4, -1.5, 1, 3.6, 5.4]) b.cone(0.4, 1.1, 0x2d6a4f, x, 9.9, 0, 7);
  },
  pagoda(b) {
    for (let i = 0; i < 5; i += 1) {
      const w = 5 - i * 0.75;
      b.box(w * 0.72, 1.2, w * 0.72, 0xd62828, 0, i * 1.9, 0);
      b.cyl(w * 0.3, w * 0.84, 0.7, 0x2b6777, 0, i * 1.9 + 1.2, 0, 4, { ry: Math.PI / 4 });
    }
    b.cone(0.22, 2, 0xffd166, 0, 9.5, 0, 8);
  },
  lattice(b) {
    const red = 0xff5a36;
    const radius = (y) => 2.9 * (1 - y / 12) ** 1.5 + 0.12;
    const corner = (y, i) => [Math.cos((i + 0.5) * (Math.PI / 2)) * radius(y) * 1.4, y, Math.sin((i + 0.5) * (Math.PI / 2)) * radius(y) * 1.4];
    for (let y = 0; y < 11; y += 1) {
      for (let i = 0; i < 4; i += 1) {
        b.beam(corner(y, i), corner(y + 1, i), 0.24, y % 4 === 3 ? 0xffffff : red);
        b.beam(corner(y, i), corner(y + 1, (i + 1) % 4), 0.11, red);
      }
    }
    b.box(3.2, 0.6, 3.2, 0xffffff, 0, 4, 0).box(1.6, 0.5, 1.6, 0xffffff, 0, 8, 0).cone(0.16, 2.6, red, 0, 11, 0, 6);
  },
  obelisk(b) {
    b.box(4.4, 0.6, 4.4, 0xced4da).cyl(0.75, 1.2, 10, 0xf8f9fa, 0, 0.6, 0, 4, { ry: Math.PI / 4 }).cone(0.76, 1.2, 0xffd166, 0, 10.6, 0, 4, { ry: Math.PI / 4 });
  },
  wheel(b) {
    const hub = 5.6;
    b.beam([-2.6, 0, 0.6], [0, hub, 0], 0.35, 0xffffff).beam([2.6, 0, 0.6], [0, hub, 0], 0.35, 0xffffff);
    for (let i = 0; i < 14; i += 1) {
      const point = (n) => [Math.cos((n / 14) * Math.PI * 2) * 4.6, hub + Math.sin((n / 14) * Math.PI * 2) * 4.6, 0];
      b.beam(point(i), point(i + 1), 0.2, 0xf8f9fa).beam([0, hub, 0], point(i), 0.08, 0xdee2e6);
      const [x, y] = point(i);
      b.box(0.8, 0.8, 0.8, CARS[i % CARS.length], x, y - 0.9, 0);
    }
  },
  sails(b) {
    b.box(13, 1, 6, 0xe5c9a1);
    [[-4, 4.4], [-1.4, 5.8], [1.8, 4.8], [4.6, 3.2]].forEach(([x, h]) => {
      b.cone(h * 0.46, h * 1.15, 0xffffff, x, 0.8, 0, 12, { rz: 0.42, sz: 0.72 });
    });
  },
  stepPyramid(b) {
    for (let i = 0; i < 6; i += 1) b.box(11 - i * 1.6, 1.1, 9 - i * 1.3, i % 2 ? 0xd6b27c : 0xc59b62, 0, i * 1.1, 0);
    b.box(2, 1.4, 1.6, 0xe8cf9f, 0, 6.6, 0).box(0.7, 0.9, 0.1, 0x5b4a33, 0, 6.6, 0.82);
    b.beam([0, 0.2, 5], [0, 6.6, 1.2], 1.3, 0xead7b5);
  },
  skyline(b) {
    tower(b, 2.6, 8, 0x4f7cac, -5, 0);
    tower(b, 3, 11, 0x3b5266, -1.6, -1.5);
    tower(b, 2.4, 7, 0xb5523b, 1.6, 1);
    tower(b, 2.8, 9.5, 0x6d597a, 5, -0.5);
  },
  spireTower(b) {
    tower(b, 4.4, 6, 0xc9ada7);
    tower(b, 3.2, 4, 0xd8c3bd, 0, 0, 6);
    b.box(2, 1.6, 2, 0xe5d4cf, 0, 10, 0).cone(0.7, 3.6, 0xced4da, 0, 11.6, 0, 8);
  },
};

// One landmark per stop, in the order of the world map.
const STOP_LANDMARKS = [
  "tableMountain", "needle", "lighthouse", "giraffes", "hills", "greyBridge", "arch", "lighthouse", "minaret", "pyramids",
  "domes", "arena", "redBridge", "clockTower", "volcano", "spires", "onionDomes", "hills", "arch", "skyGap",
  "domes", "arch", "snowPeaks", "hills", "stupa", "skyDeck", "skyline", "pagoda", "needle", "lattice",
  "domes", "obelisk", "wheel", "arena", "wheel", "sails", "greyBridge", "hills", "volcano", "needle",
  "volcano", "snowPeaks", "redBridge", "stepPyramid", "skyline", "spireTower", "snowPeaks", "stepPyramid", "skyline", "obelisk",
];

function building(b, random, theme, side, x, z, width, depth) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const wall = pick(theme.walls);
  const [low, high] = theme.height;
  const height = low + random() ** 1.6 * (high - low);
  b.at(x, z);
  b.box(width, height, depth, wall);
  const face = (-side * width) / 2;
  // Windows toward the street and toward the approaching photon.
  for (let y = 1.9; y < height - 0.7; y += 1.35) {
    for (let d = -depth / 2 + 0.9; d < depth / 2 - 0.5; d += 1.35) {
      b.box(0.08, 0.75, 0.65, random() < 0.6 ? 0xfff1a8 : 0x35506b, face, y, d);
    }
    for (let w = -width / 2 + 0.9; w < width / 2 - 0.5; w += 1.35) {
      b.box(0.65, 0.75, 0.08, random() < 0.6 ? 0xfff1a8 : 0x35506b, w, y, depth / 2);
    }
  }
  // Shop front with a striped awning.
  b.box(0.1, 1.1, depth * 0.7, 0x24405c, face, 0.1, 0);
  for (let i = 0; i < 6; i += 1) {
    b.box(1, 0.12, (depth * 0.8) / 6, i % 2 ? 0xffffff : pick(CLOTHES), face - side * 0.45, 1.3, (i - 2.5) * ((depth * 0.8) / 6), { rz: side * 0.25 });
  }
  const roof = pick(theme.roofs);
  if (roof === "gable") {
    b.place(new THREE.ConeGeometry(Math.SQRT1_2 * 1.08, 1, 4, 1).rotateY(Math.PI / 4), pick([0xc8553d, 0x8f4f3a, 0x5f6f8c]), 0, height + 1, 0, { sx: width, sy: 2, sz: depth });
  } else if (roof === "dome") {
    b.ball(Math.min(width, depth) * 0.36, 0xfff3d6, 0, height, 0);
  } else if (roof === "tank") {
    b.cyl(0.8, 0.8, 1.2, 0x9c6b3f, 0.6, height + 0.7, 0, 9).cone(0.95, 0.6, 0x7a5230, 0.6, height + 1.9, 0, 9);
    for (const dx of [0.1, 1.1]) b.box(0.1, 0.8, 0.1, 0x5c4033, dx, height, 0);
  } else if (roof === "sign") {
    b.box(0.3, 1.8, depth * 0.6, pick([0xff2e88, 0x00f5d4, 0xfee440]), face * 0.8, height + 0.3, 0);
  } else {
    b.box(width * 0.4, 0.7, depth * 0.35, 0xe9ecef, 0, height, 0);
  }
}

function park(b, random, theme, x, z, width, depth) {
  b.at(x, z).box(width, 0.14, depth, theme.grass);
  for (let i = 0; i < 4; i += 1) {
    b.at(x + (random() - 0.5) * (width - 2), z + (random() - 0.5) * (depth - 2));
    TREES[theme.trees[Math.floor(random() * theme.trees.length)]](b);
  }
  b.at(x, z).box(1.7, 0.12, 0.5, 0xb5793c, 0, 0.55, depth / 2 - 0.8).box(0.12, 0.5, 0.4, 0x495057, -0.6, 0.1, depth / 2 - 0.8).box(0.12, 0.5, 0.4, 0x495057, 0.6, 0.1, depth / 2 - 0.8);
}

// Vehicles point toward -z.
function vehicle(kind, color) {
  const b = new Builder();
  b.at(0, 0, 0);
  const wheels = (w, d) => {
    for (const x of [-w, w]) for (const z of [-d, d]) b.cyl(0.34, 0.34, 0.26, 0x1d1d26, x, 0.21, z, 10, { rz: Math.PI / 2 });
  };
  if (kind === "bus") {
    b.box(1.9, 1.9, 6, color, 0, 0.4, 0).box(1.7, 0.16, 5.6, 0xffffff, 0, 2.3, 0);
    for (let z = -2.4; z <= 2.4; z += 0.95) b.box(1.96, 0.7, 0.7, 0xbde0fe, 0, 1.3, z);
    b.box(1.6, 0.8, 0.1, 0xbde0fe, 0, 1.2, -3.02);
    wheels(0.9, 2);
  } else {
    b.box(1.75, 0.65, 3.4, color, 0, 0.35, 0).box(1.5, 0.6, 1.8, color, 0, 1, 0.2);
    b.box(1.56, 0.42, 1.5, 0xbde0fe, 0, 1.08, 0.2).box(1.3, 0.42, 1.86, 0xbde0fe, 0, 1.08, 0.2);
    if (kind === "taxi") b.box(0.6, 0.25, 0.3, 0xffffff, 0, 1.6, 0.2);
    if (kind === "surf") b.box(0.5, 0.1, 2.6, 0xff8fab, 0, 1.64, 0.2);
    wheels(0.82, 1.1);
  }
  const half = kind === "bus" ? 3.02 : 1.72;
  for (const x of [-0.6, 0.6]) b.box(0.3, 0.2, 0.08, 0xfffbd1, x, 0.65, -half).box(0.3, 0.2, 0.08, 0xff3b3b, x, 0.65, half);
  return b.geometry();
}

// A walker is a body, a pair of arms and two legs. Figures face -z and stand on y = 0.
function walkerParts(random) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const skin = pick(SKIN);
  const hair = pick(HAIR);
  const shirt = pick(CLOTHES);
  const trousers = pick([0x2b3a67, 0x3d405b, 0x6d597a, 0x1d3557, 0x7f5539]);
  const body = new Builder().at(0, 0, 0);
  body.cyl(0.2, 0.28, 0.72, shirt, 0, 0.62, 0, 8).ball(0.27, skin, 0, 1.6, 0);
  body.ball(0.06, 0x111111, -0.1, 1.64, -0.24).ball(0.06, 0x111111, 0.1, 1.64, -0.24);
  const look = random();
  if (look < 0.25) body.cyl(0.42, 0.42, 0.06, pick(CLOTHES), 0, 1.74, 0, 12).cyl(0.24, 0.27, 0.22, pick(CLOTHES), 0, 1.78, 0, 10);
  else if (look < 0.5) body.ball(0.3, hair, 0, 1.7, 0.06).ball(0.16, hair, 0, 1.95, 0.14);
  else body.ball(0.3, hair, 0, 1.69, 0.05, { sy: 0.85 });
  if (random() < 0.3) body.box(0.36, 0.46, 0.2, pick(CLOTHES), 0, 0.78, 0.3);
  if (random() < 0.25) body.cyl(0.24, 0.42, 0.42, shirt, 0, 0.42, 0, 8);
  const arms = new Builder().at(0, 0, 0);
  for (const x of [-0.31, 0.31]) arms.box(0.12, 0.5, 0.12, shirt, x, -0.5, 0).ball(0.08, skin, x, -0.54, 0);
  const leg = new Builder().at(0, 0, 0);
  leg.box(0.15, 0.56, 0.16, trousers, 0, -0.56, 0).box(0.17, 0.1, 0.28, 0x2b2d42, 0, -0.62, -0.05);
  return { body: body.geometry(), arms: arms.geometry(), leg: leg.geometry() };
}

function dogGeometry(color) {
  const b = new Builder().at(0, 0, 0);
  b.box(0.26, 0.28, 0.66, color, 0, 0.26, 0).box(0.26, 0.26, 0.28, color, 0, 0.46, -0.42).box(0.12, 0.1, 0.16, 0x3b2314, 0, 0.48, -0.6);
  for (const x of [-0.09, 0.09]) {
    for (const z of [-0.24, 0.24]) b.box(0.08, 0.28, 0.08, color, x, 0, z);
    b.box(0.07, 0.16, 0.06, 0x3b2314, x * 1.2, 0.7, -0.38);
  }
  b.beam([0, 0.5, 0.32], [0, 0.82, 0.5], 0.07, color);
  return b.geometry();
}

function signBoard(text) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 160;
  const context = canvas.getContext("2d");
  context.fillStyle = "#14532d";
  context.fillRect(0, 0, 512, 160);
  context.strokeStyle = "#ffffff";
  context.lineWidth = 8;
  context.strokeRect(10, 10, 492, 140);
  context.fillStyle = "#ffffff";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "800 30px Inter, system-ui, sans-serif";
  context.fillText("WELCOME TO", 256, 46);
  let size = 68;
  do {
    context.font = `800 ${size}px Inter, system-ui, sans-serif`;
    size -= 4;
  } while (context.measureText(text).width > 450 && size > 20);
  context.fillText(text, 256, 102);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(6.4, 2), new THREE.MeshBasicMaterial({ map: texture }));
}

// stop: 0..49; name: city; board: { half, near, far } is the chip's footprint (z runs negative).
// fromAbove: the view is straight down, where birds would only clutter the picture.
export function createScenery({ stop, name, board, fromAbove = false }) {
  const theme = THEMES[Math.floor(stop / 10) % THEMES.length];
  const random = seeded(stop * 131 + 7);
  const group = new THREE.Group();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const start = board.near + 26;
  const end = board.far - 46;
  const span = start - end;
  const middle = (start + end) / 2;
  const edge = board.half;

  group.add(new THREE.HemisphereLight(0xffffff, theme.ground, 2.1));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2);
  sun.position.set(-30, 50, 35);
  group.add(sun, sun.target);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(700, span + 700),
    new THREE.MeshLambertMaterial({ color: theme.ground }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, GROUND - 0.06, middle);
  group.add(ground);

  const still = new Builder();
  const landmark = LANDMARKS[STOP_LANDMARKS[stop % STOP_LANDMARKS.length]];
  const reserved = [
    { side: 1, z: board.near - (board.near - board.far) * 0.42 },
    { side: -1, z: board.near - (board.near - board.far) * 0.8 },
  ];

  for (const side of [-1, 1]) {
    still.at(0, middle);
    still.box(2.4, 0.16, span, theme.pavement, side * (edge + 1.2));
    still.box(6, 0.04, span, theme.road, side * (edge + 5.4));
    still.box(2.2, 0.16, span, theme.pavement, side * (edge + 9.5));
    for (let z = start - 2; z > end; z -= 4) still.at(side * (edge + 5.4), z).box(0.16, 0.06, 1.7, 0xffffff);

    for (let z = start - 4; z > end + 4; ) {
      const depth = 5 + random() * 3.5;
      const width = 5.5 + random() * 2.5;
      const centre = z - depth / 2;
      const place = reserved.find((item) => item.side === side && Math.abs(item.z - centre) < 11);
      if (!place) {
        const x = side * (edge + 11.2 + width / 2);
        if (random() < 0.2) park(still, random, theme, x, centre, width, depth);
        else building(still, random, theme, side, x, centre, width, depth);
        // A second, taller row behind gives the street some depth.
        if (random() < 0.7) {
          const wall = theme.walls[Math.floor(random() * theme.walls.length)];
          still.at(side * (edge + 22 + random() * 4), centre).box(6, theme.height[1] * (0.5 + random() * 0.6), depth, wall);
        }
      }
      z -= depth + 0.8;
    }
    // Street trees and lamps along the far pavement.
    for (let z = start - 6; z > end; z -= 8.5) {
      still.at(side * (edge + 9.9), z);
      if (random() < 0.6) TREES[theme.trees[Math.floor(random() * theme.trees.length)]](still);
      else still.cyl(0.07, 0.1, 3, 0x343a40).box(0.9, 0.1, 0.1, 0x343a40, -side * 0.4, 3, 0).ball(0.2, 0xfff3b0, -side * 0.8, 2.95, 0);
    }
  }

  reserved.forEach(({ side, z }) => {
    still.at(side * (edge + 19), z).cyl(10, 10, 0.14, theme.grass, 0, 0, 0, 20);
    landmark(still.at(side * (edge + 19), z));
  });
  // The landmark again, large, as the view behind the detectors.
  still.at(0, board.far - 20).cyl(13, 13, 0.14, theme.grass, 0, 0, 0, 24);
  landmark(still.at(0, board.far - 20));
  group.add(new THREE.Mesh(still.geometry(), material));

  const sign = signBoard(name);
  sign.position.set(edge + 2.2, 3.1, board.near - 24);
  sign.rotation.y = -0.35;
  group.add(sign);
  const posts = new Builder();
  for (const dx of [-2.4, 2.4]) posts.at(edge + 2.2 + dx * 0.94, board.near - 24.1 + dx * 0.34).box(0.16, 2.6, 0.16, 0x495057);
  group.add(new THREE.Mesh(posts.geometry(), material));

  // Traffic: every lane keeps one speed, so nothing collides.
  const movers = [];
  const lane = (x, direction, speed, count) => {
    for (let i = 0; i < count; i += 1) {
      const roll = random();
      const kind = roll < 0.16 ? "bus" : roll < 0.34 ? "taxi" : roll < 0.42 ? "surf" : "car";
      const color = kind === "taxi" ? 0xffd60a : CARS[Math.floor(random() * CARS.length)];
      const mesh = new THREE.Mesh(vehicle(kind, color), material);
      mesh.position.set(x, GROUND + 0.04, start - ((i + random() * 0.4) / count) * span);
      if (direction > 0) mesh.rotation.y = Math.PI;
      group.add(mesh);
      movers.push({ mesh, velocity: direction * speed });
    }
  };
  const perLane = Math.max(3, Math.round(span / 24));
  for (const side of [-1, 1]) {
    lane(side * (edge + 3.9), side > 0 ? -1 : 1, 4.4, perLane);
    lane(side * (edge + 6.9), side > 0 ? 1 : -1, 5.8, perLane);
  }

  // People. A few shared outfits keep the number of geometries small.
  const outfits = Array.from({ length: 9 }, () => walkerParts(random));
  const walkers = [];
  const addWalker = (x, z) => {
    const parts = outfits[Math.floor(random() * outfits.length)];
    const figure = new THREE.Group();
    const arms = new THREE.Mesh(parts.arms, material);
    arms.position.y = 1.3;
    const legs = [-0.12, 0.12].map((dx) => {
      const leg = new THREE.Mesh(parts.leg, material);
      leg.position.set(dx, 0.64, 0);
      return leg;
    });
    figure.add(new THREE.Mesh(parts.body, material), arms, ...legs);
    if (random() < 0.14) {
      const dog = new THREE.Mesh(dogGeometry([0xc68642, 0xf8f9fa, 0x6b4528][Math.floor(random() * 3)]), material);
      dog.position.set(0.6, 0, -0.7);
      figure.add(dog);
    }
    const direction = random() < 0.5 ? -1 : 1;
    figure.position.set(x, GROUND + 0.16, z);
    figure.scale.setScalar(0.95 + random() * 0.25);
    group.add(figure);
    walkers.push({ figure, arms, legs, velocity: direction * (0.7 + random() * 0.7), beat: random() * 6 });
  };
  const perSide = Math.min(16, Math.max(7, Math.round(span / 11)));
  for (const side of [-1, 1]) {
    for (let i = 0; i < perSide; i += 1) {
      addWalker(side * (edge + 0.5 + random() * 1.4), start - 12 - ((i + random()) / perSide) * (span - 30));
    }
    for (let i = 0; i < 5; i += 1) addWalker(side * (edge + 8.9), start - 12 - random() * (span - 30));
  }

  // Balloons and birds.
  const floaters = [];
  for (let i = 0; i < 3; i += 1) {
    const b = new Builder().at(0, 0, 0);
    const color = CARS[Math.floor(random() * CARS.length)];
    b.ball(2, color, 0, 4, 0, { sy: 1.12 }).ball(2.05, 0xffffff, 0, 4, 0, { sx: 0.35, sy: 1.1 }).cyl(0.9, 0.45, 1, color, 0, 1.4, 0);
    b.box(0.9, 0.7, 0.9, 0x9c6b3f, 0, 0, 0).beam([-0.4, 0.7, 0], [-0.7, 1.7, 0], 0.05, 0x5c4033).beam([0.4, 0.7, 0], [0.7, 1.7, 0], 0.05, 0x5c4033);
    const mesh = new THREE.Mesh(b.geometry(), material);
    mesh.position.set((i % 2 ? 1 : -1) * (edge + 15 + random() * 8), 8 + random() * 4, board.near - 40 - ((board.near - board.far) * i) / 2.4);
    group.add(mesh);
    floaters.push({ mesh, y: mesh.position.y, beat: random() * 6 });
  }
  const birds = [];
  for (let i = 0; i < (fromAbove ? 0 : 7); i += 1) {
    const wings = new Builder().at(0, 0, 0);
    wings.box(0.9, 0.06, 0.28, 0xffffff, -0.42, 0.14, 0, { rz: 0.35 }).box(0.9, 0.06, 0.28, 0xffffff, 0.42, 0.14, 0, { rz: -0.35 });
    const mesh = new THREE.Mesh(wings.geometry(), material);
    group.add(mesh);
    birds.push({ mesh, dx: -Math.ceil(i / 2) * 1.7, dz: (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 2.6, beat: random() * 6 });
  }

  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  return {
    group,
    sky: theme.sky,
    // photonZ is where the photon is; people near it stop and cheer.
    update(dt, time, photonZ) {
      if (calm) return;
      movers.forEach(({ mesh, velocity }) => {
        mesh.position.z += velocity * dt;
        if (mesh.position.z < end) mesh.position.z += span;
        else if (mesh.position.z > start) mesh.position.z -= span;
      });
      walkers.forEach(({ figure, arms, legs, velocity, beat }) => {
        const cheering = Math.abs(figure.position.z - photonZ + 5) < 8;
        if (cheering) {
          figure.position.y = GROUND + 0.16 + Math.abs(Math.sin(time * 7 + beat)) * 0.45;
          figure.rotation.y = figure.position.x > 0 ? Math.PI / 2 : -Math.PI / 2;
          arms.rotation.x = Math.PI + Math.sin(time * 14 + beat) * 0.35;
          legs.forEach((leg) => leg.rotation.set(0, 0, 0));
          return;
        }
        figure.position.y = GROUND + 0.16;
        figure.rotation.y = velocity > 0 ? Math.PI : 0;
        figure.position.z += velocity * dt;
        if (figure.position.z < end + 10) figure.position.z = start - 4;
        else if (figure.position.z > start - 4) figure.position.z = end + 10;
        const swing = Math.sin(time * 7 * Math.abs(velocity) + beat);
        legs[0].rotation.x = swing * 0.6;
        legs[1].rotation.x = -swing * 0.6;
        arms.rotation.x = swing * 0.3;
      });
      floaters.forEach(({ mesh, y, beat }) => {
        mesh.position.y = y + Math.sin(time * 0.6 + beat) * 0.8;
      });
      birds.forEach(({ mesh, dx, dz, beat }) => {
        mesh.position.set(((time * 2.6) % 70) - 35 + dx, 9.5 + Math.sin(time + beat) * 0.3, photonZ - 34 + dz);
        mesh.scale.y = 1.4 * Math.sin(time * 9 + beat);
      });
    },
  };
}
