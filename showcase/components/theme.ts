export const themeStorageKey = 'mdrag-theme';
export const darkThemeQuery = '(prefers-color-scheme: dark)';

export function isTheme(value: unknown): value is 'light' | 'dark' {
  return value === 'light' || value === 'dark';
}

// Apply the preference before the page paints, including on a static export.
export const themeInitScript = `(() => {
  let theme;
  try { theme = localStorage.getItem(${JSON.stringify(themeStorageKey)}); } catch {}
  if (theme !== 'light' && theme !== 'dark') {
    theme = matchMedia(${JSON.stringify(darkThemeQuery)}).matches ? 'dark' : 'light';
  }
  document.documentElement.dataset.theme = theme;
})();`;
