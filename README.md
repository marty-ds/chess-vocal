# Chess Vocal & Narration - Chess.com

Speak moves to play them, hear every move narrated aloud. A two-way voice tool for **chess.com**:
speak a move and the piece plays instantly, or turn on narration to have every move read aloud —
perfect for learning notation, training blindfold chess, or just playing hands-free.

> Best used on the **Analysis board**, **Puzzles**, or **Play vs. Computer**. Don't use
> assistance like this in rated games — it's against chess.com's fair-play rules.

## Settings popup

Click the extension icon for a control panel where everything saves instantly:

- **Extension** — master on/off.
- **Speak to move** — the voice-to-move mic feature.
- **Narrate moves aloud** (blindfold trainer) — hears every move spoken via the browser's
  speech synthesis. Sub-options:
  - **Your moves** / **Opponent's moves** — narrate either side independently.
  - **Hide the pieces** — full blindfold; the board pieces go invisible (you play by ear).
  - **Voice** — pick any speech-synthesis voice installed in your browser; the ▶ button
    plays a sample so you can compare.
  - **Speaking pace** — narration speed.

## Install (unpacked)

1. Open `chrome://extensions`.
2. Toggle **Developer mode** (top right).
3. Click **Load unpacked** and select this `chess-vocal` folder.
4. Go to a chess.com board, e.g. the [Analysis board](https://www.chess.com/analysis).
5. Click the round **mic button** (bottom-right) and allow microphone access for chess.com.
6. Speak a move. The piece moves immediately.

## How to speak moves

Both styles work — natural language is more reliable because speech-to-text handles
words better than isolated letters.

| You can say | Plays |
|---|---|
| "e4", "e four", "pawn to e4" | e4 (a bare square = pawn, like real notation) |
| "knight to f3", "night f3", "Nf3" | Nf3 |
| "bishop takes c6", "Bxc6" | Bxc6 |
| "e takes d5", "exd5" | exd5 (incl. en passant) |
| "castle kingside" / "short castle" | O-O |
| "castle queenside" / "long castle" | O-O-O |
| "knight c3 to d5", "knight c to d5" *(disambiguate by source)* | Ncd5 |
| "promote to queen" / "e8 queen" | e8=Q |

File letters also accept NATO words ("alpha".."hotel") if a letter is misheard.

When two pieces can reach the same square (e.g. two knights), the badge says
**"ambiguous — say the piece or its file"**; add the source file, e.g. "rook d to d1".

## How it works

- **Voice** — the browser's built-in Web Speech API (`webkitSpeechRecognition`). No API key,
  nothing leaves your machine beyond Chrome's normal speech handling.
- **Reading the board** — `src/board.js` reads chess.com's piece DOM nodes
  (`<div class="piece wp square-52">`) and rebuilds the position as a FEN.
- **Understanding the move** — `src/parser.js` normalizes your words into an intent, then
  `src/matcher.js` matches it against the *legal moves* reported by the bundled
  [chess.js](https://github.com/jhlywa/chess.js) (`vendor/chess.min.js`). Only legal moves
  are ever considered, so disambiguation is automatic and an illegal move is rejected.
- **Moving** — `src/mover.js` clicks the source then destination square via synthetic
  pointer events (chess.com's click-to-move).

Whose turn it is isn't read from the DOM; the matcher generates legal moves for **both**
colors and lets your spoken target pick the right one (preferring the side you're viewing).

## Known limitations (MVP)

- Castling rights are approximated from piece positions, so a rare legal move could be
  rejected. En passant is detected from chess.com's last-move highlight — if those
  highlights aren't present it falls back to no e.p.
- Single-letter algebraic dictation ("b", "d", "e") is error-prone by nature — prefer
  natural phrasing.
- Underpromotion needs explicit phrasing ("promote to knight"); otherwise it defaults to queen.
- chess.com can change its DOM classes; if pieces stop being detected, the selectors in
  `src/board.js` are the first thing to update.

## Project layout

```
manifest.json          MV3 config
vendor/chess.min.js    chess.js (legal move generation)
src/board.js           DOM board -> FEN (+ en passant from highlights)
src/parser.js          spoken transcript -> move intent
src/matcher.js         intent -> concrete legal move
src/mover.js           play move via pointer events
src/speech.js          Web Speech API wrapper (voice input)
src/settings.js        chrome.storage-backed settings (shared)
src/announcer.js       board-diff move detection + speech narration
src/ui.js              floating mic button + learning badge
src/content.js         orchestrator (settings-driven)
styles/overlay.css     in-page overlay styling
popup/popup.html       settings interface
popup/popup.css        popup styling ("Nocturne" theme)
popup/popup.js         popup logic
```
