import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const configUrl = new URL('../public/houmuwu_hotspots.json', import.meta.url);

test('Houmuwu Ding exposes six calibrated hotspot groups', async () => {
  const config = JSON.parse(await readFile(configUrl, 'utf8'));
  assert.equal(config.artifactId, 'houmuwu-ding');
  assert.equal(config.hotspots.length, 6);
  assert.deepEqual(
    config.hotspots.map(({ id }) => id),
    ['ears', 'double_tiger', 'taotie', 'yunlei', 'flanges', 'legs'],
  );
});

test('every Houmuwu hotspot target is bounded and has a unit-facing normal', async () => {
  const config = JSON.parse(await readFile(configUrl, 'utf8'));
  const { min, max } = config.modelBounds;
  for (const hotspot of config.hotspots) {
    assert.equal(hotspot.targets.length, 4, hotspot.id);
    assert.ok(hotspot.radius > 0, hotspot.id);
    assert.ok(hotspot.maxViewAngleDegrees > 0 && hotspot.maxViewAngleDegrees < 90, hotspot.id);
    for (const { position, normal } of hotspot.targets) {
      position.forEach((value, axis) => {
        assert.ok(value >= min[axis] - hotspot.radius && value <= max[axis] + hotspot.radius);
      });
      const length = Math.hypot(...normal);
      assert.ok(Math.abs(length - 1) < 0.002, `${hotspot.id} normal length ${length}`);
    }
  }
});

test('all six Houmuwu detail GLBs contain renderable geometry', async () => {
  const names = ['ears', 'double-tiger', 'taotie', 'yunlei', 'flanges', 'legs'];
  for (const name of names) {
    const url = new URL(`../public/models/houmuwu/parts/${name}.glb`, import.meta.url);
    const bytes = await readFile(url);
    assert.equal(bytes.toString('ascii', 0, 4), 'glTF', name);
    const jsonLength = bytes.readUInt32LE(12);
    const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength));
    const primitive = gltf.meshes?.[0]?.primitives?.[0];
    assert.ok(primitive, `${name} has no mesh primitive`);
    assert.ok(gltf.accessors[primitive.indices].count > 0, `${name} has no indices`);
    assert.ok(gltf.images?.length >= 3, `${name} is missing PBR textures`);
  }
});

test('Houmuwu inscription chapter has four local teaching slides', async () => {
  const manifestUrl = new URL('../public/assets/houmuwu/inscription/manifest.json', import.meta.url);
  const manifest = JSON.parse(await readFile(manifestUrl, 'utf8'));
  assert.equal(manifest.slides.length, 4);
  assert.match(manifest.notice, /不是拓片/);
  for (const slide of manifest.slides) {
    const assetUrl = new URL(`../public${slide.src}`, import.meta.url);
    const svg = await readFile(assetUrl, 'utf8');
    assert.match(svg, /^<svg|<svg\s/);
  }
});
