/* v6 - motor blindado: colorOf seguro, FEN validada, fallback sempre responde. */
(function () {
  'use strict';

  let stale = false;
  try { if (!chrome.runtime || !chrome.runtime.id) stale = true; } catch (e) { stale = true; }
  if (window.__vchLoaded && document.getElementById('vch-panel') && !stale) return;
  window.__vchLoaded = true;

  /* ================= MOTOR ================= */
  const Engine = (function () {
    const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
    const INF = 1e6;
    const MATE = 100000;

    const KNIGHT = [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]];
    const BISHOP = [[1,1],[1,-1],[-1,-1],[-1,1]];
    const ROOK   = [[1,0],[-1,0],[0,1],[0,-1]];
    const KING   = BISHOP.concat(ROOK);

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
    const colorOf = p => (typeof p === 'string' && p && p === p.toUpperCase() ? 'w' : 'b');
    const other = c => (c === 'w' ? 'b' : 'w');
    const ABORT = { abort: true };
    let deadline = 0;

    function checkTime() { if (Date.now() > deadline) throw ABORT; }
    function at(b, i) { const v = b[i]; return typeof v === 'string' ? v : ''; }

    function parseFEN(fen) {
      if (typeof fen !== 'string') return null;
      const parts = fen.trim().split(/\s+/);
      if (parts.length < 4) return null;
      const board = new Array(64).fill('');
      let i = 56;
      for (const ch of parts[0]) {
        if (ch === '/') i -= 16;
        else if (ch >= '1' && ch <= '8') i += (ch.charCodeAt(0) - 48);
        else if (/[pnbrqkPNBRQK]/.test(ch)) { if (i >= 0 && i < 64) board[i] = ch; i++; }
        else return null;
      }
      let wk = 0, bk = 0;
      for (const p of board) { if (p === 'K') wk++; else if (p === 'k') bk++; }
      if (wk !== 1 || bk !== 1) return null;

      const cast = (parts[2] || '-').replace(/[^KQkq]/g, '') || '-';
      let ep = null;
      if (parts[3] && /^[a-h][36]$/.test(parts[3])) {
        ep = sq(parts[3].charCodeAt(0) - 97, parseInt(parts[3][1], 10) - 1);
      }
      return { board, turn: parts[1] === 'b' ? 'b' : 'w', castling: cast, ep };
    }

    function genMoves(st, capturesOnly) {
      const moves = [];
      const me = st.turn;
      const opp = other(me);
      const push = (from, to, promo, flags) =>
        moves.push({ from, to, promo: promo || null, flags: flags || 0 });

      for (let from = 0; from < 64; from++) {
        const p = at(st.board, from);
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
            if (!at(st.board, one)) {
              if (nr1 === promoRank) {
                for (const pr of ['q', 'r', 'b', 'n']) push(from, one, pr, 0);
              } else if (!capturesOnly) {
                push(from, one, null, 0);
                const nr2 = r + 2 * dir;
                if (r === startRank && !at(st.board, sq(f, nr2))) push(from, sq(f, nr2), null, 2);
              }
            }
            for (const df of [-1, 1]) {
              const nf = f + df;
              if (nf < 0 || nf > 7) continue;
              const to = sq(nf, nr1);
              const target = at(st.board, to);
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
            const target = at(st.board, to);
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
              const target = at(st.board, to);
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
          if (c.includes('K') && at(st.board,4) === 'K' && at(st.board,7) === 'R' &&
              !at(st.board,5) && !at(st.board,6) &&
              !attacked(st, 4, 'b') && !attacked(st, 5, 'b') && !attacked(st, 6, 'b'))
            push(4, 6, null, 8);
          if (c.includes('Q') && at(st.board,4) === 'K' && at(st.board,0) === 'R' &&
              !at(st.board,3) && !at(st.board,2) && !at(st.board,1) &&
              !attacked(st, 4, 'b') && !attacked(st, 3, 'b') && !attacked(st, 2, 'b'))
            push(4, 2, null, 8);
        } else {
          if (c.includes('k') && at(st.board,60) === 'k' && at(st.board,63) === 'r' &&
              !at(st.board,61) && !at(st.board,62) &&
              !attacked(st, 60, 'w') && !attacked(st, 61, 'w') && !attacked(st, 62, 'w'))
            push(60, 62, null, 8);
          if (c.includes('q') && at(st.board,60) === 'k' && at(st.board,56) === 'r' &&
              !at(st.board,59) && !at(st.board,58) && !at(st.board,57) &&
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
          const p = at(st.board, sq(nf, pr));
          if (p && colorOf(p) === by && p.toLowerCase() === 'p') return true;
        }
      }
      for (const [df, dr] of KNIGHT) {
        const nf = f + df, nr = r + dr;
        if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
        const p = at(st.board, sq(nf, nr));
        if (p && colorOf(p) === by && p.toLowerCase() === 'n') return true;
      }
      for (const [df, dr] of KING) {
        const nf = f + df, nr = r + dr;
        if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
        const p = at(st.board, sq(nf, nr));
        if (p && colorOf(p) === by && p.toLowerCase() === 'k') return true;
      }
      for (const [df, dr] of BISHOP) {
        let nf = f + df, nr = r + dr;
        while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
          const p = at(st.board, sq(nf, nr));
          if (p) {
            if (colorOf(p) === by) { const t = p.toLowerCase(); if (t === 'b' || t === 'q') return true; }
            break;
          }
          nf += df; nr += dr;
        }
      }
      for (const [df, dr] of ROOK) {
        let nf = f + df, nr = r + dr;
        while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
          const p = at(st.board, sq(nf, nr));
          if (p) {
            if (colorOf(p) === by) { const t = p.toLowerCase(); if (t === 'r' || t === 'q') return true; }
            break;
          }
          nf += df; nr += dr;
        }
      }
      return false;
    }

    function kingSquare(st, color) {
      for (let i = 0; i < 64; i++) {
        const p = at(st.board, i);
        if (p && p.toLowerCase() === 'k' && colorOf(p) === color) return i;
      }
      return -1;
    }

    function inCheck(st, color) {
      const k = kingSquare(st, color);
      return k < 0 ? false : attacked(st, k, other(color));
    }

    function makeMove(st, m) {
      const piece = at(st.board, m.from);
      if (!piece) return null;
      const undo = {
        from: m.from, to: m.to, piece,
        captured: at(st.board, m.to), capturedSq: null,
        ep: st.ep, castling: st.castling
      };
      if (m.flags & 4) {
        const capSq = m.to + (colorOf(piece) === 'w' ? -8 : 8);
        undo.capturedSq = capSq;
        undo.captured = at(st.board, capSq);
        if (capSq >= 0 && capSq < 64) st.board[capSq] = '';
      }
      st.board[m.to] = m.promo
        ? (colorOf(piece) === 'w' ? m.promo.toUpperCase() : m.promo)
        : piece;
      st.board[m.from] = '';

      if (m.flags & 8) {
        if (m.to === 6)  { st.board[5]  = at(st.board,7);  st.board[7]  = ''; }
        if (m.to === 2)  { st.board[3]  = at(st.board,0);  st.board[0]  = ''; }
        if (m.to === 62) { st.board[61] = at(st.board,63); st.board[63] = ''; }
        if (m.to === 58) { st.board[59] = at(st.board,56); st.board[56] = ''; }
      }

      st.ep = (m.flags & 2) ? (m.from + m.to) / 2 : null;

      let c = st.castling;
      if (m.from === 4 || m.to === 4) c = c.replace(/[KQ]/g, '');
      if (m.from === 7 || m.to === 7) c = c.replace('K', '');
      if (m.from === 0 || m.to === 0) c = c.replace('Q', '');
      if (m.from === 60 || m.to === 60) c = c.replace(/[kq]/g, '');
      if (m.from === 63 || m.to === 63) c = c.replace('k', '');
      if (m.from === 56 || m.to === 56) c = c.replace('q', '');
      st.castling = c || '-';

      st.turn = other(st.turn);
      return undo;
    }

    function unmakeMove(st, u) {
      st.turn = other(st.turn);
      st.board[u.from] = u.piece;
      st.board[u.to] = '';
      if (u.capturedSq !== null && u.capturedSq >= 0 && u.capturedSq < 64) st.board[u.capturedSq] = u.captured || '';
      else if (u.captured) st.board[u.to] = u.captured;
      st.ep = u.ep;
      st.castling = u.castling;

      if (u.piece && u.piece.toLowerCase() === 'k' && Math.abs(u.to - u.from) === 2) {
        if (u.to === 6)  { st.board[7]  = at(st.board,5);  st.board[5]  = ''; }
        if (u.to === 2)  { st.board[0]  = at(st.board,3);  st.board[3]  = ''; }
        if (u.to === 62) { st.board[63] = at(st.board,61); st.board[61] = ''; }
        if (u.to === 58) { st.board[56] = at(st.board,59); st.board[59] = ''; }
      }
    }

    function evaluate(st) {
      let score = 0, heavy = 0;
      for (let i = 0; i < 64; i++) {
        const p = at(st.board, i);
        if (!p) continue;
        const t = p.toLowerCase();
        const v = VAL[t];
        if (!v) continue;
        if (t === 'q' || t === 'r' || t === 'b' || t === 'n') heavy += v;
      }
      const endgame = heavy < 1800;

      for (let i = 0; i < 64; i++) {
        const p = at(st.board, i);
        if (!p) continue;
        const t = p.toLowerCase();
        const v = VAL[t];
        if (!v) continue;
        const table = t === 'k' && endgame ? PST.ke : PST[t];
        if (!table) continue;
        const idx = colorOf(p) === 'w' ? i : (i ^ 56);
        const val = v + table[idx];
        score += colorOf(p) === 'w' ? val : -val;
      }
      return st.turn === 'w' ? score : -score;
    }

    function orderMoves(st, moves) {
      for (const m of moves) {
        const victim = at(st.board, m.to);
        const mine = at(st.board, m.from);
        let s = 0;
        if (victim && VAL[victim.toLowerCase()]) s += 10 * VAL[victim.toLowerCase()];
        if (mine && VAL[mine.toLowerCase()]) s -= VAL[mine.toLowerCase()];
        if (m.promo) s += VAL[m.promo] * 8;
        m._s = s;
      }
      moves.sort((a, b) => b._s - a._s);
    }

    function quiesce(st, alpha, beta) {
      checkTime();
      const stand = evaluate(st);
      if (stand >= beta) return beta;
      if (stand > alpha) alpha = stand;
      const moves = genMoves(st, true);
      orderMoves(st, moves);
      const mover = st.turn;
      for (const m of moves) {
        const u = makeMove(st, m);
        if (!u) continue;
        if (inCheck(st, mover)) { unmakeMove(st, u); continue; }
        const score = -quiesce(st, -beta, -alpha);
        unmakeMove(st, u);
        if (score >= beta) return beta;
        if (score > alpha) alpha = score;
      }
      return alpha;
    }

    function negamax(st, depth, alpha, beta, ply) {
      checkTime();
      if (depth <= 0) return quiesce(st, alpha, beta);
      const mover = st.turn;
      const moves = genMoves(st, false);
      orderMoves(st, moves);
      let legal = 0;
      for (const m of moves) {
        const u = makeMove(st, m);
        if (!u) continue;
        if (inCheck(st, mover)) { unmakeMove(st, u); continue; }
        legal++;
        const score = -negamax(st, depth - 1, -beta, -alpha, ply + 1);
        unmakeMove(st, u);
        if (score >= beta) return beta;
        if (score > alpha) alpha = score;
      }
      if (legal === 0) return inCheck(st, mover) ? -MATE + ply : 0;
      return alpha;
    }

    function toAlg(i) { return String.fromCharCode(97 + fileOf(i)) + (rankOf(i) + 1); }

    function rootSearch(st, depth, dl, prevBest) {
      deadline = dl;
      const moves = genMoves(st, false);
      orderMoves(st, moves);
      if (prevBest) {
        const idx = moves.findIndex(m => m.from === prevBest.from && m.to === prevBest.to && m.promo === prevBest.promo);
        if (idx > 0) moves.unshift(moves.splice(idx, 1)[0]);
      }
      const mover = st.turn;
      let best = null, bestScore = -INF, legal = 0, aborted = false, alpha = -INF;
      try {
        for (const m of moves) {
          const u = makeMove(st, m);
          if (!u) continue;
          if (inCheck(st, mover)) { unmakeMove(st, u); continue; }
          legal++;
          const score = -negamax(st, depth - 1, -INF, -alpha, 1);
          unmakeMove(st, u);
          if (score > bestScore) { bestScore = score; best = m; }
          if (score > alpha) alpha = score;
        }
      } catch (e) {
        if (e !== ABORT) throw e;
        aborted = true;
      }
      if (!legal) return { move: null, score: 0, aborted: false };
      return { move: best, score: bestScore, aborted };
    }

    function legalMoves(fen) {
      const st = parseFEN(fen);
      if (!st) return [];
      const mover = st.turn;
      const out = [];
      for (const m of genMoves(st, false)) {
        const u = makeMove(st, m);
        if (!u) continue;
        const ok = !inCheck(st, mover);
        unmakeMove(st, u);
        if (ok) out.push(m);
      }
      return out;
    }

    function randomMove(fen) {
      const list = legalMoves(fen);
      if (!list.length) return null;
      const m = list[Math.floor(Math.random() * list.length)];
      return { from: toAlg(m.from), to: toAlg(m.to), promo: m.promo, score: 0 };
    }

    function bestMove(fen, opts) {
      opts = opts || {};
      let st;
      try { st = parseFEN(fen); } catch (e) { st = null; }
      if (!st) return null;

      const maxDepth = Math.max(1, Math.min(opts.maxDepth || 5, 6));
      const dl = Date.now() + Math.max(100, opts.timeMs || 800);
      let best = null, bestScore = 0;

      try {
        for (let d = 1; d <= maxDepth; d++) {
          const r = rootSearch(st, d, dl, best);
          if (r.move) { best = r.move; bestScore = r.score; }
          if (r.aborted || Math.abs(r.score) > 90000 || Date.now() > dl) break;
        }
      } catch (e) {
        console.error('[VCH] busca falhou', e);
      }

      if (!best) return randomMove(fen);
      return { from: toAlg(best.from), to: toAlg(best.to), promo: best.promo, score: bestScore };
    }

    return { bestMove, legalMoves };
  })();
  /* =============== FIM MOTOR =============== */

  const SET = { enabled: true, showArrow: true, autoMove: false, timeMs: 800, depth: 5 };
  const FILES = 'abcdefgh';

  let boardEl = null, overlay = null, panel = null, diagEl = null, errEl = null;
  let observer = null, debounceTimer = null, tick = null, gen = 0;
  let prevBoard = null, lastFen = '', lastPlayedFen = '', cooldownUntil = 0;
  let busy = false, lastStatus = '', lastDiag = '', lastErr = '';
  let currentTurn = null, turnKnown = false;

  function buildPanel() {
    if (panel && panel.isConnected) return;
    panel = document.createElement('div');
    panel.id = 'vch-panel';
    panel.innerHTML =
      '<div class="vch-head">Chess Helper v6 <span id="vch-close">x</span></div>' +
      '<label class="vch-row"><input type="checkbox" id="vch-en" checked> Ativo</label>' +
      '<label class="vch-row"><input type="checkbox" id="vch-ar" checked> Mostrar seta</label>' +
      '<label class="vch-row"><input type="checkbox" id="vch-am"> Jogar sozinho</label>' +
      '<button id="vch-now">Calcular agora</button>' +
      '<div class="vch-status" id="vch-st">Iniciando...</div>' +
      '<div class="vch-diag" id="vch-diag"></div>' +
      '<div class="vch-err" id="vch-err"></div>';
    (document.body || document.documentElement).appendChild(panel);
    diagEl = panel.querySelector('#vch-diag');
    errEl = panel.querySelector('#vch-err');
    lastStatus = lastDiag = lastErr = '';
    panel.querySelector('#vch-close').onclick = () => panel.remove();
    panel.querySelector('#vch-en').onchange = e => { SET.enabled = e.target.checked; save(); schedule(); };
    panel.querySelector('#vch-ar').onchange = e => { SET.showArrow = e.target.checked; save(); clearOverlay(); schedule(); };
    panel.querySelector('#vch-am').onchange = e => { SET.autoMove = e.target.checked; save(); };
    panel.querySelector('#vch-now').onclick = () => { lastFen = ''; cooldownUntil = 0; schedule(); };
  }

  function setStatus(t) { if (t === lastStatus) return; lastStatus = t; const e = document.getElementById('vch-st'); if (e) e.textContent = t; }
  function setDiag(t) { if (t === lastDiag) return; lastDiag = t; if (diagEl) diagEl.textContent = t; }
  function setErr(t) {
    if (t === lastErr) return; lastErr = t;
    if (!errEl) return;
    errEl.textContent = t || '';
    errEl.style.display = t ? 'block' : 'none';
  }
  function fail(w, e) { const m = w + ': ' + (e && e.message ? e.message : String(e)); console.error('[VCH]', m, e); setErr(m); }
  function save() { try { chrome.storage.sync.set({ enabled: SET.enabled, showArrow: SET.showArrow, autoMove: SET.autoMove }); } catch (e) {} }

  try {
    chrome.storage.sync.get(SET, (v) => { if (!chrome.runtime.lastError) Object.assign(SET, v); });
    chrome.storage.onChanged.addListener((ch) => { for (const k in ch) if (k in SET) SET[k] = ch[k].newValue; });
  } catch (e) { fail('storage', e); }

  function pieceFromEl(el) {
    for (const c of el.classList) {
      if (/^[wb][pnbrqk]$/.test(c)) return c[0] === 'w' ? c[1].toUpperCase() : c[1];
    }
    const dp = el.getAttribute('data-piece');
    if (dp) {
      const n = parseInt(dp, 10);
      if (n >= 1 && n <= 12) { const t = 'pnbrqk'[(n - 1) % 6]; return n <= 6 ? t.toUpperCase() : t; }
    }
    return null;
  }

  function squareCodeOf(el) {
    for (const c of el.classList) {
      const m = /^square-(\d)(\d)$/.exec(c);
      if (m) return [parseInt(m[1], 10), parseInt(m[2], 10)];
    }
    const ds = el.getAttribute('data-square');
    if (ds && /^\d\d$/.test(ds)) return [parseInt(ds[0], 10), parseInt(ds[1], 10)];
    return null;
  }

  function readBoard() {
    if (!boardEl) return null;
    const arr = new Array(64).fill('');
    let found = 0;
    for (const el of boardEl.querySelectorAll('.piece')) {
      const p = pieceFromEl(el);
      if (!p) continue;
      const code = squareCodeOf(el);
      if (!code) continue;
      const idx = (code[1] - 1) * 8 + (code[0] - 1);
      if (idx < 0 || idx > 63) continue;
      arr[idx] = p;
      found++;
    }
    return found >= 2 ? arr : null;
  }

  function getOrientation() {
    if (boardEl && boardEl.classList.contains('flipped')) return 'b';
    if (document.querySelector('wc-chess-board.flipped, .board.flipped')) return 'b';
    return 'w';
  }

  function clockTurn() {
    const active = document.querySelector('.clock-player-turn');
    if (active) {
      if (active.classList.contains('clock-white') || active.closest('.clock-white')) return 'w';
      if (active.classList.contains('clock-black') || active.closest('.clock-black')) return 'b';
    }
    return null;
  }

  function inferTurn(prev, cur) {
    if (!prev) return null;
    let w = 0, b = 0;
    for (let i = 0; i < 64; i++) {
      if (prev[i] === cur[i]) continue;
      const a = prev[i], c = cur[i];
      if (a) { if (a === a.toUpperCase()) w++; else b++; }
      if (c) { if (c === c.toUpperCase()) w++; else b++; }
    }
    if (!w && !b) return null;
    return w > b ? 'b' : 'w';
  }

  function castlingRights(b) {
    let s = '';
    if (b[4] === 'K') { if (b[7] === 'R') s += 'K'; if (b[0] === 'R') s += 'Q'; }
    if (b[60] === 'k') { if (b[63] === 'r') s += 'k'; if (b[56] === 'r') s += 'q'; }
    return s || '-';
  }

  function detectEp(prev, cur, mover) {
    if (!prev) return null;
    const dir = mover === 'w' ? 2 : -2;
    for (let i = 0; i < 64; i++) {
      const p = cur[i];
      if (!p || p.toLowerCase() !== 'p' || prev[i]) continue;
      const from = i - dir * 8;
      if (from < 0 || from > 63) continue;
      if (prev[from] && prev[from].toLowerCase() === 'p') return from + (i - from) / 2;
    }
    return null;
  }

  function buildFEN(b, turn, ep) {
    const rows = [];
    for (let r = 7; r >= 0; r--) {
      let row = '', empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = b[r * 8 + f];
        if (!p) empty++;
        else { if (empty) { row += empty; empty = 0; } row += p; }
      }
      if (empty) row += empty;
      rows.push(row);
    }
    const epStr = (ep !== null && ep >= 0 && ep < 64) ? FILES[ep & 7] + ((ep >> 3) + 1) : '-';
    return rows.join('/') + ' ' + turn + ' ' + castlingRights(b) + ' ' + epStr + ' 0 1';
  }

  function squareCenter(alg) {
    const r = boardEl.getBoundingClientRect();
    const f = alg.charCodeAt(0) - 97;
    const rank = parseInt(alg[1], 10) - 1;
    const flip = getOrientation() === 'b';
    const col = flip ? 7 - f : f;
    const row = flip ? rank : 7 - rank;
    const w = r.width / 8, h = r.height / 8;
    return { x: r.left + col * w + w / 2, y: r.top + row * h + h / 2,
             relX: col * w + w / 2, relY: row * h + h / 2, size: Math.min(w, h) };
  }

  function ensureOverlay() {
    if (overlay && overlay.isConnected) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'vch-overlay';
    (document.body || document.documentElement).appendChild(overlay);
    return overlay;
  }

  function clearOverlay() { if (overlay) overlay.innerHTML = ''; }

  function drawArrow(from, to) {
    if (!SET.showArrow || !boardEl) return;
    const br = boardEl.getBoundingClientRect();
    if (br.width < 150) return;
    const ov = ensureOverlay();
    ov.style.left = br.left + 'px'; ov.style.top = br.top + 'px';
    ov.style.width = br.width + 'px'; ov.style.height = br.height + 'px';

    const p1 = squareCenter(from), p2 = squareCenter(to);
    const ang = Math.atan2(p2.relY - p1.relY, p2.relX - p1.relX);
    const short = p2.size * 1.6;
    const tx = p2.relX - Math.cos(ang) * short * 0.85;
    const ty = p2.relY - Math.sin(ang) * short * 0.85;
    const head = (s) => {
      const l = ang + Math.PI - s, rr = ang + Math.PI + s;
      return (p2.relX - Math.cos(l) * short) + ',' + (p2.relY - Math.sin(l) * short) + ' ' +
             p2.relX + ',' + p2.relY + ' ' +
             (p2.relX - Math.cos(rr) * short) + ',' + (p2.relY - Math.sin(rr) * short);
    };
    const ring = Math.max(6, p2.size / 6);
    const lw = Math.max(4, p2.size / 8);

    ov.innerHTML =
      '<svg width="' + br.width + '" height="' + br.height + '">' +
        '<line x1="' + p1.relX + '" y1="' + p1.relY + '" x2="' + tx + '" y2="' + ty +
          '" stroke="#22c55e" stroke-width="' + lw + '" stroke-linecap="round" opacity="0.85"/>' +
        '<polygon points="' + head(0.45) + '" fill="#22c55e" opacity="0.9"/>' +
        '<circle cx="' + p1.relX + '" cy="' + p1.relY + '" r="' + ring + '" fill="none" stroke="#22c55e" stroke-width="3" opacity="0.75"/>' +
        '<circle cx="' + p2.relX + '" cy="' + p2.relY + '" r="' + ring + '" fill="none" stroke="#22c55e" stroke-width="3" opacity="0.75"/>' +
      '</svg>';
  }

  function fire(el, x, y, type) {
    const base = {
      bubbles: true, cancelable: true, composed: true, view: window,
      clientX: x, clientY: y, button: 0, buttons: type.endsWith('up') ? 0 : 1,
      pointerId: 1, isPrimary: true, pointerType: 'mouse'
    };
    if (type === 'pointerdown') el.dispatchEvent(new PointerEvent('pointerdown', base));
    else if (type === 'pointermove') el.dispatchEvent(new PointerEvent('pointermove', base));
    else if (type === 'pointerup') el.dispatchEvent(new PointerEvent('pointerup', base));
    else if (type === 'mousedown') el.dispatchEvent(new MouseEvent('mousedown', base));
    else el.dispatchEvent(new MouseEvent('mouseup', base));
  }

  function targetAt(x, y) { return document.elementFromPoint(x, y) || boardEl; }

  function playMove(from, to, fenAtPlay) {
    if (!boardEl) return;
    const a = squareCenter(from), b = squareCenter(to);
    const elA = targetAt(a.x, a.y);
    fire(elA, a.x, a.y, 'pointerdown');
    fire(elA, a.x, a.y, 'mousedown');
    setTimeout(() => {
      fire(elA, (a.x + b.x) / 2, (a.y + b.y) / 2, 'pointermove');
      const elB = targetAt(b.x, b.y);
      fire(elB, b.x, b.y, 'pointerup');
      fire(elB, b.x, b.y, 'mouseup');
      setTimeout(() => {
        const q = document.querySelector(
          '.promotion-window .promotion-piece.wq, .promotion-window [data-piece="5"], .promotion-window .promotion-piece'
        );
        if (q) q.click();
      }, 300);
      setTimeout(() => { if (lastFen === fenAtPlay) { lastFen = ''; schedule(); } }, 900);
    }, 80);
  }

  function schedule() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(run, 250);
  }

  function run() {
    try {
      if (!SET.enabled) { setStatus('Desligado'); return; }
      if (!boardEl || !boardEl.isConnected) { boardEl = null; setStatus('Sem tabuleiro'); return; }
      if (busy) { schedule(); return; }
      if (Date.now() < cooldownUntil) { schedule(); return; }

      const board = readBoard();
      if (!board) { setStatus('Nao consegui ler as pecas'); return; }

      let wk = 0, bk = 0;
      for (const p of board) { if (p === 'K') wk++; else if (p === 'k') bk++; }

      const me = getOrientation();
      const ct = clockTurn();
      if (ct) { currentTurn = ct; turnKnown = true; }
      else {
        const inf = inferTurn(prevBoard, board);
        if (inf) { currentTurn = inf; turnKnown = true; }
      }
      const mover = currentTurn === 'w' ? 'b' : currentTurn === 'b' ? 'w' : me;
      const ep = detectEp(prevBoard, board, mover);
      prevBoard = board;

      const fen = buildFEN(board, currentTurn || me, ep);
      setDiag('voce=' + (me === 'w' ? 'brancas' : 'pretas') +
              ' turno=' + (currentTurn || '?') + ' reis=' + wk + '/' + bk + '\n' + fen);

      if (wk !== 1 || bk !== 1) { setStatus('Leitura inconsistente'); return; }

      if (currentTurn && currentTurn !== me) {
        clearOverlay();
        setStatus('Vez do adversario');
        lastFen = '';
        return;
      }

      if (fen === lastFen) return;
      lastFen = fen;

      busy = true;
      const myGen = ++gen;
      setStatus('Calculando...');

      setTimeout(() => {
        try {
          let res = null;
          try { res = Engine.bestMove(fen, { timeMs: SET.timeMs, maxDepth: SET.depth }); }
          catch (e) { fail('engine', e); }
          busy = false;
          if (myGen !== gen) return;
          if (!res) { setStatus('Sem lance'); return; }

          const val = res.score / 100;
          setStatus('Melhor: ' + res.from + ' -> ' + res.to + ' (' + (val > 0 ? '+' : '') + val.toFixed(2) + ')');
          drawArrow(res.from, res.to);

          if (SET.autoMove && turnKnown && currentTurn === me && fen !== lastPlayedFen) {
            lastPlayedFen = fen;
            cooldownUntil = Date.now() + 600;
            playMove(res.from, res.to, fen);
          }
        } catch (e) { busy = false; fail('calc', e); }
      }, 20);
    } catch (e) { fail('run', e); }
  }

  function attach() {
    const el = document.querySelector('wc-chess-board') || document.querySelector('.board');
    if (!el) { setStatus('Procurando tabuleiro...'); return; }
    if (el === boardEl) return;
    boardEl = el;
    lastFen = ''; lastPlayedFen = ''; prevBoard = null;
    currentTurn = null; turnKnown = false;
    setStatus('Tabuleiro detectado');
    if (observer) observer.disconnect();
    observer = new MutationObserver(schedule);
    observer.observe(boardEl, { childList: true, subtree: true });
    schedule();
  }

  function loop() {
    try {
      if (!panel || !panel.isConnected) buildPanel();
      if (!boardEl || !boardEl.isConnected) attach();
      if (overlay && overlay.isConnected && boardEl) {
        const br = boardEl.getBoundingClientRect();
        if (Math.abs(parseFloat(overlay.style.top) - br.top) > 2 ||
            Math.abs(parseFloat(overlay.style.left) - br.left) > 2) {
          overlay.style.top = br.top + 'px';
          overlay.style.left = br.left + 'px';
        }
      }
    } catch (e) { fail('loop', e); }
  }

  function boot() {
    try {
      buildPanel();
      attach();
      if (tick) clearInterval(tick);
      tick = setInterval(loop, 900);
      console.log('[VCH] v6 pronto');
    } catch (e) { fail('boot', e); }
  }

  if (document.body) boot();
  else document.addEventListener('DOMContentLoaded', boot);
})();