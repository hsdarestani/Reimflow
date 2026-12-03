(() => {
  const root = document.documentElement;
  const options = {original: ["sonic-art", "#FF603D"], studio: ["studio", "#F5F3EE"], pro: ["pro", "#191B1E"]};
  const key = "reimflow_design";
  const themes = Object.keys(options);
  let liveAccount = null;
  let committed = getLocal();
  let saveQueue = Promise.resolve();

  function getLocal() {
    try {
      const current = localStorage.getItem(key);
      return themes.includes(current) ? current : "original";
    } catch { return "original"; }
  }

  function apply(name) {
    if (!themes.includes(name)) name = "original";
    root.dataset.design = name;
    root.dataset.theme = options[name][0];
    if (name === "original") root.dataset.comicStyle = "pop";
    else delete root.dataset.comicStyle;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", options[name][1]);
    window.dispatchEvent(new CustomEvent("reimflow:themechange", {detail:{theme:options[name][0], design:name}}));
  }

  function select(name, persist) {
    apply(name);
    if (!persist) return;
    committed = name;
    document.querySelectorAll("[data-theme-option]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.themeOption === name));
    });
  }

  document.querySelectorAll("[data-theme-option]").forEach(button => {
    const name = button.dataset.themeOption;
    button.addEventListener("pointerenter", () => select(name, false));
    button.addEventListener("pointerleave", () => select(committed, false));
    button.addEventListener("focus", () => select(name, false));
    button.addEventListener("blur", () => select(committed, false));
    button.addEventListener("click", () => {
      select(name, true);
      if (!liveAccount) {
        try { localStorage.setItem(key, name); } catch {}
      }
      if (liveAccount) {
        const owner = liveAccount;
        saveQueue = saveQueue.catch(() => {}).then(async () => {
          if (liveAccount !== owner) return;
          await window.ReimflowPlatform.request("ec/theme", {theme:name});
          if (liveAccount === owner) document.querySelector("#themeStatus").textContent = "Design im Konto gespeichert.";
        }).catch(() => {
          document.querySelector("#themeStatus").textContent = "Lokal gespeichert. Die Kontoeinstellung konnte nicht synchronisiert werden.";
        });
      }
    });
  });
  window.addEventListener("reimflow:account", event => {
    const {user, theme} = event.detail;
    if (liveAccount !== (user?.id ?? null)) {
      liveAccount = user?.id ?? null;
      select(themes.includes(theme) ? theme : getLocal(), true);
    }
  });
  select(committed, true);
})();
