/* ChessRealm-v v0.3.0 — локальный движок классических шахмат.
 * Правила реализованы отдельно от интерфейса, без внешних зависимостей.
 */
(function (root) {
  'use strict';

  const FILES = 'abcdefgh';
  const PROMOTIONS = ['q', 'r', 'b', 'n'];
  const KNIGHT_STEPS = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  const KING_STEPS = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
  const BISHOP_DIRS = [[-1,-1],[-1,1],[1,-1],[1,1]];
  const ROOK_DIRS = [[-1,0],[1,0],[0,-1],[0,1]];
  const ALL_DIRS = BISHOP_DIRS.concat(ROOK_DIRS);

  function inside(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }
  function colorOf(piece) { return piece === piece.toUpperCase() ? 'w' : 'b'; }
  function typeOf(piece) { return piece.toLowerCase(); }
  function opposite(color) { return color === 'w' ? 'b' : 'w'; }
  function squareName(r, c) { return FILES[c] + (8 - r); }
  function parseSquare(square) {
    if (typeof square !== 'string' || !/^[a-h][1-8]$/.test(square)) return null;
    return { r: 8 - Number(square[1]), c: FILES.indexOf(square[0]) };
  }
  function cloneBoard(board) { return board.map(row => row.slice()); }
  function cloneState(s) {
    return {
      board: cloneBoard(s.board), turn: s.turn, castling: s.castling,
      ep: s.ep ? { r: s.ep.r, c: s.ep.c } : null,
      halfmove: s.halfmove, fullmove: s.fullmove
    };
  }

  function initialState() {
    return {
      board: [
        ['r','n','b','q','k','b','n','r'],
        ['p','p','p','p','p','p','p','p'],
        [null,null,null,null,null,null,null,null],
        [null,null,null,null,null,null,null,null],
        [null,null,null,null,null,null,null,null],
        [null,null,null,null,null,null,null,null],
        ['P','P','P','P','P','P','P','P'],
        ['R','N','B','Q','K','B','N','R']
      ], turn: 'w', castling: 'KQkq', ep: null, halfmove: 0, fullmove: 1
    };
  }

  function findKing(state, color) {
    const king = color === 'w' ? 'K' : 'k';
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      if (state.board[r][c] === king) return { r, c };
    }
    return null;
  }

  function isSquareAttacked(state, targetR, targetC, byColor) {
    const b = state.board;
    // Пешки: проверяем клетки, с которых пешка атакует целевую клетку.
    const pawn = byColor === 'w' ? 'P' : 'p';
    const pawnSourceR = targetR + (byColor === 'w' ? 1 : -1);
    for (const dc of [-1, 1]) {
      const sc = targetC + dc;
      if (inside(pawnSourceR, sc) && b[pawnSourceR][sc] === pawn) return true;
    }
    // Кони.
    const knight = byColor === 'w' ? 'N' : 'n';
    for (const [dr, dc] of KNIGHT_STEPS) {
      const r = targetR + dr, c = targetC + dc;
      if (inside(r, c) && b[r][c] === knight) return true;
    }
    // Король.
    const king = byColor === 'w' ? 'K' : 'k';
    for (const [dr, dc] of KING_STEPS) {
      const r = targetR + dr, c = targetC + dc;
      if (inside(r, c) && b[r][c] === king) return true;
    }
    // Ладьи, слоны и ферзи.
    for (const [dr, dc] of ALL_DIRS) {
      let r = targetR + dr, c = targetC + dc;
      while (inside(r, c)) {
        const piece = b[r][c];
        if (piece) {
          if (colorOf(piece) === byColor) {
            const type = typeOf(piece);
            const diagonal = dr !== 0 && dc !== 0;
            if (type === 'q' || (diagonal && type === 'b') || (!diagonal && type === 'r')) return true;
          }
          break;
        }
        r += dr; c += dc;
      }
    }
    return false;
  }

  function inCheck(state, color) {
    const king = findKing(state, color);
    return king ? isSquareAttacked(state, king.r, king.c, opposite(color)) : true;
  }

  function pushMove(moves, fr, fc, tr, tc, extra = {}) {
    moves.push({ from: squareName(fr, fc), to: squareName(tr, tc), ...extra });
  }

  function pseudoMoves(state, fromSquare) {
    const parsed = fromSquare ? parseSquare(fromSquare) : null;
    if (fromSquare && !parsed) return [];
    const moves = [], b = state.board, color = state.turn;
    const startR = parsed ? parsed.r : 0, endR = parsed ? parsed.r + 1 : 8;
    const startC = parsed ? parsed.c : 0, endC = parsed ? parsed.c + 1 : 8;
    for (let r = startR; r < endR; r++) for (let c = startC; c < endC; c++) {
      const piece = b[r][c];
      if (!piece || colorOf(piece) !== color) continue;
      const type = typeOf(piece);
      if (type === 'p') {
        const dir = color === 'w' ? -1 : 1;
        const start = color === 'w' ? 6 : 1;
        const promoteRow = color === 'w' ? 0 : 7;
        const nr = r + dir;
        if (inside(nr, c) && !b[nr][c]) {
          if (nr === promoteRow) PROMOTIONS.forEach(p => pushMove(moves, r, c, nr, c, { promotion: p }));
          else {
            pushMove(moves, r, c, nr, c);
            const nnr = r + dir * 2;
            if (r === start && !b[nnr][c]) pushMove(moves, r, c, nnr, c, { doublePawn: true });
          }
        }
        for (const dc of [-1, 1]) {
          const nc = c + dc, cr = r + dir;
          if (!inside(cr, nc)) continue;
          const target = b[cr][nc];
          if (target && colorOf(target) !== color && typeOf(target) !== 'k') {
            if (cr === promoteRow) PROMOTIONS.forEach(p => pushMove(moves, r, c, cr, nc, { promotion: p }));
            else pushMove(moves, r, c, cr, nc);
          } else if (state.ep && state.ep.r === cr && state.ep.c === nc) {
            pushMove(moves, r, c, cr, nc, { enPassant: true });
          }
        }
      } else if (type === 'n') {
        for (const [dr, dc] of KNIGHT_STEPS) {
          const tr = r + dr, tc = c + dc;
          if (!inside(tr, tc)) continue;
          const target = b[tr][tc];
          if (!target || (colorOf(target) !== color && typeOf(target) !== 'k')) pushMove(moves, r, c, tr, tc);
        }
      } else if (type === 'k') {
        for (const [dr, dc] of KING_STEPS) {
          const tr = r + dr, tc = c + dc;
          if (!inside(tr, tc)) continue;
          const target = b[tr][tc];
          if (!target || (colorOf(target) !== color && typeOf(target) !== 'k')) pushMove(moves, r, c, tr, tc);
        }
        // Рокировка: король не под шахом и не проходит через атакованное поле.
        const homeR = color === 'w' ? 7 : 0;
        const enemy = opposite(color);
        if (r === homeR && c === 4 && !inCheck(state, color)) {
          const kingSide = color === 'w' ? 'K' : 'k';
          const queenSide = color === 'w' ? 'Q' : 'q';
          if (state.castling.includes(kingSide) && !b[homeR][5] && !b[homeR][6] &&
              b[homeR][7] === (color === 'w' ? 'R' : 'r') &&
              !isSquareAttacked(state, homeR, 5, enemy) && !isSquareAttacked(state, homeR, 6, enemy)) {
            pushMove(moves, r, c, homeR, 6, { castle: 'k' });
          }
          if (state.castling.includes(queenSide) && !b[homeR][1] && !b[homeR][2] && !b[homeR][3] &&
              b[homeR][0] === (color === 'w' ? 'R' : 'r') &&
              !isSquareAttacked(state, homeR, 3, enemy) && !isSquareAttacked(state, homeR, 2, enemy)) {
            pushMove(moves, r, c, homeR, 2, { castle: 'q' });
          }
        }
      } else {
        const dirs = type === 'b' ? BISHOP_DIRS : type === 'r' ? ROOK_DIRS : ALL_DIRS;
        for (const [dr, dc] of dirs) {
          let tr = r + dr, tc = c + dc;
          while (inside(tr, tc)) {
            const target = b[tr][tc];
            if (!target) pushMove(moves, r, c, tr, tc);
            else {
              if (colorOf(target) !== color && typeOf(target) !== 'k') pushMove(moves, r, c, tr, tc);
              break;
            }
            tr += dr; tc += dc;
          }
        }
      }
    }
    return moves;
  }

  function updateCastlingRights(state, from, to, moving, captured) {
    let rights = state.castling;
    const remove = chars => { for (const ch of chars) rights = rights.replace(ch, ''); };
    if (moving === 'K') remove('KQ');
    if (moving === 'k') remove('kq');
    if (from === 'a1' || to === 'a1' && captured === 'R') remove('Q');
    if (from === 'h1' || to === 'h1' && captured === 'R') remove('K');
    if (from === 'a8' || to === 'a8' && captured === 'r') remove('q');
    if (from === 'h8' || to === 'h8' && captured === 'r') remove('k');
    state.castling = rights || '-';
  }

  function applyRaw(state, move) {
    const from = parseSquare(move.from), to = parseSquare(move.to);
    const moving = state.board[from.r][from.c];
    let captured = state.board[to.r][to.c];
    if (move.enPassant) {
      const capR = to.r + (colorOf(moving) === 'w' ? 1 : -1);
      captured = state.board[capR][to.c];
      state.board[capR][to.c] = null;
    }
    updateCastlingRights(state, move.from, move.to, moving, captured);
    state.board[from.r][from.c] = null;
    let placed = moving;
    if (move.promotion) placed = colorOf(moving) === 'w' ? move.promotion.toUpperCase() : move.promotion.toLowerCase();
    state.board[to.r][to.c] = placed;
    if (move.castle) {
      const row = from.r;
      if (move.castle === 'k') {
        state.board[row][5] = state.board[row][7]; state.board[row][7] = null;
      } else {
        state.board[row][3] = state.board[row][0]; state.board[row][0] = null;
      }
    }
    state.ep = null;
    if (typeOf(moving) === 'p' && Math.abs(to.r - from.r) === 2) {
      state.ep = { r: (from.r + to.r) / 2, c: from.c };
    }
    state.halfmove = typeOf(moving) === 'p' || captured ? 0 : state.halfmove + 1;
    if (state.turn === 'b') state.fullmove += 1;
    state.turn = opposite(state.turn);
  }

  function legalMoves(state, fromSquare) {
    const color = state.turn;
    return pseudoMoves(state, fromSquare).filter(move => {
      const next = cloneState(state);
      applyRaw(next, move);
      return !inCheck(next, color);
    });
  }

  function boardToFen(board) {
    return board.map(row => {
      let out = '', empty = 0;
      for (const p of row) {
        if (!p) empty++;
        else { if (empty) { out += empty; empty = 0; } out += p; }
      }
      if (empty) out += empty;
      return out;
    }).join('/');
  }

  function positionKey(state) {
    // Поле en-passant учитывается только если такой взятие реально доступно.
    let epPart = '-';
    if (state.ep) {
      const color = state.turn, dir = color === 'w' ? 1 : -1;
      for (const dc of [-1, 1]) {
        const r = state.ep.r + dir, c = state.ep.c + dc;
        if (!inside(r, c)) continue;
        const pawn = state.board[r][c];
        if (pawn && colorOf(pawn) === color && typeOf(pawn) === 'p') {
          const candidate = { from: squareName(r,c), to: squareName(state.ep.r,state.ep.c), enPassant: true };
          const next = cloneState(state); applyRaw(next, candidate);
          if (!inCheck(next, color)) { epPart = squareName(state.ep.r,state.ep.c); break; }
        }
      }
    }
    return boardToFen(state.board) + ' ' + state.turn + ' ' + state.castling + ' ' + epPart;
  }

  function insufficientMaterial(board) {
    const pieces = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && typeOf(p) !== 'k') pieces.push({ type: typeOf(p), color: colorOf(p), squareColor: (r + c) % 2 });
    }
    if (pieces.length === 0) return true;
    if (pieces.length === 1 && (pieces[0].type === 'b' || pieces[0].type === 'n')) return true;
    if (pieces.every(p => p.type === 'b') && pieces.every(p => p.squareColor === pieces[0].squareColor)) return true;
    return false;
  }

  class ChessGame {
    constructor(fen) {
      this.state = initialState();
      this.history = [];
      this.repetitions = new Map();
      if (fen) this.loadFEN(fen);
      else this._recordPosition();
    }

    _recordPosition() {
      const key = positionKey(this.state);
      this.repetitions.set(key, (this.repetitions.get(key) || 0) + 1);
    }

    reset() {
      this.state = initialState(); this.history = []; this.repetitions = new Map(); this._recordPosition();
      return this.getStatus();
    }

    loadFEN(fen) {
      const parts = String(fen).trim().split(/\s+/);
      if (parts.length < 4) throw new Error('Некорректная FEN-позиция.');
      const rows = parts[0].split('/');
      if (rows.length !== 8) throw new Error('В FEN должно быть 8 горизонталей.');
      const board = rows.map(row => {
        const out = [];
        for (const ch of row) {
          if (/^[1-8]$/.test(ch)) for (let i = 0; i < Number(ch); i++) out.push(null);
          else if (/^[prnbqkPRNBQK]$/.test(ch)) out.push(ch);
          else throw new Error('Неизвестный символ в FEN.');
        }
        if (out.length !== 8) throw new Error('Некорректная ширина горизонтали FEN.');
        return out;
      });
      const kings = { w: 0, b: 0 };
      board.flat().forEach(p => { if (p === 'K') kings.w++; if (p === 'k') kings.b++; });
      if (kings.w !== 1 || kings.b !== 1) throw new Error('В позиции должен быть ровно один король каждого цвета.');
      const turn = parts[1];
      if (turn !== 'w' && turn !== 'b') throw new Error('Некорректная очередь хода в FEN.');
      const castling = parts[2] === '-' ? '-' : parts[2].replace(/[^KQkq]/g, '');
      const ep = parts[3] === '-' ? null : parseSquare(parts[3]);
      if (parts[3] !== '-' && !ep) throw new Error('Некорректное поле en-passant в FEN.');
      this.state = {
        board, turn, castling: castling || '-', ep,
        halfmove: Number(parts[4] || 0), fullmove: Number(parts[5] || 1)
      };
      if (!Number.isInteger(this.state.halfmove) || this.state.halfmove < 0 || !Number.isInteger(this.state.fullmove) || this.state.fullmove < 1) throw new Error('Некорректные счётчики FEN.');
      this.history = []; this.repetitions = new Map(); this._recordPosition();
      return true;
    }

    getPiece(square) {
      const pos = parseSquare(square); if (!pos) return null;
      const p = this.state.board[pos.r][pos.c];
      return p ? { symbol: p, type: typeOf(p), color: colorOf(p) } : null;
    }

    getBoard() { return this.state.board.map(row => row.slice()); }
    getTurn() { return this.state.turn; }
    getLegalMoves(fromSquare) { return legalMoves(this.state, fromSquare); }
    isCheck(color = this.state.turn) { return inCheck(this.state, color); }
    getFEN() {
      return [boardToFen(this.state.board), this.state.turn, this.state.castling,
        this.state.ep ? squareName(this.state.ep.r, this.state.ep.c) : '-', this.state.halfmove, this.state.fullmove].join(' ');
    }

    _san(move, candidates) {
      const from = parseSquare(move.from), to = parseSquare(move.to);
      const piece = this.state.board[from.r][from.c], type = typeOf(piece);
      if (move.castle === 'k') return 'O-O';
      if (move.castle === 'q') return 'O-O-O';
      const capture = !!this.state.board[to.r][to.c] || !!move.enPassant;
      let san = '';
      if (type === 'p') {
        if (capture) san += FILES[from.c] + 'x';
      } else {
        san += type.toUpperCase();
        const rivals = candidates.filter(m => m.to === move.to && m.from !== move.from &&
          typeOf(this.state.board[parseSquare(m.from).r][parseSquare(m.from).c]) === type);
        if (rivals.length) {
          const sameFile = rivals.some(m => parseSquare(m.from).c === from.c);
          const sameRank = rivals.some(m => parseSquare(m.from).r === from.r);
          if (!sameFile) san += FILES[from.c];
          else if (!sameRank) san += String(8 - from.r);
          else san += FILES[from.c] + String(8 - from.r);
        }
        if (capture) san += 'x';
      }
      san += squareName(to.r, to.c);
      if (move.promotion) san += '=' + move.promotion.toUpperCase();
      return san;
    }

    move(fromSquare, toSquare, promotion = 'q') {
      if (this.getStatus().over) throw new Error('Партия уже завершена.');
      const from = parseSquare(fromSquare), to = parseSquare(toSquare);
      if (!from || !to) throw new Error('Некорректная клетка.');
      const candidates = legalMoves(this.state, fromSquare);
      let move = candidates.find(m => m.to === toSquare && (m.promotion || null) === (promotion || null));
      if (!move) move = candidates.find(m => m.to === toSquare && !m.promotion);
      if (!move) throw new Error('Недопустимый ход.');
      const before = cloneState(this.state);
      const san = this._san(move, candidates);
      const moving = this.state.board[from.r][from.c];
      const captured = move.enPassant ? (this.state.turn === 'w' ? 'p' : 'P') : this.state.board[to.r][to.c];
      applyRaw(this.state, move);
      const afterCheck = inCheck(this.state, this.state.turn);
      const nextMoves = legalMoves(this.state);
      const mate = afterCheck && nextMoves.length === 0;
      const finalSan = san + (mate ? '#' : afterCheck ? '+' : '');
      const record = {
        color: before.turn, fullmove: before.fullmove, from: fromSquare, to: toSquare,
        piece: typeOf(moving), captured: captured ? typeOf(captured) : null,
        promotion: move.promotion || null, san: finalSan, fen: this.getFEN()
      };
      this.history.push({ before, record });
      this._recordPosition();
      return record;
    }

    undo() {
      if (!this.history.length) return null;
      const currentKey = positionKey(this.state);
      const count = this.repetitions.get(currentKey) || 0;
      if (count <= 1) this.repetitions.delete(currentKey); else this.repetitions.set(currentKey, count - 1);
      const entry = this.history.pop();
      this.state = entry.before;
      return entry.record;
    }

    getHistory() { return this.history.map(h => ({ ...h.record })); }

    getStatus() {
      const check = inCheck(this.state, this.state.turn);
      const moves = legalMoves(this.state);
      if (moves.length === 0) {
        if (check) return { over: true, type: 'checkmate', winner: opposite(this.state.turn), check: true, message: `Мат. Победили ${opposite(this.state.turn) === 'w' ? 'белые' : 'чёрные'}.` };
        return { over: true, type: 'stalemate', winner: null, check: false, message: 'Пат. Ничья.' };
      }
      const repCount = this.repetitions.get(positionKey(this.state)) || 0;
      if (repCount >= 3) return { over: true, type: 'repetition', winner: null, check, message: 'Ничья: троекратное повторение позиции.' };
      if (this.state.halfmove >= 100) return { over: true, type: 'fifty-move', winner: null, check, message: 'Ничья: правило 50 ходов.' };
      if (insufficientMaterial(this.state.board)) return { over: true, type: 'insufficient', winner: null, check, message: 'Ничья: недостаточно материала для мата.' };
      return { over: false, type: check ? 'check' : 'playing', winner: null, check,
        message: check ? 'Шах!' : `Ход ${this.state.turn === 'w' ? 'белых' : 'чёрных'}.` };
    }
  }

  root.ChessRealmVEngine = { ChessGame, squareName, parseSquare };
  if (typeof module !== 'undefined' && module.exports) module.exports = { ChessGame, squareName, parseSquare };
})(typeof globalThis !== 'undefined' ? globalThis : window);
