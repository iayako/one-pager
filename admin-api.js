export async function api(path, options = {}) {
  const resp = await fetch(path, {
    cache: "no-store",
    credentials: "same-origin",
    ...options,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...(options.headers || {}),
    },
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || data.ok !== true) {
    const error = new Error(data && typeof data.error === "string" ? data.error : "Ошибка API");
    error.status = resp.status;
    throw error;
  }
  return data;
}
