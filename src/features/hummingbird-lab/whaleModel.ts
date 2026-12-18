import * as THREE from 'three';
import { createWhaleMaterial } from './whaleMaterial';

const { clamp, smoothstep, lerp } = THREE.MathUtils;
const TAU = Math.PI * 2;

// Tail to snout. Each section specifies x, spine height, lateral radius and vertical radius.
const bodySections = [
  [-1.97, 0.29, 0.018, 0.022],
  [-1.85, 0.24, 0.097, 0.102],
  [-1.65, 0.08, 0.133, 0.147],
  [-1.38, -0.10, 0.201, 0.208],
  [-1.02, -0.19, 0.284, 0.291],
  [-0.57, -0.19, 0.387, 0.382],
  [-0.08, -0.12, 0.469, 0.457],
  [0.44, 0.014, 0.512, 0.483],
  [0.91, 0.187, 0.487, 0.427],
  [1.31, 0.371, 0.419, 0.342],
  [1.64, 0.538, 0.329, 0.250],
  [1.91, 0.665, 0.235, 0.162],
  [2.084, 0.733, 0.138, 0.093],
  [2.155, 0.753, 0.052, 0.044],
  [2.17, 0.753, 0.001, 0.002],
];

function sample(sections: number[][], t: number, channel: number) {
  const f = clamp(t, 0, 1) * (sections.length - 1);
  const i = Math.min(Math.floor(f), sections.length - 2);
  const u = f - i;
  const a = sections[Math.max(i - 1, 0)][channel];
  const b = sections[i][channel];
  const c = sections[i + 1][channel];
  const d = sections[Math.min(i + 2, sections.length - 1)][channel];
  return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
}

// The accordion-like ventral pleats converge on the chin and fade into the belly.
function bodyPoint(t: number, angle: number, lift = 0) {
  const x = sample(bodySections, t, 0);
  const axisY = sample(bodySections, t, 1);
  const radiusZ = sample(bodySections, t, 2);
  const radiusY = sample(bodySections, t, 3) * 1.11;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const ventral = Math.acos(clamp(c, -1, 1));
  const turn = ventral + 0.22 * (t - 0.67) * Math.sin(ventral);
  const folds = Math.pow(0.5 + 0.5 * Math.cos((Math.PI - turn) * 21), 3);
  const pleat = 0.024 * smoothstep(t, 0.28, 0.55) * (1 - smoothstep(t, 0.84, 0.99))
    * smoothstep(ventral, 1.41, 1.89) * folds;
  return new THREE.Vector3(x, axisY + (radiusY + lift - pleat) * c, (radiusZ + lift - pleat) * s);
}

