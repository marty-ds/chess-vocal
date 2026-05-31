// ui.js — floating mic button + status badge.
//
// The badge is the whole point of the trainer: it always shows the chain
// HEARD -> INTERPRETED -> RESULT, so you learn how spoken words map to notation.

(function () {
  const CV = (window.__chessVocal = window.__chessVocal || {});

  let root, btn, flipBtn, badge, heardEl, moveEl, resultEl;

  function mount(onToggle, onFlip) {
    if (root) return;
    root = document.createElement("div");
    root.id = "cv-root";
    root.innerHTML = `
      <div id="cv-badge">
        <div class="cv-row"><span class="cv-tag">heard</span><span id="cv-heard">—</span></div>
        <div class="cv-row"><span class="cv-tag">move</span><span id="cv-move">—</span></div>
        <div class="cv-row"><span class="cv-tag">result</span><span id="cv-result">tap the mic and speak</span></div>
      </div>
      <div id="cv-actions">
        <button id="cv-flip" title="Flip the board">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path fill="currentColor" d="M7.5 5 4 8.5l3.5 3.5V9.5h9V7.5h-9V5Zm9 14L20 15.5 16.5 12v2.5h-9v2h9V19Z"/>
          </svg>
        </button>
        <button id="cv-mic" title="Toggle voice moves">
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
            <path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Z"/>
            <path fill="currentColor" d="M19 11a1 1 0 1 0-2 0 5 5 0 0 1-10 0 1 1 0 1 0-2 0 7 7 0 0 0 6 6.92V21h-2a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2h-2v-3.08A7 7 0 0 0 19 11Z"/>
          </svg>
        </button>
      </div>`;
    document.body.appendChild(root);

    btn = root.querySelector("#cv-mic");
    flipBtn = root.querySelector("#cv-flip");
    badge = root.querySelector("#cv-badge");
    heardEl = root.querySelector("#cv-heard");
    moveEl = root.querySelector("#cv-move");
    resultEl = root.querySelector("#cv-result");

    btn.addEventListener("click", onToggle);
    if (onFlip) flipBtn.addEventListener("click", onFlip);
  }

  function setListening(on) {
    if (btn) btn.classList.toggle("cv-on", !!on);
  }

  function setVisible(on) {
    if (root) root.style.display = on ? "flex" : "none";
  }

  function update({ heard, move, result, status }) {
    if (heard !== undefined) heardEl.textContent = heard || "—";
    if (move !== undefined) moveEl.textContent = move || "—";
    if (result !== undefined) resultEl.textContent = result;
    if (status !== undefined) {
      resultEl.className = "";
      resultEl.classList.add("cv-" + status); // ok | warn | err | info
    }
  }

  CV.ui = { mount, setListening, setVisible, update };
})();
