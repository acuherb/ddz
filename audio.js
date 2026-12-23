/* 音频：原站音频素材优先，WebAudio 合成与程序 BGM 兜底。 */
(function (global) {
  'use strict';

  var ctx = null, master = null, sfxGain = null, musicGain = null;
  var musicSource = null, musicBuffer = null;
  var musicPlayer = null, resultPlayer = null;
  var voiceCache = {}, voicePlayer = null, voiceToken = 0;
  var voiceQueue = [], voicePlaying = false, voicePumpTimer = null;
  var VOICE_QUEUE_MAX = 3;
  var useFiles = true;
  var enabled = { music: true, sfx: true, voice: true };

  function init() {
    if (ctx) return ctx;
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    sfxGain = ctx.createGain(); sfxGain.gain.value = 0.85; sfxGain.connect(master);
    musicGain = ctx.createGain(); musicGain.gain.value = 0.16; musicGain.connect(master);
    return ctx;
  }

  function resume() {
    init();
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }

  function now() { return ctx ? ctx.currentTime : 0; }

  function tone(opt) {
    if (!ctx || !enabled.sfx) return;
    var t0 = opt.at || now();
    var osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = opt.type || 'sine';
    osc.frequency.setValueAtTime(opt.freq, t0);
    if (opt.to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, opt.to), t0 + opt.dur);
    var vol = opt.vol == null ? 0.2 : opt.vol;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + (opt.attack || 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + opt.dur);
    osc.connect(g);
    if (opt.filter) {
      var f = ctx.createBiquadFilter();
      f.type = opt.filterType || 'lowpass';
      f.frequency.value = opt.filter;
      g.connect(f); f.connect(sfxGain);
    } else {
      g.connect(sfxGain);
    }
    osc.start(t0); osc.stop(t0 + opt.dur + 0.02);
  }

  function noise(opt) {
    if (!ctx || !enabled.sfx) return;
    var t0 = opt.at || now();
    var len = Math.ceil(ctx.sampleRate * opt.dur);
    var buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ctx.createBufferSource(); src.buffer = buffer;
    var filter = ctx.createBiquadFilter();
    filter.type = opt.filterType || 'bandpass';
    filter.frequency.setValueAtTime(opt.freq || 1200, t0);
    if (opt.freqTo) filter.frequency.exponentialRampToValueAtTime(Math.max(40, opt.freqTo), t0 + opt.dur);
    filter.Q.value = opt.q || 0.8;
    var g = ctx.createGain();
    g.gain.setValueAtTime(opt.vol || 0.2, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + opt.dur * (opt.decay || 1));
    src.connect(filter); filter.connect(g); g.connect(sfxGain);
    src.start(t0); src.stop(t0 + opt.dur + 0.02);
  }

  var SFX = {
    click: function () { tone({ freq: 880, to: 1200, dur: 0.06, vol: 0.14, type: 'triangle' }); },
    select: function () { tone({ freq: 1400, to: 1900, dur: 0.05, vol: 0.12, type: 'sine' }); },
    deal: function () {
      for (var i = 0; i < 4; i++) {
        noise({ at: now() + i * 0.07, freq: 2600, freqTo: 900, dur: 0.08, vol: 0.16, q: 0.8 });
      }
    },
    bid: function () {
      tone({ freq: 660, dur: 0.1, vol: 0.18, type: 'square', filter: 2000 });
      tone({ freq: 990, dur: 0.14, vol: 0.14, type: 'square', at: now() + 0.08, filter: 2200 });
    },
    landlord: function () {
      [523, 659, 784, 1047].forEach(function (f, i) {
        tone({ freq: f, dur: 0.3, vol: 0.16, type: 'triangle', at: now() + i * 0.09 });
      });
    },
    play: function () {
      noise({ freq: 1800, freqTo: 700, dur: 0.13, vol: 0.2, q: 0.7 });
      tone({ freq: 520, to: 320, dur: 0.1, vol: 0.08, type: 'triangle' });
    },
    pass: function () { tone({ freq: 340, to: 220, dur: 0.16, vol: 0.13, type: 'sine' }); },
    bomb: function () {
      noise({ freq: 200, freqTo: 60, dur: 0.7, vol: 0.55, q: 0.5, filterType: 'lowpass', decay: 1.4 });
      tone({ freq: 160, to: 40, dur: 0.6, vol: 0.4, type: 'sawtooth', filter: 400 });
      tone({ freq: 90, to: 30, dur: 0.9, vol: 0.35, type: 'sine' });
    },
    rocket: function () {
      noise({ freq: 400, freqTo: 4000, dur: 0.45, vol: 0.3, q: 0.6 });
      SFX.bomb();
      setTimeout(function () { SFX.bomb(); }, 160);
    },
    plane: function () { noise({ freq: 700, freqTo: 2200, dur: 0.5, vol: 0.26, q: 2 }); },
    warn: function () {
      tone({ freq: 1200, dur: 0.09, vol: 0.2, type: 'square', filter: 3000 });
      tone({ freq: 1200, dur: 0.09, vol: 0.2, type: 'square', at: now() + 0.14, filter: 3000 });
    },
    error: function () { tone({ freq: 260, to: 180, dur: 0.2, vol: 0.2, type: 'sawtooth', filter: 900 }); },
    coin: function () {
      [1319, 1760, 2093].forEach(function (f, i) {
        tone({ freq: f, dur: 0.12, vol: 0.12, type: 'square', at: now() + i * 0.05, filter: 4000 });
      });
    },
    win: function () {
      [523, 659, 784, 1047, 1319].forEach(function (f, i) {
        tone({ freq: f, dur: 0.42, vol: 0.18, type: 'triangle', at: now() + i * 0.13 });
      });
    },
    lose: function () {
      [392, 349, 294, 220].forEach(function (f, i) {
        tone({ freq: f, dur: 0.4, vol: 0.16, type: 'sine', at: now() + i * 0.18 });
      });
    }
  };

  function sfx(name) {
    if (!enabled.sfx) return;
    resume();
    var fn = SFX[name];
    if (fn) try { fn(); } catch (e) {}
  }

  function speakNow(text, gender, onDone) {
    var done = false;
    function finish() { if (!done) { done = true; onDone(); } }
    if (!enabled.voice || !text || !global.speechSynthesis) { finish(); return; }
    try {
      var voices = global.speechSynthesis.getVoices() || [];
      var zh = null;
      for (var i = 0; i < voices.length; i++) {
        if (/^zh/i.test(voices[i].lang || '')) { zh = voices[i]; break; }
      }
      /* 无中文语音包时不朗读，避免英文语音引擎快速念中文产生怪声。 */
      if (voices.length && !zh) { finish(); return; }
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN';
      if (zh) u.voice = zh;
      u.rate = 1.12;
      u.volume = 0.92;
      u.pitch = gender === 'female' ? 1.35 : (gender === 'male' ? 0.9 : 1.05);
      u.onend = finish;
      u.onerror = finish;
      global.speechSynthesis.cancel();
      global.speechSynthesis.speak(u);
      setTimeout(finish, 2600);
    } catch (e) { finish(); }
  }

  function voiceBusy() { return voicePlaying || voiceQueue.length > 0; }

  function pumpVoice() {
    if (voicePlaying || !voiceQueue.length || !enabled.voice) return;
    clearTimeout(voicePumpTimer);
    var item = voiceQueue.shift();
    var token = ++voiceToken;
    voicePlaying = true;
    function finish() {
      if (token !== voiceToken) return;
      voicePlaying = false;
      voicePlayer = null;
      voicePumpTimer = setTimeout(pumpVoice, 90);
    }
    if (item.kind === 'say') { speakNow(item.text, item.gender, finish); return; }
    var a = item.a;
    voicePlayer = a;
    a.onended = finish;
    a.onerror = function () {
      if (token !== voiceToken) return;
      voicePlayer = null;
      speakNow(item.fallbackText || item.key, item.gender, finish);
    };
    try {
      a.currentTime = 0;
      var p = a.play();
      if (p && p.catch) p.catch(a.onerror);
    } catch (e) { a.onerror(); }
  }

  function enqueueVoice(item) {
    if (!enabled.voice) return;
    if (voiceQueue.length >= VOICE_QUEUE_MAX) voiceQueue.shift();
    voiceQueue.push(item);
    pumpVoice();
  }

  function say(text, gender) { enqueueVoice({ kind: 'say', text: text, gender: gender }); }

  function stopVoice() {
    voiceToken++;
    voiceQueue = [];
    voicePlaying = false;
    clearTimeout(voicePumpTimer);
    if (voicePlayer) {
      try { voicePlayer.pause(); voicePlayer.currentTime = 0; } catch (e) {}
      voicePlayer = null;
    }
    if (global.speechSynthesis) global.speechSynthesis.cancel();
  }

  function sayKey(key, gender, fallbackText) {
    if (!enabled.voice || !key) return;
    var pack = gender === 'female' ? 'vivian' : 'dylan';
    var src = 'assets/audio/voice/' + pack + '/' + key + '.mp3';
    var a = voiceCache[src];
    if (!a) {
      a = new Audio(src);
      a.preload = 'auto';
      a.volume = 0.92;
      voiceCache[src] = a;
    }
    enqueueVoice({ kind: 'key', a: a, key: key, fallbackText: fallbackText, gender: gender });
  }

  /* ---------- 程序生成的循环背景音乐 ---------- */
  var MUSIC_LEN = 16;

  function addNote(data, sr, start, dur, freq, amp, harmonics) {
    var i0 = Math.floor(start * sr);
    var n = Math.floor(dur * sr);
    for (var i = 0; i < n; i++) {
      var idx = i0 + i;
      if (idx >= data.length) break;
      var t = i / sr;
      var env = Math.min(1, t / 0.025) * Math.exp(-t * 3.1);
      var v = Math.sin(2 * Math.PI * freq * t);
      if (harmonics) v += 0.28 * Math.sin(4 * Math.PI * freq * t) + 0.12 * Math.sin(6 * Math.PI * freq * t);
      data[idx] += amp * env * v;
    }
  }

  function makeMusicBuffer() {
    var sr = ctx.sampleRate;
    var data = new Float32Array(Math.floor(MUSIC_LEN * sr));
    var melody = [
      [0, 523.25, 0.45], [0.5, 587.33, 0.45], [1, 659.25, 0.7], [1.8, 783.99, 0.7],
      [2.6, 880, 0.45], [3.1, 783.99, 0.45], [3.6, 659.25, 0.8],
      [4, 440, 0.45], [4.5, 523.25, 0.45], [5, 587.33, 0.7], [5.8, 659.25, 0.7],
      [6.6, 587.33, 0.45], [7.1, 523.25, 0.45], [7.6, 440, 0.8],
      [8, 523.25, 0.45], [8.5, 659.25, 0.45], [9, 783.99, 0.7], [9.8, 1046.5, 0.7],
      [10.6, 880, 0.45], [11.1, 783.99, 0.45], [11.6, 659.25, 0.8],
      [12, 587.33, 0.45], [12.5, 659.25, 0.45], [13, 783.99, 0.7], [13.8, 587.33, 0.7],
      [14.6, 523.25, 0.45], [15.1, 440, 0.45], [15.6, 523.25, 0.35]
    ];
    melody.forEach(function (n) { addNote(data, sr, n[0], n[1], n[2], 0.16, true); });
    [130.81, 110, 87.31, 98].forEach(function (f, i) {
      addNote(data, sr, i * 4, 3.7, f, 0.13, false);
      addNote(data, sr, i * 4, 3.7, f * 2, 0.05, false);
    });
    for (var b = 0; b < MUSIC_LEN; b += 0.5) {
      var idx = Math.floor(b * sr);
      var n2 = Math.min(2200, Math.floor(sr * 0.03));
      for (var k = 0; k < n2 && idx + k < data.length; k++) {
        data[idx + k] += (Math.random() * 2 - 1) * 0.012 * (1 - k / n2);
      }
    }
    for (var j = 0; j < data.length; j++) {
      var sec = j / sr;
      var fade = Math.min(1, sec / 0.06, (MUSIC_LEN - sec) / 0.25);
      data[j] = Math.max(-1, Math.min(1, data[j] * Math.max(0, fade)));
    }
    var buffer = ctx.createBuffer(1, data.length, sr);
    buffer.copyToChannel(data, 0);
    return buffer;
  }

  function playMusicBuffer() {
    if (musicSource) return;
    if (!musicBuffer) musicBuffer = makeMusicBuffer();
    musicSource = ctx.createBufferSource();
    musicSource.buffer = musicBuffer;
    musicSource.loop = true;
    musicSource.connect(musicGain);
    musicSource.start(0);
  }

  function playMusic() {
    if (!enabled.music) return;
    resume();
    if (musicSource) return;
    if (useFiles) {
      if (!musicPlayer) {
        musicPlayer = new Audio('assets/audio/music/table-bgm-v1.mp3');
        musicPlayer.loop = true;
        musicPlayer.preload = 'auto';
        musicPlayer.volume = 0.18;
      }
      if (!musicPlayer.paused) return;
      var p = musicPlayer.play();
      if (p && p.catch) p.catch(function () {
        useFiles = false;
        try { musicPlayer.pause(); } catch (e) {}
        playMusicBuffer();
      });
      return;
    }
    playMusicBuffer();
  }

  function stopMusic() {
    if (musicSource) {
      try { musicSource.stop(0); } catch (e) {}
      musicSource.disconnect();
      musicSource = null;
    }
    if (musicPlayer) {
      try { musicPlayer.pause(); musicPlayer.currentTime = 0; } catch (e) {}
    }
  }

  function result(win) {
    stopVoice();
    stopMusic();
    var resumed = false;
    function resumeMusic() {
      if (resumed) return;
      resumed = true;
      resultPlayer = null;
      if (enabled.music) playMusic();
    }
    if (enabled.sfx) {
      var a = new Audio(win ? 'assets/audio/result/victory-v1.mp3' : 'assets/audio/result/defeat-v1.mp3');
      a.preload = 'auto';
      a.volume = 0.72;
      resultPlayer = a;
      a.onended = resumeMusic;
      var p = a.play();
      if (p && p.catch) p.catch(function () {
        if (resultPlayer === a) { resultPlayer = null; sfx(win ? 'win' : 'lose'); }
        setTimeout(resumeMusic, 2600);
      });
      if (win) setTimeout(function () { sfx('coin'); }, 700);
      setTimeout(resumeMusic, 8000);
    } else {
      setTimeout(resumeMusic, 1200);
    }
    say(win ? '赢了' : '输了');
  }

  function setEnabled(key, value) {
    if (!(key in enabled)) return;
    enabled[key] = !!value;
    if (key === 'music') {
      if (enabled.music) playMusic(); else stopMusic();
    }
    if (key === 'voice' && !enabled.voice) stopVoice();
  }

  function isEnabled(key) { return !!enabled[key]; }
  function anyEnabled() { return enabled.music || enabled.sfx || enabled.voice; }
  function setAll(value) {
    ['music', 'sfx', 'voice'].forEach(function (k) { setEnabled(k, value); });
  }

  global.DDZAudio = {
    init: init, resume: resume, sfx: sfx, say: say, sayKey: sayKey,
    playMusic: playMusic, stopMusic: stopMusic, stopVoice: stopVoice, voiceBusy: voiceBusy, result: result,
    setEnabled: setEnabled, isEnabled: isEnabled, anyEnabled: anyEnabled, setAll: setAll
  };
})(window);
