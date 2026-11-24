import { test } from 'node:test';
import assert from 'node:assert/strict';
import config from '../leaderboard.config.js';

test('a real run is kept with its bins and level; scores the bins could not earn, or Demo past level 1, are refused', () => {
  assert.deepEqual(config.check('endless', { score: 1260, details: { bins: 61, level: 7 } }), { score: 1260, details: { bins: 61, level: 7 } });
  assert.deepEqual(config.check('demo', { score: 300, details: { bins: 10, level: 1 } }), { score: 300, details: { bins: 10, level: 1 } });
  assert.ok(config.check('demo', { score: 301, details: { bins: 10, level: 1 } }).error);
  assert.ok(config.check('demo', { score: 300, details: { bins: 10, level: 2 } }).error);
  assert.ok(config.check('endless', { score: 0, details: { bins: 0, level: 1 } }).error);
  assert.ok(config.check('endless', { score: 12.5, details: { bins: 1, level: 1 } }).error);
});
