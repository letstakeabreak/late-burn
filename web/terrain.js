import * as THREE from 'three';

// The grid follows the landing site rather than the camera. The closest two
// rows are 64 cm apart. The same grid reaches the skyline four kilometres away.
const INNER = 28;
const LEVELS = [
  { start: INNER, end: 470, rings: 125, spokes: 272 },
  { start: 470, end: 4000, rings: 77, spokes: 544 }
];
const TAU = Math.PI * 2;
const saturate = x => Math.max(0, Math.min(x, 1));
const smooth = t => t * t * (3 - 2 * t);
const ramp = (lo, hi, x) => smooth(saturate((x - lo) / (hi - lo)));
const mix = (a, b, t) => a + (b - a) * t;

function generator(seed) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
}

function noiseField(random) {
  const grid = Float32Array.from({ length: 256 * 256 }, () => random() * 2 - 1);
  return (x, y, mask = 255) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const u = smooth(x - ix), v = smooth(y - iy);
    const l = ix & mask, r = (ix + 1) & mask;
    const b = (iy & mask) << 8, t = ((iy + 1) & mask) << 8;
    return mix(mix(grid[b + l], grid[b + r], u), mix(grid[t + l], grid[t + r], u), v);
  };
}

// This height tile supplies the final two centimetres of relief. Its slopes
// feed the BRDF, so the surface reacts to engine light as well as the sun.
function fines() {
  const random = generator(3041879);
  const field = noiseField(random);
  const n = 512, size = n * n;
  const height = new Float32Array(size);
  const dust = new Float32Array(size);
  for (let y = 0; y < n; ++y) {
    for (let x = 0; x < n; ++x) {
      const i = y * n + x;
      const broad = field(x / 64, y / 64, 7);
      const mid = field(x / 16, y / 16, 31);
      const tiny = field(x / 4, y / 4, 127);
      const grit = random() - 0.5;
      height[i] = 0.75 * broad + 0.48 * mid + 0.32 * tiny + 0.38 * grit;
      dust[i] = 129 + 8 * broad + 7 * mid + 7 * tiny + 36 * grit;
    }
  }
  // Stamp eroded impact pits, then granular fragments. Addressing wraps in
  // both directions, including the normal derivatives at the edge.
  for (let k = 0; k < 6200; ++k) {
    const pit = k < 480;
    const radius = pit ? 2 + 15 * random() ** 5 : 0.8 + 3.7 * random() ** 4;
    const cx = random() * n, cy = random() * n;
    const tint = (random() - 0.6) * 56;
    const stretch = 0.68 + 0.32 * random();
    for (let y = Math.floor(cy - radius); y <= cy + radius; ++y) {
      for (let x = Math.floor(cx - radius); x <= cx + radius; ++x) {
        const dx = (x - cx) / radius, dy = (y - cy) / (radius * stretch);
        const d2 = dx * dx + dy * dy;
        if (d2 >= 1) continue;
        const i = (x & 511) + ((y & 511) << 9);
        if (pit) {
          const lip = Math.max(0, 1 - Math.abs(d2 - 0.54) * 2.3);
          height[i] += radius * (0.076 * lip ** 2 - 0.17 * Math.max(0, 1 - d2 * 1.9));
          dust[i] += 7 * lip - 24 * Math.max(0, 1 - 2 * d2);
        } else {
          height[i] += 0.4 * radius * (1 - d2);
          dust[i] += tint - 24 * d2;
        }
      }
    }
  }
  const rgb = new Uint8ClampedArray(size * 4);
  const norm = new Uint8ClampedArray(size * 4);
  for (let i = 0; i < size; i++) {
    const dx = (height[(i & ~511) | ((i - 1) & 511)] - height[(i & ~511) | ((i + 1) & 511)]) * 0.64;
    const dy = (height[(i - n) & (size - 1)] - height[(i + n) & (size - 1)]) * 0.64;
    const len = 127 / Math.sqrt(1 + dx * dx + dy * dy);
    const j = i * 4;
    norm[j] = 128 + dx * len;
    norm[j + 1] = 128 + dy * len;
    norm[j + 2] = 128 + len;
    rgb[j] = dust[i] + 1;
    rgb[j + 1] = dust[i];
    rgb[j + 2] = dust[i] - 1;
    rgb[j + 3] = norm[j + 3] = 255;
  }
  function texture(data, name) {
    const t = new THREE.DataTexture(new Uint8Array(data.buffer), n, n);
    t.name = name;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  }
  const map = texture(rgb, 'Regolith grains');
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, normalMap: texture(norm, 'Regolith pit normals') };
}

