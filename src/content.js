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
      CV.ui.update({
        heard: transcript,
        move: settings.lang === "fr" ? "retourner" : "flip board",
        result: ok
          ? settings.lang === "fr" ? "échiquier retourné" : "board flipped"
          : settings.lang === "fr" ? "impossible de retourner" : "couldn't flip the board",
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
      CV.announcer.start({
        your: settings.announceYour,
        opp: settings.announceOpponent,
        rate: settings.rate,
        voiceName: settings.lang === "fr" ? settings.voiceFr : settings.voiceName,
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

  CV.ui.mount(toggleMic, () => runCommand("flip", settings.lang === "fr" ? "retourner" : "flip board"));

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
