// ==UserScript==
// @name        VOD Yoink
// @version     2.0.1
// @description Yoink sub-only VODs
// @match       https://www.twitch.tv/*
// @icon        https://i.imgur.com/AM4CegO.png
// @homepageURL https://github.com/n-vh/twitch-subonly-vod-bypass
// @grant       none
// @require     https://cdnjs.cloudflare.com/ajax/libs/hls.js/1.1.5/hls.min.js
// @require     https://cdnjs.cloudflare.com/ajax/libs/plyr/3.7.2/plyr.min.js
// @updateURL   https://gist.github.com/n-vh/ebe67c27dc1f21a3125ef7f166944a1d/raw
// @downloadURL https://gist.github.com/n-vh/ebe67c27dc1f21a3125ef7f166944a1d/raw
// ==/UserScript==

'use strict';

const LOCALSTORAGE_KEY = 'yoink:current';
const PATHNAME_REGEX = /\/([A-Z]+)\/([0-9]+)/i;
const WORKER_HOST = 'https://vod.yoink.workers.dev';
const GATE_SELECTOR = '.content-overlay-gate__content, [data-a-target="player-overlay-content-gate"]';

/**
 * Plyr player on top of the sub-only VOD page
 *
 * The native chat replay is fed with the Plyr time through the Twitch player instance
 */
class Yoink {
  constructor(videoId) {
    this.videoId = videoId;
    this.stopped = false;
    this.chatPatch = null;
  }

  async start() {
    const container = document.querySelector('.video-player__container');

    if (!container) {
      return;
    }

    injectStyles();

    this.overlay = document.querySelector('.video-ref');
    this.overlay?.classList.add('yoink-hidden');

    this.video = container.appendChild(document.createElement('video'));

    const source = await request('playlist', this.videoId);

    if (this.stopped || !source) {
      return;
    }

    this.hls = new Hls({
      maxMaxBufferLength: 30,
      xhrSetup: (xhr, url) => {
        xhr.open('GET', url.replace('unmuted', 'muted'), true);
      },
    });

    this.hls.loadSource(source);
    this.hls.attachMedia(this.video);

    this.hls.once(Hls.Events.MANIFEST_LOADED, (event, manifest) => {
      this.plyr = new Plyr(this.video, {
        controls: [
          'rewind',
          'play',
          'mute',
          'volume',
          'current-time',
          'progress',
          'duration',
          'settings',
          'fullscreen',
        ],
        invertTime: false,
        quality: {
          options: manifest.levels.map((level) => level.height),
          forced: true,
          onChange: (quality) => {
            this.hls.currentLevel = this.hls.levels.map((x) => x.height).indexOf(quality);
          },
        },
      });

      this.addTheaterButton();

      let resumed = false;

      this.plyr.on('timeupdate', () => {
        const savedTime = loadTime(this.videoId);

        if (!resumed) {
          resumed = true;

          if (savedTime && Math.floor(this.video.currentTime) === 0) {
            this.video.currentTime = savedTime;
          }
        }

        saveTime(this.videoId, Math.round(this.video.currentTime));
        this.syncChat();
      });

      this.plyr.on('seeked', () => this.syncChat());

      this.plyr.play();

      this.setPreviews();
    });
  }

