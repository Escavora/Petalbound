// All sound is synthesised here, so there are no audio files to download or license.
const midi = n => 440 * 2 ** ((n - 69) / 12);

// A small music box waltz in D major. Each bar is one chord, three beats long.
const chords = [[62, 66, 69], [59, 62, 67], [61, 64, 69], [62, 66, 69], [59, 62, 67], [62, 66, 69], [61, 64, 69], [62, 66, 69]];
// the tune, one list per bar: a note on each beat, 0 is a rest
const tune = [
  [78, 0, 81], [83, 81, 79], [81, 0, 76], [78, 0, 0],
  [79, 0, 83], [81, 78, 74], [76, 78, 76], [74, 0, 0],
];
const BEAT = 0.62;

// Per scene: how loud the tune and the accompaniment are, how bright, and how much water.
const moods = [
  { melody: 0.07, harp: 0.03, bright: 3500, water: 0 },
  { melody: 0.09, harp: 0.045, bright: 6000, water: 0.02 },
  { melody: 0.06, harp: 0.045, bright: 1100, water: 0.05 },
  { melody: 0.09, harp: 0.05, bright: 5000, water: 0.012 },
  { melody: 0.1, harp: 0.025, bright: 4500, water: 0 },
];

export function createSoundscape(ctx) {
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(ctx.destination);

  const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0, last = 0; i < data.length; i++) data[i] = last = (last + 0.06 * (Math.random() * 2 - 1)) / 1.02;

  const gain = (value, to) => { const g = ctx.createGain(); g.gain.value = value; g.connect(to); return g; };
  const filter = (type, frequency, to, Q = 0.7) => {
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = frequency; f.Q.value = Q; f.connect(to);
    return f;
  };
  const osc = (type, frequency, to, at = 0) => {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.value = frequency; o.connect(to); o.start(at);
    return o;
  };

  // music bus, with a short echo so the notes have a room around them
  const music = filter('lowpass', moods[0].bright, master);
  const echo = ctx.createDelay(1), feedback = gain(0.28, echo);
  echo.delayTime.value = BEAT * 0.75;
  echo.connect(feedback);
  echo.connect(gain(0.3, music));
  const send = gain(1, music);
  send.connect(echo);

  // a soft plucked note: the pitch and a quiet overtone, fading away
  const pluck = (at, note, level, length) => {
    for (const [ratio, amount, life] of [[1, 1, 1], [2, 0.22, 0.45], [3, 0.06, 0.25]]) {
      const out = ctx.createGain();
      out.connect(send);
      out.gain.setValueAtTime(0, at);
      out.gain.linearRampToValueAtTime(level * amount, at + 0.008);
      out.gain.exponentialRampToValueAtTime(0.0004, at + length * life);
      osc('sine', midi(note) * ratio, out, at).stop(at + length * life);
    }
  };
  let mood = moods[0], beat = 0, next = 0;

  // moving water
  const water = gain(0, master), flow = filter('bandpass', 900, water);
  const stream = ctx.createBufferSource();
  stream.buffer = noise; stream.loop = true; stream.connect(flow); stream.start();
  const wobble = ctx.createGain();
  wobble.gain.value = 180; wobble.connect(flow.frequency);
  osc('sine', 0.17, wobble);

  // a short burst of filtered noise, swept from one pitch to another
  const burst = (at, length, from, to, level, type = 'bandpass') => {
    const out = gain(0, master), f = filter(type, from, out, 1.2);
    const src = ctx.createBufferSource();
    src.buffer = noise; src.loop = true; src.connect(f);
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(to, at + length);
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(level, at + length * 0.2);
    out.gain.exponentialRampToValueAtTime(0.001, at + length);
    src.start(at); src.stop(at + length);
  };
  const ping = (at, frequency, level, length) => {
    const out = gain(0, master);
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(level, at + 0.01);
    out.gain.exponentialRampToValueAtTime(0.0005, at + length);
    osc('sine', frequency, out, at).stop(at + length);
    osc('sine', frequency * 2.76, gain(0.25, out), at).stop(at + length * 0.6);
  };

  const effects = {
    page: at => { for (let i = 0; i < 4; i++) burst(at + i * 0.16, 0.22, 2600 - i * 200, 900, 0.5); },
    splash: at => { burst(at, 0.9, 1800, 180, 0.9, 'lowpass'); for (let i = 0; i < 5; i++) ping(at + 0.08 + i * 0.09, 500 + Math.random() * 700, 0.03, 0.18); },
    drop: at => { ping(at, 880, 0.09, 0.3); ping(at + 0.08, 1320, 0.05, 0.25); },
    bell: at => [74, 81, 86].forEach((n, i) => ping(at + i * 0.12, midi(n), 0.09, 3)),
  };
  const last = {};

  return {
    master,
    volume(on) { master.gain.setTargetAtTime(on ? 1.5 : 0, ctx.currentTime, 0.4); },
    mood(index, at = ctx.currentTime) {
      mood = moods[index];
      water.gain.setTargetAtTime(mood.water, at, 0.8);
      music.frequency.setTargetAtTime(mood.bright, at, 0.8);
    },
    // Queue the notes that start before `until`. Called often, so it only looks a little ahead.
    schedule(until = ctx.currentTime + 0.3) {
      if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
      for (; next < until; next += BEAT, beat++) {
        const bar = Math.floor(beat / 3) % chords.length, step = beat % 3, chord = chords[bar];
        if (step === 0) pluck(next, chord[0] - 12, mood.harp * 1.4, 2.2);
        else for (const note of chord.slice(1)) pluck(next, note, mood.harp * 0.6, 1.2);
        if (tune[bar][step]) pluck(next, tune[bar][step], mood.melody, 2.4);
      }
    },
    // one of each effect at a time, so a fast scroll does not pile them up
    play(name, at = ctx.currentTime) {
      if (at - (last[name] ?? -9) < 1.2) return;
      last[name] = at;
      effects[name](at);
    },
  };
}

