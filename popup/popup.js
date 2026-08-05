// popup.js — the settings interface. Reads/writes chrome.storage.sync; the
// content script listens for those changes and applies them live.

const DEFAULTS = {
  enabled: true,
  voiceInput: true,
  announceMoves: false,
  announceYour: false,
  announceOpponent: true,
  blindfold: false,
  hideCoords: false,
  rate: 1,
  voiceName: "Fred",
  voiceFr: "Google français",
  voiceEs: "Google español",
  lang: "en",
};

// ---- interface strings -------------------------------------------------
const STRINGS = {
  en: {
    subtitle: "voice & narration",
    secVoice: "Voice control",
    speakTitle: "Speak to move",
    speakSub: 'Say a move — "knight f3", "e4" — and it plays.',
    secNarration: "Move narration",
    tagBlindfold: "blindfold",
    narrateTitle: "Narrate moves aloud",
    narrateSub: "Hear every move spoken — train blindfold.",
    yourMoves: "Your moves",
    oppMoves: "Opponent's moves",
    voiceLabel: "Voice",
    browserDefault: "Browser default",
    pace: "Speaking pace",
    secBoard: "Board",
    hidePieces: "Hide the pieces",
    hidePiecesSub: "Full blindfold — board goes dark.",
    hideCoords: "Hide coordinates",
    hideCoordsSub: "Remove the a–h / 1–8 labels.",
    extension: "Extension",
    footOpen: "Open",
    footSave: "· settings save instantly",
    bmc: "Buy me a coffee",
    masterOn: "on — active on chess.com",
    masterOff: "off",
    testSample: "Knight takes e 5, check",
  },
  fr: {
    subtitle: "voix & narration",
    secVoice: "Commande vocale",
    speakTitle: "Parler pour jouer",
    speakSub: 'Dites un coup — « cavalier f3 », « e4 » — il se joue.',
    secNarration: "Narration des coups",
    tagBlindfold: "à l'aveugle",
    narrateTitle: "Annoncer les coups à voix haute",
    narrateSub: "Entendez chaque coup — entraînez-vous à l'aveugle.",
    yourMoves: "Vos coups",
    oppMoves: "Coups de l'adversaire",
    voiceLabel: "Voix",
    browserDefault: "Voix par défaut",
    pace: "Vitesse de parole",
    secBoard: "Échiquier",
    hidePieces: "Cacher les pièces",
    hidePiecesSub: "Aveugle total — l'échiquier s'éteint.",
    hideCoords: "Cacher les coordonnées",
    hideCoordsSub: "Masquer les repères a–h / 1–8.",
    extension: "Extension",
    footOpen: "Ouvrir",
    footSave: "· réglages enregistrés",
    bmc: "M'offrir un café",
    masterOn: "activée sur chess.com",
    masterOff: "désactivée",
    testSample: "Cavalier prend e 5, échec",
  },
  es: {
    subtitle: "voz & narración",
    secVoice: "Control de voz",
    speakTitle: "Hablar para jugar",
    speakSub: 'Diga un movimiento — «caballo f3», «e4» — y se jugará.',
    secNarration: "Narración de movimientos",
    tagBlindfold: "a ciegas",
    narrateTitle: "Anunciar movimientos en voz alta",
    narrateSub: "Escuche cada movimiento — entrene a ciegas.",
    yourMoves: "Sus movimientos",
    oppMoves: "Movimientos del oponente",
    voiceLabel: "Voz",
    browserDefault: "Voz por defecto",
    pace: "Velocidad de voz",
    secBoard: "Tablero",
    hidePieces: "Ocultar las piezas",
    hidePiecesSub: "A ciegas total — el tablero se oscurece.",
    hideCoords: "Ocultar coordenadas",
    hideCoordsSub: "Ocultar las etiquetas a–h / 1–8.",
    extension: "Extensión",
    footOpen: "Abrir",
    footSave: "· los ajustes se guardan al instante",
    bmc: "Invitarme a un café",
    masterOn: "activada en chess.com",
    masterOff: "desactivada",
    testSample: "Caballo toma e 5, jaque",
  },
};

const $ = (sel) => document.querySelector(sel);
const switches = Array.from(document.querySelectorAll(".switch"));
const rate = $("#rate");
const voiceSel = $("#voice");
let current = Object.assign({}, DEFAULTS);