  addTheaterButton() {
    const controls = this.plyr.elements.controls;
    const fullscreen = controls?.querySelector('[data-plyr="fullscreen"]');

    if (!fullscreen) {
      return;
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'plyr__controls__item plyr__control';
    button.setAttribute('aria-label', 'Theater mode');
    button.innerHTML = `
      <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" focusable="false" aria-hidden="true" role="presentation">
        <path fill-rule="evenodd" d="M2 5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5Zm14 0h4v14h-4V5Zm-2 0H4v14h10V5Z" clip-rule="evenodd"></path>
      </svg>
    `;

    button.addEventListener('click', () => toggleTheater());

    fullscreen.before(button);
  }

  async setPreviews() {
    const source = await request('previews', this.videoId);

    if (source && !this.stopped) {
      this.plyr.setPreviewThumbnails({ enabled: true, src: source });
    }
  }

  syncChat() {
    try {
      if (!this.chatPatch) {
        const container = document.querySelector('.video-player__container');

        const mediaPlayer = findProps(container, (p) => p.mediaPlayerInstance?.playerInstance?.core)
          ?.mediaPlayerInstance;

        if (!mediaPlayer) {
          return;
        }

        const restores = [mediaPlayer, mediaPlayer.playerInstance].map((target) => {
          const hadOwn = Object.prototype.hasOwnProperty.call(target, 'getPosition');
          const original = target.getPosition;

          target.getPosition = () => this.video.currentTime;

          return () => {
            if (hadOwn) {
              target.getPosition = original;
            } else {
              delete target.getPosition;
            }
          };
        });

        this.chatPatch = {
          emitter: mediaPlayer.playerInstance.core.emitter?.emitter,
          restore: () => restores.forEach((restore) => restore()),
        };
      }

      this.chatPatch.emitter?.emit('PlayerTimeUpdate', this.video.currentTime);
    } catch (e) {
      console.error(e);
    }
  }

  stop() {
    this.stopped = true;

    this.chatPatch?.restore();
    this.chatPatch = null;

    this.plyr?.destroy();
    this.hls?.destroy();
    this.video?.remove();
    this.overlay?.classList.remove('yoink-hidden');
  }
}


function loadTime(videoId) {
  const data = localStorage.getItem(LOCALSTORAGE_KEY);
  return data ? JSON.parse(data)[videoId] : undefined;
}

function saveTime(videoId, time) {
  const data = localStorage.getItem(LOCALSTORAGE_KEY);
  const parsed = data ? JSON.parse(data) : {};

  localStorage.setItem(LOCALSTORAGE_KEY, JSON.stringify({ ...parsed, [videoId]: time }));
}

function findProps(element, predicate, maxDepth = 150) {
  const key = element && Object.keys(element).find((k) => k.startsWith('__reactFiber$'));
  let fiber = key && element[key];

  for (let depth = 0; fiber && depth < maxDepth; depth++, fiber = fiber.return) {
    const props = fiber.memoizedProps;

    if (props && predicate(props)) {
      return props;
    }
  }
}

// Twitch toggles theater mode with its own button or with the Alt+T hotkey
function toggleTheater() {
  const button = document.querySelector('[data-a-target="player-theatre-mode-button"]');

  if (button) {
    button.click();
    return;
  }

  document.dispatchEvent(
    new KeyboardEvent('keydown', { key: 't', code: 'KeyT', keyCode: 84, altKey: true, bubbles: true })
  );
}

function injectStyles() {
  if (document.getElementById('yoink-styles')) {
    return;
  }

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://cdnjs.cloudflare.com/ajax/libs/plyr/3.6.2/plyr.css';
  document.head.appendChild(link);

  const style = document.createElement('style');
  style.id = 'yoink-styles';
  style.textContent = `
    .yoink-hidden { display: none !important; }
    .plyr { --plyr-color-main: #9147ff; }
  `;
  document.head.appendChild(style);
}

async function request(route, videoId) {
  try {
    const response = await fetch(`${WORKER_HOST}/${route}/${videoId}`);

    if (response.ok) {
      const data = await response.text();

      if (data) {
        return URL.createObjectURL(new Blob([data]));
      }
    }
  } catch (e) {
    console.error(e);
  }
}

function DOMObserver(callback) {
  const observer = new MutationObserver(callback);

  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });

  return observer;
}

function onNavigate(callback) {
  let previous;
  let current;

  DOMObserver(() => {
    current = window.location.href;
    const navigate = previous !== current;

    if (navigate) {
      callback(new URL(current));
      previous = current;
    }
  });
}

(() => {
  let yoink;
  let observer;

  onNavigate((url) => {
    observer?.disconnect();
    yoink?.stop();
    yoink = null;

    const [, directory, videoId] = url.pathname.match(PATHNAME_REGEX) || [];

    if (directory !== 'videos' || !videoId) {
      return;
    }

    observer = DOMObserver(() => {
      if (!yoink && document.querySelector(GATE_SELECTOR)) {
        yoink = new Yoink(videoId);
        yoink.start();
      }
    });
  });
})();
