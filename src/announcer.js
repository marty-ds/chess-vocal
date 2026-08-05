// announcer.js — narrate moves aloud (for blindfold practice).
//
// Watches the board with a MutationObserver. When the position changes we diff
// the previous and new placements to recover from/to, ask chess.js for the SAN
// of that move (so captures/checks/castling are correct), convert it to spoken
// words, and read it out with speechSynthesis. Works whether you or the opponent
// moved, gated by the user's toggles.

(function () {
  const CV = (window.__chessVocal = window.__chessVocal || {});

  // Per-language narration vocabulary. `lang` (from settings) selects one.
  const VOCAB = {
    en: {
      pieces: { K: "King", Q: "Queen", R: "Rook", B: "Bishop", N: "Knight" },
      takes: " takes ",
      castleK: "castles kingside",
      castleQ: "castles queenside",
      check: ", check",
      mate: ", checkmate",
      promotesTo: "promotes to",
      ready: "Narration on",
    },
    fr: {
      pieces: { K: "Roi", Q: "Dame", R: "Tour", B: "Fou", N: "Cavalier" },
      takes: " prend ",
      castleK: "petit roque",
      castleQ: "grand roque",
      check: ", échec",
      mate: ", échec et mat",
      promotesTo: "promotion",
      ready: "Narration activée",
    },
    es: {
      pieces: { K: "Rey", Q: "Dama", R: "Torre", B: "Alfil", N: "Caballo" },
      takes: " toma ",
      castleK: "enroque corto",
      castleQ: "enroque largo",
      check: ", jaque",
      mate: ", jaque mate",
      promotesTo: "promociona a",
      ready: "Narración activada",
    },
  };
  function vocab() {
    return VOCAB[opts.lang] || VOCAB.en;
  }
  // Back-compat alias used by older helpers; always the active language's pieces.
  const PIECE_NAMES = new Proxy(
    {},
    { get: (_t, k) => vocab().pieces[k] }
  );

  let observer = null;
  let pollTimer = null;
  let debounce = null;
  let heartbeat = null; // backstop poll: catches moves the observer misses
  let keepAlive = null; // fights Chrome's "synth pauses after ~15s" bug
  let boardEl = null; // the node we're currently observing
  let pendingUnmatched = null; // a position we couldn't explain yet (maybe mid-animation)
  let lastMap = null;
  let opts = { your: false, opp: true, rate: 1, lang: "en" };

  function colorOf(letter) {
    return letter === letter.toUpperCase() ? "w" : "b";
  }

  // Compare two placements; return { from, to, promotion, color } or
  // { castle, color } or null when it isn't a single recognizable move.
  function diffMove(prev, next) {
    const squares = new Set([...Object.keys(prev), ...Object.keys(next)]);
    const vacated = [];
    const arrived = [];
    squares.forEach((sq) => {
      if (prev[sq] === next[sq]) return;
      if (!next[sq]) vacated.push(sq);
      else arrived.push(sq);
    });

    if (arrived.length === 2) {
      // Castling: king + rook both land on new squares.
      const kingSq = arrived.find((sq) => next[sq] && next[sq].toLowerCase() === "k");
      if (!kingSq) return null;
      const castle = kingSq[0] === "g" ? "O-O" : kingSq[0] === "c" ? "O-O-O" : null;
      if (!castle) return null;
      return { castle, color: colorOf(next[kingSq]) };
    }

    if (arrived.length !== 1) return null;
    const to = arrived[0];
    const moved = next[to];
    let from = vacated.find((sq) => prev[sq] === moved);
    let promotion = null;
    if (!from) {
      // Promotion: a pawn vacated and a different piece arrived.
      const pawn = moved === moved.toUpperCase() ? "P" : "p";
      from = vacated.find((sq) => prev[sq] === pawn);
      if (from) promotion = moved.toUpperCase();
    }
    if (!from) return null;
    return { from, to, promotion, color: colorOf(moved) };
  }

  // Resolve the SAN of a detected move from the position *before* it was played.
  function sanFor(prevMap, mv) {
    const Chess = window.Chess;
    if (!Chess) return null;
    if (mv.castle) return mv.castle;
    const ep = CV.board.enPassant ? CV.board.enPassant(prevMap) : null;
    const epSq = ep && ep.toMove === mv.color ? ep.square : "-";
    let game;
    try {
      game = new Chess(CV.board.buildFen(prevMap, mv.color, epSq));
    } catch (e) {
      return null;
    }
    const moves = game.moves({ verbose: true });
    const m = moves.find(
      (x) =>
        x.from === mv.from &&
        x.to === mv.to &&
        (!mv.promotion || (x.promotion || "").toUpperCase() === mv.promotion)
    );
    return m ? m.san : null;
  }

  function spellSquares(s) {
    return s
      .replace(/([a-h])([1-8])/g, "$1 $2")
      .replace(/([a-h])(?=[a-h])/g, "$1 ");
  }

  function sanToWords(san) {
    const v = vocab();
    if (san === "O-O" || san === "0-0") return v.castleK;
    if (san === "O-O-O" || san === "0-0-0") return v.castleQ;
    let s = san;
    let suffix = "";
    if (s.endsWith("#")) {
      suffix = v.mate;
      s = s.slice(0, -1);
    } else if (s.endsWith("+")) {
      suffix = v.check;
      s = s.slice(0, -1);
    }
    let promo = "";
    const pm = s.match(/=([QRBN])$/);
    if (pm) {
      promo = ", " + v.promotesTo + " " + v.pieces[pm[1]];
      s = s.slice(0, -2);
    }
    s = s.replace("x", v.takes);
    let lead = "";
    if (v.pieces[s[0]]) {
      lead = v.pieces[s[0]] + " ";
      s = s.slice(1);
    }
    return (lead + spellSquares(s) + promo + suffix).replace(/\s+/g, " ").trim();
  }

  // Fallback when chess.js can't name the move (e.g. an e.p. capture whose
  // highlight has already moved on). Built straight from the diff.
  function describe(prev, next, mv) {
    const v = vocab();
    if (mv.castle) return sanToWords(mv.castle);
    const piece = prev[mv.from];
    if (!piece) return null;
    const isPawn = piece.toLowerCase() === "p";
    const captured = !!prev[mv.to] || (isPawn && mv.from[0] !== mv.to[0]);
    const lead = v.pieces[piece.toUpperCase()];
    let words = lead ? lead + " " : "";
    if (captured) words += isPawn ? mv.from[0] + v.takes : v.takes.trim() + " ";
    words += spellSquares(mv.to);
    if (mv.promotion) words += ", " + v.promotesTo + " " + v.pieces[mv.promotion];
    return words.replace(/\s+/g, " ").trim();
  }

  function speak(text) {
    const synth = window.speechSynthesis;
    if (!synth) {
      console.warn("[Chess Vocal] speechSynthesis unavailable");
      return;
    }
    try {
      synth.resume();
    } catch (e) {
      /* ignore */
    }
    const lang = opts.lang || "en";
    const langMap = { fr: "fr-FR", es: "es-ES", en: "en-US" };
    const regexMap = { fr: /^fr/i, es: /^es/i, en: /^en/i };
    const want = regexMap[lang] || /^en/i;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = langMap[lang] || "en-US";
    u.rate = opts.rate || 1;
    const voices = synth.getVoices() || [];
    // Honor the chosen voice only if it matches the active language; otherwise
    // auto-pick one in that language.
    let voice = opts.voiceName ? voices.find((v) => v.name === opts.voiceName) : null;
    if (voice && !want.test(voice.lang)) voice = null;
    if (!voice) voice = voices.find((v) => want.test(v.lang));
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    }
    // Silence the mic while the synth is speaking so the narration isn't
    // mistaken for a move command, then resume it when the utterance ends.
    u.onstart = () => CV.speech && CV.speech.muteForSynth && CV.speech.muteForSynth(true);
    u.onend = () => CV.speech && CV.speech.muteForSynth && CV.speech.muteForSynth(false);
    u.onerror = () => CV.speech && CV.speech.muteForSynth && CV.speech.muteForSynth(false);
    console.log("[Chess Vocal] 🔊", text);
    synth.speak(u);
  }

  // Serialize a placement map to a FEN piece-placement field for comparison.
  function mapToPlacement(map) {
    const rows = [];
    for (let rank = 8; rank >= 1; rank--) {
      let row = "",
        empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = map["abcdefgh"[f] + rank];
        if (p) {
          if (empty) {
            row += empty;
            empty = 0;
          }
          row += p;
        } else empty++;
      }
      if (empty) row += empty;
      rows.push(row);
    }
    return rows.join("/");
  }

  // The robust path: the legal move that turns prevMap into exactly nextMap *is*
  // the move that was played. Lets chess.js handle captures, castling, promotion
  // and en passant correctly instead of guessing from a raw diff.
  function findMove(prevMap, nextMap) {
    const Chess = window.Chess;
    if (!Chess) return null;
    const target = mapToPlacement(nextMap);
    const ep = CV.board.enPassant ? CV.board.enPassant(prevMap) : null;
    for (const color of ["w", "b"]) {
      const epSq = ep && ep.toMove === color ? ep.square : "-";
      let game;
      try {
        game = new Chess(CV.board.buildFen(prevMap, color, epSq));
      } catch (e) {
        continue;
      }
      let moves;
      try {
        moves = game.moves({ verbose: true });
      } catch (e) {
        continue;
      }
      for (const m of moves) {
        game.move(m);
        const ok = game.fen().split(" ")[0] === target;
        game.undo();
        if (ok) return { san: m.san, color };
      }
    }
    return null;
  }

  // The single detection step, run both on observer-fire (low latency) and on a
  // heartbeat (robustness). Re-finds the board each time so a chess.com re-render
  // — new game, next puzzle — can't leave us watching a detached, dead node.
  function tick() {
    const board = CV.board.getBoardEl();
    if (!board) return;
    if (board !== boardEl) attachObserver(board); // board was remounted — follow it

    const next = CV.board.readPlacement(board);
    if (!next) return;
    if (!lastMap) {
      lastMap = next;
      return;
    }
    if (mapToPlacement(next) === mapToPlacement(lastMap)) {
      pendingUnmatched = null; // board settled back to a known state
      return;
    }

    let text = null;
    let color = null;
    let mate = false;

    const fm = findMove(lastMap, next);
    if (fm) {
      color = fm.color;
      mate = /#$/.test(fm.san);
      text = sanToWords(fm.san);
    } else {
      // Fallback for moves chess.js can't reproduce from our approximate FEN
      // (e.g. an e.p. capture once its highlight is gone).
      const mv = diffMove(lastMap, next);
      if (mv) {
        color = mv.color;
        const san = sanFor(lastMap, mv);
        mate = !!san && /#$/.test(san);
        text = san ? sanToWords(san) : describe(lastMap, next, mv);
      }
    }

    if (!text) {
      // Couldn't name a single legal move. This is either a transient animation
      // frame (piece in flight, capture not yet removed) or a real desync (board
      // reset / multi-move jump). Only resync once the same odd state holds for a
      // second tick — that way a mid-animation read can't poison lastMap.
      if (pendingUnmatched && mapToPlacement(pendingUnmatched) === mapToPlacement(next)) {
        lastMap = next;
        pendingUnmatched = null;
      } else {
        pendingUnmatched = next;
      }
      return;
    }

    lastMap = next;
    pendingUnmatched = null;

    // Checkmate ends the game, so always announce it — even your own mate when
    // "Your moves" narration is off.
    const mine = color === (CV.board.isFlipped() ? "b" : "w");
    const gated = (mine && !opts.your) || (!mine && !opts.opp);
    if (gated && !mate) return;
    speak(text);
  }

  function attachObserver(board) {
    if (observer) observer.disconnect();
    boardEl = board;
    // Debounce resets on every mutation, so tick only runs once the board has
    // been still for ~240ms — i.e. after chess.com's move animation and any
    // capture removal have fully settled.
    observer = new MutationObserver(() => {
      clearTimeout(debounce);
      debounce = setTimeout(tick, 240);
    });
    observer.observe(board, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["class", "style"],
    });
    console.log("[Chess Vocal] narration watching board", board);
  }

  function attach() {
    const board = CV.board.getBoardEl();
    if (!board) return false;
    lastMap = CV.board.readPlacement(board);
    pendingUnmatched = null;
    attachObserver(board);
    console.log("[Chess Vocal] narration on, pieces:", Object.keys(lastMap || {}).length);
    speak(vocab().ready);
    return true;
  }

  function start(options) {
    opts = Object.assign(opts, options || {});
    if (observer || pollTimer) return; // already running; opts updated above
    // Warm up the speech engine so the first real move isn't swallowed.
    if (window.speechSynthesis) {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
      // Chrome pauses the synth after ~15s idle and then silently drops the next
      // utterance; a periodic resume keeps the engine alive.
      keepAlive = setInterval(() => {
        const s = window.speechSynthesis;
        if (s && !s.speaking) {
          try { s.resume(); } catch (e) { /* ignore */ }
        }
      }, 8000);
    }
    if (!attach()) {
      // Board not on the page yet — poll until it appears.
      pollTimer = setInterval(() => {
        if (attach()) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
      }, 1000);
    }
    // Backstop: even if the observer misses a mutation (or the board is swapped
    // out from under it), this poll re-checks the position and re-attaches.
    if (!heartbeat) heartbeat = setInterval(tick, 700);
  }

  function stop() {
    if (observer) observer.disconnect();
    observer = null;
    boardEl = null;
    clearInterval(pollTimer);
    pollTimer = null;
    clearInterval(heartbeat);
    heartbeat = null;
    clearInterval(keepAlive);
    keepAlive = null;
    clearTimeout(debounce);
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    lastMap = null;
    pendingUnmatched = null;
  }

  function update(options) {
    opts = Object.assign(opts, options || {});
  }

  CV.announcer = { start, stop, update, diffMove, sanToWords, sanFor, describe, findMove, mapToPlacement };
})();
