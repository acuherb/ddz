/* 斗地主规则引擎：发牌、牌型识别、比较与候选组合生成。 */
(function (global) {
  'use strict';

  var SUITS = ['♠', '♥', '♣', '♦'];
  var RANK_LABEL = {
    3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
    11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2', 16: '小王', 17: '大王'
  };
  var MODE_NAMES = { classic: '经典竞技', laizi: '癞子玩法', two: '两副牌' };

  function makeCard(rank, suit, seq) {
    return { id: rank + '-' + suit + '-' + seq, rank: rank, suit: suit, seq: seq };
  }

  function createDeck(mode) {
    var cards = [];
    var copies = mode === 'two' ? 2 : 1;
    var seq = 0;
    for (var c = 0; c < copies; c++) {
      for (var rank = 3; rank <= 15; rank++) {
        for (var s = 0; s < SUITS.length; s++) {
          cards.push(makeCard(rank, SUITS[s], seq++));
        }
      }
      cards.push(makeCard(16, '🃏', seq++));
      cards.push(makeCard(17, '🃏', seq++));
    }
    return cards;
  }

  function shuffle(cards) {
    for (var i = cards.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = cards[i]; cards[i] = cards[j]; cards[j] = t;
    }
    return cards;
  }

  function deal(mode, playerCount) {
    var deck = shuffle(createDeck(mode));
    var bottomCount = mode === 'two' ? 8 : 3;
    var hands = [];
    for (var p = 0; p < playerCount; p++) hands.push([]);
    var per = (deck.length - bottomCount) / playerCount;
    var idx = 0;
    for (var r = 0; r < per; r++) {
      for (var p2 = 0; p2 < playerCount; p2++) hands[p2].push(deck[idx++]);
    }
    var bottom = deck.slice(idx, idx + bottomCount);
    var wildRank = 0;
    if (mode === 'laizi') {
      var pick = bottom[Math.floor(Math.random() * bottom.length)];
      wildRank = Math.min(15, pick.rank);
      if (wildRank < 3) wildRank = 3;
    }
    hands.forEach(function (h) { sortHand(h); });
    return { hands: hands, bottom: bottom, wildRank: wildRank, bottomCount: bottomCount };
  }

  function isWild(card, wildRank) { return !!wildRank && card.rank === wildRank; }

  function sortHand(cards) {
    cards.sort(function (a, b) {
      if (b.rank !== a.rank) return b.rank - a.rank;
      return SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit);
    });
    return cards;
  }

  /* ---------- 牌型模板 ---------- */
  var templatesCache = {};

  function add(list, type, ranks, extra) {
    var wings = (extra && extra.wings) || null;
    var wingSize = wings ? wings.count * (wings.kind === 'pair' ? 2 : 1) : 0;
    var t = {
      type: type,
      ranks: ranks,
      rank: ranks[0],
      size: ranks.length + wingSize,
      len: (extra && extra.len) || 1,
      tier: (extra && extra.tier) || 0,
      wings: wings,
      exclude: (extra && extra.exclude) || []
    };
    list.push(t);
  }

  function buildTemplates(mode) {
    if (templatesCache[mode]) return templatesCache[mode];
    var t = [];
    var r, x, y, start, len, k;

    for (r = 3; r <= 17; r++) add(t, 'single', [r]);
    for (r = 3; r <= 17; r++) add(t, 'pair', [r, r]);
    for (r = 3; r <= 15; r++) add(t, 'triple', [r, r, r]);

    if (mode === 'two') {
      for (r = 3; r <= 15; r++) {
        for (len = 4; len <= 8; len++) {
          var arr = []; for (var i = 0; i < len; i++) arr.push(r);
          add(t, 'bomb', arr, { tier: len, len: 1 });
        }
      }
      add(t, 'joker_bomb', [16, 16, 17, 17], { tier: 8, len: 1 });
    } else {
      for (r = 3; r <= 15; r++) add(t, 'bomb', [r, r, r, r], { tier: 4, len: 1 });
      add(t, 'rocket', [16, 17], { tier: 0, len: 1 });
    }

    if (mode !== 'two') {
      for (r = 3; r <= 15; r++) {
        for (x = 3; x <= 17; x++) {
          if (x === r) continue;
          add(t, 'triple_single', [r, r, r, x], { len: 1 });
        }
        for (x = 3; x <= 15; x++) {
          if (x === r) continue;
          add(t, 'triple_pair', [r, r, r, x, x], { len: 1 });
        }
      }
      for (r = 3; r <= 15; r++) {
        for (x = 3; x <= 17; x++) {
          for (y = x + 1; y <= 17; y++) {
            if (x === r || y === r) continue;
            add(t, 'four_two_single', [r, r, r, r, x, y], { len: 1 });
          }
        }
      }
      for (r = 3; r <= 15; r++) {
        for (x = 3; x <= 15; x++) {
          for (y = x + 1; y <= 15; y++) {
            if (x === r || y === r) continue;
            add(t, 'four_two_pair', [r, r, r, r, x, x, y, y], { len: 1 });
          }
        }
      }
    }

    for (start = 3; start <= 10; start++) {
      for (len = 5; start + len - 1 <= 14; len++) {
        var straight = [];
        for (i = 0; i < len; i++) straight.push(start + i);
        add(t, 'straight', straight, { len: len });
      }
    }
    for (start = 3; start <= 11; start++) {
      for (len = 3; start + len - 1 <= 14; len++) {
        var pairs = [];
        for (i = 0; i < len; i++) { pairs.push(start + i); pairs.push(start + i); }
        add(t, 'pair_straight', pairs, { len: len });
      }
    }
    for (start = 3; start <= 12; start++) {
      for (k = 2; start + k - 1 <= 14; k++) {
        var body = [], excluded = [];
        for (i = 0; i < k; i++) {
          body.push(start + i); body.push(start + i); body.push(start + i);
          excluded.push(start + i);
        }
        add(t, 'plane', body.slice(), { len: k, exclude: excluded });
        if (mode !== 'two') {
          add(t, 'plane_single', body.slice(), { len: k, exclude: excluded, wings: { kind: 'single', count: k } });
        }
        add(t, 'plane_pair', body.slice(), { len: k, exclude: excluded, wings: { kind: 'pair', count: k } });
      }
    }
    templatesCache[mode] = t;
    return t;
  }

  function wingRanks(hand, wildRank, exclude, count) {
    var seen = {};
    var ranks = [];
    hand.forEach(function (c) {
      if (exclude.indexOf(c.rank) >= 0) return;
      if (!seen[c.rank]) { seen[c.rank] = true; ranks.push(c.rank); }
    });
    if (wildRank && !seen[wildRank] && exclude.indexOf(wildRank) < 0) ranks.push(wildRank);
    ranks.sort(function (a, b) { return a - b; });
    return ranks.slice(0, 10);
  }

  function combinations(arr, k) {
    var out = [];
    function rec(start, cur) {
      if (cur.length === k) { out.push(cur.slice()); return; }
      for (var i = start; i < arr.length; i++) {
        cur.push(arr[i]); rec(i + 1, cur); cur.pop();
      }
    }
    rec(0, []);
    return out;
  }

  function expandTemplate(tpl, hand, wildRank) {
    if (!tpl.wings) return [tpl.ranks];
    var pool = wingRanks(hand, wildRank, tpl.exclude, tpl.wings.count);
    if (pool.length < tpl.wings.count) return [];
    var picks = combinations(pool, tpl.wings.count);
    var neededs = [];
    picks.forEach(function (p) {
      var need = tpl.ranks.slice();
      p.forEach(function (rank) {
        var times = tpl.wings.kind === 'pair' ? 2 : 1;
        for (var i = 0; i < times; i++) need.push(rank);
      });
      neededs.push(need);
    });
    return neededs;
  }

  /* ---------- 选牌与识别 ---------- */
  function selectCardsForRanks(hand, needed, wildRank) {
    var pools = {};
    var wilds = [];
    hand.forEach(function (c) {
      if (isWild(c, wildRank)) wilds.push(c);
      else { (pools[c.rank] = pools[c.rank] || []).push(c); }
    });
    var needCount = {};
    needed.forEach(function (rank) { needCount[rank] = (needCount[rank] || 0) + 1; });
    var feasible = true;
    Object.keys(needCount).forEach(function (key) {
      if ((pools[key] ? pools[key].length : 0) + wilds.length < needCount[key]) feasible = false;
    });
    if (!feasible) return null;
    /* 同点数/同癞子的牌在牌型判断上完全等价，每层只需尝试一张，避免回溯指数爆炸。 */
    var result = [], used = {};

    function bt(i, wildUsed) {
      if (i === needed.length) return true;
      var rank = needed[i], pool = pools[rank] || [];
      for (var a = 0; a < pool.length; a++) {
        var c = pool[a];
        if (used[c.id]) continue;
        used[c.id] = true; result.push(c);
        if (bt(i + 1, wildUsed)) return true;
        result.pop(); delete used[c.id];
        break;
      }
      for (var w = wildUsed; w < wilds.length; w++) {
        var wc = wilds[w];
        if (used[wc.id]) continue;
        used[wc.id] = true; result.push(wc);
        if (bt(i + 1, w + 1)) return true;
        result.pop(); delete used[wc.id];
        break;
      }
      return false;
    }
    return bt(0, 0) ? result : null;
  }

  function matchSelection(cards, needed, wildRank) {
    var slots = needed.slice();
    function bt(i) {
      if (i === cards.length) return slots.length === 0;
      var card = cards[i];
      if (isWild(card, wildRank)) {
        var tried = {};
        for (var s = 0; s < slots.length; s++) {
          if (tried[slots[s]]) continue;
          tried[slots[s]] = true;
          var v = slots[s];
          slots.splice(s, 1);
          if (bt(i + 1)) return true;
          slots.splice(s, 0, v);
        }
        return false;
      }
      var pos = slots.indexOf(card.rank);
      if (pos < 0) return false;
      slots.splice(pos, 1);
      if (bt(i + 1)) return true;
      slots.splice(pos, 0, card.rank);
      return false;
    }
    return bt(0);
  }

  function makePattern(tpl, cards, wildRank) {
    var wildUsed = wildRank ? cards.filter(function (c) { return isWild(c, wildRank); }).length : 0;
    return {
      type: tpl.type,
      rank: tpl.rank,
      len: tpl.len || 1,
      size: cards.length,
      tier: tpl.tier || 0,
      wildUsed: wildUsed,
      pure: wildUsed === cards.length,
      cards: cards
    };
  }

  function analyzeCards(cards, mode, wildRank) {
    if (!cards || !cards.length) return [];
    var tpls = buildTemplates(mode).filter(function (t) { return t.size === cards.length; });
    var found = {}, out = [];
    tpls.forEach(function (tpl) {
      var neededs = expandTemplate(tpl, cards, wildRank);
      neededs.forEach(function (needed) {
        if (!matchSelection(cards, needed, wildRank)) return;
        var p = makePattern(tpl, cards, wildRank);
        var key = [p.type, p.rank, p.len, p.tier].join('|');
        if (!found[key]) { found[key] = true; out.push(p); }
      });
    });
    out.sort(function (a, b) { return patternPower(b, mode) - patternPower(a, mode); });
    return out;
  }

  function patternPower(p, mode) {
    if (p.type === 'rocket') return 1e9;
    if (p.type === 'joker_bomb') return 9e8;
    if (p.type === 'bomb') {
      var wildTier = p.pure ? 30 : (p.wildUsed ? 10 : 20);
      return p.tier * 100000 + wildTier * 1000 + p.rank;
    }
    return p.rank * 100 + p.len * 10 + p.size;
  }

  function beats(pattern, target, mode) {
    if (!target) return true;
    if (!pattern) return false;
    if (pattern.type === 'rocket') return target.type !== 'rocket';
    if (target.type === 'rocket') return false;
    var isBomb = function (p) { return p.type === 'bomb' || p.type === 'joker_bomb'; };
    if (isBomb(pattern)) {
      if (isBomb(target)) return patternPower(pattern, mode) > patternPower(target, mode);
      return true;
    }
    if (isBomb(target)) return false;
    if (pattern.type !== target.type || pattern.len !== target.len || pattern.size !== target.size) return false;
    return pattern.rank > target.rank;
  }

  function bestPattern(cards, mode, wildRank, target) {
    var candidates = analyzeCards(cards, mode, wildRank).filter(function (p) {
      return beats(p, target, mode);
    });
    return candidates.length ? candidates[0] : null;
  }

  function generateCombos(hand, mode, wildRank) {
    var tpls = buildTemplates(mode);
    var seen = {}, out = [];
    tpls.forEach(function (tpl) {
      var neededs = expandTemplate(tpl, hand, wildRank);
      neededs.forEach(function (needed) {
        var cards = selectCardsForRanks(hand, needed, wildRank);
        if (!cards) return;
        var key = cards.map(function (c) { return c.id; }).sort().join('|');
        if (seen[key]) return;
        seen[key] = true;
        var pats = analyzeCards(cards, mode, wildRank);
        if (pats.length) out.push({ cards: cards, pattern: pats[0] });
      });
    });
    return out;
  }

  function patternLabel(p) {
    if (!p) return '';
    var names = {
      single: '单张', pair: '对子', triple: '三张', triple_single: '三带一',
      triple_pair: '三带二', straight: '顺子', pair_straight: '连对',
      plane: '飞机', plane_single: '飞机带单', plane_pair: '飞机带对',
      four_two_single: '四带二', four_two_pair: '四带两对',
      bomb: p.size + ' 炸', rocket: '王炸', joker_bomb: '天王炸'
    };
    var suffix = p.wildUsed ? (p.pure ? '（纯癞子）' : '（软炸）') : '';
    return (names[p.type] || '出牌') + suffix;
  }

  global.DDZRules = {
    SUITS: SUITS,
    RANK_LABEL: RANK_LABEL,
    MODE_NAMES: MODE_NAMES,
    createDeck: createDeck,
    shuffle: shuffle,
    deal: deal,
    sortHand: sortHand,
    isWild: isWild,
    analyzeCards: analyzeCards,
    bestPattern: bestPattern,
    beats: beats,
    patternPower: patternPower,
    patternLabel: patternLabel,
    generateCombos: generateCombos,
    buildTemplates: buildTemplates
  };
})(window);
