import test from 'node:test';
import assert from 'node:assert/strict';
import { canMove, nearest, priority } from '../src/domain.ts';

test('finds the closest report inside the radius only', () => {
  const items = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 500, y: 500 }];
  assert.equal(nearest({ x: 25, y: 0 }, items), items[1]);
  assert.equal(nearest({ x: 200, y: 200 }, items), null);
});
test('a report cannot skip or repeat a step', () => {
  assert.equal(canMove('received', 'assigned'), true);
  assert.equal(canMove('received', 'fixed'), false);
  assert.equal(canMove('fixed', 'assigned'), false);
});
test('votes and waiting raise priority', () => {
  assert.ok(priority('light', 20, 1) > priority('light', 0, 1));
  assert.ok(priority('light', 0, 10) > priority('light', 0, 0));
  assert.ok(priority('water', 0, 0) > priority('waste', 0, 0));
});
