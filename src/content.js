// content.js — orchestrator. Reads settings, wires the mic flow, drives the
// move announcer and blindfold overlay, and reacts live to popup changes.

(function () {
  const CV = window.__chessVocal || {};

  if (!CV.ui || !CV.speech || !CV.parser || !CV.matcher || !CV.mover || !CV.board || !CV.settings || !CV.announcer) {
    console.error("[Chess Vocal] modules failed to load");
    return;
  }

  let controller = null;
  let settings = Object.assign({}, CV.settings.DEFAULTS);
  let blindfoldStyle = null;
  let coordsStyle = null;

  function preferredTurn() {
    return CV.board.isFlipped() ? "b" : "w";
  }

  // ---- speak-to-move ------------------------------------------------------

  function handleResult(alternatives) {
    // Non-move voice commands first (e.g. "flip the board").
    for (const transcript of alternatives) {
      const intent = CV.parser.parse(transcript);
      if (intent && intent.command) {
        runCommand(intent.command, transcript);
        return;
      }
    }

    const boardMap = CV.board.readPlacement();
    if (!boardMap) {
      CV.ui.update({ heard: alternatives[0], move: "—", result: "no board found on this page", status: "err" });
      return;
    }

    let lastIntent = null;
    let ambiguous = null;

    for (const transcript of alternatives) {
      const intent = CV.parser.parse(transcript);
      if (!intent || intent.command) continue;
      lastIntent = { transcript, intent };

      const res = CV.matcher.match(intent, boardMap, preferredTurn());
      if (res.ok) {
        CV.ui.update({ heard: transcript, move: res.move.san, result: "✓ played", status: "ok" });
        CV.mover.play(res.move);
        return;
      }
      if (res.reason === "ambiguous" && !ambiguous) ambiguous = { transcript, intent, res };
    }

    if (ambiguous) {
      CV.ui.update({
        heard: ambiguous.transcript,
        move: ambiguous.intent.label,
        result: "ambiguous — say the piece or its file (" + ambiguous.res.options.join(", ") + ")",
        status: "warn",
      });
      return;
    }
    if (lastIntent) {
      CV.ui.update({ heard: lastIntent.transcript, move: lastIntent.intent.label, result: "not a legal move here", status: "err" });
    } else {
      CV.ui.update({ heard: alternatives[0] || "—", move: "—", result: "didn't catch a move", status: "err" });
    }
  }

  function runCommand(command, transcript) {
    if (command === "flip") {
      const ok = CV.board.flip();
      const es = settings.lang === "es";
      const fr = settings.lang === "fr";
      const moveLabel = fr ? "retourner" : es ? "voltear" : "flip board";
      const okResult = fr ? "échiquier retourné" : es ? "tablero volteado" : "board flipped";
      const errResult = fr ? "impossible de retourner" : es ? "no se pudo voltear" : "couldn't flip the board";
      CV.ui.update({
        heard: transcript,
        move: moveLabel,
        result: ok ? okResult : errResult,
        status: ok ? "ok" : "err",
      });
    }
  }

  function ensureController() {
    if (controller) return controller;
    controller = CV.speech.createController({
      onResult: handleResult,
      onError: (err) => CV.ui.update({ result: "mic error: " + err, status: "err" }),
      onState: (on) => CV.ui.setListening(on),
    }, settings.lang);
    // Expose muteForSynth on CV.speech so announcer.js can silence the mic
    // while narration is playing, preventing echo-recognition of spoken moves.
    CV.speech.muteForSynth = (on) => controller && controller.muteForSynth(on);
    return controller;
  }

  function toggleMic() {
    if (!settings.enabled || !settings.voiceInput) return;
    if (!CV.speech.isSupported()) {
      CV.ui.update({ result: "voice input not supported in this browser", status: "err" });
      return;
    }
    const c = ensureController();
    if (!c) return;
    if (c.isActive()) {
      c.stop();
      CV.ui.update({ result: "stopped — tap the mic to resume", status: "info" });
    } else {
      c.start();
      CV.ui.update({ heard: "—", move: "—", result: "listening…", status: "info" });
    }
  }

  // ---- settings application ----------------------------------------------

  function applyBlindfold() {
    const on = settings.enabled && settings.blindfold;
    if (on && !blindfoldStyle) {
      blindfoldStyle = document.createElement("style");
      blindfoldStyle.id = "cv-blindfold";
      blindfoldStyle.textContent =
        "wc-chess-board .piece, chess-board .piece, .board .piece { opacity: 0 !important; transition: opacity .2s; }";
      document.documentElement.appendChild(blindfoldStyle);
    } else if (!on && blindfoldStyle) {
      blindfoldStyle.remove();
      blindfoldStyle = null;
    }
  }

  function applyCoords() {
    const on = settings.enabled && settings.hideCoords;
    if (on && !coordsStyle) {
      coordsStyle = document.createElement("style");
      coordsStyle.id = "cv-hide-coords";
      // chess.com draws the a–h / 1–8 labels in an SVG (.coordinates).
      coordsStyle.textContent =
        "wc-chess-board .coordinates, chess-board .coordinates, .board .coordinates, " +
        ".coordinate-light, .coordinate-dark { opacity: 0 !important; }";
      document.documentElement.appendChild(coordsStyle);
    } else if (!on && coordsStyle) {
      coordsStyle.remove();
      coordsStyle = null;
    }
  }

  function applyAnnouncer() {
    const on = settings.enabled && settings.announceMoves;
    if (on) {
      const voice = settings.lang === "fr" ? settings.voiceFr : settings.lang === "es" ? settings.voiceEs : settings.voiceName;
      CV.announcer.start({
        your: settings.announceYour,
        opp: settings.announceOpponent,
        rate: settings.rate,
        voiceName: voice,
        lang: settings.lang,
      });
    } else {
      CV.announcer.stop();
    }
  }

  function applyVoiceInput() {
    const on = settings.enabled && settings.voiceInput;
    CV.ui.setVisible(on);
    if (controller) controller.setLang(settings.lang);
    if (!on && controller && controller.isActive()) controller.stop();
  }

  function applyAll() {
    applyVoiceInput();
    applyAnnouncer();
    applyBlindfold();
    applyCoords();
  }

  CV.ui.mount(toggleMic, () => {
    const flipText = settings.lang === "fr" ? "retourner" : settings.lang === "es" ? "voltear" : "flip board";
    runCommand("flip", flipText);
  });

  // Spacebar toggles the mic — but not when the user is typing in an input,
  // textarea, or contenteditable (e.g. chat, move input fields on chess.com).
  document.addEventListener("keydown", (e) => {
    if (e.code !== "Space") return;
    if (!settings.enabled || !settings.voiceInput) return;
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    if (e.target.isContentEditable) return;
    e.preventDefault();
    toggleMic();
  });

  CV.settings.get((s) => {
    settings = s;
    applyAll();
  });
  CV.settings.onChange(() => {
    CV.settings.get((s) => {
      settings = s;
      applyAll();
    });
  });

  console.log("[Chess Vocal] ready");
})();
