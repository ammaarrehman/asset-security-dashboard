// Applies the saved theme before the first paint. A separate file, not an inline script, so the
// page's Content Security Policy can forbid inline scripts. Keep in step with src/app/theme.ts.
(function () {
  try {
    var saved = window.localStorage.getItem('asset-security-dashboard.theme')
    if (saved === 'light' || saved === 'dark') document.documentElement.setAttribute('data-theme', saved)
  } catch { /* storage blocked: follow the system setting */ }
})()
