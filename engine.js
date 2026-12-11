/* Motor local: negamax + alpha-beta + quiescence + PST corrigidas. */
(function () {
  'use strict';

  const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
  const INF = 1e6;
  const MATE = 100000;

  const KNIGHT = [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]];
  const BISHOP = [[1,1],[1,-1],[-1,-1],[-1,1]];
  const ROOK   = [[1,0],[-1,0],[0,1],[0,-1]];
  const KING   = BISHOP.concat(ROOK);

  /* Tabelas com indice 0 = a1 (linha 1 primeiro). */
  const PST = {
    p: [  0,  0,  0,  0,  0,  0,  0,  0,
          5, 10, 10,-20,-20, 10, 10,  5,
          5, -5,-10,  0,  0,-10, -5,  5,
          0,  0,  0, 20, 20,  0,  0,  0,
          5,  5, 10, 25, 25, 10,  5,  5,
         10, 10, 20, 30, 30, 20, 10, 10,
         50, 50, 50, 50, 50, 50, 50, 50,
          0,  0,  0,  0,  0,  0,  0,  0 ],
    n: [-50,-40,-30,-30,-30,-30,-40,-50,
        -40,-20,  0,  0,  0,  0,-20,-40,
        -30,  0, 10, 15, 15, 10,  0,-30,
        -30,  5, 15, 20, 20, 15,  5,-30,
        -30,  0, 15, 20, 20, 15,  0,-30,
        -30,  5, 10, 15, 15, 10,  5,-30,
        -40,-20,  0,  5,  5,  0,-20,-40,
        -50,-40,-30,-30,-30,-30,-40,-50],
    b: [-20,-10,-10,-10,-10,-10,-10,-20,
        -10,  5,  0,  0,  0,  0,  5,-10,
        -10, 10, 10, 10, 10, 10, 10,-10,
        -10,  0, 10, 10, 10, 10,  0,-10,
        -10,  5,  5, 10, 10,  5,  5,-10,
        -10,  0,  5, 10, 10,  5,  0,-10,
        -10,  0,  0,  0,  0,  0,  0,-10,
        -20,-10,-10,-10,-10,-10,-10,-20],
    r: [  0,  0,  0,  5,  5,  0,  0,  0,
         -5,  0,  0,  0,  0,  0,  0, -5,
         -5,  0,  0,  0,  0,  0,  0, -5,
         -5,  0,  0,  0,  0,  0,  0, -5,
         -5,  0,  0,  0,  0,  0,  0, -5,
         -5,  0,  0,  0,  0,  0,  0, -5,
          5, 10, 10, 10, 10, 10, 10,  5,
          0,  0,  0,  0,  0,  0,  0,  0],
    q: [-20,-10,-10, -5, -5,-10,-10,-20,
        -10,  0,  5,  0,  0,  0,  0,-10,
        -10,  5,  5,  5,  5,  5,  0,-10,
          0,  0,  5,  5,  5,  5,  0, -5,
         -5,  0,  5,  5,  5,  5,  0, -5,
        -10,  0,  5,  5,  5,  5,  0,-10,
        -10,  0,  0,  0,  0,  0,  0,-10,
        -20,-10,-10, -5, -5,-10,-10,-20],
    k: [ 20, 30, 10,  0,  0, 10, 30, 20,
         20, 20,  0,  0,  0,  0, 20, 20,
        -10,-20,-20,-20,-20,-20,-20,-10,
        -20,-30,-30,-40,-40,-30,-30,-20,
        -30,-40,-40,-50,-50,-40,-40,-30,
        -30,-40,-40,-50,-50,-40,-40,-30,
        -30,-40,-40,-50,-50,-40,-40,-30,
        -30,-40,-40,-50,-50,-40,-40,-30],
    ke:[ -50,-40,-30,-20,-20,-30,-40,-50,
         -30,-20,-10,  0,  0,-10,-20,-30,
         -30,-10, 20, 30, 30, 20,-10,-30,
         -30,-10, 30, 40, 40, 30,-10,-30,
         -30,-10, 30, 40, 40, 30,-10,-30,
         -30,-10, 20, 30, 30, 20,-10,-30,
         -30,-30,  0,  0,  0,  0,-30,-30,
         -50,-30,-30,-30,-30,-30,-30,-50]
  };

  const fileOf = i => i & 7;
  const rankOf = i => i >> 3;
  const sq = (f, r) => r * 8 + f;
  const colorOf = p => (p === p.toUpperCase() ? 'w' : 'b');
  const other = c => (c === 'w' ? 'b' : 'w');
  const ABORT = { abort: true };
  let deadline = 0;

  function checkTime() { if (Date.now() > deadline) throw ABORT; }

  function parseFEN(fen) {
    const parts = fen.trim().split(/\s+/);
    const board = new Array(64).fill('');
    let i = 56;
    for (const ch of parts[0]) {
      if (ch === '/') i -= 16;
      else if (/\d/.test(ch)) i += parseInt(ch, 10);
      else board[i++] = ch;
    }
    const cast = parts[2] || '-';
    let ep = null;
    if (parts[3] && parts[3] !== '-') {
      ep = sq(parts[3].charCodeAt(0) - 97, parseInt(parts[3][1], 10) - 1);
    }
    return { board, turn: parts[1] === 'b' ? 'b' : 'w', castling: cast, ep, halfmove: 0 };
  }

  function genMoves(st, capturesOnly) {
    const moves = [];
    const me = st.turn;
    const opp = other(me);
    const push = (from, to, promo, flags) =>
      moves.push({ from, to, promo: promo || null, flags: flags || 0 });

    for (let from = 0; from < 64; from++) {
      const p = st.board[from];
      if (!p || colorOf(p) !== me) continue;
      const t = p.toLowerCase();
      const f = fileOf(from), r = rankOf(from);

      if (t === 'p') {
        const dir = me === 'w' ? 1 : -1;
        const startRank = me === 'w' ? 1 : 6;
        const promoRank = me === 'w' ? 7 : 0;

        const nr1 = r + dir;
        if (nr1 >= 0 && nr1 < 8) {
          const one = sq(f, nr1);
          if (!st.board[one]) {
            if (nr1 === promoRank) {
              for (const pr of ['q', 'r', 'b', 'n']) push(from, one, pr, 0);
            } else if (!capturesOnly) {
              push(from, one, null, 0);
              const nr2 = r + 2 * dir;
              if (r === startRank && !st.board[sq(f, nr2)]) push(from, sq(f, nr2), null, 2);
            }
          }
          for (const df of [-1, 1]) {
            const nf = f + df;
            if (nf < 0 || nf > 7) continue;
            const to = sq(nf, nr1);
            const target = st.board[to];
            if (target && colorOf(target) === opp) {
              if (nr1 === promoRank) {
                for (const pr of ['q', 'r', 'b', 'n']) push(from, to, pr, 1);
              } else push(from, to, null, 1);
            } else if (!target && st.ep === to) {
              push(from, to, null, 4);
            }
          }
        }
      } else if (t === 'n' || t === 'k') {
        const dirs = t === 'n' ? KNIGHT : KING;
        for (const [df, dr] of dirs) {
          const nf = f + df, nr = r + dr;
          if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
          const to = sq(nf, nr);
          const target = st.board[to];
          if (target && colorOf(target) === me) continue;
          if (capturesOnly && !target) continue;
          push(from, to, null, target ? 1 : 0);
        }
      } else {
        const dirs = t === 'b' ? BISHOP : t === 'r' ? ROOK : KING;
        for (const [df, dr] of dirs) {
          let nf = f + df, nr = r + dr;
          while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
            const to = sq(nf, nr);
            const target = st.board[to];
            if (target) {
              if (colorOf(target) !== me) push(from, to, null, 1);
              break;
            }
            if (!capturesOnly) push(from, to, null, 0);
            nf += df; nr += dr;
          }
        }
      }
    }

    if (!capturesOnly) {
      const c = st.castling;
      if (me === 'w') {
        if (c.includes('K') && st.board[4] === 'K' && st.board[7] === 'R' &&
            !st.board[5] && !st.board[6] &&
            !attacked(st, 4, 'b') && !attacked(st, 5, 'b') && !attacked(st, 6, 'b'))
          push(4, 6, null, 8);
        if (c.includes('Q') && st.board[4] === 'K' && st.board[0] === 'R' &&
            !st.board[3] && !st.board[2] && !st.board[1] &&
            !attacked(st, 4, 'b') && !attacked(st, 3, 'b') && !attacked(st, 2, 'b'))
          push(4, 2, null, 8);
      } else {
        if (c.includes('k') && st.board[60] === 'k' && st.board[63] === 'r' &&
            !st.board[61] && !st.board[62] &&
            !attacked(st, 60, 'w') && !attacked(st, 61, 'w') && !attacked(st, 62, 'w'))
          push(60, 62, null, 8);
        if (c.includes('q') && st.board[60] === 'k' && st.board[56] === 'r' &&
            !st.board[59] && !st.board[58] && !st.board[57] &&
            !attacked(st, 60, 'w') && !attacked(st, 59, 'w') && !attacked(st, 58, 'w'))
          push(60, 58, null, 8);
      }
    }
    return moves;
  }

  function attacked(st, target, by) {
    const f = fileOf(target), r = rankOf(target);

    const pr = by === 'w' ? r - 1 : r + 1;
    if (pr >= 0 && pr < 8) {
      for (const df of [-1, 1]) {
        const nf = f + df;
        if (nf < 0 || nf > 7) continue;
        const p = st.board[sq(nf, pr)];
        if