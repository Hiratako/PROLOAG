const STORAGE_KEY = "proloag-clock-preferences-v1";
const THEMES = ["simple", "london", "room"];
const LONDON_BACKGROUNDS = ["day", "fog"];
const ROOM_COLORS = ["rose", "mint", "lavender", "cream"];
const DISPLAY_MODES = ["analog", "digital"];
const ROMAN = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];

function restorePreferences(win) {
  let stored;
  try {
    stored = JSON.parse(win.localStorage.getItem(STORAGE_KEY));
  } catch {
    // The clock remains usable when storage is unavailable.
  }
  return {
    theme: THEMES.includes(stored?.theme) ? stored.theme : "simple",
    london: LONDON_BACKGROUNDS.includes(stored?.london) ? stored.london : "day",
    room: ROOM_COLORS.includes(stored?.room) ? stored.room : "rose",
    display: DISPLAY_MODES.includes(stored?.display) ? stored.display : "analog",
    seconds: stored?.seconds === true,
  };
}

function savePreferences(win, preferences) {
  try {
    win.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Keep the current preferences in memory for this page.
  }
}

function addDialMarks(doc, ticks, numerals) {
  const tickNodes = doc.createDocumentFragment();
  for (let index = 0; index < 60; index++) {
    const tick = doc.createElement("span");
    tick.className = "clock-tick";
    if (index % 5 === 0) tick.dataset.major = "";
    if (index % 15 === 0) tick.dataset.quarter = "";
    tick.style.setProperty("--angle", (index * 6) + "deg");
    tickNodes.append(tick);
  }
  ticks.replaceChildren(tickNodes);

  const labels = ROMAN.map((label, index) => {
    const numeral = doc.createElement("span");
    const radians = index * Math.PI / 6;
    numeral.className = "clock-numeral";
    numeral.textContent = label;
    numeral.style.setProperty("--orbital-x", (50 + Math.sin(radians) * 37) + "%");
    numeral.style.setProperty("--orbital-y", (50 - Math.cos(radians) * 37) + "%");
    return numeral;
  });
  numerals.replaceChildren(...labels);
}

function clockReading(now, showSeconds) {
  const hour = now.getHours();
  const minute = now.getMinutes();
  const second = now.getSeconds();
  const numbers = (showSeconds ? [hour, minute, second] : [hour, minute])
    .map(value => String(value).padStart(2, "0"));
  return {
    text: numbers.join(":"),
    hourAngle: (hour % 12) * 30 + minute / 2 + second / 120,
    minuteAngle: minute * 6 + second / 10,
    secondAngle: second * 6,
  };
}

