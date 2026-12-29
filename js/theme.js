// Runs before the page paints, so the light theme doesn't flash dark first.
(() => {
  let theme = 'dark';
  try {
    if (JSON.parse(localStorage.getItem('ohhell_theme')) === 'light') theme = 'light';
  } catch {
    /* storage blocked: stay dark */
  }
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = theme === 'light' ? '#f4f2ec' : '#11151a';
})();
