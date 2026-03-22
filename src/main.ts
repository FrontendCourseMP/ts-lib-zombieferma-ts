import { createFetcher, HttpError } from './fetcher';

// ─── Fetcher ──────────────────────────────────────────────────────────────────

const api = createFetcher({
  baseUrl: 'https://jsonplaceholder.typicode.com',
  retries: 2,
});

// ─── DOM-элементы ─────────────────────────────────────────────────────────────

const form = document.querySelector<HTMLFormElement>('#fetcher-form')!;
const urlInput = document.querySelector<HTMLInputElement>('#url')!;
const methodSelect = document.querySelector<HTMLSelectElement>('#method')!;
const bodyTextarea = document.querySelector<HTMLTextAreaElement>('#body')!;
const bodyGroup = document.querySelector<HTMLDivElement>('#body-group')!;
const output = document.querySelector<HTMLPreElement>('#output')!;
const statusBadge = document.querySelector<HTMLSpanElement>('#status')!;
const loader = document.querySelector<HTMLSpanElement>('#loader')!;

// ─── Утилиты отображения ──────────────────────────────────────────────────────

function showResult(data: unknown, isError: boolean): void {
  output.textContent = JSON.stringify(data, null, 2);
  output.dataset['state'] = isError ? 'error' : 'success';
  statusBadge.textContent = isError ? 'ошибка' : 'успешно';
  statusBadge.dataset['state'] = isError ? 'error' : 'success';
}

function setLoading(loading: boolean): void {
  loader.hidden = !loading;
  output.dataset['state'] = loading ? 'loading' : '';
}

// ─── Переключение видимости поля body ─────────────────────────────────────────

methodSelect.addEventListener('change', () => {
  const hasBody = ['POST', 'PUT', 'PATCH'].includes(methodSelect.value);
  bodyGroup.hidden = !hasBody;
});

// ─── Отправка формы ───────────────────────────────────────────────────────────

form.addEventListener('submit', (e) => {
  e.preventDefault();

  const path = urlInput.value.trim();
  const method = methodSelect.value;

  if (!path) {
    urlInput.setCustomValidity('Введите путь');
    urlInput.reportValidity();
    return;
  }

  urlInput.setCustomValidity('');

  let parsedBody: unknown;

  if (['POST', 'PUT', 'PATCH'].includes(method)) {
    const raw = bodyTextarea.value.trim();
    if (raw) {
      try {
        parsedBody = JSON.parse(raw) as unknown;
      } catch {
        bodyTextarea.setCustomValidity('Тело должно быть валидным JSON');
        bodyTextarea.reportValidity();
        return;
      }
    }
    bodyTextarea.setCustomValidity('');
  }

  setLoading(true);

  const run = (): Promise<unknown> => {
    if (method === 'GET') {
      return api.get(path);
    }
    if (method === 'POST') {
      return api.post(path, { body: parsedBody });
    }
    if (method === 'PUT') {
      return api.put(path, { body: parsedBody });
    }
    return api.patch(path, { body: parsedBody });
  };

  run()
    .then((data) => {
      showResult(data, false);
    })
    .catch((err: unknown) => {
      if (err instanceof HttpError) {
        showResult({ status: err.status, statusText: err.statusText, url: err.url }, true);
      } else if (err instanceof Error) {
        showResult({ message: err.message }, true);
      }
    })
    .finally(() => {
      setLoading(false);
    });
});
