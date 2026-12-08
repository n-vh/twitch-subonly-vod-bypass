# twitch subonly vod bypass

### Summary
The userscript lets you bypass the subonly VODs on Twitch. It loads the playlist served by the worker into a Plyr player styled with Twitch's colors and feeds its playback time to Twitch's native chat replay, so the chat follows the video.

The chat sync hooks into Twitch's player through React internals, so a Twitch deploy can break it. If that happens the video keeps playing, only the chat stops following it.

The server is mainly used for caching to prevent a high number of request calls to a Twitch API.

<img width="1152" height="598" alt="screenshot" src="https://github.com/user-attachments/assets/df3a49af-d4b9-49e0-acbb-65be5a2ca28c" />


### How to install
1. Install a userscript manager such as [Violentmonkey](https://violentmonkey.github.io/)
2. Open the [raw script](https://github.com/n-vh/twitch-subonly-vod-bypass/raw/master/yoink.user.js), your userscript manager detects it and opens its install page
3. Confirm the installation
4. Open a subonly VOD on twitch.tv, it plays with the chat replay

# Changelog

## 2.0.1 (2026-12-08)

* Use Twitch colors for the Plyr player ([ed3cf43](https://github.com/n-vh/twitch-subonly-vod-bypass/commit/ed3cf43))
* Add theater mode button to the Plyr player ([f89903c](https://github.com/n-vh/twitch-subonly-vod-bypass/commit/f89903c))
* Add rewind button to the Plyr player ([3e823c2](https://github.com/n-vh/twitch-subonly-vod-bypass/commit/3e823c2))

## 2.0.0 (2026-12-07)

* Sync the Plyr player with the native chat replay ([f77920c](https://github.com/n-vh/twitch-subonly-vod-bypass/commit/f77920c))
