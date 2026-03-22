import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { createFetcher, HttpError } from "./fetcher";

// ─── Вспомогательные функции ──────────────────────────────────────────────────

function mockResponse(body: unknown, status = 200): Response {
  return {
    status,
    statusText: status === 200 ? "OK" : String(status),
    text: () => Promise.resolve(JSON.stringify(body)),
  } as Response;
}

function mockErrorResponse(status: number, statusText: string): Response {
  return {
    status,
    statusText,
    text: () => Promise.resolve(""),
  } as Response;
}

// ─── Тесты ────────────────────────────────────────────────────────────────────

describe("createFetcher", () => {
  let fetchMock: Mock;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  // ── GET ───────────────────────────────────────────────────────────────────

  describe(".get()", () => {
    it("выполняет GET-запрос и возвращает данные", async () => {
      fetchMock.mockResolvedValue(mockResponse({ id: 1, title: "hello" }));

      const api = createFetcher({ baseUrl: "https://api.test" });
      const result = await api.get<{ id: number; title: string }>("/posts/1");

      expect(fetchMock).toHaveBeenCalledWith(
        "https://api.test/posts/1",
        expect.objectContaining({ method: "GET" })
      );
      expect(result).toEqual({ id: 1, title: "hello" });
    });

    it("корректно строит URL без baseUrl", async () => {
      fetchMock.mockResolvedValue(mockResponse({}));

      const api = createFetcher();
      await api.get("https://other.api/data");

      expect(fetchMock).toHaveBeenCalledWith(
        "https://other.api/data",
        expect.anything()
      );
    });
  });

  // ── POST ──────────────────────────────────────────────────────────────────

  describe(".post()", () => {
    it("выполняет POST-запрос с телом в JSON", async () => {
      fetchMock.mockResolvedValue(mockResponse({ id: 101 }, 200));

      const api = createFetcher({ baseUrl: "https://api.test" });
      await api.post("/posts", { body: { title: "new post" } });

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(init.method).toBe("POST");
      expect(init.body).toBe(JSON.stringify({ title: "new post" }));
      expect((init.headers as Record<string, string>)["Content-Type"]).toBe(
        "application/json"
      );
    });
  });

  // ── PUT ───────────────────────────────────────────────────────────────────

  describe(".put()", () => {
    it("выполняет PUT-запрос", async () => {
      fetchMock.mockResolvedValue(mockResponse({ id: 1 }));

      const api = createFetcher({ baseUrl: "https://api.test" });
      await api.put("/posts/1", { body: { title: "replaced" } });

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(init.method).toBe("PUT");
    });
  });

  // ── PATCH ─────────────────────────────────────────────────────────────────

  describe(".patch()", () => {
    it("выполняет PATCH-запрос", async () => {
      fetchMock.mockResolvedValue(mockResponse({ id: 1 }));

      const api = createFetcher({ baseUrl: "https://api.test" });
      await api.patch("/posts/1", { body: { title: "patched" } });

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(init.method).toBe("PATCH");
    });
  });

  // ── Ошибки HTTP ───────────────────────────────────────────────────────────

  describe("HttpError", () => {
    it("выбрасывает HttpError при 404", async () => {
      fetchMock.mockResolvedValue(mockErrorResponse(404, "Not Found"));

      const api = createFetcher({ baseUrl: "https://api.test" });

      await expect(api.get("/missing")).rejects.toBeInstanceOf(HttpError);
    });

    it("HttpError содержит статус и URL", async () => {
      fetchMock.mockResolvedValue(
        mockErrorResponse(500, "Internal Server Error")
      );

      const api = createFetcher({ baseUrl: "https://api.test" });

      try {
        await api.get("/broken");
      } catch (err) {
        expect(err).toBeInstanceOf(HttpError);
        if (err instanceof HttpError) {
          expect(err.status).toBe(500);
          expect(err.url).toBe("https://api.test/broken");
        }
      }
    });

    it("выбрасывает HttpError при 400", async () => {
      fetchMock.mockResolvedValue(mockErrorResponse(400, "Bad Request"));

      const api = createFetcher();

      await expect(api.post("/data", { body: {} })).rejects.toBeInstanceOf(
        HttpError
      );
    });
  });

  // ── Повторные попытки ─────────────────────────────────────────────────────

  describe("retries", () => {
    it("повторяет запрос при сетевой ошибке", async () => {
      fetchMock
        .mockRejectedValueOnce(new TypeError("Network Error"))
        .mockRejectedValueOnce(new TypeError("Network Error"))
        .mockResolvedValue(mockResponse({ ok: true }));

      const api = createFetcher({ baseUrl: "https://api.test", retries: 2 });
      const result = await api.get<{ ok: boolean }>("/path");

      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(result).toEqual({ ok: true });
    });

    it("повторяет запрос при 500", async () => {
      fetchMock
        .mockResolvedValueOnce(mockErrorResponse(500, "Internal Server Error"))
        .mockResolvedValue(mockResponse({ ok: true }));

      const api = createFetcher({ baseUrl: "https://api.test", retries: 1 });
      const result = await api.get<{ ok: boolean }>("/path");

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(result).toEqual({ ok: true });
    });

    it("не повторяет запрос при 4xx", async () => {
      fetchMock.mockResolvedValue(
        mockErrorResponse(422, "Unprocessable Entity")
      );

      const api = createFetcher({ baseUrl: "https://api.test", retries: 3 });

      await expect(api.post("/data", { body: {} })).rejects.toBeInstanceOf(
        HttpError
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("выбрасывает ошибку после исчерпания попыток", async () => {
      fetchMock.mockRejectedValue(new TypeError("Network Error"));

      const api = createFetcher({ baseUrl: "https://api.test", retries: 2 });

      await expect(api.get("/path")).rejects.toThrow("Network Error");
      expect(fetchMock).toHaveBeenCalledTimes(3); // 1 + 2 retry
    });

    it("переопределяет retries на уровне запроса", async () => {
      fetchMock.mockRejectedValue(new TypeError("Network Error"));

      const api = createFetcher({ baseUrl: "https://api.test", retries: 5 });

      await expect(api.get("/path", { retries: 1 })).rejects.toThrow();
      expect(fetchMock).toHaveBeenCalledTimes(2); // 1 + 1 retry
    });
  });

  // ── Заголовки ─────────────────────────────────────────────────────────────

  describe("headers", () => {
    it("отправляет базовые заголовки из конфигурации", async () => {
      fetchMock.mockResolvedValue(mockResponse({}));

      const api = createFetcher({
        baseUrl: "https://api.test",
        headers: { Authorization: "Bearer token123" },
      });

      await api.get("/secure");

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>)["Authorization"]).toBe(
        "Bearer token123"
      );
    });

    it("заголовки запроса перекрывают базовые", async () => {
      fetchMock.mockResolvedValue(mockResponse({}));

      const api = createFetcher({
        baseUrl: "https://api.test",
        headers: { "X-Custom": "base" },
      });

      await api.get("/path", { headers: { "X-Custom": "override" } });

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>)["X-Custom"]).toBe(
        "override"
      );
    });
  });
});
