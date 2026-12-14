import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { getApiKeyStatus, testTmdbConnection, tmdbGet } from './apiClient';

vi.mock('axios', () => ({
  default: { get: vi.fn(), isCancel: vi.fn(() => false) },
}));

describe('TMDb browser transport', () => {
  beforeEach(() => {
    axios.get.mockReset();
    window.localStorage.getItem.mockClear();
    window.localStorage.getItem.mockReturnValue('browser-fixture-not-a-secret');
    vi.stubEnv('VITE_TMDB_API_KEY', 'vite-fixture-not-a-secret');
    vi.stubEnv('REACT_APP_TMDB_API_KEY', 'legacy-fixture-not-a-secret');
    vi.stubGlobal('__MOODREEL_TMDB_API_KEY__', 'bootstrap-fixture-not-a-secret');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([true, false])(
    'uses the same-origin proxy in dev=%s without accepting a browser key',
    async dev => {
      vi.stubEnv('DEV', dev);
      axios.get.mockResolvedValueOnce({ data: { results: [] } });
      expect(getApiKeyStatus()).toMatchObject({ configured: true, source: 'proxy', value: null });
      await tmdbGet('/search/movie', {
        params: { query: 'heat', path: '/wrong', api_key: 'request-fixture-not-a-secret' },
        retries: 0,
      });
      const [target, options] = axios.get.mock.calls[0];
      const url = new URL(target, window.location.origin);
      expect(url.origin).toEqual(window.location.origin);
      expect(url.pathname).toBe('/api/tmdb');
      expect(Object.fromEntries(url.searchParams)).toEqual({
        path: '/search/movie',
        query: 'heat',
      });
      expect(options).not.toHaveProperty('params');
      expect(window.localStorage.getItem).not.toHaveBeenCalled();
    }
  );

  it('tests the connection using the proxy configuration endpoint', async () => {
    axios.get.mockResolvedValueOnce({ data: { images: {} } });
    await expect(testTmdbConnection()).resolves.toBe(true);
    expect(axios.get.mock.calls[0][0]).toMatch(/\/api\/tmdb\?path=%2Fconfiguration$/);
  });
});