function impactSites(random) {
  const sites = [
    [-43, -11, 11], [39, -5, 6], [32, -46, 18], [-58, 26, 14],
    [-4, 38, 6], [29, 32, 9], [-10, -89, 32], [99, 42, 23],
    [-132, -62, 52], [180, -167, 92], [-258, 136, 75]
  ];
  for (let i = 0; i < 300; ++i) {
    const a = random() * TAU, d = 33 * (2000 / 33) ** random();
    const radius = Math.min((d - INNER) * 0.74, d * (0.034 + 0.15 * random() ** 3));
    sites.push([d * Math.cos(a), d * Math.sin(a), radius]);
  }
  return sites.map(([x, z, radius]) => ({
    x, z, radius, d: Math.sqrt(x * x + z * z),
    depth: 0.12 + 0.2 * random(), skew: 0.88 + 0.24 * random()
  }));
}

function relief(x, z, d, local, field) {
  const noise = (size, shift = 0) => field(x / size + shift, z / size + shift);
  const fine = noise(2.2), coarse = noise(9), mass = noise(32);
  const apron = ramp(INNER, 52, d);
  let y = 0.85 * mass + 0.34 * coarse + 0.14 * fine;
  let albedo = 0.91 + 0.13 * mass + 0.09 * coarse + 0.12 * fine;
  if (d > 65) {
    // Superimpose broad rolling uplands, broken ridgelines and short scree
    // slopes. Warping both axes avoids concentric walls at the horizon.
    const wx = x + d * 0.079 * noise(580, 57), wz = z + d * 0.088 * noise(731, 93);
    const r = Math.sqrt(wx * wx + wz * wz);
    const ridge = size => 1 - Math.abs(field(wx / size, wz / size));
    const folded = 0.48 * ridge(518) + 0.27 * ridge(243) + 0.15 * ridge(129) +
      0.07 * ridge(79) + 0.03 * ridge(39);
    const band = (center, width) => smooth(saturate(1 - Math.abs(r - center) / width));
    // Eroded saddles behind the pad frame it from the approach and orbit.
    const pass = 1 - 0.66 * ramp(0.32, 0.025, Math.abs(x / d + 0.02))
                   - 0.51 * ramp(0.31, 0.026, Math.abs(x / d + 0.69));
    const ranges = 0.038 * band(485, 306) +
      0.083 * band(1100 + 120 * noise(420, 77), 652) * (0.83 + 0.32 * noise(430, 37)) +
      0.14 * band(2470 + 295 * noise(811, 29), 1320) * pass;
    const rise = ramp(65, 400, d);
    y += rise * d * ranges * (0.19 + 0.92 * folded + 0.22 * noise(745, 3) + 0.07 * noise(433, 89));
    y += rise * Math.min(760, d) * (0.021 * noise(128) + 0.009 * noise(50, 91) + 0.004 * noise(31, 8));
    albedo += rise * (0.1 * noise(160) + 0.16 * (folded - 0.65));
  }
  for (const c of local) {
    const dx = (x - c.x) / c.radius, dz = (z - c.z) * c.skew / c.radius;
    if (dx * dx + dz * dz > 2.89) continue;
    const q = Math.sqrt(dx * dx + dz * dz) * (1 + 0.053 * coarse + 0.028 * fine);
    const lip = Math.max(0, 1 - Math.abs(q - 0.98) * (q < 0.98 ? 3.6 : 1.55));
    const bowl = Math.max(0, 1 - q * q);
    y += c.radius * ((0.072 + 0.02 * fine) * lip ** 2 - c.depth * bowl);
    albedo += 0.22 * lip - 0.14 * bowl;
  }
  // The flight integrator assumes a flat landing zone. Cut down high spots
  // across the lateral miss corridor without flattening the surrounding rims.
  if (y > 0 && d < 250) y *= Math.max(ramp(7, 24, Math.abs(z)), ramp(180, 250, d));
  return { y: -0.5 + y * apron, albedo };
}

