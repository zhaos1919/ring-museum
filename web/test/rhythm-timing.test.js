import test from 'node:test';
import assert from 'node:assert/strict';
import { gradeRhythmInterval } from '../src/story/interactimuse.js';

test('grades an on-time beat as perfect', () => {
  assert.equal(gradeRhythmInterval(600), 'perfect');
  assert.equal(gradeRhythmInterval(430), 'perfect');
  assert.equal(gradeRhythmInterval(770), 'perfect');
});

test('allows camera and browser latency without losing the attempt', () => {
  assert.equal(gradeRhythmInterval(250), 'good');
  assert.equal(gradeRhythmInterval(1000), 'good');
});

test('rejects intervals that no longer resemble the demonstrated rhythm', () => {
  assert.equal(gradeRhythmInterval(100), 'miss');
  assert.equal(gradeRhythmInterval(1200), 'miss');
});
