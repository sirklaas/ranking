import test from 'node:test';
import assert from 'node:assert/strict';
import { detectVariantFromHostname, getShowVariant, SHOW_VARIANTS } from '../src/show/variants.ts';

test('detectVariantFromHostname identifies kerst and christmas domains', () => {
  assert.equal(detectVariantFromHostname('kerst.pinkmilk.eu'), 'christmas');
  assert.equal(detectVariantFromHostname('christmas.pinkmilk.eu'), 'christmas');
  assert.equal(detectVariantFromHostname('halloween.pinkmilk.eu'), 'halloween');
  assert.equal(detectVariantFromHostname('ranking.pinkmilk.eu'), null);
});

test('getShowVariant defaults to hostname if no variantId is provided', () => {
  assert.equal(getShowVariant(null, 'kerst.pinkmilk.eu').id, 'christmas');
  assert.equal(getShowVariant(null, 'halloween.pinkmilk.eu').id, 'halloween');
  assert.equal(getShowVariant('halloween', 'kerst.pinkmilk.eu').id, 'halloween');
});
