import { stories } from './fixtures.js';

const grid = document.getElementById('grid');
for (const name of Object.keys(stories)) {
  const url = `/preview.html?story=${encodeURIComponent(name)}`;
  const figure = document.createElement('figure');
  figure.innerHTML = `<figcaption><a target="_blank"></a></figcaption><div class="phone"><iframe loading="lazy"></iframe></div>`;
  const link = figure.querySelector('a');
  link.href = url;
  link.textContent = name;
  const frame = figure.querySelector('iframe');
  frame.src = url;
  frame.title = name;
  grid.append(figure);
}
