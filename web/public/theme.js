// Runs before the first paint. It is a file, not inline, so the content security policy can stay strict.
document.documentElement.dataset.theme =
  localStorage.getItem("scritta-theme") || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