export default function renderClock({ parentElement, data }) {
  const studio = parentElement.querySelector(".clock-studio");
  if (!studio) return;
  const doc = parentElement.ownerDocument;
  const win = doc.defaultView;
  const stage = studio.querySelector(".clock-stage");
  const drawer = studio.querySelector(".clock-drawer");
  const londonOptions = studio.querySelector(".clock-london-options");
  const palettes = studio.querySelector(".clock-palettes");
  const themeButtons = studio.querySelectorAll(".clock-theme");
  const londonButtons = studio.querySelectorAll(".clock-london-option");
  const colorButtons = studio.querySelectorAll(".clock-palette");
  const control = action => studio.querySelector('[data-action="' + action + '"]');
  const themeControl = control("themes");
  const displayControl = control("display");
  const secondsControl = control("seconds");
  const fullscreenControl = control("fullscreen");
  const hourHand = studio.querySelector(".clock-hour");
  const minuteHand = studio.querySelector(".clock-minute");
  const secondHand = studio.querySelector(".clock-second");
  const digital = studio.querySelector(".clock-digital");
  const readable = studio.querySelector("time");
  const preferences = restorePreferences(win);
  let timer = null;
  let mounted = true;
  let fullscreenPending = false;

  for (const theme of ["london", "london-day", "room", "room-mint", "room-lavender", "room-cream"]) {
    const url = data?.assets?.[theme];
    if (typeof url === "string" && /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(url)) {
      studio.style.setProperty("--" + theme + "-image", 'url("' + url + '")');
    }
  }
  addDialMarks(doc, studio.querySelector(".clock-ticks"), studio.querySelector(".clock-numerals"));

  function applyPreferences() {
    const isSimple = preferences.theme === "simple";
    const isDigital = isSimple && preferences.display === "digital";
    studio.dataset.theme = preferences.theme;
    studio.dataset.london = preferences.london;
    studio.dataset.room = preferences.room;
    studio.dataset.display = isDigital ? "digital" : "analog";
    studio.dataset.seconds = preferences.seconds ? "on" : "off";
    displayControl.hidden = !isSimple;
    displayControl.setAttribute("aria-pressed", String(isDigital));
    secondsControl.setAttribute("aria-pressed", String(preferences.seconds));
    secondsControl.querySelector("span").textContent = isDigital ? "秒表示" : "秒針";
    londonOptions.hidden = preferences.theme !== "london";
    palettes.hidden = preferences.theme !== "room";
    for (const button of themeButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.choiceTheme === preferences.theme));
    }
    for (const button of londonButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.choiceLondon === preferences.london));
    }
    for (const button of colorButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.choiceRoom === preferences.room));
    }
  }

  function tick() {
    if (timer !== null) win.clearTimeout(timer);
    timer = null;
    if (doc.hidden) return;
    const now = new win.Date();
    const reading = clockReading(now, preferences.seconds);
    hourHand.style.setProperty("--angle", reading.hourAngle + "deg");
    minuteHand.style.setProperty("--angle", reading.minuteAngle + "deg");
    secondHand.style.setProperty("--angle", reading.secondAngle + "deg");
    digital.textContent = reading.text;
    readable.dateTime = reading.text;
    readable.textContent = "現在時刻 " + reading.text;
    timer = win.setTimeout(tick, 1000 - now.getMilliseconds());
  }

  function setDrawer(open) {
    drawer.hidden = !open;
    themeControl.setAttribute("aria-expanded", String(open));
  }

  function isNativeFullscreen() {
    return stage.getRootNode().fullscreenElement === stage || doc.fullscreenElement === stage;
  }

  function syncFullscreen() {
    const expanded = isNativeFullscreen() || stage.classList.contains("is-expanded");
    fullscreenControl.setAttribute("aria-pressed", String(expanded));
    fullscreenControl.querySelector("span").textContent = expanded ? "全画面を終了" : "全画面";
  }

  async function toggleFullscreen() {
    if (fullscreenPending) return;
    if (stage.classList.contains("is-expanded")) {
      stage.classList.remove("is-expanded");
      syncFullscreen();
      return;
    }
    if (isNativeFullscreen()) {
      await doc.exitFullscreen().catch(() => {});
      return;
    }
    fullscreenPending = true;
    try {
      if (typeof stage.requestFullscreen === "function" && doc.fullscreenEnabled) {
        await stage.requestFullscreen();
        if (!mounted && isNativeFullscreen()) await doc.exitFullscreen();
      } else if (mounted) {
        stage.classList.add("is-expanded");
      }
    } catch {
      if (mounted) stage.classList.add("is-expanded");
    } finally {
      fullscreenPending = false;
      if (mounted) syncFullscreen();
    }
  }

  function handleClick(event) {
    const button = event.target.closest("button");
    if (!button || !studio.contains(button)) {
      if (drawer.contains(event.target)) return;
      setDrawer(false);
      return;
    }

    const { action, choiceTheme, choiceLondon, choiceRoom } = button.dataset;
    if (action === "themes") {
      const opening = drawer.hidden;
      setDrawer(opening);
      if (opening) drawer.querySelector('.clock-theme[aria-pressed="true"]')?.focus();
      return;
    }
    if (action === "fullscreen") {
      setDrawer(false);
      void toggleFullscreen();
      return;
    }
    if (action === "display") {
      preferences.display = preferences.display === "analog" ? "digital" : "analog";
    } else if (action === "seconds") {
      preferences.seconds = !preferences.seconds;
    } else if (THEMES.includes(choiceTheme)) {
      preferences.theme = choiceTheme;
    } else if (LONDON_BACKGROUNDS.includes(choiceLondon)) {
      preferences.london = choiceLondon;
    } else if (ROOM_COLORS.includes(choiceRoom)) {
      preferences.room = choiceRoom;
    } else {
      return;
    }
    savePreferences(win, preferences);
    applyPreferences();
    tick();
  }

  function handleEscape(event) {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (!drawer.hidden) {
      setDrawer(false);
      themeControl.focus();
    } else if (stage.classList.contains("is-expanded")) {
      stage.classList.remove("is-expanded");
      syncFullscreen();
      fullscreenControl.focus();
    }
  }

  applyPreferences();
  setDrawer(false);
  syncFullscreen();
  tick();
  studio.addEventListener("click", handleClick);
  doc.addEventListener("keydown", handleEscape);
  doc.addEventListener("fullscreenchange", syncFullscreen);
  doc.addEventListener("visibilitychange", tick);
  win.addEventListener("focus", tick);
  win.addEventListener("pageshow", tick);

  return () => {
    mounted = false;
    if (timer !== null) win.clearTimeout(timer);
    studio.removeEventListener("click", handleClick);
    doc.removeEventListener("keydown", handleEscape);
    doc.removeEventListener("fullscreenchange", syncFullscreen);
    doc.removeEventListener("visibilitychange", tick);
    win.removeEventListener("focus", tick);
    win.removeEventListener("pageshow", tick);
    stage.classList.remove("is-expanded");
    if (isNativeFullscreen()) void doc.exitFullscreen().catch(() => {});
  };
}
