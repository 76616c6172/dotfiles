// Application identity comes from Wayland or Hyprland, never the window title.
// Only entries in this table may name local SVGs. Other symbols are Nerd Fonts.
const apps = {
  "brave": ["Brave", "brave.svg"],
  "cursor": ["Cursor", "cursor.svg"],
  "ghostty": ["Ghostty", "ghostty.svg"],
  "rexapp.exe": ["Rex", "rex.svg"],
  "alacritty": ["Alacritty", "󰆍"],
  "kitty": ["Kitty", ""],
  "foot": ["Foot", "󰞷"],
  "agent": ["Omarchy Agent", "󰚩"],
  "firefox": ["Firefox", ""],
  "google-chrome": ["Chrome", ""],
  "chromium": ["Chromium", ""],
  "microsoft-edge": ["Edge", ""],
  "zen": ["Zen", "󰖟"],
  "code": ["VS Code", "󰨞"],
  "vscodium": ["VSCodium", ""],
  "zed": ["Zed", "󰬡"],
  "jetbrains-idea": ["IntelliJ IDEA", ""],
  "jetbrains-goland": ["GoLand", ""],
  "jetbrains-pycharm": ["PyCharm", ""],
  "nvim": ["Neovim", ""],
  "emacs": ["Emacs", ""],
  "sublime_text": ["Sublime Text", ""],
  "godot": ["Godot", ""],
  "docker-desktop": ["Docker", ""],
  "lazygit": ["Lazygit", ""],
  "github": ["GitHub", ""],
  "discord": ["Discord", ""],
  "vesktop": ["Vesktop", ""],
  "slack": ["Slack", ""],
  "signal": ["Signal", "󰻞"],
  "telegramdesktop": ["Telegram", ""],
  "whatsapp": ["WhatsApp", ""],
  "thunderbird": ["Thunderbird", ""],
  "spotify": ["Spotify", ""],
  "youtube": ["YouTube", ""],
  "vlc": ["VLC", "󰎁"],
  "mpv": ["mpv", "󰐌"],
  "omaview": ["Omaview", "󰋩"],
  "omacalc": ["Omacalc", "󰃬"],
  "omawrite": ["Omawrite", "󰏫"],
  "folio": ["Folio", "󰈦"],
  "gimp": ["GIMP", ""],
  "inkscape": ["Inkscape", ""],
  "obs": ["OBS", "󰕧"],
  "obsidian": ["Obsidian", "󰇈"],
  "thunar": ["Thunar", "󰝰"],
  "nautilus": ["Files", "󰉋"],
  "dolphin": ["Dolphin", "󰉋"],
  "spf": ["Superfile", "󰝰"],
  "btop": ["btop", "󰐰"],
  "pavucontrol": ["Volume Control", "󰕾"],
  "blueman-manager": ["Bluetooth", "󰂯"],
  "steam": ["Steam", ""]
}

function appFor(id) {
  const raw = String(id || "").slice(0, 128).trim().toLowerCase()
  // Chromium web apps use browser-host__path-profile. Never show the URL.
  const web = /^(?:brave|chrome)-([a-z0-9.-]+)__/.exec(raw)
  if (web) {
    const host = web[1].replace(/^(www|web|app)\./, "")
    if (host === "localhost" || host === "127.0.0.1") return ["localhost", "󰅴"]
    if (host === "mail.google.com") return ["Gmail", "󰇰"]
    const site = host.split(".")[0]
    if (["github", "youtube", "discord", "slack", "spotify", "whatsapp"].includes(site)) return apps[site]
  }
  const key = raw
    .replace(/^(org\.omarchy|org\.gnome|org\.kde|org\.telegram|dev\.zed|co\.anysphere)\./, "")
    .replace(/^(com\.mitchellh\.)?ghostty(\..*)?$/, "ghostty")
    .replace(/^(brave|firefox|zen)-.*/, "$1")
    .replace(/^chrome-.*/, "google-chrome")
    .replace(/^(neovide|neovim)$/, "nvim")
    .replace(/^(footclient|terminal)$/, "foot")
  if (Object.prototype.hasOwnProperty.call(apps, key)) return apps[key]

  // WidgetButton owns the tooltip. Do not pass markup, control characters or
  // paths to it; use a monogram when no matching app icon is available.
  const label = key.replace(/[^a-z0-9_. -]/g, "").slice(0, 48).trim()
  const name = label.split(".").pop() || "?"
  return [label || "?", "", name[0].toUpperCase()]
}

function groups(windows) {
  const result = []
  for (const win of windows) {
    const surface = win.wayland
    if (surface && surface.parent) continue
    const ipc = surface && surface.appId ? null : (win.lastIpcObject || {})
    const [name, icon, letter] = appFor(ipc ? ipc.class || ipc.initialClass : surface.appId)
    const existing = result.find(app => app.name === name)
    if (existing) existing.count++
    else result.push({ name, icon, letter, count: 1 })
  }
  return result
}
