import test from 'node:test'; import assert from 'node:assert/strict'; import * as L from '../src/lib.js';
const p = { platform: 'LeetCode', id: '1', slug: 'two-sum', title: 'Two Sum', difficulty: 'Easy', tags: ['Array'], url: 'https://leetcode.com/problems/two-sum/', lastSolved: '2026-01-01', solutions: { py: { code: 'x', lang: 'python3' } } };
test('paths', () => {
  assert.equal(L.folderFor(p, '{platform}/{difficulty}/{title}'), 'LeetCode/Easy/0001 Two Sum');
  assert.equal(L.folderFor({ ...p, tags: ['Heap / Priority Queue'] }, '{topic}/{title}'), 'Heap - Priority Queue/0001 Two Sum');
  assert.equal(L.folderFor({ ...p, id: '', title: '../../etc' }, '../{title}'), 'Untitled/etc');
  assert.equal(L.folderFor(p, '{platform}'), 'LeetCode/0001 Two Sum'); assert.equal(L.segment('CON'), '_CON');
});
test('extensions', () => {
  for (const [l, e] of Object.entries({ cpp: 'cpp', 'C++': 'cpp', 'GNU G++20 13.2 (64 bit, winlibs)': 'cpp', 'C++ (g++ 5.4)': 'cpp', java: 'java', 'Java 21 64bit': 'java', python3: 'py', 'PyPy 3.10': 'py', 'PYTH 3': 'py', c: 'c', 'C (gcc 5.4)': 'c', 'GNU C11': 'c', csharp: 'cs', 'C# 10': 'cs', javascript: 'js', 'Node.js': 'js', NODEJS: 'js', golang: 'go', Go: 'go', rust: 'rs', mysql: 'sql', typescript: 'ts', pythondata: 'py', kotlin: 'kt', R: 'r', '': 'txt' })) assert.equal(L.extension(l), e, l);
});
test('SM-2', () => {
  let c = L.newCard('2026-02-27'); assert.equal(c.due, '2026-02-28');
  c = L.review(c, 4, '2026-02-28'); assert.equal(c.interval, 6); assert.equal(c.due, '2026-03-06');
  c = L.review(c, 4, c.due); assert.equal(c.interval, 15);
  const f = L.review(c, 1, c.due); assert.equal(f.interval, 1); assert.equal(f.reps, 0); assert.ok(f.ef < c.ef);
});
test('streak', () => { assert.equal(L.streak({ '2026-03-01': 1, '2026-02-28': 2 }, '2026-03-02'), 2); assert.equal(L.streak({}, '2026-03-02'), 0); });
test('index keeps old rows and is stable', () => {
  const a = { ...p, folder: 'A/Two (Sum)' }; const b = { ...p, url: 'https://leetcode.com/problems/b/', title: 'B [x]', folder: 'A/B' };
  const one = L.index([a]); const two = L.index([b], one); assert.match(two, /2 solved/); assert.match(two, /Two%20%28Sum%29/); assert.equal(L.index([b], two), two);
});
