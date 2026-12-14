import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleTmdbRequest } from '../../api/tmdb.js';

function response() {
  return {
    setHeader: vi.fn(),
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  };
}

describe('shared TMDb proxy handler', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses only the server key and does not return it to callers', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [] }) });
    vi.stubGlobal('fetch', fetch);
    const res = response();
    await handleTmdbRequest(
      {
        method: 'GET',
        query: {
          path: '/search/movie',
          api_key: 'client-fixture',
          access_token: 'client-fixture',
          query: 'heat',
        },
      },
      res,
      { readKey: () => 'server-fixture' }
    );
    const upstream = new URL(fetch.mock.calls[0][0]);
    expect(upstream.origin).toBe('https://api.themoviedb.org');
    expect(upstream.pathname).toBe('/3/search/movie');
    expect(Object.fromEntries(upstream.searchParams)).toEqual({
      query: 'heat',
      api_key: 'server-fixture',
    });
    expect(res.json).toHaveBeenCalledWith({ results: [] });
  });

  it('reports missing server configuration without contacting TMDb', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const res = response();
    await handleTmdbRequest({ method: 'GET', query: { path: '/configuration' } }, res, {
      readKey: () => '',
    });
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'PROXY_NOT_CONFIGURED' })
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});
