import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { readConfig } from '../src/config.mjs';
import { createAuthenticationMiddleware, ownerIdFor } from '../src/auth.mjs';

// Fictional configuration only. These tests never contact an Auth0 tenant.
const fixture = () => ({
  AUTH0_DOMAIN: 'tenant.example.test',
  AUTH0_CLIENT_ID: 'offline-test-client',
  AUTH0_CLIENT_SECRET: 'offline-test-client-secret',
  AUTH0_SESSION_SECRET: 'offline-test-secret-'.repeat(8),
  APP_BASE_URL: 'http://localhost:3000',
});

test('missing Auth0 configuration fails closed without printing values', () => {
  assert.throws(() => readConfig({}, '/tmp/project3'), /Auth0 setup is incomplete/);
});

test('local defaults use separate P3 data and bind only to loopback', () => {
  const config = readConfig(fixture(), '/tmp/project3');
  assert.equal(config.databaseName, 'beyond_the_buy');
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.localFile, '/tmp/project3/data/project3-purchases.json');
  assert.equal(config.trustProxy, false);
});

test('deployment requires HTTPS and MongoDB rather than a disposable local file', () => {
  assert.throws(() => readConfig({ ...fixture(), NODE_ENV: 'production' }, '/tmp'), /HTTPS/);
  assert.throws(() => readConfig({ ...fixture(), NODE_ENV: 'production', APP_BASE_URL: 'https://journal.example.test' }, '/tmp'), /Production requires MONGODB_URI/);
  const config = readConfig({ ...fixture(), RENDER: 'true', APP_BASE_URL: 'https://journal.example.test', MONGODB_URI: 'mongodb://localhost/offline-test' }, '/tmp');
  assert.equal(config.trustProxy, true);
  assert.equal(config.host, '0.0.0.0');
});

test('configuration rejects malformed origins, domains and database URLs', () => {
  for (const APP_BASE_URL of ['https://example.test/path', 'http://outside.example.test', 'https://user:pass@example.test', 'https://example.test?x=1']) {
    assert.throws(() => readConfig({ ...fixture(), APP_BASE_URL }, '/tmp'), { name: 'ConfigurationError' });
  }
  assert.throws(() => readConfig({ ...fixture(), AUTH0_DOMAIN: 'example.test/path' }, '/tmp'), /AUTH0_DOMAIN/);
  assert.throws(() => readConfig({ ...fixture(), MONGODB_URI: 'https://private-db.example.test' }, '/tmp'), /MONGODB_URI/);
});

test('owner identity is stable for issuer and subject, and separates tenants', () => {
  const a = ownerIdFor('https://a.example.test/', 'auth0|user-a');
  assert.match(a, /^[a-f0-9]{64}$/);
  assert.equal(a, ownerIdFor('https://a.example.test/', 'auth0|user-a'));
  assert.notEqual(a, ownerIdFor('https://b.example.test/', 'auth0|user-a'));
  assert.notEqual(a, ownerIdFor('https://a.example.test/', 'auth0|user-b'));
});

test('real Auth0 adapter does not authenticate spoofed headers or old demo cookies', async () => {
  const app = express();
  app.use(createAuthenticationMiddleware(readConfig(fixture(), '/tmp')));
  app.get('/probe', (req, res) => res.status(req.account ? 200 : 401).json({ authenticated: Boolean(req.account) }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const originalFetch = globalThis.fetch;
  let outboundCalls = 0;
  globalThis.fetch = async () => { outboundCalls += 1; throw new Error('External network forbidden in this offline test'); };
  try {
    const get = headers => new Promise((resolve, reject) => {
      const req = http.get({ host: '127.0.0.1', port: server.address().port, path: '/probe', headers }, res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString()) }));
      });
      req.on('error', reject);
    });
    for (const headers of [{}, { 'X-Test-User': 'user-a', 'X-User-ID': 'user-a', 'X-Expected-User-ID': 'user-a' }, { cookie: 'aby_session=forged; appSession=forged; __session=forged' }]) {
      const result = await get(headers);
      assert.equal(result.status, 401);
      assert.equal(result.body.authenticated, false);
    }
    assert.equal(outboundCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise(resolve => server.close(resolve));
  }
});
