export const THEME_STORAGE_KEY = "bingo-web-theme";

// Runs before the page is painted; independent from game state and storage.
export const THEME_SCRIPT = `(() => {
  const key = ${JSON.stringify(THEME_STORAGE_KEY)};
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  function apply() {
    let saved;
    try { saved = localStorage.getItem(key); } catch {}
    const dark = saved === 'dark' || (saved !== 'light' && media.matches);
    document.documentElement.classList.toggle('dark', dark);
  }
  apply();
  media.addEventListener('change', apply);
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) apply();
  });
})();`;

export function toggleTheme() {
  const dark = document.documentElement.classList.toggle("dark");
  try {
    localStorage.setItem(THEME_STORAGE_KEY, dark ? "dark" : "light");
  } catch {
    // The theme still works for this visit when storage is unavailable.
  }
}
