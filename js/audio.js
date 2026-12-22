'use strict';
/*
 * 사운드 — 음원 파일 없이 Web Audio API로 효과음과 배경음악을 합성합니다.
 * 브라우저 정책상 첫 키 입력 후에 소리가 켜집니다.
 */
const Sound = (() => {
  let ac = null, master, sfxBus, musicBus, noiseBuf, musicTimer = null, muted = false;
  const VOL = 0.5;
  const midi = n => 440 * Math.pow(2, (n - 69) / 12);

  function unlock() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = new AC();
      master = ac.createGain(); master.gain.value = muted ? 0 : VOL; master.connect(ac.destination);
      sfxBus = ac.createGain(); sfxBus.gain.value = 0.7; sfxBus.connect(master);
      musicBus = ac.createGain(); musicBus.gain.value = 0.35; musicBus.connect(master);
      noiseBuf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.5), ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume();
  }

  function tone(freq, dur, o = {}) {
    if (!ac) return;
    const t = o.at != null ? o.at : ac.currentTime + (o.delay || 0);
    const osc = ac.createOscillator(), g = ac.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(freq, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    const v = o.vol != null ? o.vol : 0.2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(o.out || sfxBus);
    osc.start(t); osc.stop(t + dur + 0.05);
  }

  function noise(dur, vol = 0.3, delay = 0) {
    if (!ac) return;
    const t = ac.currentTime + delay;
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800;
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(sfxBus);
    s.start(t); s.stop(t + dur + 0.05);
  }

  function seq(notes, step, o = {}) {
    notes.forEach((n, i) => { if (n) tone(midi(n), o.dur || step * 0.9, { ...o, delay: i * step }); });
  }

  const sfx = {
    jump() { tone(300, 0.14, { to: 620, vol: 0.12 }); },
    gem() { tone(988, 0.06, { vol: 0.1 }); tone(1319, 0.2, { vol: 0.1, delay: 0.06 }); },
    stomp() { tone(300, 0.12, { type: 'triangle', to: 90, vol: 0.5 }); noise(0.05, 0.15); },
    bump() { tone(110, 0.09, { type: 'triangle', vol: 0.5 }); },
    break() { noise(0.3, 0.35); tone(160, 0.15, { type: 'triangle', to: 50, vol: 0.4 }); },
    sprout() { tone(200, 0.35, { to: 800, vol: 0.08 }); },
    power() { seq([60, 64, 67, 72, 64, 67, 72, 76, 67, 72, 76, 79], 0.045, { vol: 0.1 }); },
    hurt() { tone(700, 0.4, { to: 120, vol: 0.12 }); },
    oneup() { seq([76, 79, 88, 84, 86, 91], 0.09, { vol: 0.1 }); },
    die() { seq([67, 0, 66, 65, 64, 0, 60, 55, 48], 0.14, { vol: 0.12, dur: 0.13 }); },
    clear() { seq([60, 64, 67, 72, 0, 67, 72, 76, 79, 84], 0.1, { vol: 0.1 }); seq([48, 0, 55, 0, 60, 0, 64, 0, 67, 72], 0.1, { type: 'triangle', vol: 0.3 }); },
    tick() { tone(1500, 0.03, { vol: 0.05 }); },
    hurry() { seq([84, 86, 84, 86, 84, 86], 0.08, { vol: 0.08 }); },
    pause() { tone(660, 0.06, { vol: 0.1 }); tone(880, 0.08, { vol: 0.1, delay: 0.07 }); },
    gameover() { seq([67, 64, 60, 55, 0, 52, 50, 48], 0.2, { type: 'triangle', vol: 0.35, dur: 0.19 }); },
    ending() { seq([60, 64, 67, 72, 71, 72, 74, 76, 0, 79, 77, 76, 74, 72], 0.15, { vol: 0.1 }); },
  };

  // 직접 작곡한 짧은 루프 (MIDI 번호, 0 = 쉼표, 8분음표 단위)
  const SONGS = {
    meadow: {
      bpm: 140,
      lead: [72, 0, 76, 79, 77, 76, 74, 0, 72, 74, 76, 72, 69, 0, 67, 0, 69, 72, 74, 76, 77, 76, 74, 72, 74, 0, 71, 0, 72, 0, 0, 0],
      bass: [48, 55, 48, 55, 53, 60, 53, 60, 45, 52, 45, 52, 43, 50, 43, 50, 41, 48, 41, 48, 43, 50, 43, 50, 43, 50, 47, 50, 48, 55, 48, 55],
    },
    cave: {
      bpm: 110,
      lead: [69, 0, 72, 0, 76, 0, 75, 0, 74, 0, 72, 0, 71, 0, 0, 0, 69, 0, 72, 0, 76, 0, 79, 0, 77, 0, 76, 0, 0, 0, 0, 0],
      bass: [45, 0, 45, 0, 45, 0, 45, 0, 41, 0, 41, 0, 41, 0, 41, 0, 43, 0, 43, 0, 43, 0, 43, 0, 40, 0, 40, 0, 44, 0, 44, 0],
    },
    sunset: {
      bpm: 150,
      lead: [77, 76, 74, 72, 74, 0, 69, 0, 70, 72, 74, 77, 76, 0, 0, 0, 77, 79, 81, 79, 77, 0, 74, 0, 72, 74, 76, 74, 77, 0, 0, 0],
      bass: [41, 48, 41, 48, 46, 53, 46, 53, 43, 50, 43, 50, 48, 55, 48, 55, 41, 48, 41, 48, 46, 53, 46, 53, 48, 55, 48, 55, 41, 48, 41, 48],
    },
  };

  function startMusic(name) {
    stopMusic();
    if (!ac || !SONGS[name]) return;
    const song = SONGS[name];
    const stepDur = 60 / song.bpm / 2;
    let step = 0, next = ac.currentTime + 0.1;
    musicTimer = setInterval(() => {
      if (next < ac.currentTime - 0.3) next = ac.currentTime + 0.05; // 탭이 숨겨졌다 돌아온 경우
      while (next < ac.currentTime + 0.2) {
        const i = step % song.lead.length;
        const l = song.lead[i], b = song.bass[i % song.bass.length];
        if (l) tone(midi(l), stepDur * 0.85, { type: 'square', vol: 0.09, at: next, out: musicBus });
        if (b) tone(midi(b), stepDur * 0.9, { type: 'triangle', vol: 0.28, at: next, out: musicBus });
        next += stepDur; step++;
      }
    }, 30);
  }

  function stopMusic() {
    if (musicTimer) clearInterval(musicTimer);
    musicTimer = null;
  }

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : VOL;
    return muted;
  }

  return { unlock, sfx, startMusic, stopMusic, toggleMute, get muted() { return muted; } };
})();
