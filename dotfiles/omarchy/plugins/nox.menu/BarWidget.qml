import QtQuick
import qs.Ui

BarWidget {
  id: root
  moduleName: "omarchy.menu"

  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: "↖"
    labelVisible: false
    fontFamily: "Maple Mono NF"
    fontSize: 13
    horizontalMargin: 7.5
    tooltipText: "Omarchy Menu"

    Text {
      anchors.centerIn: parent
      text: button.text
      color: button.foreground
      font.family: button.fontFamily
      font.pixelSize: button.fontSize
      font.weight: Font.Bold
      renderType: Text.NativeRendering
    }

    onPressed: function(button) {
      if (!root.bar) return
      if (button === Qt.RightButton) root.bar.run("xdg-terminal-exec")
      else root.bar.run("omarchy-shell shell toggle omarchy.menu '{\"menu\":\"root\"}'")
    }
  }
}
