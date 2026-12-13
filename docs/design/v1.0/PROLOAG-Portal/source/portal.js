(() => {
  "use strict";

  const form = document.querySelector("[data-screen-search]");
  if (!form) return;

  const query = form.querySelector('[name="query"]');
  const category = form.querySelector('[name="category"]');
  const result = form.querySelector("[data-result]");
  const empty = document.querySelector("[data-empty]");
  const sections = [...document.querySelectorAll("[data-screen-group]")];
  const cards = sections.flatMap((section) => [...section.querySelectorAll("[data-screen]")]);
  const normalize = (value) => value.normalize("NFKC").toLocaleLowerCase("ja").trim();

  function showMatches() {
    const words = normalize(query.value).split(/\s+/).filter(Boolean);
    let count = 0;
    for (const section of sections) {
      const visibleGroup = !category.value || category.value === section.dataset.screenGroup;
      let groupCount = 0;
      for (const card of section.querySelectorAll("[data-screen]")) {
        const matches = visibleGroup && words.every((word) => card.dataset.search.includes(word));
        card.hidden = !matches;
        groupCount += Number(matches);
      }
      section.hidden = groupCount === 0;
      count += groupCount;
    }
    result.textContent = count + " / " + cards.length + " 項目";
    empty.hidden = count !== 0;
  }

  function revealScreen(target) {
    const card = cards.find((item) => "#" + item.id === target);
    if (!card?.hidden) return;
    query.value = "";
    category.value = "";
    showMatches();
  }

  form.addEventListener("input", showMatches);
  form.addEventListener("change", showMatches);
  form.addEventListener("submit", (event) => event.preventDefault());
  form.addEventListener("reset", () => requestAnimationFrame(showMatches));
  window.addEventListener("hashchange", () => revealScreen(location.hash));
  document.addEventListener("click", (event) => {
    const href = event.target.closest?.('a[href^="#screen-"]')?.getAttribute("href");
    if (href) revealScreen(href);
  });
  form.hidden = false;
  showMatches();
  revealScreen(location.hash);
})();
