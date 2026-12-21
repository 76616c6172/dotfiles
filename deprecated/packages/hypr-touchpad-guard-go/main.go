package main

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	defaultKeyboardDevice         = "auto"
	defaultInternalKeyboardDevice = "/dev/input/by-path/platform-i8042-serio-0-event-kbd"
	defaultTouchpadDevice         = "auto"
	defaultDisableMS              = 500
	defaultOnlyWhenActiveClasses  = "com.mitchellh.ghostty"
	defaultEnableRetryMS          = 250
	// Quiet period with zero contacts before grab/ungrab. Avoids handing
	// libinput a half-open contact (classic +1 phantom finger).
	defaultContactSettleMS = 80

	evKey           = 0x01
	evAbs           = 0x03
	keyLeftMeta     = 125
	keyRightMeta    = 126
	btnTouch        = 0x14a
	absMTSlot       = 0x2f
	absMTTrackingID = 0x39
	inputEventSz    = 24 // linux input_event on 64-bit: timeval(16) + type/code/value(8)

	// linux/input.h: #define EVIOCGRAB _IOW('E', 0x90, int)
	eviocgrab = 0x40044590
)

// debug is off by default; set DEBUG=1 (or true/yes/on) for per-toggle traces.
var debug = getenvBool("DEBUG", false)

func debugf(format string, args ...any) {
	if debug {
		log.Printf(format, args...)
	}
}

type config struct {
	KeyboardDevice                    string
	InternalKeyboardDevice            string
	TouchpadDevice                    string
	DisableFor                        time.Duration
	IgnoreWhenExternalKeyboardPresent bool
	OnlyWhenActiveClasses             []string
	HyprSocket                        string
}

type guard struct {
	cfg config

	mu sync.Mutex

	// touchFD is the shared RDWR handle used for contact tracking + EVIOCGRAB.
	// Suppression is done by exclusive grab so Hyprland/libinput never sees a
	// mid-stream device:enabled cut (that is what creates phantom fingers).
	touchFD   *os.File
	touchPath string

	grabbed        bool // EVIOCGRAB currently held
	wantGrabbed    bool // desired suppression state
	touchActive    bool
	lastTouchChange time.Time
	reason         string

	releaseTimer *time.Timer // ungrab after DISABLE_MS from last key
	reconcileTimer *time.Timer
	deadline     time.Time
}

type hyprDevices struct {
	Mice []struct {
		Name string `json:"name"`
	} `json:"mice"`
}

func main() {
	log.SetFlags(log.LstdFlags | log.Lmicroseconds)

	cfg, err := loadConfig()
	if err != nil {
		log.Fatalf("config error: %v", err)
	}

	log.Printf("starting: keyboard=%q internal_keyboard=%q touchpad=%q disable_ms=%d ignore_external_keyboards=%t only_when_active_classes=%q",
		cfg.KeyboardDevice, cfg.InternalKeyboardDevice, cfg.TouchpadDevice, cfg.DisableFor.Milliseconds(), cfg.IgnoreWhenExternalKeyboardPresent, strings.Join(cfg.OnlyWhenActiveClasses, ","))

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	resolvedCfg, err := waitForHyprland(ctx, cfg)
	if err != nil {
		log.Fatalf("hyprland unavailable: %v", err)
	}
	cfg = resolvedCfg

	g := &guard{cfg: cfg}
	defer g.shutdown()

	// Keep Hypr's device enabled forever. We suppress via EVIOCGRAB only.
	if err := setTouchpadEnabled(cfg, true); err != nil {
		log.Printf("failed to ensure touchpad starts enabled in Hyprland: %v", err)
	} else {
		log.Printf("hyprland touchpad device ensured enabled (suppression uses EVIOCGRAB)")
	}

	errCh := make(chan error, 3)
	go func() {
		errCh <- runKeyboardLoop(ctx, cfg, g.trigger)
	}()
	go func() {
		errCh <- runTouchpadLoop(ctx, cfg, g)
	}()
	if len(cfg.OnlyWhenActiveClasses) > 0 {
		go func() {
			errCh <- runFocusWatcher(ctx, cfg, g.onActiveClass)
		}()
	}

	select {
	case <-ctx.Done():
	case err := <-errCh:
		if err != nil && !errors.Is(err, context.Canceled) {
			log.Fatalf("event loop stopped: %v", err)
		}
	}
}

