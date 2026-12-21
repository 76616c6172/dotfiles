package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"log"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
)

// ============================================================
// Configuration
// ============================================================

var defaultIcons = map[string]string{
	// Terminals
	"com.mitchellh.ghostty": "\ueefe", // official Ghostty icon
	"ghostty":               "\ueefe",
	"alacritty":             "\uea85", // widely used for Alacritty
	"kitty":                 "\uea85", // official kitty logo in nerd fonts

	// Browsers
	"firefox":                   "\uf737", // Mozilla Firefox
	"firefox-esr":               "\uf737",
	"firefox-developer-edition": "\uf737",
	"google-chrome":             "\uf268", // Chrome
	"chromium":                  "\uf268", // same as chrome
	"brave-browser":             "\ue8c9", // official Brave lion shield
	"brave-origin-beta":         "\uf268", // Brave Origin PWA/window class
	"vivaldi-stable":            "\uf7b7", // Vivaldi "V"
	"microsoft-edge":            "\uf870", // Edge "wave"
	"zen-alpha":                 "\ufab6", // zen browser icon (antizeno)
	"zen":                       "\ufab6",
	"librewolf":                 "\uf73d", // often used for Librewolf
	"thorium":                   "\ue743", // same base as chrome
	"floorp":                    "\uf737", // firefox fork
	"helium":                    "\uf4f5",

	// Development
	"code":              "\ue70c", // VS Code
	"vscodium":          "\ue70c", // same as VS Code (open-source)
	"cursor":            "\ufb8e", // Cursor AI editor (popular now)
	"jetbrains-idea":    "\ue7b5", // IDEA ultimate/ce
	"jetbrains-goland":  "\ue7b8",
	"jetbrains-pycharm": "\ue7b9",
	"nvim":              "\ue7c5", // Official Neovim icon ♥
	"neovide":           "\ue7c5",
	"emacs":             "\ue632",
	"zed":               "\uf020", // or \ue7a5 (Zed.dev uses a custom one, this is close)
	"sublime_text":      "\ue7ba",
	"godot":             "\ue669",
	"docker-desktop":    "\ue7b0", // (common on dev machines)

	// Chat / Social
	"discord": "\uf1ff",
	"vesktop": "\uf1ff", // same as discord
	"slack":   "\ue7aa",
	"signal":  "\uf12ca",
	"element": "\ue7e6", // Element (Matrix)

	// Media
	"spotify":  "\uf1bc",
	"vlc":      "\uf908",
	"mpv":      "\uf908", // same as vlc or 
	"imv":      "\uf302",
	"gimp":     "\ue7b2",
	"inkscape": "\ue7b3",
	"obs":      "\uf03d", // OBS Studio (camera)
	"obsidian": "\uf00b",

	// File Managers
	"thunar":             "\uf07c",
	"nautilus":           "\uf07c",
	"dolphin":            "\uf07c",
	"pcmanfm":            "\uf07c",
	"org.gnome.nautilus": "\uf07c",
	"ranger":             "\uf07c",

	// System / Tools
	//	"pavucontrol":          "\uf028", // volume
	//	"blueman-manager":      "\uf294", // bluetooth
	//	"nm-connection-editor": "\ue1d6", // network
	//	"org.omarchy.btop":     "\ufb19", // btop++ has its own icon
	//"btop":                 "\ufb19",
	///	"htop":           "\uf085", // gears or \ue1fe
	///	"yazi":           "\uf07c", // new rust file manager, getting popular
	///	"bitwarden":      "\uf023", // password manager
	///	"authy":          "\uf023",
	///	"system-monitor": "\uf080", // gnome-system-monitor etc.

	// Gaming (very common on Hyprland ricing setups)
	"steam":    "\uf1b6",
	"mangohud": "\uf080",

	// Fallback
	"default": "\uf488",
}

// Configuration from environment variables
var (
	deduplicate    bool
	enablePango    bool
	iconSpan       string
	reconnectDelay time.Duration
	debug          bool
)

func init() {
	deduplicate = getEnvBool("HYPR_ICONS_DEDUP", false)
	enablePango = getEnvBool("HYPR_ICONS_PANGO", true)
	iconSpan = getEnv("HYPR_ICONS_SPAN", "<span size='medium' rise='+0'>%s</span>")
	reconnectDelay = time.Duration(getEnvFloat("HYPR_ICONS_RECONNECT_DELAY", 1.0)) * time.Second
	debug = getEnvBool("HYPR_ICONS_DEBUG", false)
}

func getEnv(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

func getEnvBool(key string, fallback bool) bool {
	value := os.Getenv(key)
	if value == "" {
		return fallback
	}
	return value == "1" || value == "true" || value == "True"
}

func getEnvFloat(key string, fallback float64) float64 {
	value := os.Getenv(key)
	if value == "" {
		return fallback
	}
	f, err := strconv.ParseFloat(value, 64)
	if err != nil {
		return fallback
	}
	return f
}

func debugLog(format string, args ...interface{}) {
	if debug {
		log.Printf("[hypr-icons] "+format, args...)
	}
}

// ============================================================
// Icon configuration
// ============================================================

func getDefaultConfigPath() string {
	xdgConfig := os.Getenv("XDG_CONFIG_HOME")
	if xdgConfig == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return ""
		}
		xdgConfig = filepath.Join(home, ".config")
	}
	return filepath.Join(xdgConfig, "hypr", "hypr-icons.json")
}