// The entry screen, the mute button, and the link between story position and sound.
export function createSoundUi() {
  const gate = document.querySelector('#gate'), toggle = document.querySelector('#sound');
  let ctx, sound, on = false, scene = -1, previous = null;

  function set(value) {
    on = value;
    if (on && !ctx) {
      // must be created inside a click, or the browser keeps it silent
      ctx = new AudioContext();
      sound = createSoundscape(ctx);
      scene = -1;
    }
    if (on) ctx.resume();
    sound?.volume(on);
    toggle.textContent = on ? 'Sound on' : 'Sound off';
    toggle.setAttribute('aria-pressed', on);
  }

  function enter(withSound) {
    set(withSound);
    gate.remove();
    document.documentElement.classList.remove('waiting');
    toggle.hidden = false;
  }

  gate.querySelector('[data-sound="on"]').onclick = () => enter(true);
  gate.querySelector('[data-sound="off"]').onclick = () => enter(false);
  toggle.onclick = () => set(!on);
  document.addEventListener('visibilitychange', () => {
    if (ctx) document.hidden ? ctx.suspend() : on && ctx.resume();
  });

  return {
    ready() { gate.querySelectorAll('button').forEach(b => { b.disabled = false; }); },
    skip() { enter(false); },
    drop() { if (on) sound.play('drop'); },
    // p is the story position on screen, index the scene it belongs to
    update(p, index) {
      const before = previous ?? p;
      previous = p;
      if (!on) return;
      if (index !== scene) sound.mood(scene = index);
      sound.schedule();
      const crossed = at => (before - at) * (p - at) < 0;
      if (crossed(0.155)) sound.play('page');
      if (crossed(0.55) || crossed(0.7)) sound.play('splash');
      if (before < 0.98 && p >= 0.98) sound.play('bell'); // the petal lands
    },
  };
}
