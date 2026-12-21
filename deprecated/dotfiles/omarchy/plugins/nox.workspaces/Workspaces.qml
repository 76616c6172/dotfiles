import QtQuick
import QtQuick.Layouts
import Quickshell.Hyprland
import qs.Commons
import qs.Ui

BarWidget {
  id: root
  moduleName: "omarchy.workspaces"

  readonly property var appIcons: ({
    "com.mitchellh.ghostty": "\ueefe",
    "ghostty": "\ueefe",
    "alacritty": "\uea85",
    "kitty": "\uea85",
    "firefox": "\uf737",
    "firefox-esr": "\uf737",
    "firefox-developer-edition": "\uf737",
    "google-chrome": "\uf268",
    "chromium": "\uf268",
    "brave-browser": "\ue8c9",
    "brave-origin-beta": "\uf268",
    "vivaldi-stable": "\uf7b7",
    "microsoft-edge": "\uf870",
    "zen-alpha": "\ufab6",
    "zen": "\ufab6",
    "librewolf": "\uf73d",
    "thorium": "\ue743",
    "floorp": "\uf737",
    "helium": "\uf4f5",
    "code": "\ue70c",
    "vscodium": "\ue70c",
    "cursor": "\ufb8e",
    "jetbrains-idea": "\ue7b5",
    "jetbrains-goland": "\ue7b8",
    "jetbrains-pycharm": "\ue7b9",
    "nvim": "\ue7c5",
    "neovide": "\ue7c5",
    "emacs": "\ue632",
    "zed": "\uf020",
    "sublime_text": "\ue7ba",
    "godot": "\ue669",
    "docker-desktop": "\ue7b0",
    "discord": "\uf1ff",
    "vesktop": "\uf1ff",
    "slack": "\ue7aa",
    "signal": "\uDB84\uDECA",
    "element": "\ue7e6",
    "spotify": "\uf1bc",
    "vlc": "\uf908",
    "mpv": "\uf908",
    "imv": "\uf302",
    "gimp": "\ue7b2",
    "inkscape": "\ue7b3",
    "obs": "\uf03d",
    "obsidian": "\uf00b",
    "thunar": "\uf07c",
    "nautilus": "\uf07c",
    "dolphin": "\uf07c",
    "pcmanfm": "\uf07c",
    "org.gnome.nautilus": "\uf07c",
    "ranger": "\uf07c",
    "steam": "\uf1b6",
    "mangohud": "\uf080",
    "default": "\uf488"
  })

  function workspaceById(id) {
    var values = Hyprland.workspaces.values
    for (var i = 0; i < values.length; i++) {
      if (values[i].id === id) return values[i]
    }

    return null
  }

  function workspaceIds() {
    var ids = []
    var values = Hyprland.workspaces.values
    var focusedId = Hyprland.focusedWorkspace !== null ? Hyprland.focusedWorkspace.id : 0

    for (var i = 0; i < values.length; i++) {
      var workspace = values[i]
      var id = workspace.id
      if (id <= 0 || id > 10)
        continue

      var occupied = workspace.toplevels && workspace.toplevels.values && workspace.toplevels.values.length > 0
      if (occupied || id === focusedId)
        ids.push(id)
    }

    ids.sort(function(left, right) { return left - right })
    return ids
  }

  function appIdFor(toplevel) {
    if (!toplevel) return ""

    if (toplevel.wayland && toplevel.wayland.appId)
      return String(toplevel.wayland.appId).toLowerCase()

    var ipc = toplevel.lastIpcObject || {}
    return String(ipc.class || ipc.initialClass || "").toLowerCase()
  }

  function iconFor(toplevel) {
    var appId = root.appIdFor(toplevel)
    if (root.appIcons[appId]) return root.appIcons[appId]
    if (appId.indexOf("chrome-") === 0) return root.appIcons["google-chrome"]
    return root.appIcons["default"]
  }

  function workspaceLabel(id, workspace) {
    var label = id === 10 ? "0" : String(id)
    if (!workspace) return label

    var toplevels = workspace.toplevels.values
    var icons = []
    for (var i = 0; i < toplevels.length; i++) icons.push(root.iconFor(toplevels[i]))

    return icons.length > 0 ? label + " " + icons.join(" ") : label
  }

  function focusWorkspace(id) {
    if (!root.bar) return
    root.bar.run("hyprctl dispatch " + Util.shellQuote("hl.dsp.focus({ workspace = \"" + id + "\" })"))
  }

  readonly property real outerGap: root.vertical ? 0 : 1.5

  implicitWidth: grid.implicitWidth + outerGap * 2
  implicitHeight: grid.implicitHeight

  GridLayout {
    id: grid
    anchors.fill: parent
    anchors.leftMargin: root.outerGap
    anchors.rightMargin: root.outerGap
    columns: root.vertical ? 1 : root.workspaceIds().length
    columnSpacing: root.vertical ? 0 : 3
    rowSpacing: root.vertical ? 2 : 0

    Repeater {
      model: root.workspaceIds()

      WidgetButton {
        id: workspaceButton
        required property int modelData

        readonly property var workspace: root.workspaceById(modelData)
        readonly property bool occupied: workspace !== null && workspace.toplevels.values.length > 0
        readonly property bool focused: Hyprland.focusedWorkspace !== null && Hyprland.focusedWorkspace.id === modelData

        bar: root.bar
        text: root.workspaceLabel(modelData, workspace)
        labelVisible: false
        fontFamily: "Maple Mono NF"
        fontSize: 13
        opacity: focused || workspaceMouse.containsMouse ? 1 : (occupied ? 0.5 : 0.1)
        horizontalMargin: 6
        verticalPadding: 6
        fixedWidth: root.vertical ? root.barSize : -1
        fixedHeight: root.barSize
        MouseArea {
          id: workspaceMouse
          anchors.fill: parent
          z: 1
          acceptedButtons: Qt.NoButton
          hoverEnabled: true
          cursorShape: Qt.PointingHandCursor
        }
        onPressed: function() { root.focusWorkspace(modelData) }

        Text {
          anchors.centerIn: parent
          text: workspaceButton.text
          color: workspaceButton.foreground
          font.family: workspaceButton.fontFamily
          font.pixelSize: workspaceButton.fontSize
          font.weight: Font.Bold
          renderType: Text.NativeRendering
        }
      }
    }
  }
}
