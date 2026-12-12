(function () {
  'use strict';
  const { ChessGame } = window.ChessRealmVEngine;
  const GLYPHS = {
    w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
    b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
  };
  const PIECE_NAMES = { q: 'Ферзь', r: 'Ладья', b: 'Слон', n: 'Конь' };
  const files = 'abcdefgh';
  const game = new ChessGame();
  const $ = id => document.getElementById(id);
  const boardEl = $('board');
  const turnLabel = $('turnLabel');
  const turnDot = $('turnDot');
  const statusCard = $('statusCard');
  const statusTitle = $('statusTitle');
  const statusText = $('statusText');
  const movesList = $('movesList');
  const toastEl = $('toast');
  let selected = null;
  let legalTargets = [];
  let flipped = false;
  let showCoords = true;
  let soundOn = true;
  let showHints = true;
  let showLastMove = true;
  let themeIndex = 0;
  let pendingPromotion = null;
  let toastTimer = null;
  let audioContext = null;
  let aiEnabled = false;
  let humanColor = 'w';
  let aiDepth = 2;
  let aiThinking = false;
  let aiTimer = null;

  const themes = ['classic', 'walnut', 'slate'];
  const themeNames = ['Классическая', 'Тёплое дерево', 'Сланец'];

  function maybeSound(frequency = 520, duration = .055) {
    if (!soundOn) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioContext) audioContext = new AudioCtx();
      if (audioContext.state === 'suspended') audioContext.resume();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = 'sine'; oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(.0001, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(.055, audioContext.currentTime + .01);
      gain.gain.exponentialRampToValueAtTime(.0001, audioContext.currentTime + duration);
      oscillator.connect(gain); gain.connect(audioContext.destination);
      oscillator.start(); oscillator.stop(audioContext.currentTime + duration + .01);
    } catch (_) { /* Звук необязателен: игра продолжает работать без Web Audio. */ }
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  function squareName(r, c) { return files[c] + (8 - r); }
  function parseSquare(square) { return { r: 8 - Number(square[1]), c: files.indexOf(square[0]) }; }
  function sameSquare(a, b) { return a === b; }

  function renderBoard() {
    const board = game.getBoard();
    const status = game.getStatus();
    const last = game.getHistory().at(-1) || null;
    const targets = new Map();
    if (selected && showHints) legalTargets.forEach(m => targets.set(m.to, m));
    boardEl.innerHTML = '';
    for (let visualR = 0; visualR < 8; visualR++) {
      for (let visualC = 0; visualC < 8; visualC++) {
        const r = flipped ? 7 - visualR : visualR;
        const c = flipped ? 7 - visualC : visualC;
        const square = squareName(r, c);
        const piece = board[r][c];
        const el = document.createElement('button');
        el.type = 'button'; el.className = `square ${(r + c) % 2 === 0 ? 'light' : 'dark'}`;
        el.dataset.square = square; el.setAttribute('role', 'gridcell');
        el.setAttribute('aria-label', `${square}${piece ? ', ' + (piece === piece.toUpperCase() ? 'белые ' : 'чёрные ') + pieceTypeName(piece) : ', пустая клетка'}`);
        if (selected === square) el.classList.add('selected');
        if (showLastMove && last && (last.from === square || last.to === square)) el.classList.add('last-move');
        if (status.check && piece && piece.toLowerCase() === 'k' && (piece === piece.toUpperCase() ? 'w' : 'b') === game.getTurn()) el.classList.add('in-check');
        if (piece) {
          const span = document.createElement('span');
          const color = piece === piece.toUpperCase() ? 'w' : 'b';
          span.className = `piece ${color === 'w' ? 'white-piece' : 'black-piece'}`;
          span.textContent = GLYPHS[color][piece.toLowerCase()];
          el.appendChild(span);
        }
        if (targets.has(square)) {
          const targetMove = targets.get(square);
          const marker = document.createElement('span');
          marker.className = targetMove.enPassant || piece ? 'capture-mark' : 'move-dot';
          el.appendChild(marker);
        }
        if (showCoords && visualC === 0) {
          const coord = document.createElement('span'); coord.className = 'coord rank'; coord.textContent = 8 - r; el.appendChild(coord);
        }
        if (showCoords && visualR === 7) {
          const coord = document.createElement('span'); coord.className = 'coord file'; coord.textContent = files[c]; el.appendChild(coord);
        }
        el.addEventListener('click', () => handleSquareClick(square));
        boardEl.appendChild(el);
      }
    }
  }

  function pieceTypeName(piece) {
    const names = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король' };
    return names[piece.toLowerCase()] || 'фигура';
  }

  function handleSquareClick(square) {
    const piece = game.getPiece(square);
    if (selected) {
      const possible = legalTargets.filter(m => sameSquare(m.to, square));
      if (possible.length) {
        const promotions = possible.filter(m => m.promotion);
        if (promotions.length) { openPromotion(square, promotions); return; }
        makeMove(selected, square);
        return;
      }
    }
    if (aiEnabled && (game.getTurn() !== humanColor || aiThinking)) return;
    if (piece && piece.color === game.getTurn() && !game.getStatus().over) {
      selected = square;
      legalTargets = game.getLegalMoves(square);
      maybeSound(370, .035);
    } else {
      selected = null; legalTargets = [];
    }
    renderBoard();
  }

  function openPromotion(to, options) {
    pendingPromotion = { from: selected, to };
    const color = game.getTurn();
    const optionsEl = $('promotionOptions'); optionsEl.innerHTML = '';
    ['q', 'r', 'b', 'n'].forEach(type => {
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'promotion-choice';
      btn.setAttribute('aria-label', PIECE_NAMES[type]);
      btn.innerHTML = `<span>${GLYPHS[color][type]}</span><small>${PIECE_NAMES[type]}</small>`;
      btn.addEventListener('click', () => {
        const pending = pendingPromotion; closePromotion();
        if (pending) makeMove(pending.from, pending.to, type);
      });
      optionsEl.appendChild(btn);
    });
    $('promotionModal').hidden = false;
  }

  function closePromotion() { $('promotionModal').hidden = true; pendingPromotion = null; }

  function makeMove(from, to, promotion) {
    try {
      const record = game.move(from, to, promotion || 'q');
      selected = null; legalTargets = [];
      maybeSound(record.captured ? 690 : 500, record.captured ? .085 : .055);
      renderAll();
      const status = game.getStatus();
      if (status.over) {
        maybeSound(status.type === 'checkmate' ? 760 : 430, .18);
        showToast(status.message);
      } else { scheduleAI(); }
    } catch (error) {
      selected = null; legalTargets = []; renderBoard(); showToast(error.message || 'Не удалось выполнить ход.');
    }
  }

  function renderMoves() {
    const history = game.getHistory();
    $('moveCount').textContent = `${history.length} ${pluralMoves(history.length)}`;
    movesList.innerHTML = '';
    if (!history.length) {
      const empty = document.createElement('div'); empty.className = 'empty-moves';
      empty.innerHTML = '<span>♙</span><strong>Пока нет ходов</strong><small>Сделайте первый ход, чтобы начать партию.</small>';
      movesList.appendChild(empty); return;
    }
    for (let i = 0; i < history.length; i += 2) {
      const row = document.createElement('div'); row.className = 'move-row';
      const number = document.createElement('span'); number.className = 'move-number'; number.textContent = `${Math.floor(i / 2) + 1}.`;
      const white = document.createElement('span'); white.className = 'move-cell'; white.textContent = history[i].san;
      const black = document.createElement('span'); black.className = 'move-cell'; black.textContent = history[i + 1] ? history[i + 1].san : '·';
      if (i + 2 >= history.length) row.classList.add('latest');
      if (i === history.length - 1) white.classList.add('latest-move');
      if (i + 1 === history.length - 1) black.classList.add('latest-move');
      row.append(number, white, black); movesList.appendChild(row);
    }
    movesList.scrollTop = movesList.scrollHeight;
  }

  function pluralMoves(n) {
    const mod10 = n % 10, mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return 'ход';
    if ([2,3,4].includes(mod10) && ![12,13,14].includes(mod100)) return 'хода';
    return 'ходов';
  }

  function renderStatus() {
    const status = game.getStatus();
    const turn = game.getTurn();
    turnLabel.textContent = turn === 'w' ? 'Белые' : 'Чёрные';
    turnDot.className = `turn-dot ${turn === 'w' ? 'white' : 'black'}`;
    $('whiteStatus').textContent = status.over ? (status.winner === 'w' ? 'Победа' : status.winner === null ? 'Ничья' : 'Партия завершена') : (turn === 'w' ? 'Ваш ход' : 'Ожидают ход');
    $('blackStatus').textContent = status.over ? (status.winner === 'b' ? 'Победа' : status.winner === null ? 'Ничья' : 'Партия завершена') : (turn === 'b' ? 'Ваш ход' : 'Ожидают ход');
    $('undoBtn').disabled = game.getHistory().length === 0;
    const active = status.check ? 'Шах' : 'Партия началась';
    statusTitle.textContent = status.over ? (status.type === 'checkmate' ? 'Мат — партия завершена' : 'Партия завершена') : status.check ? 'Король под шахом' : active;
    statusText.textContent = status.message;
    $('statusSymbol').textContent = status.type === 'checkmate' ? '♛' : status.type === 'stalemate' || status.over ? '½' : status.check ? '!' : '♟';
    $('statusCard').classList.toggle('is-over', status.over);
    const live = document.querySelector('.live-badge');
    live.innerHTML = status.over ? 'ЗАВЕРШЕНА' : '<i></i> ИДЁТ';
    live.style.color = status.over ? '#d4c99d' : '';
  }

  function renderCaptured() {
    const captured = { w: [], b: [] };
    for (const move of game.getHistory()) if (move.captured) captured[move.color].push(move.captured);
    $('whiteCaptured').textContent = captured.w.map(t => GLYPHS.b[t]).join('');
    $('blackCaptured').textContent = captured.b.map(t => GLYPHS.w[t]).join('');
  }

  function renderAll() { renderBoard(); renderMoves(); renderStatus(); renderCaptured(); }


  const PIECE_VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
  function evaluatePosition() {
    const board = game.getBoard();
    let score = 0;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const p = board[r][c]; if (!p) continue;
      const color = p === p.toUpperCase() ? 'w' : 'b';
      const type = p.toLowerCase();
      let value = PIECE_VALUES[type];
      if (type === 'p') value += (color === 'w' ? 6-r : r-1) * 7;
      if (type === 'n' || type === 'b') value += (3.5-Math.abs(3.5-r)) * 5 + (3.5-Math.abs(3.5-c)) * 5;
      score += color === 'w' ? value : -value;
    }
    return score;
  }
  function minimax(depth, alpha, beta, perspective) {
    const status = game.getStatus();
    if (status.over) {
      if (status.winner === null) return 0;
      return status.winner === perspective ? 100000 + depth : -100000 - depth;
    }
    if (depth <= 0) {
      const score = evaluatePosition();
      return perspective === 'w' ? score : -score;
    }
    const moves = game.getLegalMoves();
    const maximizing = game.getTurn() === perspective;
    let best = maximizing ? -Infinity : Infinity;
    for (const move of moves) {
      game.move(move.from, move.to, move.promotion || 'q');
      const score = minimax(depth - 1, alpha, beta, perspective);
      game.undo();
      if (maximizing) { best = Math.max(best, score); alpha = Math.max(alpha, best); }
      else { best = Math.min(best, score); beta = Math.min(beta, best); }
      if (beta <= alpha) break;
    }
    return best;
  }
  function chooseComputerMove() {
    const aiColor = humanColor === 'w' ? 'b' : 'w';
    const moves = game.getLegalMoves();
    if (!moves.length) return null;
    let bestScore = -Infinity, bestMoves = [];
    for (const move of moves) {
      game.move(move.from, move.to, move.promotion || 'q');
      const score = minimax(aiDepth - 1, -Infinity, Infinity, aiColor);
      game.undo();
      if (score > bestScore) { bestScore = score; bestMoves = [move]; }
      else if (score === bestScore) bestMoves.push(move);
    }
    return bestMoves[Math.floor(Math.random() * bestMoves.length)];
  }
  function scheduleAI() {
    clearTimeout(aiTimer);
    if (!aiEnabled || game.getTurn() === humanColor || game.getStatus().over) return;
    aiThinking = true;
    renderStatus();
    $('statusTitle').textContent = 'Компьютер думает…';
    $('statusText').textContent = 'Подбирает ход.';
    aiTimer = setTimeout(() => {
      try {
        const move = chooseComputerMove();
        aiThinking = false;
        if (move) makeMove(move.from, move.to, move.promotion || 'q');
      } catch (error) {
        aiThinking = false;
        showToast('Ошибка компьютерного хода: ' + error.message);
        renderAll();
      }
    }, 80);
  }
  $('aiToggle').addEventListener('change', event => {
    aiEnabled = event.target.checked;
    $('aiOptions').hidden = !aiEnabled;
    $('modeHeading').textContent = aiEnabled ? 'Игра против компьютера' : 'Игра вдвоём';
    $('modeDescription').textContent = aiEnabled ? 'Вы против встроенного шахматного соперника' : 'Два игрока · одно устройство';
    humanColor = $('humanColor').value;
    aiDepth = Number($('aiDifficulty').value);
    clearTimeout(aiTimer); aiThinking = false;
    if (game.getHistory().length && !window.confirm('Сменить режим и начать новую партию?')) {
      event.target.checked = !aiEnabled; aiEnabled = !aiEnabled;
      $('aiOptions').hidden = !aiEnabled;
      $('modeHeading').textContent = aiEnabled ? 'Игра против компьютера' : 'Игра вдвоём';
      $('modeDescription').textContent = aiEnabled ? 'Вы против встроенного шахматного соперника' : 'Два игрока · одно устройство';
      return;
    }
    game.reset(); selected = null; legalTargets = []; renderAll(); scheduleAI();
  });
  $('humanColor').addEventListener('change', event => {
    humanColor = event.target.value; game.reset(); selected = null; legalTargets = []; renderAll(); scheduleAI();
  });
  $('aiDifficulty').addEventListener('change', event => { aiDepth = Number(event.target.value); });

  $('undoBtn').addEventListener('click', () => {
    clearTimeout(aiTimer); aiThinking = false;
    const record = game.undo();
    if (!record) return;
    selected = null; legalTargets = []; renderAll(); maybeSound(340, .06); showToast(`Отменён ход ${record.san}`); scheduleAI();
  });
  $('newGameBtn').addEventListener('click', () => {
    if (game.getHistory().length && !window.confirm('Начать новую партию? Текущая партия будет сброшена.')) return;
    clearTimeout(aiTimer); aiThinking = false; game.reset(); selected = null; legalTargets = []; closePromotion(); renderAll(); maybeSound(430, .07); showToast('Новая партия началась. Ход белых.'); scheduleAI();
  });
  $('flipBtn').addEventListener('click', () => { flipped = !flipped; renderBoard(); $('flipBtn').classList.toggle('active', flipped); });
  $('coordsBtn').addEventListener('click', () => {
    showCoords = !showCoords; $('coordsBtn').setAttribute('aria-pressed', String(showCoords)); renderBoard();
  });
  $('soundBtn').addEventListener('click', () => {
    soundOn = !soundOn; $('soundBtn').setAttribute('aria-pressed', String(soundOn)); $('soundIcon').textContent = soundOn ? '♫' : '♪';
    showToast(soundOn ? 'Звук включён' : 'Звук выключен'); if (soundOn) maybeSound();
  });
  $('themeBtn').addEventListener('click', () => {
    themeIndex = (themeIndex + 1) % themes.length;
    if (themes[themeIndex] === 'classic') document.body.removeAttribute('data-theme');
    else document.body.dataset.theme = themes[themeIndex];
    $('themeBtn').title = `Тема доски: ${themeNames[themeIndex]}`;
    showToast(`Тема доски: ${themeNames[themeIndex]}`);
  });
  $('hintsToggle').addEventListener('change', event => { showHints = event.target.checked; renderBoard(); });
  $('lastMoveToggle').addEventListener('change', event => { showLastMove = event.target.checked; renderBoard(); });
  $('promotionCancel').addEventListener('click', () => { closePromotion(); renderBoard(); });
  $('promotionModal').addEventListener('click', event => { if (event.target === $('promotionModal')) { closePromotion(); renderBoard(); } });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !$('promotionModal').hidden) { closePromotion(); renderBoard(); }
  });

  renderAll();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js').catch(() => {}));
  }
})();
