import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs.Commons
import qs.plugins.bar as Stock

// Reuse the installed Omarchy bar, including its widget pool, panels and
// persistent bar-off toggle. No second bar or copy of Omarchy's QML.
Stock.Bar {
  id: root

  GlobalShortcut { id: leftSuper; appid: "nox"; name: "bar-left"; description: "Peek at the hidden bar (left Super)" }
  GlobalShortcut { id: rightSuper; appid: "nox"; name: "bar-right"; description: "Peek at the hidden bar (right Super)" }
  readonly property bool superDown: leftSuper.pressed || rightSuper.pressed
  property bool peeking: false

  // Only arm on a fresh press while hidden. Toggling the bar with Super
  // already down must not immediately reveal it again.
  function cancelPeek() {
    hold.stop()
    peeking = false
  }
  onBarHiddenChanged: cancelPeek()
  onSessionLockedChanged: cancelPeek()
  onSuperDownChanged: {
    if (superDown && barHidden && !sessionLocked) hold.restart()
    else cancelPeek()
  }
  Timer {
    id: hold
    interval: 160
    onTriggered: root.peeking = root.superDown && root.barHidden && !root.sessionLocked
  }

  // Each monitor has one active center box, even with no central widgets.
  Variants {
    model: root.centerBoxes.filter(box => box && box.active && box.window).map(box => box.window)
    delegate: Item {
      id: strip
      required property var modelData
      readonly property var panel: modelData
      readonly property bool peek: root.peeking && root.barHidden && !root.sessionLocked

      // While hidden, Omarchy parks this surface offscreen with no exclusive
      // zone. Keep that zone untouched and restore its bindings on release.
      Binding { target: strip.panel; property: "margins." + root.position; value: 0; when: strip.peek }
      Binding { target: strip.panel.WlrLayershell; property: "layer"; value: WlrLayer.Overlay; when: strip.peek }
      Binding { target: strip.panel; property: "mask"; value: null; when: strip.peek }
      Binding { target: strip.panel; property: "color"; value: root.background; when: strip.peek }

      HoverHandler {
        id: hover
        parent: strip.panel.contentItem
        blocking: false
      }
      readonly property var controls: root.moduleSlots.filter(slot => slot && slot.window === panel &&
        ["nox.menu", "omarchy.menu", "omarchy.elsewhen", "omarchy.weather"].includes(slot.moduleName))
      // Keep a clicked panel's anchor in place as the pointer enters it.
      readonly property bool reveal: hover?.hovered || root.barDragSource !== null ||
        controls.some(slot => slot && slot.activeItem && slot.panelOpen)
      property real strength: reveal ? 1 : 0
      Behavior on strength {
        NumberAnimation { duration: Style.duration(strip.reveal ? 140 : 100); easing.type: Easing.OutCubic }
      }

      Variants {
        model: strip.controls
        delegate: Item {
          required property var modelData
          // Keep the menu's hit area so workspaces never move under the
          // pointer. Collapse the other controls so they leave no empty gap.
          readonly property bool menu: modelData.moduleName.endsWith(".menu")
          Binding { target: modelData; property: "opacity"; value: strip.strength }
          Binding { target: modelData; property: "visible"; value: false; when: !menu && strip.strength === 0 }
        }
      }
    }
  }
}
