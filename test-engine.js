const assert = require('node:assert/strict');
const { ChessGame } = require('./chess-engine.js');
let passed = 0;
function test(name, fn) { try { fn(); passed++; console.log('✓ ' + name); } catch (e) { console.error('✗ ' + name + '\n  ' + e.stack); process.exitCode = 1; } }
function play(g, from, to, promo) { return g.move(from, to, promo); }

test('начальная позиция содержит 20 легальных ходов', () => {
  const g = new ChessGame(); assert.equal(g.getLegalMoves().length, 20);
});
test('обычный ход меняет очередь и FEN', () => {
  const g = new ChessGame(); play(g, 'e2', 'e4'); assert.equal(g.getTurn(), 'b'); assert.match(g.getFEN(), / b KQkq e3 0 1$/);
});
test('запрещает ход, который открывает собственного короля', () => {
  const g = new ChessGame('k3r3/8/8/8/8/8/4R3/4K3 w - - 0 1');
  assert.equal(g.getLegalMoves('e2').some(m => m.to === 'd2'), false);
});
test('рокировка на обе стороны доступна и перемещает ладью', () => {
  const g = new ChessGame('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert(g.getLegalMoves('e1').some(m => m.to === 'g1' && m.castle === 'k'));
  play(g, 'e1', 'g1'); assert.equal(g.getPiece('f1').type, 'r'); assert.equal(g.getPiece('g1').type, 'k');
  assert.equal(g.getFEN().split(' ')[2], 'kq');
});
test('рокировка запрещена через атакованное поле', () => {
  const g = new ChessGame('r3k2r/8/8/8/8/5r2/8/R3K2R w KQkq - 0 1');
  assert.equal(g.getLegalMoves('e1').some(m => m.to === 'g1'), false);
});
test('взятие на проходе работает', () => {
  const g = new ChessGame();
  play(g, 'e2', 'e4'); play(g, 'a7', 'a6'); play(g, 'e4', 'e5'); play(g, 'd7', 'd5');
  assert(g.getLegalMoves('e5').some(m => m.to === 'd6' && m.enPassant));
  play(g, 'e5', 'd6'); assert.equal(g.getPiece('d5'), null); assert.equal(g.getPiece('d6').type, 'p');
});
test('превращение пешки в выбранную фигуру работает', () => {
  const g = new ChessGame('7k/P7/8/8/8/8/8/7K w - - 0 1');
  assert.equal(g.getLegalMoves('a7').filter(m => m.to === 'a8').length, 4);
  play(g, 'a7', 'a8', 'n'); assert.equal(g.getPiece('a8').type, 'n');
});
test('мат определяется корректно (мат в два хода, Фуллс-мат)', () => {
  const g = new ChessGame(); play(g,'f2','f3'); play(g,'e7','e5'); play(g,'g2','g4');
  const rec = play(g,'d8','h4'); assert(rec.san.endsWith('#')); assert.equal(g.getStatus().type, 'checkmate');
});
test('пат определяется корректно', () => {
  const g = new ChessGame('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.equal(g.getStatus().type, 'stalemate');
});
test('троекратное повторение определяется', () => {
  const g = new ChessGame();
  for (let i = 0; i < 2; i++) { play(g,'g1','f3'); play(g,'g8','f6'); play(g,'f3','g1'); play(g,'f6','g8'); }
  assert.equal(g.getStatus().type, 'repetition');
});
test('отмена хода восстанавливает позицию', () => {
  const g = new ChessGame(); const before = g.getFEN(); play(g,'e2','e4'); g.undo(); assert.equal(g.getFEN(), before); assert.equal(g.getHistory().length, 0);
});
test('короля нельзя съесть', () => {
  const g = new ChessGame('4k3/8/8/8/8/8/4R3/4K3 w - - 0 1');
  assert.equal(g.getLegalMoves('e2').some(m => m.to === 'e8'), false);
});
test('взятие на проходе не снимает связку с короля', () => {
  const g = new ChessGame('k3r3/8/8/3pPp2/8/8/8/4K3 w - f6 0 1');
  assert.equal(g.getLegalMoves('e5').some(m => m.to === 'f6'), false);
});
test('ничья по правилу 50 ходов распознаётся', () => {
  const g = new ChessGame('7k/8/8/8/8/8/8/R3K3 w - - 100 51');
  assert.equal(g.getStatus().type, 'fifty-move');
});
test('недостаточный материал распознаётся', () => {
  const g = new ChessGame('7k/8/8/8/8/8/8/4K3 w - - 0 1');
  assert.equal(g.getStatus().type, 'insufficient');
});
function perft(position, depth) {
  if (depth === 0) return 1;
  let nodes = 0;
  for (const move of position.getLegalMoves()) {
    const next = new ChessGame(position.getFEN());
    next.move(move.from, move.to, move.promotion || 'q');
    nodes += perft(next, depth - 1);
  }
  return nodes;
}
test('контрольная perft-проверка начальной позиции: глубина 3 = 8902', () => {
  assert.equal(perft(new ChessGame(), 3), 8902);
});
test('контрольная perft-проверка Kiwipete: глубина 2 = 2039', () => {
  const fen = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
  assert.equal(perft(new ChessGame(fen), 2), 2039);
});
console.log(`\nРезультат: ${passed}/17 тестов пройдено.`);
