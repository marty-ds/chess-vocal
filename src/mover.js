// mover.js — actually play a move on the chess.com board.
//
// chess.com supports click-to-move: click the source square to select the piece,
// then click the destination. We compute the pixel center of each square from the
// board's bounding box (width / 8 per square, flipped when viewing as black) and
// dispatch pointer + mouse event pairs there.

(function () {
  const CV = (window.__chessVocal = window.__chessVocal || {});

  const FILES = "abcdefgh";

  function squareToClient(boardEl, square, flipped) {
    const rect = boardEl.getBoundingClientRect();
    const size = rect.width / 8;
    const file = FILES.indexOf(square[0]); // 0..7, a=0
    const rank = parseInt(square[1], 10); // 1..8
    let col = file; // white view: a-file on the left
    let row = 8 - rank; // white view: rank 8 on top
    if (flipped) {
      col = 7 - file;
      row = rank - 1;
    }
    return {
      x: rect.left + size * col + size / 2,
      y: rect.top + size * row + size / 2,
    };
  }

  function fire(el, type, x, y) {
    const isDown = type === "pointerdown";
    el.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        clientX: x,
        clientY: y,
        pointerId: 1,
        pointerType: "mouse",
        isPrimary: true,
        button: 0,
        buttons: isDown ? 1 : 0,
      })
    );
    el.dispatchEvent(
      new MouseEvent(type === "pointerdown" ? "mousedown" : "mouseup", {
        bubbles: true,
        cancelable: true,
        composed: true,
        clientX: x,
        clientY: y,
        button: 0,
        buttons: isDown ? 1 : 0,
      })
    );
  }

  function clickAt(x, y, fallbackEl) {
    const el = document.elementFromPoint(x, y) || fallbackEl;
    fire(el, "pointerdown", x, y);
    fire(el, "pointerup", x, y);
  }

  // Promotion popup: chess.com shows pieces with classes like ".promotion-piece.wq".
  function handlePromotion(promotion, color) {
    if (!promotion) return;
    setTimeout(() => {
      const sel =
        ".promotion-piece." + color + promotion.toLowerCase() +
        ", .promotion-piece.piece-" + promotion.toLowerCase();
      const btn = document.querySelector(sel) || document.querySelector(".promotion-piece");
      if (btn) {
        const r = btn.getBoundingClientRect();
        clickAt(r.left + r.width / 2, r.top + r.height / 2, btn);
      }
    }, 120);
  }

  // Plays from -> to. Returns false if the board can't be found.
  function play(move) {
    const boardEl = CV.board.getBoardEl();
    if (!boardEl) return false;
    const flipped = CV.board.isFlipped(boardEl);
    const a = squareToClient(boardEl, move.from, flipped);
    const b = squareToClient(boardEl, move.to, flipped);

    clickAt(a.x, a.y, boardEl); // select piece
    setTimeout(() => {
      clickAt(b.x, b.y, boardEl); // drop on destination
      handlePromotion(move.promotion, move.color);
    }, 70);
    return true;
  }

  CV.mover = { play, squareToClient };
})();
