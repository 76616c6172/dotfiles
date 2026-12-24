-- Keep notes ready without opening the scratchpad at login.
o.exec_on_start("dotvulpix-scratchpad --ensure")

-- Use Foot's systemd socket/server so all footclient launchers share one fast server.
o.exec_on_start("systemctl --user start foot-server.service")
