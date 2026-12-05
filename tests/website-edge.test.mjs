import assert from 'node:assert/strict';
import test from 'node:test';

import worker from '../website/src/index.mjs';

const assetResponse = new Response('asset', { status: 200 });
const env = {
  ASSETS: {
    fetch(request) {
      assert.equal(new URL(request.url).pathname, '/privacy/');
      return assetResponse;
    },
  },
};

test('public HTTP and www requests redirect permanently to canonical HTTPS', async () => {
  for (const source of [
    'http://be-spotted.org/privacy/?probe=1',
    'https://www.be-spotted.org/privacy/?probe=1',
  ]) {
    const response = await worker.fetch(new Request(source), env);
    assert.equal(response.status, 308);
    assert.equal(
      response.headers.get('location'),
      'https://be-spotted.org/privacy/?probe=1',
    );
  }
});

test('canonical HTTPS and local preview requests pass through to static assets', async () => {
  assert.equal(
    await worker.fetch(new Request('https://be-spotted.org/privacy/'), env),
    assetResponse,
  );
  assert.equal(
    await worker.fetch(new Request('http://localhost:8787/privacy/'), env),
    assetResponse,
  );
});
