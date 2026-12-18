export function readSnapshot<T>(key: string): T | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (saved && Date.now() - saved.at < 15 * 60_000) return saved.data;
  } catch { /* storage unavailable */ }
}

export function saveSnapshot(key: string, data: unknown) {
  try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), data })); } catch { /* optional cache */ }
}