func loadConfig() (config, error) {
	cfg := config{
		KeyboardDevice:                    getenv("KEYBOARD_DEVICE", defaultKeyboardDevice),
		InternalKeyboardDevice:            getenv("INTERNAL_KEYBOARD_DEVICE", defaultInternalKeyboardDevice),
		TouchpadDevice:                    getenv("TOUCHPAD_DEVICE", defaultTouchpadDevice),
		DisableFor:                        time.Duration(getenvInt("DISABLE_MS", defaultDisableMS)) * time.Millisecond,
		IgnoreWhenExternalKeyboardPresent: getenvBool("IGNORE_WHEN_EXTERNAL_KEYBOARD_PRESENT", true),
		OnlyWhenActiveClasses:             getenvList("ONLY_WHEN_ACTIVE_CLASSES", defaultOnlyWhenActiveClasses),
		HyprSocket:                        os.Getenv("HYPR_SOCKET"),
	}

	if cfg.KeyboardDevice == "" {
		return cfg, fmt.Errorf("KEYBOARD_DEVICE is empty")
	}
	if cfg.InternalKeyboardDevice == "" {
		return cfg, fmt.Errorf("INTERNAL_KEYBOARD_DEVICE is empty")
	}
	if cfg.TouchpadDevice == "" {
		return cfg, fmt.Errorf("TOUCHPAD_DEVICE is empty")
	}
	if strings.ContainsAny(cfg.TouchpadDevice, "]\n\r") {
		return cfg, fmt.Errorf("TOUCHPAD_DEVICE contains unsupported characters")
	}
	if cfg.DisableFor <= 0 {
		return cfg, fmt.Errorf("DISABLE_MS must be positive")
	}
	return cfg, nil
}

func getenv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func getenvInt(key string, fallback int) int {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		log.Printf("invalid %s=%q; using %d", key, v, fallback)
		return fallback
	}
	return n
}

func getenvBool(key string, fallback bool) bool {
	v := strings.ToLower(strings.TrimSpace(os.Getenv(key)))
	if v == "" {
		return fallback
	}
	switch v {
	case "1", "true", "yes", "on":
		return true
	case "0", "false", "no", "off":
		return false
	default:
		log.Printf("invalid %s=%q; using %t", key, v, fallback)
		return fallback
	}
}

// getenvList parses a comma-separated env list.
// Unset uses fallback. Explicit empty ("" or whitespace-only) means match all classes.
func getenvList(key, fallback string) []string {
	v, ok := os.LookupEnv(key)
	if !ok {
		v = fallback
	}
	v = strings.TrimSpace(v)
	if v == "" {
		return nil
	}
	parts := strings.Split(v, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		if s := strings.TrimSpace(part); s != "" {
			out = append(out, s)
		}
	}
	return out
}

func waitForHyprland(ctx context.Context, cfg config) (config, error) {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()

	for {
		if touchpad, err := resolveTouchpadDevice(cfg); err == nil && touchpad != "" {
			if cfg.TouchpadDevice == "auto" {
				log.Printf("resolved TOUCHPAD_DEVICE=auto to %q", touchpad)
			}
			cfg.TouchpadDevice = touchpad
			log.Printf("validated Hyprland touchpad device %q", cfg.TouchpadDevice)
			return cfg, nil
		} else if err != nil {
			log.Printf("waiting for Hyprland touchpad: %v", err)
		} else {
			log.Printf("waiting for Hyprland touchpad device %q", cfg.TouchpadDevice)
		}

		select {
		case <-ctx.Done():
			return cfg, ctx.Err()
		case <-ticker.C:
		}
	}
}

