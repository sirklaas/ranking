import test from 'node:test';
import assert from 'node:assert/strict';

test('Halloween show supplies its Top 3 and Top 10 slide content', async () => {
  const slides = await import('../Halloween/Code/slides.ts').catch(() => null);
  assert.ok(slides, 'Halloween slide content must be available separately from the engine');
  assert.equal(slides.TOP3_SLIDES['10/05'].image, 'dracula.webp');
  assert.equal(slides.TOP10_SLIDES['17/14'].image, 'temptation.webp');
  assert.equal(Object.keys(slides.TOP3_SLIDES).length, 9);
  assert.equal(Object.keys(slides.TOP10_SLIDES).length, 11);
});
