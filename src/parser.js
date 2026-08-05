// parser.js — turn a spoken transcript into a move "intent".
//
// Handles both terse algebraic ("Nf3", "e4", "Bxc5", "exd5", "e8=Q") and
// natural language ("knight to f3", "pawn e4", "bishop takes c5",
// "castle kingside"). Speech-to-text mangles single letters, so we map a wide
// set of homophones and also accept NATO ("alpha".."hotel").
//
// Output intent shape:
//   { castle: "O-O" | "O-O-O" }                          for castling, or
//   { piece, targetSquare, fromFile, fromRank,           for a normal move
//     capture, promotion, label }
// Returns null when no plausible move could be extracted.

(function () {
  const CV = (window.__chessVocal = window.__chessVocal || {});

  // Speech-to-text mangles single letters badly, so map every common homophone.
  // French and Spanish letter names are folded in so the same parser works
  // whether recognition ran in en-US, fr-FR, or es-ES.
  const FILE_WORDS = {
    a: "a", ay: "a", eh: "a", hey: "a", alpha: "a",
    b: "b", be: "b", bee: "b", bea: "b", bravo: "b", "bé": "b",
    c: "c", see: "c", sea: "c", si: "c", cee: "c", charlie: "c", "cé": "c", "sé": "c", ce: "c",
    d: "d", dee: "d", di: "d", delta: "d", "dé": "d", de: "d",
    e: "e", ee: "e", echo: "e",
    f: "f", ef: "f", eff: "f", if: "f", foxtrot: "f", effe: "f", "èf": "f", efe: "f",
    g: "g", gee: "g", jee: "g", ji: "g", golf: "g", "gé": "g", "jé": "g", ge: "g",
    h: "h", aitch: "h", haitch: "h", age: "h", each: "h", ache: "h", hotel: "h", hache: "h",
  };

  const RANK_WORDS = {
    one: "1", won: "1", wun: "1", un: "1", uno: "1",
    two: "2", deux: "2", dos: "2", // note: bare "to"/"too" are connectors, handled separately
    three: "3", tree: "3", free: "3", trois: "3", tres: "3",
    four: "4", for: "4", fore: "4", quatre: "4", cuatro: "4",
    five: "5", cinq: "5", cinco: "5",
    six: "6", sics: "6", sex: "6", seis: "6",
    seven: "7", sept: "7", siete: "7",
    eight: "8", ate: "8", ait: "8", huit: "8", ocho: "8",
  };

  const PIECE_WORDS = {
    knight: "N", night: "N", nite: "N", knights: "N", nights: "N",
    cavalier: "N", cavaliers: "N", chevalier: "N", // fr
    caballo: "N", caballos: "N", // es
    bishop: "B", bishops: "B",
    fou: "B", fous: "B", // fr
    alfil: "B", alfiles: "B", // es
    rook: "R", rock: "R", rooks: "R", rocks: "R", brook: "R",
    tour: "R", tours: "R", // fr
    torre: "R", torres: "R", // es
    queen: "Q", queens: "Q", quean: "Q",
    dame: "Q", dames: "Q", reine: "Q", reines: "Q", // fr
    dama: "Q", damas: "Q", reina: "Q", reinas: "Q", // es
    king: "K", kings: "K",
    roi: "K", rois: "K", // fr
    rey: "K", reyes: "K", // es
    pawn: "P", pawns: "P", porn: "P", pon: "P", paun: "P", prawn: "P", pun: "P",
    pion: "P", pions: "P", // fr
    peon: "P", peón: "P", peones: "P", // es
  };

  // Words that connect parts of a move ("knight TO f3"). They're dropped, but we
  // remember one was seen so a dangling file with no rank can fall back to rank 2
  // (e.g. "f to" / "rook to e" where the recognizer ate the "two").
  const CONNECTORS = new Set(["to", "too", "en", "vers", "sur", "a", "hacia", "para"]);

  const CAPTURE_WORDS = new Set([
    "takes", "take", "taking", "x", "captures", "capture", "capturing",
    "times", "by", "ax", "axe", "ex",
    "captcha", "capcha", "kapcha", "rapture", // common mishearings of "capture"
    "prend", "prends", "prendre", "prise", "mange", "mangé", // fr
    "toma", "toman", "tomar", "captura", "capturan", "come", "comen", "por", // es
  ]);

  function cleanWords(transcript) {
    return transcript
      .toLowerCase()
      .replace(/[.,!?;]/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  }

  function parseCastle(transcript) {
    const t = transcript.toLowerCase();
    // French: "petit roque" = kingside, "grand roque" = queenside.
    if (/grand[\s-]?roque/.test(t)) return "O-O-O";
    if (/petit[\s-]?roque/.test(t)) return "O-O";
    // Spanish: "enroque largo" / "largo" = queenside, "enroque corto" / "corto" = kingside.
    if (/enroque[\s-]?largo/.test(t) || /\blargo\b/.test(t)) return "O-O-O";
    if (/enroque[\s-]?corto/.test(t) || /\bcorto\b/.test(t)) return "O-O";
    if (/\bo-?o-?o\b/.test(t) || /(long|queen)[\s-]?side/.test(t) || /queenside/.test(t)) {
      if (/(long|queen)/.test(t)) return "O-O-O";
    }
    if (/\bo-?o\b/.test(t) || /(short|king)[\s-]?side/.test(t) || /kingside/.test(t)) {
      return "O-O";
    }
    if (/\bcastl/.test(t) || /\broque/.test(t) || /\benroque\b/.test(t)) {
      // bare "castle" / "roque" / "enroque" with no side stated -> default kingside.
      return /(long|queen|grand|largo)/.test(t) ? "O-O-O" : "O-O";
    }
    return null;
  }

  // Try to read a glued algebraic token like "nf3", "bxc5", "exd5", "e8=q".
  function parseAlgebraicToken(tok) {
    const m = tok.match(/^([kqrbn])?([a-h])?(x)?([a-h])([1-8])(?:=?([qrbn]))?[+#]?$/i);
    if (!m) return null;
    return {
      piece: m[1] ? m[1].toUpperCase() : null,
      fromFile: m[2] ? m[2].toLowerCase() : null,
      capture: !!m[3],
      targetSquare: m[4].toLowerCase() + m[5],
      promotion: m[6] ? m[6].toUpperCase() : null,
    };
  }

  // Non-move spoken commands (e.g. "flip the board" / "retourne l'échiquier" / "voltear el tablero").
  function parseCommand(transcript) {
    const t = transcript.toLowerCase();
    if (/\bflip\b/.test(t) || /retourn|invers|pivot|bascul|\btourne[rz]?\b/.test(t) || /volte|girar|gira|cambiar|cambia/.test(t)) {
      return { command: "flip", label: "flip board" };
    }
    return null;
  }

  function parse(transcript) {
    if (!transcript) return null;

    const command = parseCommand(transcript);
    if (command) return command;

    const castle = parseCastle(transcript);
    if (castle && /castl|side|o-?o|roque/.test(transcript.toLowerCase())) {
      return { castle, label: castle };
    }

    const words = cleanWords(transcript);

    // Terse mode: short-circuit only on a token that carries real algebra info
    // (piece / capture / disambiguator / promotion). A bare square like "f3" must
    // fall through so an accompanying spoken word ("knight") is still honored.
    for (const w of words) {
      const alg = parseAlgebraicToken(w);
      if (alg && (alg.piece || alg.capture || alg.promotion || alg.fromFile)) {
        return finalize(alg);
      }
    }

    // Natural-language mode: walk words, collect symbols.
    let piece = null;
    let capture = false;
    let promotion = null;
    let promoteNext = false;
    let sawConnector = false;
    const fileLetters = []; // a..h in order of appearance
    const rankDigits = []; // 1..8 in order of appearance

    for (let w of words) {
      if (CONNECTORS.has(w)) {
        sawConnector = true;
        continue;
      }
      // A bare "x" or compact "exd5" type leftovers already handled above.
      if (PIECE_WORDS[w]) {
        if (promoteNext) {
          promotion = PIECE_WORDS[w];
          promoteNext = false;
        } else if (!piece) {
          // Keep "P" for pawn so it constrains to pawn moves (not "any piece").
          piece = PIECE_WORDS[w];
        }
        continue;
      }
      if (CAPTURE_WORDS.has(w)) {
        capture = true;
        continue;
      }
      if (w === "promote" || w === "promotes" || w === "promoting" || w === "equals" || w === "equal" || w === "promotion") {
        promoteNext = true;
        continue;
      }
      if (FILE_WORDS[w]) {
        fileLetters.push(FILE_WORDS[w]);
        continue;
      }
      if (RANK_WORDS[w]) {
        rankDigits.push(RANK_WORDS[w]);
        continue;
      }
      if (/^[a-h]$/.test(w)) {
        fileLetters.push(w);
        continue;
      }
      if (/^[1-8]$/.test(w)) {
        rankDigits.push(w);
        continue;
      }
      // glued "f3" inside a longer phrase
      const sq = w.match(/^([a-h])([1-8])$/);
      if (sq) {
        fileLetters.push(sq[1]);
        rankDigits.push(sq[2]);
        continue;
      }
      // ignore filler and anything unrecognized
    }

    // Recover a swallowed "two": "f to" / "rook to e" -> rank 2 on the dangling file.
    if (!rankDigits.length && fileLetters.length && sawConnector) {
      rankDigits.push("2");
    }

    if (!fileLetters.length || !rankDigits.length) return null;

    // The target square is the last file + last rank mentioned. An earlier lone
    // file (e.g. "e takes d 5") becomes the from-file disambiguator.
    const targetSquare = fileLetters[fileLetters.length - 1] + rankDigits[rankDigits.length - 1];
    const fromFile = fileLetters.length > 1 ? fileLetters[0] : null;
    const fromRank = rankDigits.length > 1 ? rankDigits[0] : null;

    return finalize({ piece, capture, promotion, targetSquare, fromFile, fromRank });
  }

  function finalize(intent) {
    if (!intent.targetSquare) return null;
    // Pawn moves carry no letter in algebraic notation.
    const pieceLabel = intent.piece && intent.piece !== "P" ? intent.piece : "";
    const capLabel = intent.capture ? "x" : "";
    const promoLabel = intent.promotion ? "=" + intent.promotion : "";
    intent.label = intent.label || pieceLabel + capLabel + intent.targetSquare + promoLabel;
    return intent;
  }

  CV.parser = { parse };
})();
