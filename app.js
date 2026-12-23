// --- 0. SERVICE WORKER REGISTRATION ---
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// --- 1. CUSTOM INSTALL WIZARD ---
let deferredPrompt = null;
const wizard = document.getElementById('install-wizard');
const btnInstall = document.getElementById('btn-install');
const btnDismiss = document.getElementById('btn-dismiss');
const btnReopen = document.getElementById('btn-reopen-install');
const iosHint = document.getElementById('ios-hint');

const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
const dismissedAt = Number(localStorage.getItem('intense_wizard_dismissed') || 0);
const cooldownMs = 7 * 24 * 60 * 60 * 1000; // 7 days

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  if (!isStandalone) {
    btnReopen.classList.remove('hidden');
    if (Date.now() - dismissedAt > cooldownMs) {
      wizard.classList.remove('hidden');
    }
  }
});

if (isIOS && !isStandalone && Date.now() - dismissedAt > cooldownMs) {
  iosHint.classList.remove('hidden');
  btnInstall.classList.add('hidden');
  wizard.classList.remove('hidden');
}

btnInstall.addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  wizard.classList.add('hidden');
});

btnDismiss.addEventListener('click', () => {
  localStorage.setItem('intense_wizard_dismissed', String(Date.now()));
  wizard.classList.add('hidden');
});

btnReopen.addEventListener('click', () => wizard.classList.remove('hidden'));

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  wizard.classList.add('hidden');
  btnReopen.classList.add('hidden');
});

// --- 2. PLAYLIST STATE ---
const STORAGE_KEY = 'intense_state_v1';
const LEGACY_KEY = 'intense_player_state_v1';

// One-time migration from previous key if present
if (!localStorage.getItem(STORAGE_KEY) && localStorage.getItem(LEGACY_KEY)) {
  localStorage.setItem(STORAGE_KEY, localStorage.getItem(LEGACY_KEY));
  localStorage.removeItem(LEGACY_KEY);
}

let state = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') || {
  items: [
    {
      title: 'Sample Clip',
      url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
      time: 0
    }
  ],
  activeIndex: 0
};

const saveState = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

const video = document.getElementById('video');
const playerShell = document.getElementById('player-shell');
const playlistEl = document.getElementById('playlist');
const addForm = document.getElementById('add-form');

function loadTrack(index, autoplay = false) {
  if (!state.items[index]) return;
  state.activeIndex = index;
  const track = state.items[index];
  video.src = track.url;
  video.currentTime = track.time || 0;
  saveState();
  renderPlaylist();
  if (autoplay) video.play().catch(() => {});
}

function renderPlaylist() {
  playlistEl.innerHTML = '';
  state.items.forEach((item, idx) => {
    const li = document.createElement('li');
    li.className = idx === state.activeIndex ? 'active' : '';
    const title = document.createElement('span');
    title.textContent = item.title;
    title.onclick = () => loadTrack(idx, true);

    const remove = document.createElement('button');
    remove.textContent = '×';
    remove.className = 'btn-ghost';
    remove.onclick = (e) => {
      e.stopPropagation();
      state.items.splice(idx, 1);
      if (state.activeIndex >= state.items.length) state.activeIndex = Math.max(0, state.items.length - 1);
      saveState();
      renderPlaylist();
      if (state.items[state.activeIndex]) loadTrack(state.activeIndex, false);
      else video.removeAttribute('src');
    };

    li.append(title, remove);
    playlistEl.appendChild(li);
  });
}

addForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const title = document.getElementById('input-title').value.trim();
  const url = document.getElementById('input-url').value.trim();
  if (!title || !url) return;
  state.items.push({ title, url, time: 0 });
  saveState();
  renderPlaylist();
  addForm.reset();
  if (state.items.length === 1) loadTrack(0, false);
});

document.getElementById('btn-clear-playlist').onclick = () => {
  state.items = [];
  state.activeIndex = 0;
  video.pause();
  video.removeAttribute('src');
  saveState();
  renderPlaylist();
};

// --- 3. VIDEO PLAYBACK CONTROLS ---
const btnPlay = document.getElementById('btn-play');
const seek = document.getElementById('seek');
const volume = document.getElementById('volume');
const speed = document.getElementById('speed');
const timeDisplay = document.getElementById('time-display');

const fmt = (s) => {
  if (!Number.isFinite(s)) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60).toString().padStart(2, '0');
  return `${m}:${sec}`;
};

const togglePlay = () => (video.paused ? video.play() : video.pause());
btnPlay.onclick = togglePlay;
video.onclick = togglePlay;

video.addEventListener('play', () => (btnPlay.textContent = '⏸'));
video.addEventListener('pause', () => {
  btnPlay.textContent = '▶';
  playerShell.classList.add('show-controls');
});

video.addEventListener('timeupdate', () => {
  if (video.duration) {
    seek.value = (video.currentTime / video.duration) * 100;
    timeDisplay.textContent = `${fmt(video.currentTime)} / ${fmt(video.duration)}`;
  }
  const active = state.items[state.activeIndex];
  if (active && Math.floor(video.currentTime) % 5 === 0) {
    active.time = video.currentTime;
    saveState();
  }
});

video.addEventListener('ended', () => {
  if (state.activeIndex < state.items.length - 1) {
    state.items[state.activeIndex].time = 0;
    loadTrack(state.activeIndex + 1, true);
  }
});

seek.addEventListener('input', () => {
  if (video.duration) video.currentTime = (seek.value / 100) * video.duration;
});

volume.addEventListener('input', () => (video.volume = Number(volume.value)));
speed.addEventListener('change', () => (video.playbackRate = Number(speed.value)));

document.getElementById('btn-prev').onclick = () => loadTrack(Math.max(0, state.activeIndex - 1), true);
document.getElementById('btn-next').onclick = () => loadTrack(Math.min(state.items.length - 1, state.activeIndex + 1), true);

document.getElementById('btn-pip').onclick = async () => {
  if (document.pictureInPictureElement) await document.exitPictureInPicture();
  else if (document.pictureInPictureEnabled && video.readyState >= 1) await video.requestPictureInPicture();
};

document.getElementById('btn-fs').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else playerShell.requestFullscreen();
};

window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
  if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  if (e.code === 'ArrowRight') video.currentTime += 5;
  if (e.code === 'ArrowLeft') video.currentTime -= 5;
  if (e.key.toLowerCase() === 'f') document.getElementById('btn-fs').click();
});

// Initialize
renderPlaylist();
if (state.items[state.activeIndex]) loadTrack(state.activeIndex, false);
