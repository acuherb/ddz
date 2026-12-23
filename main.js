/* 界面交互、角色表情与本地存档。 */
(function () {
  'use strict';

  var R = window.DDZRules;
  var A = window.DDZAudio;
  var $ = function (id) { return document.getElementById(id); };
  var STORE_KEY = 'ddz_web_profile_v1';
  var AVATARS = ['😀', '🦊', '🐱', '🐶', '🐼', '🐯'];
  var EMOJIS = ['😀', '😎', '😂', '😤', '😭', '👍', '👏', '🔥', '💪', '🎉'];
  var AI_STATS = {};

  var profile = loadProfile();
  var game = null;
  var selected = {};
  var hintIds = {};
  var aiTimer = null;
  var messageTimer = null;
  var avatarState = {};
  var autoPlay = false;

  function defaultProfile() {
    return {
      coins: 1000, games: 0, wins: 0, landlordGames: 0, landlordWins: 0, best: 0, avatar: '😀',
      audio: { music: true, sfx: true, voice: true }
    };
  }
  function loadProfile() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        var p = Object.assign(defaultProfile(), JSON.parse(raw));
        p.audio = Object.assign(defaultProfile().audio, p.audio || {});
        return p;
      }
    } catch (e) {}
    return defaultProfile();
  }
  function saveProfile() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(profile)); } catch (e) {}
  }

  ['music', 'sfx', 'voice'].forEach(function (k) {
    var wanted = profile.audio[k] !== false;
    if (A.isEnabled(k) !== wanted) A.setEnabled(k, wanted);
  });

  function genderOf(seat) {
    if (seat === 0) {
      var femaleAvatars = { '🐱': true, '🐼': true };
      return femaleAvatars[profile.avatar] ? 'female' : 'male';
    }
    return ['', 'male', 'female', 'male'][seat] || 'male';
  }

  function characterSrc(seat, role) {
    return 'assets/characters/' + (role === 'landlord' ? 'landlord' : 'farmer') + '-' + genderOf(seat) + '.webp';
  }

  function rankKey(rank) {
    if (rank === 16) return 'small_joker';
    if (rank === 17) return 'big_joker';
    if (rank <= 10) return String(rank);
    return { 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2' }[rank] || '';
  }

  function voiceKeyForPattern(pattern) {
    var map = {
      triple_single: 'trio_single', triple_pair: 'trio_pair',
      straight: 'straight', pair_straight: 'straight_pair',
      plane: 'plane', plane_single: 'plane_single', plane_pair: 'plane_pair',
      four_two_single: 'four_two_single', four_two_pair: 'four_two_pair',
      bomb: 'bomb', rocket: 'rocket', joker_bomb: 'rocket'
    };
    if (pattern.type === 'single' || pattern.type === 'pair' || pattern.type === 'triple') {
      var base = pattern.type === 'triple' ? 'trio' : pattern.type;
      var rk = rankKey(pattern.rank);
      if (!rk) return '';
      if (base !== 'single' && (pattern.rank === 16 || pattern.rank === 17)) return '';
      return base + '_' + rk;
    }
    return map[pattern.type] || '';
  }

  function renderMyMood() {
    var el = $('myBubble');
    if (!el) return;
    var st = avatarState[0];
    if (st && st.text) { el.textContent = st.text; el.hidden = false; }
    else el.hidden = true;
  }

  function setMood(seat, mood, text, hot, voiceText, voiceKey) {
    var old = avatarState[seat];
    if (old && old.timer) clearTimeout(old.timer);
    avatarState[seat] = { mood: mood, text: text || '', hot: !!hot, timer: null };
    if (voiceKey) A.sayKey(voiceKey, genderOf(seat), voiceText || text);
    else if (voiceText) A.say(voiceText, genderOf(seat));
    renderSeats();
    renderMyMood();
    avatarState[seat].timer = setTimeout(function () {
      var cur = avatarState[seat];
      if (cur && cur.mood === mood) {
        avatarState[seat] = { mood: 'idle', text: '', hot: false, timer: null };
        renderSeats();
        renderMyMood();
      }
    }, 1700);
  }

  function clearMoods() {
    Object.keys(avatarState).forEach(function (k) {
      if (avatarState[k] && avatarState[k].timer) clearTimeout(avatarState[k].timer);
    });
    avatarState = {};
    renderMyMood();
  }

  function toast(text) {
    var el = $('toast');
    el.textContent = text;
    el.hidden = false;
    clearTimeout(messageTimer);
    messageTimer = setTimeout(function () { el.hidden = true; }, 1800);
  }

  function tableMessage(text) {
    var el = $('tableMessage');
    el.textContent = text;
    el.style.opacity = '1';
    setTimeout(function () { el.style.opacity = '0'; }, 1500);
  }

  function statsHTML() {
    var winRate = profile.games ? Math.round(profile.wins / profile.games * 100) : 0;
    var ldRate = profile.landlordGames ? Math.round(profile.landlordWins / profile.landlordGames * 100) : 0;
    return [
      ['金币', profile.coins], ['总场次', profile.games], ['胜率', winRate + '%'],
      ['当地主胜率', ldRate + '%'], ['单局最高', profile.best], ['头像', profile.avatar]
    ].map(function (s) {
      return '<div class="stat"><b>' + s[1] + '</b><span>' + s[0] + '</span></div>';
    }).join('');
  }

  function renderStats() {
    $('lobbyStats').innerHTML = statsHTML();
    $('profileStats').innerHTML = statsHTML();
    $('coinTop').textContent = profile.coins;
  }

  function updateSoundUI() {
    var on = A.anyEnabled();
    $('btnSound').innerHTML = on ? '🔊 <span>音效开</span>' : '🔇 <span>音效关</span>';
    $('btnSoundTable').textContent = on ? '🔊' : '🔇';
    document.querySelectorAll('[data-audio]').forEach(function (btn) {
      var enabled = A.isEnabled(btn.dataset.audio);
      btn.classList.toggle('on', enabled);
      btn.querySelector('b').textContent = enabled ? '开' : '关';
    });
  }

  function updateAutoUI() {
    var btn = $('btnAuto');
    btn.classList.toggle('on', autoPlay);
    btn.textContent = autoPlay ? '🤖 取消托管' : '🤖 托管';
  }

  function showLobby() {
    clearTimeout(aiTimer);
    A.stopVoice();
    clearMoods();
    autoPlay = false;
    updateAutoUI();
    game = null;
    $('game').hidden = true;
    $('lobby').hidden = false;
    renderStats();
  }

  function startGame(mode) {
    maybeRotateTip();
    A.resume();
    A.stopVoice();
    A.playMusic();
    A.sfx('click');
    var overlay = document.createElement('div');
    overlay.className = 'match-overlay';
    overlay.innerHTML = '<div class="match-box"><div class="spinner"></div><h3>正在安排牌友…</h3><p>马上开局，等待约 1 秒</p></div>';
    document.body.appendChild(overlay);
    setTimeout(function () {
      overlay.remove();
      $('lobby').hidden = true;
      $('game').hidden = false;
      $('table').className = 'table mode-' + mode;
      selected = {}; hintIds = {};
      $('emojiBar').hidden = true;
      clearMoods();
      autoPlay = false;
      updateAutoUI();
      game = new window.DDZGame(mode, onGameEvent);
      game.myAvatar = profile.avatar;
      game.newRound();
      render();
    }, 900);
  }

  function cardHTML(card, opts) {
    opts = opts || {};
    if (opts.back) return '<div class="card back small"></div>';
    var label = R.RANK_LABEL[card.rank] || card.rank;
    var red = card.suit === '♥' || card.suit === '♦';
    var wild = opts.wild && R.isWild(card, game.wildRank);
    return '<div class="card ' + (red ? 'red' : 'black') + (wild ? ' wild' : '') + (opts.small ? ' small' : '') + '" title="' + label + '">' +
      '<span class="rank">' + label + '</span><span class="suit">' + card.suit + '</span>' +
      '<span class="big-suit">' + card.suit + '</span></div>';
  }

  function seatClass(seat) {
    if (game.playerCount === 3) return seat === 1 ? 'seat-left' : 'seat-right';
    return seat === 1 ? 'seat-left' : (seat === 2 ? 'seat-top' : 'seat-right');
  }

  function renderSeats() {
    if (!game) return;
    var html = '';
    game.players.forEach(function (p) {
      if (p.seat === 0) return;
      var active = game.current === p.seat && game.phase !== 'over' ? ' active' : '';
      var role = p.role ? '<span class="role-badge ' + (p.role === 'farmer' ? 'farmer' : '') + '">' +
        (p.role === 'landlord' ? '地主' : '农民') + '</span>' : '';
      var st = avatarState[p.seat] || { mood: 'idle', text: '', hot: false };
      var bubble = st.text ? '<div class="bubble' + (st.hot ? ' hot' : '') + '">' + st.text + '</div>' : '';
      var backs = '<div style="display:flex;gap:2px">' +
        '<div class="card-back-mini"></div><div class="card-back-mini"></div><div class="card-back-mini"></div></div>';
      html += '<div class="seat ' + seatClass(p.seat) + active + '" data-seat="' + p.seat + '">' +
        '<div class="avatar">' +
        '<img class="character-img mood-' + st.mood + '" src="' + characterSrc(p.seat, p.role) + '" alt="">' +
        (p.role === 'landlord' ? '<span class="crown">👑</span>' : '') + bubble + '</div>' +
        '<div class="seat-info"><div class="name">' + p.name + role + '</div>' +
        '<div class="meta">' + p.count + ' 张牌</div>' + backs + '</div></div>';
    });
    $('seats').innerHTML = html;
  }

  function renderBottom() {
    var html = '<span class="mini-label">底牌</span>';
    game.bottom.forEach(function (c) {
      html += cardHTML(c, { small: true, back: !game.bottomRevealed, wild: game.bottomRevealed });
    });
    if (game.wildRank && game.bottomRevealed) {
      html += '<span class="mini-label">癞子点：' + R.RANK_LABEL[game.wildRank] + '</span>';
    }
    $('bottomCards').innerHTML = html;
  }

  function renderPlayArea() {
    var latest = {};
    game.history.forEach(function (h) {
      if (h.type === 'clear') { latest = {}; return; }
      if (h.type === 'play') latest[h.seat] = { cards: h.cards, pattern: h.pattern };
      else if (h.type === 'pass') latest[h.seat] = { pass: true };
    });
    var html = '';
    game.players.forEach(function (p) {
      var item = latest[p.seat];
      if (!item) return;
      var zone = p.seat === 0 ? 'me' :
        (p.seat === 1 ? 'left' : (p.seat === 2 && game.playerCount === 4 ? 'top' : 'right'));
      var lead = game.lastPlay && game.lastPlay.seat === p.seat ? ' lead' : '';
      var body = item.pass
        ? '<div class="pass-mark">不 出</div>'
        : '<div class="play-cards">' + item.cards.map(function (c) { return cardHTML(c, { small: true }); }).join('') + '</div>' +
          '<div class="play-owner">' + (p.seat === 0 ? '我' : p.name) + ' · ' + R.patternLabel(item.pattern) + '</div>';
      html += '<div class="play-zone play-zone-' + zone + lead + '">' + body + '</div>';
    });
    $('playArea').innerHTML = html;
  }

  function renderHand() {
    var html = '';
    game.hands[0].forEach(function (c) {
      var cls = selected[c.id] ? ' selected' : (hintIds[c.id] ? ' hint' : '');
      html += '<div data-card="' + c.id + '" class="hand-card' + cls + '">' + cardHTML(c, { wild: true }) + '</div>';
    });
    $('myHand').className = 'my-hand' + (game.hands[0].length > 20 ? ' many' : '');
    $('myHand').innerHTML = html;
  }

  function renderBars() {
    var mine = game.current === 0 && game.phase !== 'over' && !autoPlay;
    $('bidBar').hidden = !(game.phase === 'bid' && mine);
    $('playBar').hidden = !(game.phase === 'play' && mine);
    if (game.phase === 'play') $('btnPass').disabled = !game.canPass();
    var role = game.players[0].role ? (game.players[0].role === 'landlord' ? '👑 地主' : '🌾 农民') : '';
    $('myRole').textContent = role;
    $('myCount').textContent = game.hands[0].length + ' 张';
    $('myAvatar').style.backgroundImage = "url('" + characterSrc(0, game.players[0].role) + "')";
    $('roomTitle').textContent = R.MODE_NAMES[game.mode] + ' · ' + (game.phase === 'bid' ? '叫分中' : '对局中');
    $('roomBase').textContent = game.baseScore;
    $('roomMulti').textContent = game.multiplier;
  }

  function render() {
    if (!game) return;
    renderSeats();
    renderBottom();
    renderPlayArea();
    renderHand();
    renderBars();
    scheduleAI();
  }

  function scheduleAI() {
    clearTimeout(aiTimer);
    if (!game || game.phase === 'over') return;
    if (!game.players[game.current].isAI && !(autoPlay && game.current === 0)) return;
    var waited = 0;
    function run() {
      if (!game || game.phase === 'over') return;
      /* 等语音播完再走下一步，避免抢话打断；上限兜底防止异常卡住对局。 */
      if (A.voiceBusy() && waited < 2200) {
        waited += 120;
        aiTimer = setTimeout(run, 120);
        return;
      }
      game.stepAI();
      render();
    }
    aiTimer = setTimeout(run, 620);
  }

  function onGameEvent(type, data) {
    if (type === 'deal' && game) {
      selected = {}; hintIds = {};
      clearMoods();
      A.sfx('deal');
      render();
    }
    if (type === 'message') tableMessage(data.text);
    if (type === 'bid') {
      var value = data.value;
      tableMessage(value ? game.players[data.seat].name + ' 叫 ' + value + ' 分' : game.players[data.seat].name + ' 不叫');
      A.sfx('bid');
      setMood(data.seat, value ? 'play' : 'pass', value ? '叫' + value + '分' : '不叫', false,
        value ? '叫' + value + '分' : '不叫', 'bid_' + value);
    }
    if (type === 'landlord') {
      tableMessage(game.players[data.seat].name + ' 当地主 · ' + data.bid + ' 分');
      A.sfx('landlord');
      setMood(data.seat, 'play', '我是地主', true, '我是地主', 'landlord');
    }
    if (type === 'play') {
      var p = data.pattern;
      var label = R.patternLabel(p);
      var sound = 'play', mood = 'play', text = label, voice = '';
      if (p.type === 'rocket') { sound = 'rocket'; mood = 'bomb'; text = '王炸'; voice = '王炸'; }
      else if (p.type === 'joker_bomb') { sound = 'rocket'; mood = 'bomb'; text = '天王炸'; voice = '天王炸'; }
      else if (p.type === 'bomb') { sound = 'bomb'; mood = 'bomb'; text = '炸！'; voice = '炸'; }
      else if (p.type.indexOf('plane') === 0) { sound = 'plane'; text = '飞机'; voice = '飞机'; }
      A.sfx(sound);
      setMood(data.seat, mood, text, sound === 'bomb' || sound === 'rocket', voice || label, voiceKeyForPattern(p));
      var left = game.players[data.seat].count;
      if (left === 1 || left === 2) {
        A.sfx('warn');
        A.sayKey('warn_' + left, genderOf(data.seat), '我只剩' + left + '张牌了');
      }
    }
    if (type === 'pass') {
      A.sfx('pass');
      var wantBuqi = data.seat === 0 ? false : Math.random() < 0.55;
      var phrase = wantBuqi ? '要不起' : '过';
      setMood(data.seat, 'pass', phrase, false, phrase, wantBuqi ? 'pass_2' : 'pass_3');
    }
    if (type === 'over') onGameOver(data);
  }

  function onGameOver(result) {
    clearTimeout(aiTimer);
    profile.games++;
    if (result.iWin) profile.wins++;
    if (result.iAmLandlord) profile.landlordGames++;
    if (result.iAmLandlord && result.iWin) profile.landlordWins++;
    profile.coins += result.deltas[0];
    profile.best = Math.max(profile.best, result.unit * result.multiplier);
    saveProfile();
    renderStats();
    A.result(result.iWin);
    game.players.forEach(function (p) {
      var won = (result.landlordWin && p.seat === game.landlord) || (!result.landlordWin && p.seat !== game.landlord);
      setMood(p.seat, won ? 'win' : 'lose', won ? '赢了' : '输了', false, '');
    });
    var winner = game.players[result.winner].name;
    $('resultTitle').textContent = result.iWin ? '胜 利' : '失 败';
    $('resultTitle').className = 'result-title' + (result.iWin ? '' : ' lose');
    $('resultDetail').innerHTML =
      '<div>' + winner + ' 先出完牌，' + (result.landlordWin ? '地主胜' : '农民胜') + '</div>' +
      '<div>倍数 <b>×' + result.multiplier + '</b> · 本局基数 <b>' + result.unit + '</b></div>' +
      '<div>金币变化 <b>' + (result.deltas[0] >= 0 ? '+' : '') + result.deltas[0] + '</b> · 现有 <b>' + profile.coins + '</b></div>';
    $('resultModal').hidden = false;
  }

  function doPass() {
    if (!game || game.current !== 0 || autoPlay) return;
    var res = game.pass();
    if (!res.ok) { toast(res.reason); A.sfx('error'); return; }
    selected = {}; hintIds = {};
    render();
  }

  function openModal(id) { $(id).hidden = false; A.sfx('click'); }
  function closeModal(id) { $(id).hidden = true; A.sfx('click'); }

  function aiStats(name) {
    if (!AI_STATS[name]) {
      var g = 12 + Math.floor(Math.random() * 40);
      AI_STATS[name] = { games: g, wins: Math.round(g * 0.5) };
    }
    return AI_STATS[name];
  }

  function renderAvatarPick() {
    $('avatarPick').innerHTML = AVATARS.map(function (a) {
      return '<button type="button" data-avatar="' + a + '" class="' + (a === profile.avatar ? 'on' : '') + '">' + a + '</button>';
    }).join('');
  }

  function maybeRotateTip() {
    var phone = Math.min(window.innerWidth, window.innerHeight) < 600;
    var portrait = window.innerHeight > window.innerWidth;
    if (phone && portrait && !sessionStorage.getItem('ddz_no_rotate')) $('rotateTip').hidden = false;
  }

  function emojiBarHTML() {
    return EMOJIS.map(function (e) { return '<button type="button" data-emoji="' + e + '">' + e + '</button>'; }).join('');
  }

  function openSeatCard(seat) {
    var p = game.players[seat];
    if (!p) return;
    var s = aiStats(p.name);
    $('cardName').textContent = p.name;
    var roleTxt = p.role === 'landlord' ? '地主' : (p.role === 'farmer' ? '农民' : '待定');
    var rate = Math.round(s.wins / s.games * 100);
    $('cardBody').innerHTML =
      '<div class="card-avatar">' + p.avatar + '</div><div>身份：' + roleTxt + ' · 牌友</div>' +
      '<div class="card-stats"><div><b>' + s.games + '</b><span>总场次</span></div>' +
      '<div><b>' + rate + '%</b><span>胜率</span></div></div>';
    openModal('cardModal');
  }

  function shareResult() {
    if (!game || !game.result) return;
    var r = game.result, c = document.createElement('canvas');
    c.width = 720; c.height = 900;
    var g = c.getContext('2d');
    var grad = g.createLinearGradient(0, 0, 0, 900);
    grad.addColorStop(0, '#1b7343'); grad.addColorStop(1, '#082d1b');
    g.fillStyle = grad; g.fillRect(0, 0, 720, 900);
    g.textAlign = 'center'; g.fillStyle = '#f5d67b';
    g.font = 'bold 72px sans-serif'; g.fillText(r.iWin ? '胜 利' : '失 败', 360, 180);
    g.fillStyle = '#f7f2e4'; g.font = '30px sans-serif';
    g.fillText(R.MODE_NAMES[game.mode] + ' · 倍数 ×' + r.multiplier, 360, 260);
    g.fillText('金币 ' + (r.deltas[0] >= 0 ? '+' : '') + r.deltas[0], 360, 320);
    g.fillStyle = '#a9c3b3'; g.font = '24px sans-serif';
    g.fillText('斗地主 Web 版 · 战绩分享', 360, 840);
    var url = c.toDataURL('image/png');
    $('shareImg').src = url;
    $('btnDownload').dataset.href = url;
    openModal('shareModal');
  }

  document.addEventListener('click', function (e) {
    var seatEl = e.target.closest('[data-seat]');
    if (seatEl && game) { openSeatCard(Number(seatEl.dataset.seat)); return; }

    var emoji = e.target.closest('[data-emoji]');
    if (emoji && game) {
      setMood(0, 'play', emoji.dataset.emoji, false, '');
      $('emojiBar').hidden = true;
      return;
    }

    var start = e.target.closest('[data-start]');
    if (start) { startGame(start.dataset.start); return; }

    var bid = e.target.closest('[data-bid]');
    if (bid && game && game.phase === 'bid' && game.current === 0 && !autoPlay) {
      game.bid(Number(bid.dataset.bid));
      selected = {}; render();
      return;
    }

    var card = e.target.closest('[data-card]');
    if (card && game && game.current === 0 && game.phase === 'play' && !autoPlay) {
      var id = card.dataset.card;
      if (selected[id]) delete selected[id]; else selected[id] = true;
      hintIds = {};
      A.sfx('select');
      renderHand();
      return;
    }

    var audioSwitch = e.target.closest('[data-audio]');
    if (audioSwitch) {
      var key = audioSwitch.dataset.audio;
      var next = !A.isEnabled(key);
      A.setEnabled(key, next);
      profile.audio[key] = next;
      saveProfile(); updateSoundUI();
      if (next) A.sfx('click');
      return;
    }

    var close = e.target.closest('[data-close]');
    if (close) { closeModal(close.dataset.close); return; }

    var avatar = e.target.closest('[data-avatar]');
    if (avatar) {
      profile.avatar = avatar.dataset.avatar;
      if (game) game.players[0].avatar = profile.avatar;
      saveProfile(); renderStats(); renderAvatarPick(); renderSeats(); A.sfx('click');
      return;
    }

    var id = e.target.id;
    if (id === 'btnHome' || id === 'btnLeave') { A.sfx('click'); showLobby(); return; }
    if (id === 'btnProfile') { renderAvatarPick(); updateSoundUI(); openModal('profileModal'); return; }
    if (id === 'btnRules') { openModal('rulesModal'); return; }
    if (id === 'btnSound' || id === 'btnSoundTable') {
      A.setAll(!A.anyEnabled());
      profile.audio = { music: A.isEnabled('music'), sfx: A.isEnabled('sfx'), voice: A.isEnabled('voice') };
      saveProfile(); updateSoundUI();
      if (A.anyEnabled()) A.sfx('click');
      return;
    }
    if (id === 'btnResetStats') { openModal('resetModal'); return; }
    if (id === 'btnResetConfirm') {
      profile = defaultProfile(); saveProfile(); renderStats();
      closeModal('resetModal'); A.sfx('warn'); toast('战绩已重置');
      return;
    }
    if (id === 'btnAuto') {
      if (!game || game.phase === 'over') return;
      autoPlay = !autoPlay;
      game.players[0].isAI = autoPlay;
      updateAutoUI();
      A.sfx('click');
      toast(autoPlay ? '已开启托管，电脑替你出牌' : '已取消托管');
      if (autoPlay) { selected = {}; hintIds = {}; }
      render();
      return;
    }
    if (id === 'btnClear') { selected = {}; hintIds = {}; A.sfx('click'); renderHand(); return; }
    if (id === 'btnHint') {
      if (!game || game.current !== 0) return;
      var cards = game.hint();
      if (!cards) {
        if (game.canPass()) {
          toast('没有能压过的牌，自动不出');
          doPass();
        } else {
          toast('轮到你先出，请先选牌'); A.sfx('error');
        }
        return;
      }
      selected = {}; hintIds = {};
      cards.forEach(function (c) { selected[c.id] = true; hintIds[c.id] = true; });
      A.sfx('select');
      renderHand();
      return;
    }
    if (id === 'btnPlay') {
      if (!game || game.current !== 0) return;
      var cards2 = game.hands[0].filter(function (c) { return selected[c.id]; });
      var res = game.play(cards2);
      if (!res.ok) { toast(res.reason); A.sfx('error'); return; }
      selected = {}; hintIds = {};
      render();
      return;
    }
    if (id === 'btnPass') { doPass(); return; }
    if (id === 'btnAgain') { closeModal('resultModal'); startGame(game ? game.mode : 'classic'); return; }
    if (id === 'btnBackLobby') { closeModal('resultModal'); showLobby(); return; }
    if (id === 'btnShare') { shareResult(); return; }
    if (id === 'btnDownload') {
      var a = document.createElement('a');
      a.download = 'ddz-result.png'; a.href = $('btnDownload').dataset.href;
      document.body.appendChild(a); a.click(); a.remove();
      toast('已开始下载'); return;
    }
    if (id === 'btnEmoji' && game) {
      var bar = $('emojiBar');
      bar.hidden = !bar.hidden;
      if (!bar.hidden) bar.innerHTML = emojiBarHTML();
      A.sfx('click'); return;
    }
    if (id === 'btnLandscape') {
      $('rotateTip').hidden = true;
      if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {});
      if (window.screen && screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () {});
      return;
    }
    if (id === 'btnStayPortrait') {
      $('rotateTip').hidden = true;
      sessionStorage.setItem('ddz_no_rotate', '1');
      return;
    }
  });

  $('rulesBody').innerHTML =
    '<h3>基本规则</h3><p>三位玩家叫分，叫分最高者当地主并获得底牌，其余为农民。地主先出牌，最先出完手牌的一方获胜。</p>' +
    '<h3>牌型</h3><p>单张、对子、三张、三带一、三带二、顺子（5 张以上）、连对（3 对以上）、飞机、飞机带翅膀、四带二、炸弹、王炸。</p>' +
    '<h3>癞子玩法</h3><p>定地主后从底牌翻出一个点数作为癞子，可代替任意普通牌（不能代替大小王）。软炸 ×2、硬炸 ×4、纯癞子炸 ×4、王炸 ×2。</p>' +
    '<h3>两副牌</h3><p>108 张牌，4 人各 25 张，底牌 8 张。1 地主对 3 农民，仅支持三带对与飞机带对。4/5 炸 ×2，6/7 炸 ×4，8 炸与四王天王炸 ×8。</p>' +
    '<h3>操作</h3><p>点击手牌选中或取消，点“出牌”确认；“提示”会帮你选一手能压过的牌，若无牌可压会自动不出；“托管”由电脑代你叫分和出牌，再点一次即可取消。</p>' +
    '<h3>声音</h3><p>牌桌有循环背景音乐、出牌/过/炸等音效和语音报牌（会按牌型与点数朗读，例如“对三”“炸弹”“要不起”），可在右上角或用户中心里分别开关。</p>';

  document.addEventListener('click', function unlockAudio() {
    A.resume();
    if (A.isEnabled('music')) A.playMusic();
  }, { once: true });

  renderStats();
  updateSoundUI();
})();
