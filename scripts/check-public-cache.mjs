// Run with Node 24: node --experimental-strip-types scripts/check-public-cache.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicFamilyReader, invalidatePublicFamilies } from '../src/lib/family-cache.ts';
import { publicCacheControl } from '../src/lib/public-cache.ts';

test('500 concurrent calls for one surname share one read', async () => {
  let calls = 0;
  const read = publicFamilyReader(async slug => { calls++; return slug; });
  const result = await Promise.all(Array.from({ length: 500 }, () => read('abaevy')));
  assert.equal(calls, 1);
  assert.ok(result.every(row => row === 'abaevy'));
  assert.equal(await read('suanovy'), 'suanovy');
  assert.equal(calls, 2);
});

test('TTL and capacity', async () => {
  let now = 0, calls = 0;
  const read = publicFamilyReader(async () => ++calls, () => now, 2);
  assert.equal(await read('a'), 1);
  now = 59999;
  assert.equal(await read('a'), 1);
  now++;
  assert.equal(await read('a'), 2);
  await read('b');
  await read('c');
  assert.equal(await read('a'), 5);
});

test('failed, missing and incomplete reads can be retried', async () => {
  let calls = 0;
  const read = publicFamilyReader(async (_, skip) => {
    calls++;
    if (calls === 1) throw Error('temporary');
    if (calls === 2) return null;
    if (calls === 3) skip();
    return calls;
  });
  await assert.rejects(read('a'), /temporary/);
  assert.equal(await read('a'), null);
  assert.equal(await read('a'), 3);
  assert.equal(await read('a'), 4);
  assert.equal(await read('a'), 4);
});

test('late result cannot replace a fresh value after invalidation', async () => {
  const first = Promise.withResolvers();
  let calls = 0;
  const read = publicFamilyReader(async () => ++calls === 1 ? first.promise : 'fresh');
  const stale = read('a');
  invalidatePublicFamilies();
  assert.equal(await read('a'), 'fresh');
  first.resolve('old');
  await stale;
  assert.equal(await read('a'), 'fresh');
  assert.equal(calls, 2);
});

test('only anonymous public GET documents get the shared cache policy', () => {
  const policy = (path, req, res) => publicCacheControl(new Request('https://example.org' + path, req), new Response(null, res));
  assert.match(policy('/surname/abaevy'), /s-maxage=600,/);
  for (const path of ['/admin', '/profile', '/api', '/login']) assert.equal(policy(path), null);
  for (const headers of [{ cookie: 'a=b' }, { authorization: 'Bearer test' }])
    assert.equal(policy('/catalog', { headers }), null);
  for (const headers of [{ 'set-cookie': 'a=b' }, { 'cache-control': 'private' }])
    assert.equal(policy('/', {}, { headers }), null);
  assert.equal(policy('/', { method: 'POST' }), null);
  assert.equal(policy('/', {}, { status: 500 }), null);
});
