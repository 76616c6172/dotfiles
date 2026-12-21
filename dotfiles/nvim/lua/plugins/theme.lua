-- Resolve the active Omarchy theme for this login, not the original author's home.
local theme = vim.fn.expand("~/.local/state/omarchy/current/theme/neovim.lua")
return vim.fn.filereadable(theme) == 1 and dofile(theme) or {}
