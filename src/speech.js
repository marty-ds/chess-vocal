// speech.js — thin wrapper over the browser's Web Speech API.
//
// Continuous listening with restart-on-end so the user can speak several moves in
// a row. Each final result yields an array of alternative transcripts (best first);
// the orchestrator tries each alternative until one resolves to a legal move.

(function () {
  const CV = (window.__chessVocal = window.__chessVocal || {});

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  function isSupported() {
    return !!SR;
  }

  function createController(handlers, lang) {
    if (!SR) return null;
    const rec = new SR();
    rec.lang = lang === "fr" ? "fr-FR" : lang === "es" ? "es-ES" : "en-US";
    rec.continuous = true;
    rec.interimResults = false;
    rec.maxAlternatives = 6;

    let active = false;
    let muted = false; // true while synth is speaking — ignore all results

    rec.onresult = (event) => {
      if (muted) return; // narration is playing; discard anything heard
      const res = event.results[event.results.length - 1];
      if (!res.isFinal) return;
      const alternatives = [];
      for (let i = 0; i < res.length; i++) alternatives.push(res[i].transcript.trim());
      handlers.onResult && handlers.onResult(alternatives);
    };

    rec.onerror = (e) => {
      if (e.error !== "no-speech" && e.error !== "aborted") {
        handlers.onError && handlers.onError(e.error);
      }
    };

    rec.onend = () => {
      // Chrome stops recognition periodically; restart while active and not muted.
      if (active && !muted) {
        try {
          rec.start();
        } catch (e) {
          /* already starting */
        }
      } else if (!active) {
        handlers.onState && handlers.onState(false);
      }
    };

    return {
      start() {
        active = true;
        muted = false;
        try {
          rec.start();
        } catch (e) {
          /* already started */
        }
        handlers.onState && handlers.onState(true);
      },
      stop() {
        active = false;
        muted = false;
        rec.stop();
      },
      isActive() {
        return active;
      },
      // Switch recognition language (e.g. en-US <-> fr-FR <-> es-ES). Restarts if listening.
      setLang(l) {
        const next = l === "fr" ? "fr-FR" : l === "es" ? "es-ES" : "en-US";
        if (rec.lang === next) return;
        rec.lang = next;
        if (active) {
          try { rec.abort(); } catch (e) { /* ignore */ }
          // onend restarts it (active && !muted), now with the new lang.
        }
      },
      // Called by announcer when synth starts/ends an utterance.
      muteForSynth(on) {
        muted = on;
        if (on) {
          // Abort recognition so the mic closes while synth plays.
          try { rec.abort(); } catch (e) { /* ignore */ }
        } else if (active) {
          // Synth finished — reopen the mic.
          try { rec.start(); } catch (e) { /* already started */ }
        }
      },
    };
  }

  CV.speech = { isSupported, createController };
})();
