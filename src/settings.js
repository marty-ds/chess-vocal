// settings.js — shared settings backed by chrome.storage.sync.
//
// Used by both the content script and the popup. `get` always merges over
// DEFAULTS so missing keys (older installs / first run) resolve sanely.

(function () {
  const CV = (window.__chessVocal = window.__chessVocal || {});

  const DEFAULTS = {
    enabled: true, // master on/off
    voiceInput: true, // speak-to-move (mic) feature
    announceMoves: false, // narrate moves aloud (blindfold)
    announceYour: false, // narrate your own moves
    announceOpponent: true, // narrate the opponent's moves
    blindfold: false, // visually hide the pieces
    hideCoords: false, // hide the rank/file coordinates on the board
    rate: 1, // speech rate for narration (0.5–1.6)
    voiceName: "Fred", // English narration voice (default: Fred en-US)
    voiceFr: "Google français", // French narration voice (default: Google fr-FR)
    voiceEs: "Google español", // Spanish narration voice (default: Google es-ES)
    lang: "en", // interface + voice/narration language: "en" | "fr" | "es"
  };

  function get(cb) {
    try {
      chrome.storage.sync.get(DEFAULTS, (vals) => cb(Object.assign({}, DEFAULTS, vals)));
    } catch (e) {
      cb(Object.assign({}, DEFAULTS));
    }
  }

  function set(patch) {
    try {
      chrome.storage.sync.set(patch);
    } catch (e) {
      /* storage unavailable */
    }
  }

  function onChange(cb) {
    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "sync") cb(changes);
      });
    } catch (e) {
      /* no-op */
    }
  }

  CV.settings = { DEFAULTS, get, set, onChange };
})();