// Additional spokes resolve the distant skyline without allocating an
// enormous uniform grid to the flat middle distance.
function layout() {
  let offset = 0;
  const rings = [];
  for (const level of LEVELS) {
    const step = Math.log(level.end / level.start) / level.rings;
    for (let i = 0; i < level.rings; ++i) {
      rings.push({ radius: level.start * Math.exp(i * step), step, spokes: level.spokes, offset });
      offset += level.spokes;
    }
  }
  return rings;
}

function buildGround(maps, rings) {
  const random = generator(152481);
  const field = noiseField(random);
  const sites = impactSites(random);
  const last = rings[rings.length - 1];
  const count = last.offset + last.spokes + 1;
  const vertices = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const indices = new Uint32Array((2 * count - 2 - last.spokes) * 3);
  let cursor = 0;
  const triangle = (a, b, c) => {
    indices[cursor++] = a;
    indices[cursor++] = b;
    indices[cursor++] = c;
  };
  const center = count - 1;
  vertices[center * 3 + 1] = -0.5;
  colors.fill(0.9, center * 3);
  for (let i = 0; i < rings.length; ++i) {
    const { radius, step, spokes, offset } = rings[i];
    const local = sites.filter(c => Math.abs(radius - c.d) < c.radius * 2.05);
    for (let j = 0; j < spokes; ++j) {
      const a = j + offset;
      const azimuth = (j + (random() - 0.5) * 0.42) * TAU / spokes;
      const d = radius * (1 + (i ? step * (random() - 0.5) * 0.38 : 0));
      const x = d * Math.cos(azimuth), z = d * Math.sin(azimuth);
      const { y, albedo } = relief(x, z, d, local, field);
      const k = a * 3;
      vertices[k] = x;
      vertices[k + 1] = y;
      vertices[k + 2] = z;
      const distance = ramp(320, 2680, d);
      colors[k] = albedo * (1 - 0.055 * distance);
      colors[k + 1] = albedo;
      colors[k + 2] = albedo * (1 + 0.075 * distance);
      const tile = 12.8 * (d < 120 ? 1 : d / (2 * Math.sqrt(120 * d) - 120));
      uv[2 * a] = x / tile + field(x / 8, z / 8) * 0.09;
      uv[2 * a + 1] = -z / tile + field(x / 8 + 61, z / 8) * 0.09;
    }
    rings[i].first = cursor;
    const previous = rings[i - 1];
    const stride = previous ? spokes / previous.spokes : 1;
    for (let j = 0; j < spokes; j += stride) {
      const a = j + offset, b = (j + 1) % spokes + offset;
      if (i === 0) {
        triangle(center, b, a);
      } else {
        const c = previous.offset + j / stride;
        const e = previous.offset + (j / stride + 1) % previous.spokes;
        if (stride === 2) {
          triangle(c, e, b);
          triangle(c, b, a);
          triangle(e, (j + 2) % spokes + offset, b);
        } else if (Math.abs(vertices[3 * a + 1] - vertices[3 * e + 1]) <
                   Math.abs(vertices[3 * b + 1] - vertices[3 * c + 1])) {
          triangle(c, e, a);
          triangle(a, e, b);
        } else {
          triangle(c, e, b);
          triangle(c, b, a);
        }
      }
    }
    rings[i].triangles = (cursor - rings[i].first) / 3;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  shadowRelief(vertices, geo.attributes.normal.array, colors, rings);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.MeshStandardMaterial({ ...maps, roughness: 0.96, vertexColors: true });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'Highlands and impact basin';
  mesh.receiveShadow = true;
  return mesh;
}

// Sample the sun-facing horizon in the same height mesh. This gives ridges
// outside the camera's close directional shadow map their own cast shadows.
function shadowRelief(vertices, normals, colors, rings) {
  const outerStart = LEVELS[0].rings;
  for (let i = 0; i < vertices.length / 3 - 1; ++i) {
    const p = i * 3;
    const x = vertices[p], y = vertices[p + 1], z = vertices[p + 2];
    const radius = Math.sqrt(x * x + z * z);
    let shadow = 0;
    for (let t = radius * 0.039; t < radius * 0.94; t *= 1.48) {
      const sx = x - t * 0.85, sz = z + t * 0.33;
      const d = Math.sqrt(sx * sx + sz * sz);
      const start = d < LEVELS[0].end ? 0 : outerStart;
      const ring = rings[start + Math.round(Math.log(d / rings[start].radius) / rings[start].step)];
      if (!ring) continue;
      const sector = Math.round(Math.atan2(sz, sx) * ring.spokes / TAU);
      const at = ring.offset + (sector + ring.spokes) % ring.spokes;
      const slope = (vertices[at * 3 + 1] - y) / t;
      shadow = Math.max(shadow, ramp(0.51, 0.74, slope));
      if (shadow >= 1) break;
    }
    const face = -0.85 * normals[p] + 0.5 * normals[p + 1] + 0.33 * normals[p + 2];
    const shadowed = shadow * ramp(0, 0.34, face);
    colors[p] *= 1 - 0.84 * shadowed;
    colors[p + 1] *= 1 - 0.81 * shadowed;
    colors[p + 2] *= 1 - 0.76 * shadowed;
  }
}

function shard(kind) {
  const large = kind < 2;
  const geo = new THREE.IcosahedronGeometry(1, large ? 1 : 0);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = 1 + 0.15 * Math.sin(x * 4 + kind + y * 7) + 0.12 * Math.cos(z * 7 + kind + x * 5);
    const cap = Math.min(y * k, 0.63 + 0.18 * z - 0.22 * x);
    pos.setXYZ(i, x * k + 0.24 * y, cap, z * k);
    uv.setXY(i, uv.getX(i) * 0.34, uv.getY(i) * 0.34);
  }
  geo.computeVertexNormals();
  return geo;
}