func runKeyboardLoop(ctx context.Context, cfg config, onKey func()) error {
	for {
		if err := ctx.Err(); err != nil {
			return err
		}

		keyboardDevice, err := resolveKeyboardDevice(cfg)
		if err != nil {
			log.Printf("waiting for keyboard source: %v", err)
			if !sleepContext(ctx, time.Second) {
				return ctx.Err()
			}
			continue
		}

		file, err := os.Open(keyboardDevice)
		if err != nil {
			log.Printf("waiting for keyboard device %q: %v", keyboardDevice, err)
			if !sleepContext(ctx, time.Second) {
				return ctx.Err()
			}
			continue
		}

		log.Printf("watching keyboard device %q", keyboardDevice)
		go func() {
			<-ctx.Done()
			_ = file.Close()
		}()
		err = readKeyboardEvents(ctx, file, onKey)
		_ = file.Close()
		if err != nil && !errors.Is(err, context.Canceled) {
			log.Printf("keyboard device read interrupted: %v", err)
		}
		if !sleepContext(ctx, 500*time.Millisecond) {
			return ctx.Err()
		}
	}
}

// runTouchpadLoop opens the touchpad RDWR (needed for EVIOCGRAB), tracks contacts,
// and keeps g.touchFD current for grab/ungrab from other goroutines.
func runTouchpadLoop(ctx context.Context, cfg config, g *guard) error {
	for {
		if err := ctx.Err(); err != nil {
			return err
		}

		dev, err := resolveTouchpadEventDevice(cfg.TouchpadDevice)
		if err != nil {
			log.Printf("waiting for touchpad event device: %v", err)
			if !sleepContext(ctx, time.Second) {
				return ctx.Err()
			}
			continue
		}

		// RDWR required for EVIOCGRAB.
		file, err := os.OpenFile(dev, os.O_RDWR, 0)
		if err != nil {
			log.Printf("waiting for touchpad event device %q: %v", dev, err)
			if !sleepContext(ctx, time.Second) {
				return ctx.Err()
			}
			continue
		}

		g.setTouchFD(file, dev)
		log.Printf("watching touchpad contacts on %q (EVIOCGRAB suppression)", dev)

		go func() {
			<-ctx.Done()
			_ = file.Close()
		}()

		err = readTouchpadContacts(ctx, file, g.onTouchActive)
		g.clearTouchFD(file)
		_ = file.Close()
		// Device went away: clear contact + grab state so we cannot wedge.
		g.onTouchActive(false)
		g.forceUngrab("touchpad device lost")
		if err != nil && !errors.Is(err, context.Canceled) {
			log.Printf("touchpad contact watch interrupted: %v", err)
		}
		if !sleepContext(ctx, 500*time.Millisecond) {
			return ctx.Err()
		}
	}
}

func runFocusWatcher(ctx context.Context, cfg config, onClass func(class string)) error {
	for {
		if err := ctx.Err(); err != nil {
			return err
		}

		sock, err := hyprEventSocket(cfg)
		if err != nil {
			log.Printf("waiting for Hyprland event socket: %v", err)
			if !sleepContext(ctx, time.Second) {
				return ctx.Err()
			}
			continue
		}

		conn, err := net.DialTimeout("unix", sock, 500*time.Millisecond)
		if err != nil {
			log.Printf("waiting for Hyprland event socket %q: %v", sock, err)
			if !sleepContext(ctx, time.Second) {
				return ctx.Err()
			}
			continue
		}

		log.Printf("watching Hyprland focus events on %q", sock)
		go func() {
			<-ctx.Done()
			_ = conn.Close()
		}()

		err = readFocusEvents(conn, onClass)
		_ = conn.Close()
		if err != nil && !errors.Is(err, context.Canceled) && !errors.Is(err, net.ErrClosed) && !errors.Is(err, io.EOF) {
			log.Printf("Hyprland focus watcher interrupted: %v", err)
		}
		if !sleepContext(ctx, 500*time.Millisecond) {
			return ctx.Err()
		}
	}
}