func loadIcons() map[string]string {
	icons := make(map[string]string)

	// Copy defaults (convert keys to lowercase)
	for k, v := range defaultIcons {
		icons[strings.ToLower(k)] = v
	}

	// Load user config
	configPath := getEnv("HYPR_ICONS_CONFIG", getDefaultConfigPath())
	if configPath == "" {
		return icons
	}

	data, err := os.ReadFile(configPath)
	if err != nil {
		if !os.IsNotExist(err) {
			log.Printf("[hypr-icons] Failed to read config %s: %v", configPath, err)
		}
		return icons
	}

	var userIcons map[string]string
	if err := json.Unmarshal(data, &userIcons); err != nil {
		log.Printf("[hypr-icons] Failed to parse config %s: %v", configPath, err)
		return icons
	}

	// Merge user icons (convert keys to lowercase)
	for k, v := range userIcons {
		icons[strings.ToLower(k)] = v
	}

	debugLog("Loaded user icon config from %s", configPath)
	return icons
}

// ============================================================
// Hyprland interaction
// ============================================================

type Client struct {
	Class        string `json:"class"`
	InitialClass string `json:"initialClass"`
	Workspace    struct {
		ID int `json:"id"`
	} `json:"workspace"`
}

type Workspace struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

type Instance struct {
	Instance string `json:"instance"`
}

func runHyprctlJSON(args []string) ([]byte, error) {
	cmd := exec.Command("hyprctl", append(args, "-j")...)
	output, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("hyprctl %v failed: %w", args, err)
	}
	return output, nil
}

func getClients() ([]Client, error) {
	output, err := runHyprctlJSON([]string{"clients"})
	if err != nil {
		return nil, err
	}

	var clients []Client
	if err := json.Unmarshal(output, &clients); err != nil {
		return nil, fmt.Errorf("failed to parse clients: %w", err)
	}
	return clients, nil
}

func getWorkspaces() ([]Workspace, error) {
	output, err := runHyprctlJSON([]string{"workspaces"})
	if err != nil {
		return nil, err
	}

	var workspaces []Workspace
	if err := json.Unmarshal(output, &workspaces); err != nil {
		return nil, fmt.Errorf("failed to parse workspaces: %w", err)
	}
	return workspaces, nil
}

func getSocketPath() (string, error) {
	xdgRuntime := os.Getenv("XDG_RUNTIME_DIR")
	if xdgRuntime == "" {
		return "", fmt.Errorf("XDG_RUNTIME_DIR is not set")
	}

	signature := os.Getenv("HYPRLAND_INSTANCE_SIGNATURE")
	if signature == "" {
		// Fallback to hyprctl instances
		output, err := runHyprctlJSON([]string{"instances"})
		if err != nil {
			return "", err
		}

		var instances []Instance
		if err := json.Unmarshal(output, &instances); err != nil {
			return "", fmt.Errorf("failed to parse instances: %w", err)
		}

		if len(instances) == 0 {
			return "", fmt.Errorf("no Hyprland instances found")
		}

		signature = instances[0].Instance
	}

	return filepath.Join(xdgRuntime, "hypr", signature, ".socket2.sock"), nil
}

// ============================================================
// Workspace label computation
// ============================================================

func buildWorkspaceIcons(clients []Client, iconsCfg map[string]string) map[int][]string {
	wsIcons := make(map[int][]string)
	defaultIcon := iconsCfg["default"]

	for _, client := range clients {
		wsID := client.Workspace.ID

		// Skip special workspaces (negative IDs)
		if wsID <= 0 {
			continue
		}

		// Get class name (prefer class over initialClass)
		class := client.Class
		if class == "" {
			class = client.InitialClass
		}
		class = strings.ToLower(class)

		var icon string

		// 1. Exact match
		if ico, ok := iconsCfg[class]; ok {
			icon = ico
			// 2. Chrome/Chromium PWA catch-all
		} else if strings.HasPrefix(class, "chrome-") {
			if ico, ok := iconsCfg["google-chrome"]; ok {
				icon = ico
			} else {
				icon = defaultIcon
			}
			// 3. Default fallback
		} else {
			icon = defaultIcon
		}

		wsIcons[wsID] = append(wsIcons[wsID], icon)
	}

	return wsIcons
}

