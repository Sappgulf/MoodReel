import axios from 'axios';
import {
  isAbortError,
  getUserFacingMessage,
  isExpectedTmdbErrorForLogging,
  shouldSkipLog,
} from './apiErrorUtils';
const PROXY_URL = '/api/tmdb';
const MAX_RETRIES = 3;
const BASE_RETRY_DELAY_MS = 1000;
const DEFAULT_REQUEST_TIMEOUT_MS = 15000;
const PROXY_NOT_CONFIGURED = 'PROXY_NOT_CONFIGURED';
export const API_KEY_CHANGED_EVENT = 'moodreel:api-key-updated';
// Only the proxy can report whether its secret is configured. Neither its
// value nor visitor-supplied credentials belong in the web client.
let proxyConfigured = true;

export function getApiKeyStatus() {
  return {
    configured: proxyConfigured,
    source: proxyConfigured ? 'proxy' : 'missing',
    value: null,
    hasKey: proxyConfigured,
    proxyUnconfigured: !proxyConfigured,
  };
}

function setProxyConfigured(configured) {
  if (proxyConfigured === configured) return;
  proxyConfigured = configured;
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(API_KEY_CHANGED_EVENT));
}

export async function testTmdbConnection() {
  await tmdbGet('/configuration', {
    retries: 0,
    cache: false,
  });
  return true;
}

export class TmdbApiError extends Error {
  constructor({
    code,
    message,
    path,
    status = null,
    retryAfter = null,
    cause = null,
    retryable = false,
  }) {
    super(message);
    this.name = 'TmdbApiError';
    this.code = code;
    this.path = path;
    this.status = status;
    this.retryAfter = retryAfter;
    this.isRetryable = retryable;
    if (cause) {
      this.cause = cause;
    }
  }
}

const memoryCache = new Map();
const DEFAULT_TTL_MS = 5 * 60 * 1000;

function normalizeParams(params) {
  const entries = Object.entries(params || {}).filter(
    ([, value]) => value !== undefined && value !== null
  );
  entries.sort(([a], [b]) => a.localeCompare(b));
  return Object.fromEntries(entries);
}

function getCacheKey(path, params) {
  return `${path}?${JSON.stringify(normalizeParams(params))}`;
}

function getCached(key, ttlMs) {
  const cached = memoryCache.get(key);
  if (!cached) return null;
  if (Date.now() - cached.timestamp > ttlMs) {
    memoryCache.delete(key);
    return null;
  }
  return cached.data;
}

function setCached(key, data) {
  memoryCache.delete(key);
  memoryCache.set(key, { data, timestamp: Date.now() });
  if (memoryCache.size > 100) {
    const oldestKey = memoryCache.keys().next().value;
    memoryCache.delete(oldestKey);
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function isRetryableError(err) {
  if (err?.code === 'TMDB_REQUEST_CANCELLED') return false;
  if (err?.isRetryable !== undefined) return err.isRetryable;
  const status = err?.status || err?.response?.status;
  return !status || status >= 500 || status === 429;
}

function normalizeApiError(err, path) {
  if (err instanceof TmdbApiError) return err;
  if (isAbortError(err)) {
    return new TmdbApiError({
      code: 'TMDB_REQUEST_CANCELLED',
      message: 'Request was canceled.',
      path,
      retryable: false,
    });
  }

  const status = err?.response?.status;
  const body = err?.response?.data || {};
  if (!status) {
    return new TmdbApiError({
      code: 'TMDB_NETWORK_ERROR',
      message: 'TMDB API unavailable.',
      path,
      status,
      retryable: true,
      cause: err,
    });
  }

  const retryAfterHeader = err?.response?.headers?.['retry-after'];
  const retryAfter = retryAfterHeader ? Number(retryAfterHeader) : null;

  const error = new TmdbApiError({
    code: `TMDB_HTTP_${status}`,
    message: body?.status_message || getUserFacingMessage({ code: `TMDB_HTTP_${status}`, status }),
    path,
    status,
    retryAfter,
    // A proxy with no key configured will not fix itself by being asked again.
    retryable:
      body?.code !== PROXY_NOT_CONFIGURED && (status >= 500 || status === 429 || status === 408),
    cause: err,
  });
  // Carry the proxy's own marker so callers can tell a deployment setup
  // problem apart from an upstream outage.
  error.proxyCode = body?.code;
  return error;
}

export function ensureString(value, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

export function ensureNumber(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

export function ensureArray(value) {
  return Array.isArray(value) ? value : [];
}

function buildProxyUrl(path, params) {
  const url = new URL(PROXY_URL, window.location.origin);
  url.searchParams.set('path', path);
  Object.entries(params).forEach(([key, value]) => {
    if (
      !['path', 'api_key', 'access_token'].includes(key.toLowerCase()) &&
      value !== undefined &&
      value !== null
    ) {
      url.searchParams.set(key, String(value));
    }
  });
  return url.toString();
}

export async function tmdbGet(
  path,
  { params = {}, signal, cache = false, ttlMs = DEFAULT_TTL_MS, retries = MAX_RETRIES } = {}
) {
  const finalParams = params;
  const cacheKey = cache ? getCacheKey(path, finalParams) : null;

  if (cache && cacheKey) {
    const cached = getCached(cacheKey, ttlMs);
    if (cached) return cached;
  }

  const makeRequest = () =>
    axios.get(buildProxyUrl(path, finalParams), {
      signal,
      timeout: DEFAULT_REQUEST_TIMEOUT_MS,
    });

  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await makeRequest();
      setProxyConfigured(true);

      if (cache && cacheKey) {
        setCached(cacheKey, response.data);
      }

      return response.data;
    } catch (err) {
      if (isAbortError(err)) {
        throw err;
      }

      const normalized = normalizeApiError(err, path);
      lastError = normalized;

      if (normalized.proxyCode === PROXY_NOT_CONFIGURED) setProxyConfigured(false);

      if (import.meta.env.DEV && !shouldSkipLog(normalized)) {
        console.error(
          `TMDB API Error [${path}] (attempt ${attempt + 1}/${retries + 1}): ${normalized.message}`,
          {
            code: normalized.code,
            status: normalized.status,
            retryAfter: normalized.retryAfter,
          }
        );
      }

      if (attempt < retries && isRetryableError(normalized)) {
        const serverDelay = normalized.retryAfter ? normalized.retryAfter * 1000 : 0;
        const delay = Math.max(serverDelay, BASE_RETRY_DELAY_MS * Math.pow(2, attempt));
        if (import.meta.env.DEV) {
          console.debug(`Retrying in ${delay}ms...`);
        }
        await sleep(delay);
        continue;
      }
      throw normalized;
    }
  }
  throw lastError;
}

const apiClient = {
  tmdbGet,
  ensureArray,
  ensureNumber,
  ensureString,
  isAbortError,
  isExpectedTmdbErrorForLogging,
  shouldSkipLog,
  getApiKeyStatus,
  testTmdbConnection,
};

export default apiClient;