func readFocusEvents(r io.Reader, onClass func(class string)) error {
	buf := make([]byte, 4096)
	var pending string
	for {
		n, err := r.Read(buf)
		if n > 0 {
			pending += string(buf[:n])
			for {
				line, rest, ok := strings.Cut(pending, "\n")
				if !ok {
					break
				}
				pending = rest
				line = strings.TrimRight(line, "\r")
				if class, ok := parseActiveWindowClass(line); ok {
					onClass(class)
				}
			}
		}
		if err != nil {
			return err
		}
	}
}

// parseActiveWindowClass handles activewindow>>CLASS,TITLE (title may contain commas).
func parseActiveWindowClass(line string) (string, bool) {
	const prefix = "activewindow>>"
	if !strings.HasPrefix(line, prefix) {
		return "", false
	}
	payload := strings.TrimPrefix(line, prefix)
	class, _, _ := strings.Cut(payload, ",")
	return class, true
}

func resolveKeyboardDevice(cfg config) (string, error) {
	if cfg.KeyboardDevice != "auto" {
		return cfg.KeyboardDevice, nil
	}

	if keyd, ok := findKeyboardByName("keyd virtual keyboard"); ok {
		return keyd, nil
	}
	return cfg.InternalKeyboardDevice, nil
}

func readKeyboardEvents(ctx context.Context, r io.Reader, onKey func()) error {
	buf := make([]byte, inputEventSz)
	superDown := false
	for {
		if err := ctx.Err(); err != nil {
			return err
		}

		_, err := io.ReadFull(r, buf)
		if err != nil {
			return err
		}

		eventType := binary.LittleEndian.Uint16(buf[16:18])
		code := binary.LittleEndian.Uint16(buf[18:20])
		value := int32(binary.LittleEndian.Uint32(buf[20:24]))
		if eventType != evKey {
			continue
		}

		if code == keyLeftMeta || code == keyRightMeta {
			superDown = value != 0
			continue
		}

		if (value == 1 || value == 2) && !superDown { // press or key-repeat
			onKey()
		}
	}
}

func readTouchpadContacts(ctx context.Context, r io.Reader, onActive func(bool)) error {
	buf := make([]byte, inputEventSz)
	activeSlots := make(map[int32]struct{})
	var slot int32
	btnTouchDown := false
	lastActive := false

	emit := func() {
		active := btnTouchDown || len(activeSlots) > 0
		if active == lastActive {
			return
		}
		lastActive = active
		onActive(active)
	}

	for {
		if err := ctx.Err(); err != nil {
			return err
		}

		_, err := io.ReadFull(r, buf)
		if err != nil {
			return err
		}

		eventType := binary.LittleEndian.Uint16(buf[16:18])
		code := binary.LittleEndian.Uint16(buf[18:20])
		value := int32(binary.LittleEndian.Uint32(buf[20:24]))

		switch eventType {
		case evKey:
			if code == btnTouch {
				btnTouchDown = value != 0
				emit()
			}
		case evAbs:
			switch code {
			case absMTSlot:
				slot = value
			case absMTTrackingID:
				if value < 0 {
					delete(activeSlots, slot)
				} else {
					activeSlots[slot] = struct{}{}
				}
				emit()
			}
		}
	}
}

func (g *guard) setTouchFD(f *os.File, path string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.touchFD = f
	g.touchPath = path
	g.grabbed = false // new fd starts ungrabbed
	// Re-apply desire once the fd is live.
	g.scheduleReconcileLocked(0)
}

func (g *guard) clearTouchFD(f *os.File) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.touchFD == f {
		// Best-effort ungrab before the loop closes the fd.
		if g.grabbed {
			_ = setEVIOCGRAB(f, false)
		}
		g.touchFD = nil
		g.touchPath = ""
		g.grabbed = false
	}
}

