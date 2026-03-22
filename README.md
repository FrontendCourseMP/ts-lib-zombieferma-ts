# 🌐 Fetcher — HTTP-клиент на TypeScript

Лёгкая библиотека-обёртка над `fetch` с поддержкой повторных запросов, автоматической обработкой ошибок и удобным API.

---

## 📦 Стек

![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-7-646cff?style=flat-square&logo=vite&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-4-6e9f18?style=flat-square&logo=vitest&logoColor=white)

---

## 🚀 Быстрый старт

```bash
npm install
npm run dev      # запустить демо-форму
npm test         # запустить тесты
```

---

## 🔧 API

### `createFetcher(config?)`

Создаёт экземпляр клиента.

```ts
import { createFetcher } from "./src/fetcher";

const api = createFetcher({
  baseUrl: "https://api.example.com", // базовый URL (опционально)
  retries: 2, // повторных попыток при ошибке (по умолчанию 0)
  headers: { Authorization: "Bearer token" }, // заголовки для всех запросов
});
```

### Методы

```ts
// GET
const post = await api.get<Post>("/posts/1");

// POST
const created = await api.post<Post>("/posts", {
  body: { title: "Новый пост", body: "Текст" },
});

// PUT
const replaced = await api.put<Post>("/posts/1", {
  body: { title: "Замена" },
});

// PATCH
const patched = await api.patch<Post>("/posts/1", {
  body: { title: "Обновление" },
});
```

Все методы принимают опциональный объект опций:

| Опция     | Тип                      | Описание                                          |
| --------- | ------------------------ | ------------------------------------------------- |
| `headers` | `Record<string, string>` | Дополнительные заголовки для этого запроса        |
| `retries` | `number`                 | Переопределить количество попыток                 |
| `signal`  | `AbortSignal`            | Отмена запроса                                    |
| `body`    | `unknown`                | Тело запроса (сериализуется в JSON автоматически) |

---

## ❌ Обработка ошибок

Ответы с кодами **4xx** и **5xx** автоматически выбрасываются как `HttpError`.

```ts
import { createFetcher, HttpError } from "./src/fetcher";

try {
  await api.get("/nonexistent");
} catch (err) {
  if (err instanceof HttpError) {
    console.log(err.status); // 404
    console.log(err.statusText); // "Not Found"
    console.log(err.url); // полный URL запроса
  }
}
```

---

## 🔁 Повторные попытки

- **Сетевые ошибки** и **5xx** — повторяются автоматически
- **4xx** — не повторяются (это ошибки клиента)
- `retries` можно задать глобально и переопределить для каждого запроса

```ts
const api = createFetcher({ retries: 3 }); // глобально 3 попытки

// переопределить для конкретного запроса
await api.get("/unstable", { retries: 1 });
```

---

## 🧪 Тесты

```bash
npm test
```

Покрыты сценарии:

- ✅ GET / POST / PUT / PATCH запросы
- ✅ Передача тела и заголовков
- ✅ `HttpError` при 4xx и 5xx
- ✅ Повторные попытки при сетевой ошибке и 5xx
- ✅ Отсутствие повторов при 4xx
- ✅ Исчерпание попыток
- ✅ Переопределение `retries` на уровне запроса

---

## 📁 Структура проекта

```
├── index.html              # демо-форма
└── src/
    ├── fetcher.ts          # библиотека (Stack + логика)
    ├── fetcher.test.ts     # тесты
    └── main.ts             # подключение формы
```
