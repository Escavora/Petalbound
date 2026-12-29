const tall = import.meta.glob('./assets/*-tall.webp', { eager: true, query: '?url', import: 'default' });
const wide = import.meta.glob('./assets/*-wide.webp', { eager: true, query: '?url', import: 'default' });

const panels = [
  ['book', 'A closed book with a gilded star on its cover.', 'Every world begins as a page.'],
  ['pages', 'The book lies open, its page glowing.', 'Turn it, and the light comes in.'],
  ['valley', 'A river of lotus flowers at sunset.', 'Here, the evening takes its time.'],
  ['koi', 'Koi swimming under water.', 'Quiet things live below.'],
  ['lanterns', 'Lanterns rising over mirror-still water.', 'Let the small lights go.'],
  ['rose', 'A red rose under a glass dome, between two candles.', 'And keep one that stays.'],
];

export function showStills() {
  document.querySelectorAll('canvas, #track, #caption, #gate, #sound').forEach(el => el.remove());
  document.documentElement.className = 'stills';
  for (const [name, alt, line] of panels) {
    const figure = document.body.appendChild(document.createElement('figure'));
    const picture = figure.appendChild(document.createElement('picture'));
    const source = picture.appendChild(document.createElement('source'));
    source.media = '(min-aspect-ratio: 1/1)';
    source.srcset = wide[`./assets/${name}-wide.webp`];
    const img = picture.appendChild(document.createElement('img'));
    img.src = tall[`./assets/${name}-tall.webp`];
    img.alt = alt;
    img.loading = 'lazy';
    figure.appendChild(document.createElement('figcaption')).textContent = line;
  }
}