func (g *guard) shutdown() {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.wantGrabbed = false
	g.stopReleaseTimerLocked()
	g.stopReconcileTimerLocked()
	if g.touchFD != nil && g.grabbed {
		if err := setEVIOCGRAB(g.touchFD, false); err != nil {
			log.Printf("failed to ungrab touchpad on shutdown: %v", err)
		} else {
			g.grabbed = false
			debugf("touchpad ungrabbed (shutdown)")
		}
	}
	// Also force Hypr enabled in case a previous build left it off.
	if err := setTouchpadEnabled(g.cfg, true); err != nil {
		log.Printf("failed to ensure hyprland touchpad enabled on shutdown: %v", err)
	}
}

func (g *guard) forceUngrab(reason string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.wantGrabbed = false
	g.reason = reason
	g.stopReleaseTimerLocked()
	g.reconcileLocked()
}

func (g *guard) onActiveClass(class string) {
	if len(g.cfg.OnlyWhenActiveClasses) == 0 {
		return
	}
	if classInList(class, g.cfg.OnlyWhenActiveClasses) {
		return
	}
	g.releaseNow(fmt.Sprintf("focus left allowlist (active class %q)", class))
}

func (g *guard) onTouchActive(active bool) {
	g.mu.Lock()
	defer g.mu.Unlock()

	g.touchActive = active
	g.lastTouchChange = time.Now()
	// Contact edges can unblock a pending grab/ungrab that was waiting for settle.
	g.scheduleReconcileLocked(time.Duration(defaultContactSettleMS) * time.Millisecond)
}

func (g *guard) trigger() {
	if g.cfg.IgnoreWhenExternalKeyboardPresent && externalKeyboardPresent(g.cfg.InternalKeyboardDevice) {
		g.releaseNow("external keyboard present")
		return
	}

	if len(g.cfg.OnlyWhenActiveClasses) > 0 {
		match, class, err := activeWindowMatches(g.cfg, g.cfg.OnlyWhenActiveClasses)
		if err != nil {
			log.Printf("not grabbing touchpad; active window check failed: %v", err)
			return
		}
		if !match {
			g.releaseNow(fmt.Sprintf("active class %q not in allowlist", class))
			return
		}
	}

	g.mu.Lock()
	defer g.mu.Unlock()

	g.wantGrabbed = true
	g.reason = "key"
	g.scheduleReleaseLocked()
	g.scheduleReconcileLocked(0)
}

func (g *guard) releaseNow(reason string) {
	g.mu.Lock()
	defer g.mu.Unlock()

	g.wantGrabbed = false
	g.reason = reason
	g.stopReleaseTimerLocked()
	g.scheduleReconcileLocked(0)
}

func (g *guard) scheduleReleaseLocked() {
	g.deadline = time.Now().Add(g.cfg.DisableFor)
	if g.releaseTimer == nil {
		g.releaseTimer = time.AfterFunc(g.cfg.DisableFor, g.releaseAfterTimeout)
		return
	}
	g.releaseTimer.Reset(g.cfg.DisableFor)
}

func (g *guard) stopReleaseTimerLocked() {
	if g.releaseTimer != nil {
		g.releaseTimer.Stop()
	}
}

func (g *guard) stopReconcileTimerLocked() {
	if g.reconcileTimer != nil {
		g.reconcileTimer.Stop()
	}
}

func (g *guard) scheduleReconcileLocked(after time.Duration) {
	if after < 0 {
		after = 0
	}
	if g.reconcileTimer == nil {
		g.reconcileTimer = time.AfterFunc(after, g.reconcileFromTimer)
		return
	}
	g.reconcileTimer.Reset(after)
}

func (g *guard) reconcileFromTimer() {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.reconcileLocked()
}

func (g *guard) releaseAfterTimeout() {
	g.mu.Lock()
	defer g.mu.Unlock()

	if remaining := time.Until(g.deadline); remaining > 0 {
		g.releaseTimer.Reset(remaining)
		return
	}
	g.wantGrabbed = false
	g.reason = "timeout"
	g.reconcileLocked()
}

