// Runs before the first paint. It is a file, not inline, so the content security policy can stay strict.
// Light is the default. Dark is used only after someone chose it with the button.
document.documentElement.dataset.theme = localStorage.getItem("scritta-theme") === "dark" ? "dark" : "light";
