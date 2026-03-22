/**
 * @module fetcher
 * Лёгкая обёртка над `fetch` с поддержкой повторных запросов,
 * автоматическим выбросом ошибок для 4xx/5xx и удобными методами
 * `.get()`, `.post()`, `.put()`, `.patch()`.
 *
 * @example
 * ```ts
 * import { createFetcher } from './fetcher';
 *
 * const api = createFetcher({
 *   baseUrl: 'https://jsonplaceholder.typicode.com',
 *   retries: 2,
 * });
 *
 * const post = await api.get<Post>('/posts/1');
 * const created = await api.post<Post>('/posts', { body: { title: 'hello' } });
 * ```
 */

// ─── Ошибка HTTP-ответа ───────────────────────────────────────────────────────

/**
 * Выбрасывается при получении ответа с кодом 4xx или 5xx.
 */
export class HttpError extends Error {
  /** HTTP-статус ответа (например, 404 или 500). */
  readonly status: number;
  /** Текстовое описание статуса (например, "Not Found"). */
  readonly statusText: string;
  /** Полный URL запроса. */
  readonly url: string;

  constructor(status: number, statusText: string, url: string) {
    super(`HTTP ${status} ${statusText} — ${url}`);
    this.name = "HttpError";
    this.status = status;
    this.statusText = statusText;
    this.url = url;
  }
}

// ─── Типы опций ───────────────────────────────────────────────────────────────

/**
 * Опции при создании экземпляра fetcher-а.
 */
export interface FetcherConfig {
  /**
   * Базовый URL, который будет автоматически подставляться перед каждым путём.
   * @example 'https://api.example.com/v1'
   */
  baseUrl?: string;

  /**
   * Количество повторных попыток при сетевой ошибке или ответе 5xx.
   * Ошибки 4xx повторно не отправляются.
   * @default 0
   */
  retries?: number;

  /**
   * Заголовки, добавляемые к каждому запросу.
   */
  headers?: Record<string, string>;
}

/**
 * Опции для запросов без тела (GET).
 */
export interface RequestOptions {
  /** Дополнительные заголовки для конкретного запроса. */
  headers?: Record<string, string>;
  /** Переопределить количество повторных попыток для этого запроса. */
  retries?: number;
  /** AbortSignal для отмены запроса. */
  signal?: AbortSignal;
}

/**
 * Опции для запросов с телом (POST, PUT, PATCH).
 */
export interface RequestWithBodyOptions extends RequestOptions {
  /**
   * Тело запроса. Объекты сериализуются в JSON автоматически.
   */
  body?: unknown;
}

// ─── Интерфейс fetcher-а ──────────────────────────────────────────────────────

/**
 * Экземпляр, возвращаемый `createFetcher`.
 * Все методы возвращают распарсенный JSON-ответ типа `T`.
 */
export interface Fetcher {
  /**
   * GET-запрос.
   * @param path - Путь относительно `baseUrl` (или полный URL).
   * @param options - Дополнительные опции.
   */
  get<T>(path: string, options?: RequestOptions): Promise<T>;

  /**
   * POST-запрос.
   * @param path - Путь относительно `baseUrl` (или полный URL).
   * @param options - Опции, включая тело запроса.
   */
  post<T>(path: string, options?: RequestWithBodyOptions): Promise<T>;

  /**
   * PUT-запрос.
   * @param path - Путь относительно `baseUrl` (или полный URL).
   * @param options - Опции, включая тело запроса.
   */
  put<T>(path: string, options?: RequestWithBodyOptions): Promise<T>;

  /**
   * PATCH-запрос.
   * @param path - Путь относительно `baseUrl` (или полный URL).
   * @param options - Опции, включая тело запроса.
   */
  patch<T>(path: string, options?: RequestWithBodyOptions): Promise<T>;
}

// ─── Внутренняя логика ────────────────────────────────────────────────────────

function buildUrl(baseUrl: string | undefined, path: string): string {
  if (!baseUrl) {
    return path;
  }
  return `${baseUrl.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
}

function mergeHeaders(
  base: Record<string, string> | undefined,
  extra: Record<string, string> | undefined
): Record<string, string> {
  return { ...base, ...extra };
}

async function attempt(url: string, init: RequestInit): Promise<Response> {
  const response = await fetch(url, init);

  if (response.status >= 400) {
    throw new HttpError(response.status, response.statusText, url);
  }

  return response;
}

async function executeWithRetry(
  url: string,
  init: RequestInit,
  retriesLeft: number
): Promise<Response> {
  try {
    return await attempt(url, init);
  } catch (err) {
    const isRetryable = !(err instanceof HttpError) || err.status >= 500;

    if (retriesLeft > 0 && isRetryable) {
      return executeWithRetry(url, init, retriesLeft - 1);
    }

    throw err;
  }
}

async function request<T>(
  method: string,
  url: string,
  headers: Record<string, string>,
  retries: number,
  options: RequestWithBodyOptions = {}
): Promise<T> {
  const hasBody = options.body !== undefined;

  const mergedHeaders = mergeHeaders(headers, {
    ...(hasBody ? { "Content-Type": "application/json" } : {}),
    ...options.headers,
  });

  const init: RequestInit = {
    method,
    headers: mergedHeaders,
    signal: options.signal,
    ...(hasBody ? { body: JSON.stringify(options.body) } : {}),
  };

  const retryCount = options.retries ?? retries;
  const response = await executeWithRetry(url, init, retryCount);

  const text = await response.text();
  return text ? (JSON.parse(text) as T) : (undefined as T);
}

// ─── Публичный API ────────────────────────────────────────────────────────────

/**
 * Создаёт экземпляр fetcher-а с заданной конфигурацией.
 *
 * @example
 * ```ts
 * const api = createFetcher({
 *   baseUrl: 'https://jsonplaceholder.typicode.com',
 *   retries: 3,
 *   headers: { Authorization: 'Bearer token' },
 * });
 *
 * // GET
 * const user = await api.get<User>('/users/1');
 *
 * // POST
 * const created = await api.post<User>('/users', {
 *   body: { name: 'Ivan', email: 'ivan@example.com' },
 * });
 *
 * // PUT
 * const replaced = await api.put<User>('/users/1', {
 *   body: { name: 'Ivan Updated' },
 * });
 *
 * // PATCH
 * const patched = await api.patch<User>('/users/1', {
 *   body: { name: 'Ivan Patched' },
 * });
 *
 * // Перехват ошибок
 * try {
 *   await api.get('/nonexistent');
 * } catch (err) {
 *   if (err instanceof HttpError) {
 *     // err.status — код ответа
 *   }
 * }
 * ```
 */
export function createFetcher(config: FetcherConfig = {}): Fetcher {
  const { baseUrl, retries = 0, headers = {} } = config;

  return {
    get: <T>(path: string, options?: RequestOptions) =>
      request<T>("GET", buildUrl(baseUrl, path), headers, retries, options),

    post: <T>(path: string, options?: RequestWithBodyOptions) =>
      request<T>("POST", buildUrl(baseUrl, path), headers, retries, options),

    put: <T>(path: string, options?: RequestWithBodyOptions) =>
      request<T>("PUT", buildUrl(baseUrl, path), headers, retries, options),

    patch: <T>(path: string, options?: RequestWithBodyOptions) =>
      request<T>("PATCH", buildUrl(baseUrl, path), headers, retries, options),
  };
}
