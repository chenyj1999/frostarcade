const library = document.querySelector('#games');
const template = document.querySelector('#game-card');
const status = document.querySelector('#game-status');
const soundButton = document.querySelector('#sound');
const soundKey = 'frostarcade_hub_sound';
const chopFocusKey = 'shuanglin_lobby_focus';
const AudioEngine = window.AudioContext || window.webkitAudioContext;
let audio;

if (AudioEngine) {
  soundButton.hidden = false;
  try {
    soundButton.setAttribute('aria-pressed', String(localStorage.getItem(soundKey) === 'on'));
  } catch {
    // The control still works for this visit when storage is unavailable.
  }
  soundButton.addEventListener('click', () => {
    const enabled = soundButton.getAttribute('aria-pressed') === 'false';
    soundButton.setAttribute('aria-pressed', String(enabled));
    try { localStorage.setItem(soundKey, enabled ? 'on' : 'off'); } catch { /* Optional preference. */ }
    if (enabled) void playNote();
  });
}

async function playNote() {
  if (soundButton.getAttribute('aria-pressed') !== 'true') return;

  try {
    audio ??= new AudioEngine();
    if (audio.state === 'suspended') await audio.resume();
    if (soundButton.getAttribute('aria-pressed') !== 'true') return;

    const start = audio.currentTime;
    const oscillator = audio.createOscillator();
    const volume = audio.createGain();
    oscillator.type = 'square';
    oscillator.frequency.setValueAtTime(440, start);
    oscillator.frequency.setValueAtTime(659, start + 0.045);
    volume.gain.setValueAtTime(0.045, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.105);
    oscillator.connect(volume).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.11);
    oscillator.onended = () => { oscillator.disconnect(); volume.disconnect(); };
  } catch {
    // Audio is optional and should never interrupt navigation.
  }
}

function makeCard(game) {
  const item = template.content.firstElementChild.cloneNode(true);
  const link = item.querySelector('a');
  const heading = item.querySelector('h3');
  const description = item.querySelector('.description');
  const tags = item.querySelector('.tags');

  item.dataset.game = game.id;
  link.href = game.path;
  heading.id = `title-${game.id}`;
  heading.textContent = game.name;
  description.id = `description-${game.id}`;
  description.textContent = game.description;
  link.setAttribute('aria-labelledby', heading.id);
  link.setAttribute('aria-describedby', description.id);
  item.querySelector('img').src = game.cover;
  for (const tag of game.tags) {
    const label = document.createElement('li');
    label.textContent = tag;
    tags.append(label);
  }
  return item;
}

async function showGames() {
  try {
    const response = await fetch('./games.json');
    if (!response.ok) throw new Error('Game list unavailable');
    const games = await response.json();
    if (!Array.isArray(games) || !games.length) throw new Error('Game list is empty');
    library.replaceChildren(...games.map(makeCard));
    document.querySelector('#key-help').hidden = false;

    const links = [...library.querySelectorAll('.card')];
    try {
      if (sessionStorage.getItem(chopFocusKey) === 'chop') {
        sessionStorage.removeItem(chopFocusKey);
        library.querySelector('[data-game="chop"] .card')?.focus();
      }
    } catch {
      // Returning to the library still works when session storage is unavailable.
    }
    library.addEventListener('keydown', (event) => {
      const current = links.indexOf(event.target);
      if (current < 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;

      event.preventDefault();
      const direction = event.key === 'ArrowLeft' ? -1 : 1;
      links[(current + direction + links.length) % links.length].focus();
      void playNote();
    });
  } catch {
    status.textContent = '遊戲清單載入失敗。請重新整理，或使用下方連結開啟遊戲。';
  }
}

void showGames();