type Surface = (t: number, angle: number) => THREE.Vector3;
function loft(surface: Surface, rings: number, edges: number) {
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= rings; i++) {
    for (let j = 0; j < edges; j++) {
      const p = surface(i / rings, j / edges * TAU);
      vertices.push(p.x, p.y, p.z);
      if (i < rings) {
        const a = i * edges + j;
        const b = i * edges + (j + 1) % edges;
        indices.push(a, b, a + edges, b, b + edges, a + edges);
      }
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

// Span stations for each foil: x, y, distance from spine, half chord, thickness.
const flipper = [
  [0.55, 0.006, 0.374, 0.115, 0.065],
  [0.52, -0.012, 0.476, 0.174, 0.098],
  [0.411, -0.082, 0.617, 0.205, 0.084],
  [0.22, -0.243, 0.823, 0.208, 0.054],
  [-0.011, -0.416, 1.025, 0.166, 0.034],
  [-0.229, -0.572, 1.207, 0.118, 0.023],
  [-0.457, -0.711, 1.37, 0.068, 0.013],
  [-0.603, -0.79, 1.45, 0.004, 0.002],
];

const fluke = [
  [-1.91, 0.28, 0, 0.127, 0.066],
  [-1.94, 0.303, 0.105, 0.168, 0.066],
  [-2.012, 0.348, 0.256, 0.22, 0.062],
  [-2.119, 0.407, 0.435, 0.219, 0.048],
  [-2.222, 0.462, 0.598, 0.177, 0.033],
  [-2.326, 0.507, 0.742, 0.108, 0.022],
  [-2.459, 0.551, 0.883, 0.046, 0.010],
  [-2.524, 0.588, 0.948, 0.003, 0.002],
];

function finGeometry(stations: number[][], side: number, isFlipper: boolean) {
  return loft((t, angle) => {
    // Winding stays outward on both sides of the animal.
    const chord = Math.cos(angle);
    const thick = Math.sin(angle) * side;
    const envelope = Math.sin(Math.PI * t);
    const radius = sample(stations, t, 3);
    const edgeWave = isFlipper && chord > 0
      ? 0.027 * envelope * Math.pow(chord, 3) * Math.cos(11 * Math.PI * t)
      : 0.006 * envelope * Math.cos(17 * Math.PI * t) * Math.min(0, chord);
    const dx = chord * radius + edgeWave;
    // The paired flippers bank independently. The near paddle leads the stroke
    // while the opposite paddle trails down, exposing both surfaces in profile.
    const reach = isFlipper && side < 0 ? smoothstep(t, 0.03, 1) : 0;
    const incidence = isFlipper
      ? -0.53 + 0.18 * t
      : 0.20 + 0.93 * smoothstep(t, 0.03, 0.70);
    return new THREE.Vector3(
      sample(stations, t, 0) + dx * (isFlipper ? 1.15 : 1) + reach * 0.55,
      sample(stations, t, 1) + thick * sample(stations, t, 4) + dx * incidence - reach * 0.36,
      side * sample(stations, t, 2),
    );
  }, 60, 32);
}

// A smooth, increasing excursion toward the tail stalk makes the spine and both flukes beat together.
function addSwimMorph(geometry: THREE.BufferGeometry) {
  const rest = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const positions: number[] = [];
  const normalDelta: number[] = [];
  for (let i = 0; i < rest.count; i++) {
    const x = rest.getX(i);
    const w = Math.max(0, -x - 0.22);
    positions.push(0, 0.090 * w * w, 0);
    const n = new THREE.Vector3(normals.getX(i), normals.getY(i), normals.getZ(i));
    const bent = n.clone();
    bent.x += 0.18 * w * n.y;
    bent.normalize().sub(n);
    normalDelta.push(bent.x, bent.y, bent.z);
  }
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [new THREE.Float32BufferAttribute(positions, 3)];
  geometry.morphAttributes.normal = [new THREE.Float32BufferAttribute(normalDelta, 3)];
}

export function buildWhaleRig() {
  const root = new THREE.Group();
  const body = createWhaleMaterial('body');
  const fins = createWhaleMaterial('fin');
  const detail = new THREE.MeshStandardMaterial({ color: 0x063866, roughness: 0.46 });
  const iris = new THREE.MeshStandardMaterial({ color: 0x103656, roughness: 0.25 });
  const pupil = new THREE.MeshStandardMaterial({ color: 0x020b1f, roughness: 0.12 });
  const rostrum = new THREE.MeshStandardMaterial({ color: 0x0c5591, roughness: 0.46 });
  const materials = [body, fins, detail, iris, pupil, rostrum];
  const swimmers: THREE.Mesh[] = [];
  function surface(geometry: THREE.BufferGeometry, material: THREE.Material) {
    addSwimMorph(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    root.add(mesh);
    swimmers.push(mesh);
    return mesh;
  }
  surface(loft(bodyPoint, 120, 224), body);

  function ellipsoid(position: THREE.Vector3, rx: number, ry: number, rz: number, mat: THREE.Material) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), mat);
    mesh.position.copy(position);
    mesh.scale.set(rx, ry, rz);
    root.add(mesh);
    return mesh;
  }
  function seam(points: THREE.Vector3[], radius: number, mat: THREE.Material) {
    root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 68, radius, 6), mat));
  }

  for (const side of [-1, 1]) {
    surface(finGeometry(flipper, side, true), fins);
    surface(finGeometry(fluke, side, false), fins);

    const eye = bodyPoint(0.563, side * 1.44, 0.004);
    const eyeSeat = ellipsoid(eye, 0.061, 0.038, 0.018, detail);
    eyeSeat.rotation.z = 0.35;
    const gaze = eye.clone().add(new THREE.Vector3(0.007, 0.002, side * 0.012));
    const eyeMesh = ellipsoid(gaze, 0.035, 0.020, 0.017, iris);
    eyeMesh.rotation.z = 0.29;
    ellipsoid(gaze.clone().add(new THREE.Vector3(0.009, 0, side * 0.012)), 0.020, 0.016, 0.012, pupil);

    const mouth = Array.from({ length: 38 }, (_, i) => {
      const u = i / 37;
      return bodyPoint(lerp(0.563, 0.996, u), side * (1.64 - 0.48 * Math.sin(u * Math.PI * 0.91)), 0.0025);
    });
    seam(mouth, 0.0065, detail);

    // Rostral tubercles form two fine rows down the snout, as on a humpback.
    for (let i = 0; i < 8; i++) {
      const u = i / 7;
      const bump = bodyPoint(lerp(0.682, 0.93, u), side * (0.40 + u * 0.36));
      const r = 0.024 - u * 0.010;
      ellipsoid(bump, r * 1.15, r * 0.47, r, rostrum);
    }
  }

  // A low, recurved dorsal fin sits well behind the shoulder.
  const dorsal = [
    [-0.79, 0.127, 0.20, 0.068],
    [-0.83, 0.168, 0.176, 0.057],
    [-0.88, 0.221, 0.124, 0.040],
    [-0.945, 0.248, 0.074, 0.024],
    [-1.011, 0.247, 0.008, 0.004],
  ];
  surface(loft((t, angle) => new THREE.Vector3(
    sample(dorsal, t, 0) + sample(dorsal, t, 2) * Math.cos(angle),
    sample(dorsal, t, 1),
    sample(dorsal, t, 3) * -Math.sin(angle),
  ), 22, 32), body);

  let lastTime: number | undefined;
  let phase = 0;
  function update(time: number, speed: number) {
    phase += Math.max(0, Math.min(time - (lastTime ?? time), 0.08)) * speed * 1.45;
    lastTime = time;
    for (const mesh of swimmers) mesh.morphTargetInfluences![0] = Math.sin(phase);
    root.rotation.x = Math.sin(phase * 0.51) * 0.035;
    root.rotation.z = 0.095 + Math.sin(phase * 0.5) * 0.022;
    root.position.y = Math.sin(phase * 0.52) * 0.034;
  }
  return { root, materials, update };
}
