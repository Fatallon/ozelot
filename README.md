# 🐆 Ozelot

A fast, highly customizable, **kitty-inspired terminal emulator for Windows 11**.

- GPU rendering (WebGL) via xterm.js, true color, ConPTY
- Tabs and kitty-style **layouts** (tall, fat, grid, stack, vertical, horizontal)
- Plain-text config in kitty syntax with **live reload**, `include`, and `map` shortcuts (including key sequences like `ctrl+a>c`)
- Windows 11 **Mica / Acrylic** backdrop with adjustable opacity
- Bundled themes: Ozelot Night, Catppuccin Mocha, Gruvbox Dark, Tokyo Night
- Works with PowerShell, cmd, WSL, Git Bash: any shell

## Install

Download `Ozelot-Setup-x.y.z.exe` from Releases and run it.

## Configuration

The config file is `%APPDATA%\ozelot\ozelot.conf` (press `ctrl+shift+f2` to open it). Saving it reloads it live.

```conf
include themes/catppuccin-mocha.conf
font_family  JetBrains Mono
font_size    13
background_material  mica
background_opacity   0.85
shell        wsl.exe
map ctrl+shift+h goto_layout tall
```

### Default shortcuts

| Keys | Action |
|---|---|
| `ctrl+shift+t` / `q` | New / close tab |
| `ctrl+shift+enter` / `w` | New / close split (window) |
| `ctrl+shift+right` / `left`, `ctrl+shift+1..9` | Switch tabs |
| `ctrl+shift+]` / `[` | Next / previous split |
| `ctrl+shift+l` | Next layout |
| `ctrl+shift+c` / `v` | Copy / paste |
| `ctrl+shift+=` / `-` / `backspace` | Font size |
| `ctrl+shift+a>m` / `a>l` | Opacity up / down |
| `ctrl+shift+f2` / `f5` | Edit / reload config |
| `ctrl+shift+f11` | Fullscreen |

## Build from source

```
npm install
npm start          # run
npm run dist       # build dist/Ozelot-Setup-x.y.z.exe
```

## License

[Mozilla Public License 2.0](LICENSE)
