// Runs before the app's code loads: puts back the last theme shown on this device, so the window opens in the
// right colours instead of flashing the default theme (or white) while logins and playlists load (src/main.tsx).
// App.tsx saves the theme here each time it changes.
try {
  var saved = JSON.parse(localStorage.getItem('wavelength.bootSkin') || 'null');
  if (saved && saved.skin) {
    document.documentElement.dataset.skin = saved.skin;
    if (saved.group) document.documentElement.dataset.skinGroup = saved.group;
    if (saved.bg) document.documentElement.style.background = saved.bg;
  }
} catch (e) {
  // private mode, or nothing saved yet
}