function rubble(group, ground, maps, rings) {
  const random = generator(48309);
  const material = new THREE.MeshStandardMaterial({
    ...maps, roughness: 0.98, flatShading: true, normalScale: new THREE.Vector2(1.45, 1.45)
  });
  const vertices = ground.geometry.attributes.position.array;
  const elements = ground.geometry.index.array;
  const temp = new THREE.Object3D();
  const color = new THREE.Color();
  const counts = [102, 102, 328, 328, 328];
  for (let k = 0; k < counts.length; ++k) {
    const large = k < 2;
    const rocks = new THREE.InstancedMesh(shard(k), material, counts[k]);
    rocks.name = (large ? 'Basalt blocks ' : 'Scree ') + k;
    rocks.castShadow = rocks.receiveShadow = true;
    let row = 0, sector = 0;
    for (let i = 0; i < counts[k]; ++i) {
      // Cluster small fragments. Sample actual triangles so each stone rests
      // on its slope instead of floating on the analytical height function.
      if (!(i % 4) || large || random() < 0.38) {
        row = 2 + Math.floor(random() ** 1.7 * (large ? 161 : 87));
        sector = Math.floor(random() * rings[row].triangles);
      }
      const { first, triangles } = rings[row];
      const offset = first + ((sector + Math.floor(random() * 12)) % triangles) * 3;
      const a = elements[offset] * 3, b = elements[offset + 1] * 3, c = elements[offset + 2] * 3;
      const u = random(), v = random() * (1 - u), w = 1 - u - v;
      const x = u * vertices[a] + v * vertices[b] + w * vertices[c];
      const y = u * vertices[a + 1] + v * vertices[b + 1] + w * vertices[c + 1];
      const z = u * vertices[a + 2] + v * vertices[b + 2] + w * vertices[c + 2];
      const distance = Math.sqrt(x * x + z * z);
      const scale = Math.min((distance - INNER) * 0.44,
        (large ? 0.36 + 1.35 * random() ** 3 : 0.07 + 0.32 * random() ** 3) *
        (1 + distance / 145) * (0.17 + 0.83 * ramp(6, 18, Math.abs(z))));
      temp.position.set(x, y - 0.07 * scale, z);
      temp.scale.set(scale, scale * (0.45 + 0.59 * random()), scale * (0.51 + 0.45 * random()));
      temp.rotation.set((random() - 0.5) * 0.66, random() * TAU, (random() - 0.5) * 0.53);
      temp.updateMatrix();
      rocks.setMatrixAt(i, temp.matrix);
      const lightness = 0.43 + 0.91 * random();
      rocks.setColorAt(i, color.setRGB(lightness, lightness * 0.986, lightness * 0.97));
    }
    group.add(rocks);
  }
}

export function createTerrain() {
  const group = new THREE.Group();
  group.name = 'Lunar terrain';
  const maps = fines();
  const rings = layout();
  const ground = buildGround(maps, rings);
  group.add(ground);
  rubble(group, ground, maps, rings);
  return group;
}