// reconcileLocked applies wantGrabbed ↔ grabbed, but only transitions while
// the pad has been contact-free for defaultContactSettleMS. Requires g.mu.
func (g *guard) reconcileLocked() {
	if g.wantGrabbed == g.grabbed {
		return
	}
	if g.touchFD == nil {
		// No device yet; retry shortly.
		g.scheduleReconcileLocked(time.Duration(defaultEnableRetryMS) * time.Millisecond)
		return
	}

	// Never grab or ungrab mid-contact. Waiting for a clean zero-contact edge
	// keeps libinput from seeing half-open contacts.
	if g.touchActive {
		debugf("reconcile deferred (finger down) want=%v grabbed=%v", g.wantGrabbed, g.grabbed)
		// onTouchActive will re-arm on lift; also keep a slow poll in case a
		// contact edge is missed while grabbed.
		g.scheduleReconcileLocked(time.Duration(defaultEnableRetryMS) * time.Millisecond)
		return
	}

	settle := time.Duration(defaultContactSettleMS) * time.Millisecond
	if !g.lastTouchChange.IsZero() {
		if since := time.Since(g.lastTouchChange); since < settle {
			g.scheduleReconcileLocked(settle - since)
			return
		}
	}

	if g.wantGrabbed && !g.grabbed {
		if err := setEVIOCGRAB(g.touchFD, true); err != nil {
			log.Printf("failed to grab touchpad: %v", err)
			g.scheduleReconcileLocked(time.Duration(defaultEnableRetryMS) * time.Millisecond)
			return
		}
		g.grabbed = true
		debugf("touchpad grabbed (%s)", g.reason)
		return
	}

	if !g.wantGrabbed && g.grabbed {
		if err := setEVIOCGRAB(g.touchFD, false); err != nil {
			log.Printf("failed to ungrab touchpad: %v", err)
			g.scheduleReconcileLocked(time.Duration(defaultEnableRetryMS) * time.Millisecond)
			return
		}
		g.grabbed = false
		debugf("touchpad ungrabbed (%s)", g.reason)
	}
}

// setEVIOCGRAB toggles exclusive access. grab=true means only this fd receives
// events (Hyprland/libinput see silence). grab=false releases exclusive access.
func setEVIOCGRAB(f *os.File, grab bool) error {
	if f == nil {
		return fmt.Errorf("nil touchpad fd")
	}
	val := 0
	if grab {
		val = 1
	}
	// Kernel treats a non-zero arg as grab and zero as ungrab (value, not pointer).
	_, _, errno := syscall.Syscall(syscall.SYS_IOCTL, f.Fd(), uintptr(eviocgrab), uintptr(val))
	if errno != 0 {
		return errno
	}
	return nil
}

type hyprActiveWindow struct {
	Class        string `json:"class"`
	InitialClass string `json:"initialClass"`
}

func activeWindowMatches(cfg config, classes []string) (bool, string, error) {
	out, err := hypr(cfg, "j/activewindow")
	if err != nil {
		return false, "", err
	}
	if strings.TrimSpace(out) == "" || strings.TrimSpace(out) == "{}" {
		return false, "", nil
	}

	var win hyprActiveWindow
	if err := json.Unmarshal([]byte(out), &win); err != nil {
		return false, "", fmt.Errorf("parse j/activewindow: %w", err)
	}

	class := win.Class
	if class == "" {
		class = win.InitialClass
	}
	if classInList(class, classes) || classInList(win.InitialClass, classes) {
		return true, class, nil
	}
	return false, class, nil
}

func classInList(class string, classes []string) bool {
	if class == "" {
		return false
	}
	for _, want := range classes {
		if class == want {
			return true
		}
	}
	return false
}

func touchpadPresent(cfg config) (bool, error) {
	if cfg.TouchpadDevice == "auto" {
		return false, fmt.Errorf("TOUCHPAD_DEVICE must be resolved before use")
	}

	devices, err := readHyprDevices(cfg)
	if err != nil {
		return false, err
	}

	for _, mouse := range devices.Mice {
		if mouse.Name == cfg.TouchpadDevice {
			return true, nil
		}
	}
	return false, nil
}

