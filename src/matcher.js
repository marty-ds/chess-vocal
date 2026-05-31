// matcher.js — resolve a parsed intent into a concrete legal move.
//
// Key idea: instead of constructing exact SAN, we ask chess.js for every legal
// move in the current position and filter that list by the intent. Disambiguation
// (which knight, which rook) falls out for free, and we never play an illegal move.
//
// We don't reliably know whose turn it is from the DOM, so we generate legal
// moves for BOTH sides and let the spoken target pick the right one. On a tie we
// prefer `preferredTurn` (derived from board orientation).
//
// Returns one of:
//   { ok: true, move: {from, to, promotion, san, color} }
//   { ok: false, reason: "none" | "ambiguous", options? }

(function () {
  const CV = (window.__chessVocal = window.__chessVocal || {});

  function legalMoves(boardMap, turn, ep) {
    const Chess = window.Chess;
    if (!Chess) return [];
    // The e.p. target square only belongs in the FEN for the side that can use it.
    const epSquare = ep && ep.toMove === turn ? ep.square : "-";
    let game;
    try {
      game = new Chess(CV.board.buildFen(boardMap, turn, epSquare));
    } catch (e) {
      return [];
    }
    let moves;
    try {
      moves = game.moves({ verbose: true });
    } catch (e) {
      return [];
    }
    return moves.map((m) => Object.assign({ turn }, m));
  }

  function dedupe(moves) {
    const seen = new Set();
    const out = [];
    for (const m of moves) {
      const key = m.color + m.from + m.to + (m.promotion || "");
      if (!seen.has(key)) {
        seen.add(key);
        out.push(m);
      }
    }
    return out;
  }

  function match(intent, boardMap, preferredTurn) {
    if (!intent) return { ok: false, reason: "none" };

    const order = preferredTurn
      ? [preferredTurn, preferredTurn === "w" ? "b" : "w"]
      : ["w", "b"];
    const ep = CV.board.enPassant ? CV.board.enPassant(boardMap) : null;
    let all = [];
    for (const turn of order) all = all.concat(legalMoves(boardMap, turn, ep));
    all = dedupe(all);

    let pool;
    if (intent.castle === "O-O") {
      pool = all.filter((m) => m.flags.includes("k"));
    } else if (intent.castle === "O-O-O") {
      pool = all.filter((m) => m.flags.includes("q"));
    } else {
      pool = all.filter((m) => m.to === intent.targetSquare);
      if (intent.piece) {
        pool = pool.filter((m) => m.piece.toUpperCase() === intent.piece);
      } else {
        // No piece stated: like written notation, a bare square means the pawn —
        // but only if a pawn can actually reach it; otherwise keep all candidates.
        const pawns = pool.filter((m) => m.piece === "p");
        if (pawns.length) pool = pawns;
      }
      if (intent.fromFile) pool = pool.filter((m) => m.from[0] === intent.fromFile);
      if (intent.fromRank) pool = pool.filter((m) => m.from[1] === intent.fromRank);
      if (intent.capture) pool = pool.filter((m) => m.flags.includes("c") || m.flags.includes("e"));
      if (intent.promotion) {
        pool = pool.filter((m) => (m.promotion || "").toUpperCase() === intent.promotion);
      }
    }

    if (pool.length === 0) return { ok: false, reason: "none" };

    // Prefer the side suggested by board orientation when both colors could move.
    if (pool.length > 1 && preferredTurn) {
      const preferred = pool.filter((m) => m.turn === preferredTurn);
      if (preferred.length) pool = preferred;
    }

    // Promotion with no piece stated -> default to queen.
    if (pool.length > 1) {
      const promo = pool.filter((m) => m.promotion);
      if (promo.length === pool.length && !intent.promotion) {
        const q = pool.filter((m) => m.promotion === "q");
        if (q.length) pool = q;
      }
    }

    if (pool.length === 1) {
      const m = pool[0];
      return {
        ok: true,
        move: { from: m.from, to: m.to, promotion: m.promotion || null, san: m.san, color: m.color },
      };
    }

    return { ok: false, reason: "ambiguous", options: pool.map((m) => m.san) };
  }

  CV.matcher = { match };
})();