func buildWorkspaceLabels(workspaces []Workspace, wsIcons map[int][]string) map[int]string {
	labels := make(map[int]string)

	for _, ws := range workspaces {
		wsID := ws.ID

		// Skip special workspaces
		if wsID <= 0 {
			continue
		}

		icons := wsIcons[wsID]

		if len(icons) > 0 {
			if deduplicate {
				// Remove duplicates and sort for deterministic order
				iconSet := make(map[string]bool)
				for _, icon := range icons {
					iconSet[icon] = true
				}

				uniqueIcons := make([]string, 0, len(iconSet))
				for icon := range iconSet {
					uniqueIcons = append(uniqueIcons, icon)
				}
				sort.Strings(uniqueIcons)
				icons = uniqueIcons
			}

			iconStr := strings.Join(icons, " ")

			if enablePango {
				iconStr = fmt.Sprintf(iconSpan, iconStr)
			}

			labels[wsID] = fmt.Sprintf("%d %s", wsID, iconStr)
		} else {
			// Empty workspace: just the number
			labels[wsID] = strconv.Itoa(wsID)
		}
	}

	return labels
}

func renameWorkspace(wsID int, newName string) {
	cmd := exec.Command("hyprctl", "dispatch", "renameworkspace", fmt.Sprintf("%d %s", wsID, newName))
	cmd.Stdout = nil
	cmd.Stderr = nil

	if err := cmd.Run(); err != nil {
		log.Printf("[hypr-icons] Error renaming workspace %d: %v", wsID, err)
		return
	}

	debugLog("Renamed workspace %d -> '%s'", wsID, newName)
}

func refreshAll(iconsCfg map[string]string, lastLabels map[int]string) {
	workspaces, err := getWorkspaces()
	if err != nil {
		log.Printf("[hypr-icons] Error getting workspaces: %v", err)
		return
	}

	clients, err := getClients()
	if err != nil {
		log.Printf("[hypr-icons] Error getting clients: %v", err)
		return
	}

	wsIcons := buildWorkspaceIcons(clients, iconsCfg)
	desiredLabels := buildWorkspaceLabels(workspaces, wsIcons)

	// Apply renames only where label changed
	for wsID, label := range desiredLabels {
		// Special handling for workspace 10 -> "0"
		if wsID == 10 && strings.HasPrefix(label, "10") {
			label = "0" + label[2:]
		}

		if lastLabels[wsID] != label {
			renameWorkspace(wsID, label)
			lastLabels[wsID] = label
		}
	}

	// Remove destroyed workspaces from tracking
	currentIDs := make(map[int]bool)
	for wsID := range desiredLabels {
		currentIDs[wsID] = true
	}

	for wsID := range lastLabels {
		if !currentIDs[wsID] {
			delete(lastLabels, wsID)
		}
	}
}

// ============================================================
// Event handling
// ============================================================

var interestingEvents = []string{
	"openwindow",
	"closewindow",
	"movewindow",
	"movewindowv2",
	"changefloatingmode",
	"fullscreen",
	"workspace",
	"activewindow",
	"reloadconfig",
	"configreloaded",
}

func isRelevantEvent(line string) bool {
	evt := strings.Split(strings.TrimSpace(line), ">>")[0]
	for _, interesting := range interestingEvents {
		if evt == interesting || strings.HasPrefix(evt, interesting) {
			return true
		}
	}
	return false
}

func connectSocket(socketPath string) (net.Conn, error) {
	for {
		conn, err := net.Dial("unix", socketPath)
		if err == nil {
			debugLog("Connected to socket %s", socketPath)
			return conn, nil
		}

		log.Printf("[hypr-icons] Failed to connect to socket: %v. Retrying in %v...", err, reconnectDelay)
		time.Sleep(reconnectDelay)
	}
}

func eventLoop() {
	socketPath, err := getSocketPath()
	if err != nil {
		log.Fatalf("[hypr-icons] FATAL: %v", err)
	}

	if _, err := os.Stat(socketPath); os.IsNotExist(err) {
		log.Fatalf("[hypr-icons] FATAL: Socket not found at %s. Is Hyprland fully running?", socketPath)
	}

	iconsCfg := loadIcons()
	lastLabels := make(map[int]string)

	// Initial full sync
	refreshAll(iconsCfg, lastLabels)

	for {
		conn, err := connectSocket(socketPath)
		if err != nil {
			log.Printf("[hypr-icons] Socket connection error: %v", err)
			time.Sleep(reconnectDelay)
			continue
		}

		scanner := bufio.NewScanner(conn)
		for scanner.Scan() {
			line := scanner.Text()
			if line == "" {
				break
			}

			if isRelevantEvent(line) {
				debugLog("Event: %s", strings.TrimSpace(line))

				// Reload icon config on config reload events
				if strings.HasPrefix(line, "reloadconfig") || strings.HasPrefix(line, "configreloaded") {
					iconsCfg = loadIcons()
				}

				refreshAll(iconsCfg, lastLabels)
			}
		}

		if err := scanner.Err(); err != nil {
			log.Printf("[hypr-icons] Scanner error: %v. Reconnecting in %v...", err, reconnectDelay)
		}

		conn.Close()
		time.Sleep(reconnectDelay)
	}
}

// ============================================================
// Entry point
// ============================================================

func main() {
	// Give Hyprland a brief moment on startup
	time.Sleep(500 * time.Millisecond)

	eventLoop()
}
