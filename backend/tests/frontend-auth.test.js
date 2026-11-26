import { it, expect, vi } from 'vitest';
import vm from 'node:vm';
import fs from 'node:fs';

it('never exchanges a locally stored profile for a demo login token', async () => {
  const storage = new Map([['mobi_user', JSON.stringify({ id: 'ADM-001' })]]);
  const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ data: { status: 'ok' } }) }));
  const context = {
    window: { location: { port: '5000', origin: 'http://localhost:5000' } },
    document: { readyState: 'loading', addEventListener: vi.fn() },
    localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    fetch, console, URLSearchParams, setTimeout, clearTimeout
  };
  vm.runInNewContext(fs.readFileSync(new URL('../../UI/js/api.js', import.meta.url), 'utf8'), context);
  const client = new context.window.ApiClient('http://localhost:5000/api/v1');
  await client.ensureAuthenticated();
  expect(fetch).not.toHaveBeenCalled();
  await client.get('/health');
  expect(fetch).toHaveBeenCalledOnce();
  expect(fetch.mock.calls[0][0]).toBe('http://localhost:5000/api/v1/health');
  expect(fetch.mock.calls[0][1].headers.Authorization).toBeUndefined();
});
