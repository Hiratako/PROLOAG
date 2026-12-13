(() => {
  "use strict";
  const atlas = JSON.parse(document.getElementById("atlas-map-links").textContent);
  const slot = document.getElementById("atlas-related");
  if (!slot) return;
  const element = (tag, value) => {
    const result = document.createElement(tag);
    if (value) result.textContent = value;
    return result;
  };
  document.addEventListener("diagram:map-selected", event => {
    const features = atlas[event.detail] || [];
    slot.hidden = !features.length;
    slot.replaceChildren();
    if (!features.length) return;
    slot.append(element("h3", "設計図集でたどる"));
    features.forEach((feature, index) => {
      const section = element("details");
      section.open = index === 0;
      section.append(element("summary", feature.title));
      for (const view of feature.urls) {
        const anchor = element("a", view.title);
        anchor.href = view.href;
        section.append(anchor);
      }
      slot.append(section);
    });
  });
  const screen = new URLSearchParams(location.search).get("screen");
  if (screen && (Object.hasOwn(atlas, screen))) selectNode(screen);
})();
