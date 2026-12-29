// All sound is synthesised here, so there are no audio files to download or license.
const midi = n => 440 * 2 ** ((n - 69) / 12);

// One entry per scene: pad chord, water level and brightness, bell frequency (chance per second).
const moods = [
  { chord: [38, 50, 57, 62], water: 0, tone: 700, bells: 0 },
  { chord: [43, 55, 59, 66], water: 0.05, tone: 1800, bells: 0.12 },
  { chord: [40, 52, 55, 59], water: 0.16, tone: 420, bells: 0 },
  { chord: [45, 57, 61, 64], water: 0.04, tone: 1500, bells: 0.3 },
  { chord: [38, 54, 57, 64], water: 0, tone: 1100, bells: 0.2 },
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

  // pad: two slightly detuned voices per note, breathing slowly
  const tone = filter('lowpass', moods[0].tone, gain(0.9, master));
  const pad = moods[0].chord.map((note, i) => {
    const level = gain(i ? 0.035 : 0.07, tone);
    const voices = [-4, 4].map(cents => {
      const o = osc(i ? 'triangle' : 'sine', midi(note), level);
      o.detune.value = cents;
      return o;
    });
    const breath = ctx.createGain();
    breath.gain.value = 0.012;
    breath.connect(level.gain);
    osc('sine', 0.05 + i * 0.023, breath);
    return voices;
  });

  // moving water
  const water = gain(0, master), flow = filter('bandpass', 500, water);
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
    volume(on) { master.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.4); },
    mood(index, at = ctx.currentTime) {
      const m = moods[index];
      pad.forEach((voices, i) => voices.forEach(o => o.frequency.setTargetAtTime(midi(m.chord[i]), at, 1.2)));
      water.gain.setTargetAtTime(m.water, at, 0.8);
      tone.frequency.setTargetAtTime(m.tone, at, 0.8);
    },
    bells(index, seconds) {
      if (Math.random() < moods[index].bells * seconds) {
        const scale = [74, 76, 78, 81, 83, 86];
        ping(ctx.currentTime, midi(scale[Math.floor(Math.random() * scale.length)]), 0.035, 2.5);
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
    update(p, index, seconds) {
      const before = previous ?? p;
      previous = p;
      if (!on) return;
      if (index !== scene) sound.mood(scene = index);
      sound.bells(index, seconds);
      const crossed = at => (before - at) * (p - at) < 0;
      if (crossed(0.155)) sound.play('page');
      if (crossed(0.55) || crossed(0.7)) sound.play('splash');
      if (before < 0.98 && p >= 0.98) sound.play('bell'); // the petal lands
    },
  };
}
