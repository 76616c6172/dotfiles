import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.Commons
import qs.Commons as Commons
import qs.Ui

BarWidget {
  id: root
  moduleName: "omarchy.active-window"

  readonly property var appNames: ({
    "com.mitchellh.ghostty": "Ghostty",
    "ghostty": "Ghostty",
    "alacritty": "Alacritty",
    "kitty": "Kitty",
    "foot": "Foot",
    "footclient": "Foot",
    "firefox": "Firefox",
    "firefox-esr": "Firefox",
    "firefox-developer-edition": "Firefox Dev",
    "google-chrome": "Chrome",
    "chromium": "Chromium",
    "brave-browser": "Brave",
    "brave-origin-beta": "Brave",
    "vivaldi-stable": "Vivaldi",
    "microsoft-edge": "Edge",
    "zen-alpha": "Zen",
    "zen": "Zen",
    "librewolf": "LibreWolf",
    "thorium": "Thorium",
    "floorp": "Floorp",
    "helium": "Helium",
    "code": "VS Code",
    "vscodium": "VSCodium",
    "cursor": "Cursor",
    "jetbrains-idea": "IntelliJ IDEA",
    "rexapp.exe": "Rex",
    "jetbrains-goland": "GoLand",
    "jetbrains-pycharm": "PyCharm",
    "nvim": "Neovim",
    "neovide": "Neovide",
    "emacs": "Emacs",
    "zed": "Zed",
    "sublime_text": "Sublime Text",
    "godot": "Godot",
    "docker-desktop": "Docker",
    "discord": "Discord",
    "vesktop": "Vesktop",
    "slack": "Slack",
    "signal": "Signal",
    "element": "Element",
    "spotify": "Spotify",
    "vlc": "VLC",
    "mpv": "mpv",
    "imv": "imv",
    "gimp": "GIMP",
    "inkscape": "Inkscape",
    "obs": "OBS",
    "obsidian": "Obsidian",
    "thunar": "Thunar",
    "nautilus": "Files",
    "dolphin": "Dolphin",
    "pcmanfm": "PCManFM",
    "org.gnome.nautilus": "Files",
    "ranger": "Ranger",
    "steam": "Steam",
    "org.omarchy.spf": "Superfile",
    "org.omarchy.btop": "btop",
    "pavucontrol": "Volume Control",
    "blueman-manager": "Bluetooth"
  })

  function humanize(appId) {
    var value = String(appId || "")
      .replace(/^org\.gnome\./, "")
      .replace(/^org\.kde\./, "")
      .replace(/[_.-]+/g, " ")
      .trim()
    if (!value) return ""

    var words = value.split(/\s+/)
    for (var i = 0; i < words.length; i++)
      words[i] = words[i].charAt(0).toUpperCase() + words[i].slice(1)
    return words.join(" ")
  }

  function displayName(appId) {
    var key = String(appId || "").trim().toLowerCase()
    if (!key) return ""
    if (Object.prototype.hasOwnProperty.call(root.appNames, key)) return root.appNames[key]
    if (key.indexOf("chrome-") === 0) return "Chrome"
    if (key.indexOf("brave-") === 0) return "Brave"
    return root.humanize(appId)
  }

  readonly property var toplevel: ToplevelManager.activeToplevel
  readonly property string appId: toplevel ? String(toplevel.appId || "") : ""
  readonly property string appName: root.displayName(appId)
  readonly property string title: toplevel ? String(toplevel.title || "") : ""
  readonly property string tooltipText: {
    var parts = []
    if (appName) parts.push(appName)
    if (title && title !== appName) parts.push(title)
    if (appId) parts.push(appId)
    return parts.join("\n")
  }
  readonly property int maxLabelWidth: Number(setting("maxWidth", 180))
  readonly property real leftGap: 7.5

  visible: appName !== "" && !vertical
  // Measure independently of the elided label's allocated width.
  TextMetrics { id: sizeHint; text: root.appName; font: labelText.font }
  implicitWidth: visible ? leftGap + Math.min(maxLabelWidth, Math.ceil(sizeHint.advanceWidth)) : 0
  implicitHeight: barSize
  readonly property bool barHovered: barHover?.hovered ?? false

  // Each monitor has its own bar window. Observe that strip without placing
  // a mouse area over the other widgets or shifting them when the name fades.
  HoverHandler {
    id: barHover
    parent: root.Window.window ? root.Window.window.contentItem : null
    blocking: false
  }

  Item {
    anchors.fill: parent
    anchors.leftMargin: root.leftGap
    clip: true

    Text {
      id: labelText
      anchors.verticalCenter: parent.verticalCenter
      anchors.left: parent.left
      anchors.right: parent.right
      textFormat: Text.PlainText
      text: root.appName
      color: root.bar ? root.bar.barForeground : Commons.Color.foreground
      font.family: "Maple Mono NF"
      font.pixelSize: 13
      font.weight: Font.Bold
      elide: Text.ElideRight
      opacity: root.barHovered ? 0.5 : 0
      Behavior on opacity {
        NumberAnimation { duration: Style.duration(root.barHovered ? 140 : 100); easing.type: Easing.OutCubic }
      }
      renderType: Text.NativeRendering
    }
  }

  MouseArea {
    anchors.fill: parent
    enabled: root.barHovered
    hoverEnabled: true
    acceptedButtons: Qt.LeftButton | Qt.MiddleButton | Qt.RightButton
    cursorShape: Qt.PointingHandCursor

    onClicked: function(mouse) {
      if (!root.toplevel) return
      if (mouse.button === Qt.MiddleButton || mouse.button === Qt.RightButton)
        root.toplevel.close()
      else
        root.toplevel.activate()
    }
    onEntered: if (root.bar) root.bar.showTooltip(root, root.tooltipText)
    onExited: if (root.bar) root.bar.hideTooltip(root)
  }
}