func resolveTouchpadDevice(cfg config) (string, error) {
	devices, err := readHyprDevices(cfg)
	if err != nil {
		return "", err
	}

	if cfg.TouchpadDevice != "auto" {
		for _, mouse := range devices.Mice {
			if mouse.Name == cfg.TouchpadDevice {
				return cfg.TouchpadDevice, nil
			}
		}
		return "", nil
	}

	var candidates []string
	for _, mouse := range devices.Mice {
		if strings.Contains(strings.ToLower(mouse.Name), "touchpad") {
			candidates = append(candidates, mouse.Name)
		}
	}

	switch len(candidates) {
	case 0:
		return "", nil
	case 1:
		return candidates[0], nil
	default:
		return "", fmt.Errorf("TOUCHPAD_DEVICE=auto matched multiple touchpad devices: %s", strings.Join(candidates, ", "))
	}
}

func readHyprDevices(cfg config) (hyprDevices, error) {
	out, err := hypr(cfg, "j/devices")
	if err != nil {
		return hyprDevices{}, err
	}

	var devices hyprDevices
	if err := json.Unmarshal([]byte(out), &devices); err != nil {
		return hyprDevices{}, fmt.Errorf("parse j/devices: %w", err)
	}
	return devices, nil
}

func setTouchpadEnabled(cfg config, enabled bool) error {
	if cfg.TouchpadDevice == "auto" {
		return fmt.Errorf("TOUCHPAD_DEVICE must be resolved before use")
	}

	value := "false"
	if enabled {
		value = "true"
	}
	out, err := hypr(cfg, fmt.Sprintf("keyword device[%s]:enabled %s", cfg.TouchpadDevice, value))
	if err != nil {
		return err
	}
	if strings.TrimSpace(out) != "ok" {
		return fmt.Errorf("unexpected Hyprland response: %q", strings.TrimSpace(out))
	}
	return nil
}

// resolveTouchpadEventDevice maps the Hyprland device name to a /dev/input/event* node.
func resolveTouchpadEventDevice(hyprName string) (string, error) {
	data, err := os.ReadFile("/proc/bus/input/devices")
	if err != nil {
		return "", err
	}

	want := sanitizeInputName(hyprName)
	var fallback string
	for _, block := range strings.Split(string(data), "\n\n") {
		dev := parseInputBlock(block)
		if dev.event == "" {
			continue
		}
		if !strings.Contains(strings.ToLower(dev.name), "touchpad") {
			continue
		}
		path := "/dev/input/" + dev.event
		if fallback == "" {
			fallback = path
		}
		if sanitizeInputName(dev.name) == want {
			return path, nil
		}
	}
	if fallback != "" {
		return fallback, nil
	}
	return "", fmt.Errorf("no touchpad event device found for %q", hyprName)
}

func sanitizeInputName(name string) string {
	mapped := strings.Map(func(r rune) rune {
		switch {
		case r >= 'A' && r <= 'Z':
			return r + ('a' - 'A')
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9':
			return r
		default:
			return ' '
		}
	}, name)
	return strings.Join(strings.Fields(mapped), " ")
}

func hypr(cfg config, command string) (string, error) {
	sock, err := hyprSocket(cfg)
	if err != nil {
		return "", err
	}

	conn, err := net.DialTimeout("unix", sock, 500*time.Millisecond)
	if err != nil {
		return "", err
	}
	defer conn.Close()

	_ = conn.SetDeadline(time.Now().Add(750 * time.Millisecond))
	if _, err := conn.Write([]byte(command)); err != nil {
		return "", err
	}
	if unixConn, ok := conn.(*net.UnixConn); ok {
		_ = unixConn.CloseWrite()
	}

	buf, err := io.ReadAll(conn)
	if err != nil {
		return "", err
	}
	return string(buf), nil
}

func hyprSocket(cfg config) (string, error) {
	if cfg.HyprSocket != "" {
		return cfg.HyprSocket, nil
	}
	return hyprRuntimeSocket(".socket.sock")
}

