-- Keep notes ready without opening the scratchpad at login.
o.exec_on_start("dotvulpix-scratchpad --ensure")

-- Extra autostart processes.
o.launch_on_start("hypr-icons")

-- Use Foot's systemd socket/server so all footclient launchers share one fast server.
o.exec_on_start("systemctl --user start foot-server.service")

-- Rubin Ascension (v28): cached 112s loop, 42% presence / 50% motion.
-- awww overlays Omarchy's static background and exits when Omarchy switches wallpaper.
o.launch_on_start("omarchy-subtle-bg start-rubin-ascension 25")
