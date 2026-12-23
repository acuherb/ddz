/* 电脑牌友：叫分与出牌策略（拆牌代价 + 剩余牌估算 + 队友配合 + 残局抢管）。 */
(function (global) {
  'use strict';

  var R = global.DDZRules;

  function totalCopies(rank, mode) {
    if (rank === 16 || rank === 17) return mode === 'two' ? 2 : 1;
    return mode === 'two' ? 8 : 4;
  }

  function rankCounts(cards) {
    var counts = {};
    cards.forEach(function (c) { counts[c.rank] = (counts[c.rank] || 0) + 1; });
    return counts;
  }

  function usedCounts(history, mode, wildRank) {
    var used = {};
    (history || []).forEach(function (h) {
      if (h.type !== 'play' || !h.cards) return;
      h.cards.forEach(function (c) {
        if (wildRank && c.rank === wildRank) return;
        used[c.rank] = (used[c.rank] || 0) + 1;
      });
    });
    return used;
  }

  function elsewhereCounts(mode, used, mine, wildRank) {
    var out = {};
    for (var r = 3; r <= 17; r++) {
      if (wildRank && r === wildRank) continue;
      var left = totalCopies(r, mode) - (used[r] || 0) - (mine[r] || 0);
      if (left > 0) out[r] = left;
    }
    return out;
  }

  function isBomb(p) {
    return p.type === 'bomb' || p.type === 'rocket' || p.type === 'joker_bomb';
  }

  function breakCost(cards, hand, mode, wildRank) {
    var counts = rankCounts(hand);
    var used = rankCounts(cards);
    var cost = 0;
    Object.keys(used).forEach(function (key) {
      var rank = Number(key), n = used[key], total = counts[key] || 0;
      if (wildRank && rank === wildRank) { cost += n * 7; return; }
      if (total >= 4 && n < 4) cost += (4 - n) * 11;
      else if (total === 3 && n < 3) cost += (3 - n) * 8;
      else if (total === 2 && n < 2) cost += 6;
      if (rank >= 15 && n < total) cost += 3;
    });
    return cost;
  }

  function unbeatable(p, elsewhere, mode) {
    if (p.type === 'rocket' || p.type === 'joker_bomb') return true;
    var need = p.size;
    if (p.type === 'bomb') {
      for (var r = p.rank + 1; r <= 15; r++) {
        if ((elsewhere[r] || 0) >= need) return false;
      }
      return !((elsewhere[16] || 0) > 0 && (elsewhere[17] || 0) > 0);
    }
    if (p.type === 'single' || p.type === 'pair' || p.type === 'triple') {
      for (var r2 = p.rank + 1; r2 <= 17; r2++) {
        if ((elsewhere[r2] || 0) >= need) return false;
      }
      return true;
    }
    return false;
  }

  function teammateOf(state, seat) {
    if (seat === state.landlord) return false;
    return state.seat !== state.landlord && seat !== state.seat && seat !== state.landlord;
  }

  function opponentMinCount(state) {
    var min = 99;
    state.players.forEach(function (p) {
      if (p.seat === state.seat) return;
      if (teammateOf(state, p.seat)) return;
      if (p.count < min) min = p.count;
    });
    return min === 99 ? 20 : min;
  }

  function chooseBid(hand, mode, wildRank) {
    var score = 0;
    hand.forEach(function (c) {
      if (c.rank === 17) score += 5.5;
      else if (c.rank === 16) score += 4.5;
      else if (c.rank === 15) score += 3;
      else if (c.rank === 14) score += 1.4;
      else if (wildRank && c.rank === wildRank) score += 3.5;
    });
    var combos = R.generateCombos(hand, mode, wildRank);
    combos.forEach(function (item) {
      var p = item.pattern;
      if (p.type === 'rocket' || p.type === 'joker_bomb') score += 5;
      else if (p.type === 'bomb') score += p.wildUsed ? 3 : 4;
      else if (p.type === 'straight' && p.len >= 7) score += 2.5;
      else if (p.type.indexOf('plane') === 0) score += 2;
    });
    if (mode === 'two') score *= 1.12;
    score += (Math.random() - 0.5) * 1.2;
    if (score >= 12) return 3;
    if (score >= 8) return 2;
    if (score >= 5) return 1;
    return 0;
  }

  function chooseLead(combos, state, ctx) {
    var items = combos.map(function (item) {
      var p = item.pattern, n = item.cards.length;
      var score = R.patternPower(p, state.mode) * 0.45;
      score += breakCost(item.cards, state.hand, state.mode, state.wildRank) * 4;
      score -= n * 11;
      if (isBomb(p)) score += ctx.oppMin <= 4 ? 30 : 420;
      if (unbeatable(p, ctx.elsewhere, state.mode)) score -= 35;
      if (p.wildUsed) score += p.wildUsed * 9;
      if (state.seat !== state.landlord && p.rank >= 15 && !unbeatable(p, ctx.elsewhere, state.mode)) score += 45;
      if (state.seat === state.landlord && ctx.oppMin <= 4) score -= p.rank * 2;
      return { item: item, score: score };
    });
    items.sort(function (a, b) { return a.score - b.score; });
    return items[0] ? items[0].item : null;
  }

  function chooseFollow(combos, state, ctx) {
    var target = state.lastPlay.pattern;
    var candidates = combos.filter(function (item) {
      return R.beats(item.pattern, target, state.mode);
    });
    if (!candidates.length) return null;

    var finishing = candidates.filter(function (item) { return item.cards.length === state.hand.length; });
    if (finishing.length) return finishing[0];

    var teammateLead = teammateOf(state, state.lastPlay.seat);
    var mustBlock = ctx.oppMin <= 3 || isBomb(target) || (target.rank >= 15 && ctx.oppMin <= 6);
    if (teammateLead && !mustBlock) return null;

    var normal = candidates.filter(function (item) { return !isBomb(item.pattern); });
    var pool = normal.length ? normal : candidates;
    if (mustBlock && normal.length && ctx.oppMin <= 2) pool = candidates;

    var items = pool.map(function (item) {
      var p = item.pattern;
      var score = R.patternPower(p, state.mode) + breakCost(item.cards, state.hand, state.mode, state.wildRank) * 5 - item.cards.length * 2;
      if (isBomb(p)) score += ctx.oppMin <= 2 ? 60 : 260;
      if (unbeatable(p, ctx.elsewhere, state.mode)) score -= 22;
      if (p.wildUsed) score += p.wildUsed * 6;
      if (teammateLead) score += 120;
      if (ctx.oppMin <= 2 && !isBomb(p)) score = -R.patternPower(p, state.mode) + breakCost(item.cards, state.hand, state.mode, state.wildRank) * 2;
      return { item: item, score: score };
    });
    items.sort(function (a, b) { return a.score - b.score; });

    var best = items[0];
    if (!best) return null;
    if (isBomb(best.item.pattern) && ctx.oppMin > 6 && !isBomb(target) && Math.random() < 0.55) return null;
    return best.item;
  }

  function choosePlay(state) {
    var combos = R.generateCombos(state.hand, state.mode, state.wildRank);
    if (!combos.length) return null;

    var used = usedCounts(state.history, state.mode, state.wildRank);
    var mine = rankCounts(state.hand);
    var ctx = {
      elsewhere: elsewhereCounts(state.mode, used, mine, state.wildRank),
      oppMin: opponentMinCount(state)
    };

    var isLead = !state.lastPlay || state.lastPlay.seat === state.seat ||
      state.passCount >= state.players.length - 1;
    var finish = combos.filter(function (item) {
      return item.cards.length === state.hand.length &&
        (isLead || R.beats(item.pattern, state.lastPlay.pattern, state.mode));
    });
    if (finish.length) return finish[0];

    var chosen = isLead ? chooseLead(combos, state, ctx) : chooseFollow(combos, state, ctx);
    return chosen || null;
  }

  global.DDZAI = { chooseBid: chooseBid, choosePlay: choosePlay };
})(window);
