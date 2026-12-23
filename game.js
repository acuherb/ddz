/* 对局状态机：发牌、叫分、出牌、结算。 */
(function (global) {
  'use strict';

  var R = global.DDZRules;
  var AI = global.DDZAI;

  var AI_PROFILES = [
    { name: '小狐', avatar: '🦊' },
    { name: '阿猫', avatar: '🐱' },
    { name: '大壮', avatar: '🐶' },
    { name: '团团', avatar: '🐼' }
  ];

  function bombMultiplier(p, mode) {
    if (!p) return 1;
    if (p.type === 'rocket') return 2;
    if (p.type === 'joker_bomb') return 8;
    if (p.type === 'bomb') {
      if (mode === 'two') return p.tier >= 8 ? 8 : (p.tier >= 6 ? 4 : 2);
      if (mode === 'laizi') return p.pure ? 4 : (p.wildUsed ? 2 : 4);
      return 2;
    }
    return 1;
  }

  function Game(mode, onEvent) {
    this.mode = mode;
    this.onEvent = onEvent || function () {};
    this.playerCount = mode === 'two' ? 4 : 3;
    this.baseScore = 100;
    this.myAvatar = '😀';
    this.newRound();
  }

  Game.prototype.emit = function (type, data) {
    this.onEvent(type, data || {});
  };

  Game.prototype.newRound = function () {
    var dealt = R.deal(this.mode, this.playerCount);
    this.hands = dealt.hands;
    this.bottom = dealt.bottom;
    this.bottomCount = dealt.bottomCount;
    this.wildRank = dealt.wildRank;
    this.bottomRevealed = false;
    this.players = [];
    for (var i = 0; i < this.playerCount; i++) {
      var profile = i === 0 ? { name: '我', avatar: this.myAvatar } : AI_PROFILES[(i - 1) % AI_PROFILES.length];
      this.players.push({
        seat: i, name: profile.name, avatar: profile.avatar, isAI: i !== 0,
        count: this.hands[i].length, role: ''
      });
    }
    this.phase = 'bid';
    this.current = Math.floor(Math.random() * this.playerCount);
    this.bids = new Array(this.playerCount).fill(null);
    this.highestBid = 0;
    this.highestSeat = -1;
    this.landlord = -1;
    this.multiplier = 1;
    this.lastPlay = null;
    this.passCount = 0;
    this.history = [];
    this.result = null;
    this.emit('deal');
  };

  Game.prototype.currentPlayer = function () { return this.players[this.current]; };

  Game.prototype.bid = function (value) {
    if (this.phase !== 'bid') return false;
    var seat = this.current;
    if (this.bids[seat] !== null) return false;
    if (value > this.highestBid) { this.highestBid = value; this.highestSeat = seat; }
    this.bids[seat] = value;
    this.emit('bid', { seat: seat, value: value });
    if (this.bids.every(function (v) { return v !== null; })) {
      if (this.highestBid === 0) {
        this.emit('message', { text: '都不叫，重新发牌' });
        setTimeout(function () { this.newRound(); }.bind(this), 1200);
        return true;
      }
      this.landlord = this.highestSeat;
      this.bottomRevealed = true;
      this.players.forEach(function (p) {
        p.role = p.seat === this.landlord ? 'landlord' : 'farmer';
      }, this);
      this.hands[this.landlord] = R.sortHand(this.hands[this.landlord].concat(this.bottom));
      this.players[this.landlord].count = this.hands[this.landlord].length;
      this.phase = 'play';
      this.current = this.landlord;
      this.multiplier = this.highestBid;
      this.emit('landlord', { seat: this.landlord, bid: this.highestBid });
    } else {
      this.current = (this.current + 1) % this.playerCount;
    }
    this.emit('render');
    return true;
  };

  Game.prototype.canPass = function () {
    return this.phase === 'play' && !!(this.lastPlay && this.lastPlay.seat !== this.current);
  };

  Game.prototype.checkPlay = function (cards) {
    if (this.phase !== 'play') return { ok: false, reason: '现在不是出牌阶段' };
    if (!cards || !cards.length) return { ok: false, reason: '请先选牌' };
    var target = this.lastPlay ? this.lastPlay.pattern : null;
    var pattern = R.bestPattern(cards, this.mode, this.wildRank, target);
    if (!pattern) return { ok: false, reason: target ? '牌型或大小不合适' : '不是有效的牌型' };
    return { ok: true, pattern: pattern };
  };

  Game.prototype.play = function (cards) {
    var check = this.checkPlay(cards);
    if (!check.ok) return check;
    var pattern = check.pattern;
    var ids = {};
    cards.forEach(function (c) { ids[c.id] = true; });
    this.hands[this.current] = this.hands[this.current].filter(function (c) { return !ids[c.id]; });
    this.players[this.current].count = this.hands[this.current].length;
    this.lastPlay = { seat: this.current, pattern: pattern, cards: cards.slice() };
    this.passCount = 0;
    this.history.push({ seat: this.current, type: 'play', pattern: pattern, cards: cards.slice() });
    var mult = bombMultiplier(pattern, this.mode);
    if (mult > 1) {
      this.multiplier *= mult;
      this.emit('message', { text: R.patternLabel(pattern) + ' ×' + mult });
    }
    this.emit('play', { seat: this.current, pattern: pattern, cards: cards });
    if (this.hands[this.current].length === 0) {
      this.finish(this.current);
      return { ok: true };
    }
    this.current = (this.current + 1) % this.playerCount;
    this.emit('render');
    return { ok: true };
  };

  Game.prototype.pass = function () {
    if (!this.canPass()) return { ok: false, reason: '本轮不能不出' };
    var lastSeat = this.lastPlay.seat;
    this.history.push({ seat: this.current, type: 'pass' });
    this.emit('pass', { seat: this.current });
    this.passCount++;
    if (this.passCount >= this.playerCount - 1) {
      this.lastPlay = null;
      this.passCount = 0;
      this.current = lastSeat;
      this.history.push({ seat: lastSeat, type: 'clear' });
      this.emit('message', { text: '新一轮，由' + this.players[lastSeat].name + '先出' });
    } else {
      this.current = (this.current + 1) % this.playerCount;
    }
    this.emit('render');
    return { ok: true };
  };

  Game.prototype.hint = function () {
    var target = this.lastPlay ? this.lastPlay.pattern : null;
    var combos = R.generateCombos(this.hands[0], this.mode, this.wildRank).filter(function (item) {
      return R.beats(item.pattern, target, this.mode);
    }, this);
    if (!combos.length) return null;
    combos.sort(function (a, b) {
      return (R.patternPower(a.pattern, this.mode) - a.cards.length * 3) -
             (R.patternPower(b.pattern, this.mode) - b.cards.length * 3);
    }.bind(this));
    return combos[0].cards;
  };

  Game.prototype.stepAI = function () {
    if (this.phase === 'bid') {
      var value = AI.chooseBid(this.hands[this.current], this.mode, this.wildRank);
      return this.bid(value);
    }
    if (this.phase === 'play' && this.players[this.current].isAI) {
      var state = {
        hand: this.hands[this.current], mode: this.mode, wildRank: this.wildRank,
        players: this.players, seat: this.current, landlord: this.landlord,
        lastPlay: this.lastPlay, passCount: this.passCount, history: this.history
      };
      var action = AI.choosePlay(state);
      if (!action) return this.pass();
      return this.play(action.cards);
    }
    return false;
  };

  Game.prototype.finish = function (winnerSeat) {
    this.phase = 'over';
    var landlordWin = winnerSeat === this.landlord;
    var unit = this.highestBid * this.baseScore * this.multiplier;
    var deltas = [];
    for (var i = 0; i < this.playerCount; i++) {
      var delta = 0;
      if (landlordWin) delta = i === this.landlord ? unit * (this.playerCount - 1) : -unit;
      else delta = i === this.landlord ? -unit * (this.playerCount - 1) : unit;
      deltas.push(delta);
    }
    this.result = {
      winner: winnerSeat, landlordWin: landlordWin, iAmLandlord: this.landlord === 0,
      iWin: landlordWin === (this.landlord === 0), unit: unit, multiplier: this.multiplier,
      deltas: deltas, mode: this.mode
    };
    this.emit('over', this.result);
  };

  global.DDZGame = Game;
})(window);