function t(key) {
  const lang = STRINGS[current.lang] ? current.lang : "en";
  return (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.en[key] || "";
}

// Swap every [data-i18n] element's text into the active language.
function applyLang() {
  document.documentElement.lang = current.lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  // Language switcher pressed-state.
  document.querySelectorAll(".lang-btn").forEach((b) => {
    b.setAttribute("aria-pressed", b.dataset.lang === current.lang ? "true" : "false");
  });
}

function reflect(state) {
  current = state;
  applyLang();
  switches.forEach((el) => {
    el.setAttribute("aria-checked", state[el.dataset.key] ? "true" : "false");
  });

  rate.value = state.rate;
  setRateUI(state.rate);
  populateVoices();

  $("#narrationOpts").classList.toggle("open", !!state.announceMoves);

  document.body.classList.toggle("disabled", !state.enabled);
  $("#statusDot").classList.toggle("off", !state.enabled);
  $("#masterSub").textContent = state.enabled ? t("masterOn") : t("masterOff");
}

function setRateUI(val) {
  $("#rateVal").textContent = Number(val).toFixed(1) + "×";
  const pct = ((val - 0.6) / (1.6 - 0.6)) * 100;
  rate.style.setProperty("--p", pct + "%");
}

// Which setting key holds the voice for the active language, and its value.
function voiceKey() {
  if (current.lang === "fr") return "voiceFr";
  if (current.lang === "es") return "voiceEs";
  return "voiceName";
}
function currentVoice() {
  return current[voiceKey()] || "";
}

function populateVoices() {
  const voices = (window.speechSynthesis && window.speechSynthesis.getVoices()) || [];
  // List voices matching the active language first, then the rest alphabetically.
  const prefMap = { fr: /^fr/i, es: /^es/i, en: /^en/i };
  const pref = prefMap[current.lang] || /^en/i;
  voices.sort((a, b) => {
    const ae = pref.test(a.lang) ? 0 : 1;
    const be = pref.test(b.lang) ? 0 : 1;
    return ae - be || a.name.localeCompare(b.name);
  });
  voiceSel.innerHTML = "";
  const def = document.createElement("option");
  def.value = "";
  def.textContent = t("browserDefault");
  voiceSel.appendChild(def);
  voices.forEach((v) => {
    const o = document.createElement("option");
    o.value = v.name;
    o.textContent = `${v.name} — ${v.lang}`;
    voiceSel.appendChild(o);
  });
  voiceSel.value = currentVoice();
}

function load() {
  chrome.storage.sync.get(DEFAULTS, (vals) => reflect(Object.assign({}, DEFAULTS, vals)));
}

function save(patch) {
  chrome.storage.sync.set(patch);
}

// Toggle handlers
switches.forEach((el) => {
  el.addEventListener("click", () => {
    const key = el.dataset.key;
    const next = el.getAttribute("aria-checked") !== "true";
    el.setAttribute("aria-checked", next ? "true" : "false");
    if (key === "announceMoves") $("#narrationOpts").classList.toggle("open", next);
    if (key === "enabled") {
      document.body.classList.toggle("disabled", !next);
      $("#statusDot").classList.toggle("off", !next);
      $("#masterSub").textContent = next ? t("masterOn") : t("masterOff");
    }
    save({ [key]: next });
  });
});

// Language switcher (EN / FR / ES)
document.querySelectorAll(".lang-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const lang = btn.dataset.lang;
    if (lang === current.lang) return;
    current.lang = lang;
    applyLang();
    populateVoices(); // show this language's voices + its saved default
    $("#masterSub").textContent = current.enabled ? t("masterOn") : t("masterOff");
    save({ lang });
  });
});

// Rate slider
rate.addEventListener("input", () => setRateUI(rate.value));
rate.addEventListener("change", () => save({ rate: Number(rate.value) }));

// Voice selection — saved per language (voiceName for EN, voiceFr for FR, voiceEs for ES).
voiceSel.addEventListener("change", () => {
  current[voiceKey()] = voiceSel.value;
  save({ [voiceKey()]: voiceSel.value });
});

// Voice preview
$("#voiceTest").addEventListener("click", () => {
  const synth = window.speechSynthesis;
  if (!synth) return;
  synth.cancel();
  const langMap = { fr: "fr-FR", es: "es-ES", en: "en-US" };
  const regexMap = { fr: /^fr/i, es: /^es/i, en: /^en/i };
  const want = regexMap[current.lang] || /^en/i;
  const u = new SpeechSynthesisUtterance(t("testSample"));
  u.lang = langMap[current.lang] || "en-US";
  const voices = synth.getVoices() || [];
  let v = voiceSel.value ? voices.find((x) => x.name === voiceSel.value) : null;
  if (v && !want.test(v.lang)) v = null; // chosen voice is wrong language
  if (!v) v = voices.find((x) => want.test(x.lang));
  if (v) {
    u.voice = v;
    u.lang = v.lang;
  }
  u.rate = Number(rate.value) || 1;
  synth.speak(u);
});

// Voices load asynchronously in Chrome.
if (window.speechSynthesis) {
  window.speechSynthesis.onvoiceschanged = () => populateVoices();
}

// Stay in sync with other popups/tabs.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync") load();
});

load();
