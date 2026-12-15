# Lunar terrain

`createTerrain()` in [web/terrain.js](../web/terrain.js) returns a Three.js group in metres. Add it once to the same scene as the vehicle and pad. It generates all mesh, albedo and tangent-space normal data locally. No image files, network requests or terrain datasets are required. This is a fictional landing site.

## Surface and contact

The pad centre is at the origin, with Y pointing up. A level foundation extends to a radius of 28 m at Y = -0.5 m. The 25 m radius landing platform covers it. The surrounding basin includes overlapping impact bowls, raised rims, ejecta and ridges. The side corridors keep high spots below the flight plane but retain depressions. The C simulation alone determines touchdown and mission outcome.

The mesh uses 272 angular samples per ring near the pad and 544 beyond 470 m. Extra triangles close the transition between densities. The last row lies roughly 3.9 km from the pad. The angular mesh never moves with the camera. Five instanced meshes place 1,188 basalt blocks and fragments on sampled terrain triangles. The landscape totals 187,232 triangles in six draws per camera pass. Shadow rendering may add draws.

## Lighting

Both materials use a repeating 512 by 512 texture pair generated from seeded height noise, impact pits and fragments. The normal texture responds to changing light. The ground receives vehicle and rock shadows. A separate horizon calculation shades distant relief outside the close shadow map. Its fixed sun direction is proportional to (-0.85, 0.5, 0.33). If the key light moves, update the ray direction and elevation in `shadowRelief` as well. The scene supplies the light, sky and camera.

## Quick geometry check

After installing the project dependencies, run this from the project root.

```sh
node --input-type=module <<'JS'
import {createTerrain} from './web/terrain.js';
import assert from 'node:assert/strict';
const terrain = createTerrain();
const ground = terrain.children[0].geometry;
assert.equal(terrain.children.length, 6);
assert(ground.attributes.position.array.every(Number.isFinite));
assert(ground.attributes.normal.array.every((v, i) => i % 3 !== 1 || v > 0));
const faces = terrain.children.reduce((n, mesh) =>
  n + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count)
    / 3 * (mesh.count ?? 1), 0);
assert.equal(faces, 187232);
console.log(faces, 'triangles');
JS
```