func hyprEventSocket(cfg config) (string, error) {
	// Event socket is always the companion of the command socket.
	if cfg.HyprSocket != "" {
		dir := filepath.Dir(cfg.HyprSocket)
		return filepath.Join(dir, ".socket2.sock"), nil
	}
	return hyprRuntimeSocket(".socket2.sock")
}

func hyprRuntimeSocket(name string) (string, error) {
	runtimeDir := os.Getenv("XDG_RUNTIME_DIR")
	if runtimeDir == "" {
		return "", fmt.Errorf("XDG_RUNTIME_DIR is not set")
	}

	if sig := os.Getenv("HYPRLAND_INSTANCE_SIGNATURE"); sig != "" {
		return filepath.Join(runtimeDir, "hypr", sig, name), nil
	}

	matches, err := filepath.Glob(filepath.Join(runtimeDir, "hypr", "*", name))
	if err != nil || len(matches) == 0 {
		return "", fmt.Errorf("HYPRLAND_INSTANCE_SIGNATURE is not set and no Hyprland socket %s was found", name)
	}
	return newestPath(matches), nil
}

func newestPath(paths []string) string {
	newest := paths[0]
	newestMod := time.Time{}
	for _, path := range paths {
		if st, err := os.Stat(path); err == nil && st.ModTime().After(newestMod) {
			newest = path
			newestMod = st.ModTime()
		}
	}
	return newest
}

func externalKeyboardPresent(internalPath string) bool {
	internalReal, _ := filepath.EvalSymlinks(internalPath)
	data, err := os.ReadFile("/proc/bus/input/devices")
	if err != nil {
		return false
	}

	for _, block := range strings.Split(string(data), "\n\n") {
		dev := parseInputBlock(block)
		if !dev.keyboard || dev.event == "" {
			continue
		}
		if strings.HasPrefix(dev.sysfs, "/devices/virtual/") || strings.Contains(strings.ToLower(dev.name), "virtual") {
			continue
		}
		path := "/dev/input/" + dev.event
		if real, err := filepath.EvalSymlinks(path); err == nil && internalReal != "" && real == internalReal {
			continue
		}
		if dev.bus == "0003" || dev.bus == "0005" { // USB or Bluetooth
			return true
		}
	}
	return false
}

func findKeyboardByName(name string) (string, bool) {
	data, err := os.ReadFile("/proc/bus/input/devices")
	if err != nil {
		return "", false
	}

	want := strings.ToLower(name)
	for _, block := range strings.Split(string(data), "\n\n") {
		dev := parseInputBlock(block)
		if dev.keyboard && dev.event != "" && strings.ToLower(dev.name) == want {
			return "/dev/input/" + dev.event, true
		}
	}
	return "", false
}

type inputDevice struct {
	name     string
	sysfs    string
	bus      string
	event    string
	keyboard bool
}

func parseInputBlock(block string) inputDevice {
	var dev inputDevice
	for _, line := range strings.Split(block, "\n") {
		line = strings.TrimSpace(line)
		switch {
		case strings.HasPrefix(line, "I: Bus="):
			fields := strings.Fields(line)
			for _, field := range fields {
				if strings.HasPrefix(field, "Bus=") {
					dev.bus = strings.TrimPrefix(field, "Bus=")
				}
			}
		case strings.HasPrefix(line, "N: Name="):
			dev.name = strings.Trim(strings.TrimPrefix(line, "N: Name="), "\"")
		case strings.HasPrefix(line, "S: Sysfs="):
			dev.sysfs = strings.TrimPrefix(line, "S: Sysfs=")
		case strings.HasPrefix(line, "H: Handlers="):
			handlers := strings.Fields(strings.TrimPrefix(line, "H: Handlers="))
			for _, handler := range handlers {
				if handler == "kbd" {
					dev.keyboard = true
				}
				if strings.HasPrefix(handler, "event") {
					dev.event = handler
				}
			}
		}
	}
	return dev
}

func sleepContext(ctx context.Context, d time.Duration) bool {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-t.C:
		return true
	}
}
