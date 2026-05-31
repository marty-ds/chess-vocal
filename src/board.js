// board.js — read the chess.com board out of the DOM and turn it into a FEN.
//
// chess.com renders each piece as e.g. <div class="piece wp square-52">.
//   square-52  -> file 5 (e), rank 2  -> "e2"
//   wp         -> white pawn  ([wb] color + [pnbrqk] type)
// Class order is not guaranteed, so we scan every class on the element.

(function () {
  const CV = (window.__chessVocal = window.__chessVocal || {});

  const FILES = "abcdefgh";

  function getBoardEl() {
    return document.querySelector("wc-chess-board, chess-board, .board");
  }

  function squareName(fileNum, rankNum) {
    return FILES[fileNum - 1] + rankNum;
  }

  // Returns a map of square -> piece letter (uppercase = white), e.g. { e2: "P", e7: "p" }
  function readPlacement(boardEl) {
    boardEl = boardEl || getBoardEl();
    if (!boardEl) return null;
    const map = {};
    boardEl.querySelectorAll(".piece").forEach((el) => {
      let sq = null,
        color = null,
        type = null;
      el.classList.forEach((c) => {
        let m = c.match(/^square-(\d)(\d)$/);
        if (m) sq = squareName(+m[1], +m[2]);
        m = c.match(/^([wb])([pnbrqk])$/);
        if (m) {
          color = m[1];
          type = m[2];
        }
      });
      if (sq && type) {
        map[sq] = color === "w" ? type.toUpperCase() : type;
      }
    });
    return map;
  }

  function placementToFenField(map) {
    const rows = [];
    for (let rank = 8; rank >= 1; rank--) {
      let row = "",
        empty = 0;
      for (let f = 1; f <= 8; f++) {
        const p = map[FILES[f - 1] + rank];
        if (p) {
          if (empty) {
            row += empty;
            empty = 0;
          }
          row += p;
        } else {
          empty++;
        }
      }
      if (empty) row += empty;
      rows.push(row);
    }
    return rows.join("/");
  }

  // Best-effort castling rights: present only when king + rook sit on home squares.
  function castlingField(map) {
    let c = "";
    if (map.e1 === "K" && map.h1 === "R") c += "K";
    if (map.e1 === "K" && map.a1 === "R") c += "Q";
    if (map.e8 === "k" && map.h8 === "r") c += "k";
    if (map.e8 === "k" && map.a8 === "r") c += "q";
    return c || "-";
  }

  // Build a full FEN for a given side to move. `ep` is the en-passant target
  // square (e.g. "d6") or "-".
  function buildFen(map, turn, ep) {
    return (
      placementToFenField(map) + " " + turn + " " + castlingField(map) + " " + (ep || "-") + " 0 1"
    );
  }

  // The two squares chess.com highlights for the last move.
  function lastMoveSquares(boardEl) {
    boardEl = boardEl || getBoardEl();
    if (!boardEl) return [];
    const sqs = [];
    boardEl.querySelectorAll(".highlight").forEach((el) => {
      el.classList.forEach((c) => {
        const m = c.match(/^square-(\d)(\d)$/);
        if (m) sqs.push(squareName(+m[1], +m[2]));
      });
    });
    return sqs;
  }

  // If the last move was a double pawn push, return the e.p. target + who can
  // capture there. Returns null otherwise.
  function enPassant(map, boardEl) {
    const sqs = lastMoveSquares(boardEl);
    if (sqs.length < 2) return null;
    // The destination still holds the pawn; the origin is now empty.
    const to = sqs.find((s) => map[s] && map[s].toUpperCase() === "P");
    const from = sqs.find((s) => s !== to && !map[s]);
    if (!to || !from || from[0] !== to[0]) return null;
    const fr = +from[1],
      tr = +to[1];
    if (Math.abs(tr - fr) !== 2) return null;
    if (map[to] === "P" && fr === 2 && tr === 4) return { square: to[0] + "3", toMove: "b" };
    if (map[to] === "p" && fr === 7 && tr === 5) return { square: to[0] + "6", toMove: "w" };
    return null;
  }

  function isFlipped(boardEl) {
    boardEl = boardEl || getBoardEl();
    return !!(boardEl && boardEl.classList.contains("flipped"));
  }

  // Flip the board orientation. Prefer chess.com's own control so its internal
  // state stays consistent; fall back to toggling the .flipped class ourselves
  // (chess.com renders orientation from that class, which is why isFlipped reads it).
  function flip() {
    const sels = [
      '[aria-label="Flip Board" i]',
      '[aria-label*="flip board" i]',
      'button[aria-label*="flip" i]',
      '[data-cy="flip-board"]',
      ".flip-board-button",
      ".board-controls-flip",
    ];
    for (const s of sels) {
      const b = document.querySelector(s);
      if (b) {
        b.click();
        return true;
      }
    }
    const board = getBoardEl();
    if (board) {
      board.classList.toggle("flipped");
      return true;
    }
    return false;
  }

  CV.board = {
    getBoardEl, readPlacement, buildFen, isFlipped, squareName,
    lastMoveSquares, enPassant, flip,
  };
})();
