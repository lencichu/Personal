// Permite instalar el juego y jugar sin conexion. Con internet siempre se pide
// la version nueva (la copia guardada solo se usa si la red falla), asi una
// actualizacion publicada llega al abrir el juego.
const CACHE_NAME = 'enzo-futbol-total-v1';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './assets/familia/ball.png',
  './assets/familia/crest-angela-sm.png',
  './assets/familia/crest-antonio-sm.png',
  './assets/familia/crest-enzo-sm.png',
  './assets/familia/crest-ja-sm.png',
  './assets/familia/defender-angela.png',
  './assets/familia/defender-antonio.png',
  './assets/familia/defender-enzo.png',
  './assets/familia/defender-ja.png',
  './assets/familia/keeper-angela.png',
  './assets/familia/keeper-antonio.png',
  './assets/familia/keeper-enzo.png',
  './assets/familia/keeper.png',
  './assets/familia/title-enzo.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './src/audio/SoundManager.js',
  './src/config/characters.js',
  './src/config/difficulty.js',
  './src/main.js',
  './src/physics/ShotPhysics.js',
  './src/scenes/BootScene.js',
  './src/scenes/CharacterSelectScene.js',
  './src/scenes/GameScene.js',
  './src/scenes/MenuScene.js',
  './src/scenes/ResultScene.js',
  './src/services/Leaderboard.js',
  './src/ui/GameFx.js',
  './src/world/PitchCamera.js',
  './src/world/Stadium.js',
  './src/world/TopDownPitch.js',
  './vendor/phaser.min.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.location.origin)) return;
  event.respondWith(
    fetch(request.url, { cache: 'no-cache' })
      .then((response) => {
        if (response.ok) {
          const clone = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(request.url, clone)));
        }
        return response;
      })
      .catch(async () => (await caches.match(request.url)) || Response.error())
  );
});
