import axios from 'axios';

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const TOKEN_KEY = 'omnisolve_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

const api = axios.create({ baseURL: API_URL });

api.interceptors.request.use((cfg) => {
  const t = getToken();
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

// An expired/invalid token anywhere logs the user out cleanly.
api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401 && getToken()) {
      setToken(null);
      window.dispatchEvent(new Event('omnisolve:unauthorized'));
    }
    return Promise.reject(err);
  }
);

export const errorMessage = (err, fallback = 'Something went wrong.') =>
  err?.response?.data?.error || err?.response?.data?.message || (err?.request && !err?.response ? 'Cannot reach the server.' : err?.message) || fallback;

/**
 * POSTs to /api/solve/stream and reads the Server-Sent Events response.
 * Callbacks: onMeta({chatId, domain, sources}), onToken(text), onDone({chatId, confidence, cached}).
 */
export async function streamSolve({ formData, signal, onMeta, onToken, onDone }) {
  const res = await fetch(`${API_URL}/api/solve/stream`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${getToken()}` },
    body: formData,
    signal,
  });

  if (!res.ok) {
    if (res.status === 401) {
      setToken(null);
      window.dispatchEvent(new Event('omnisolve:unauthorized'));
    }
    let msg = `Request failed (${res.status})`;
    try { msg = (await res.json()).error || msg; } catch { /* not json */ }
    throw new Error(msg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const handle = (block) => {
    const event = /^event: (.+)$/m.exec(block)?.[1];
    const dataLine = /^data: (.+)$/m.exec(block)?.[1];
    if (!event || !dataLine) return;
    const data = JSON.parse(dataLine);
    if (event === 'meta') onMeta?.(data);
    else if (event === 'token') onToken?.(data.text);
    else if (event === 'done') onDone?.(data);
    else if (event === 'error') throw new Error(data.message);
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buffer.indexOf('\n\n')) !== -1) {
      handle(buffer.slice(0, idx));
      buffer = buffer.slice(idx + 2);
    }
  }
}

export default api;
