<div align="center">
  <img src="assets/icon.png" width="112" alt="Depot Desk icon" />
  <h1>Depot Desk</h1>
  <p> A Windows desktop workspace for managing SteamTools Lua and manifest files.</p>
  <p>
    <img src="https://img.shields.io/badge/Release-Beta%201.0-9b59e8?style=flat-square" alt="Beta 1.0" />
    <img src="https://img.shields.io/badge/Platform-Windows-3978c6?style=flat-square" alt="Windows" />
    <img src="https://img.shields.io/badge/Built%20with-Electron-47848f?style=flat-square&logo=electron&logoColor=white" alt="Electron" />
  </p>
</div>

---

## About

Depot Desk brings game search, SteamDB browsing, GitHub file lookup, and local file imports into one desktop app. Select a Steam App ID, review the available files, and choose **Add to Steam** to copy them into the configured Steam installation.

### Features

- **Game explorer** — Search by game name or App ID, select a result, and open its SteamDB page in the embedded browser.
- **GitHub sources** — Choose a preset or configure a public repository with a supported layout.
- **File review** — Select which Lua and manifest files to add before writing them to disk.
- **Local imports** — Drag and drop files or browse for them on your computer.
- **Replacement backups** — Existing files are protected by default. Optional replacements are backed up.
- **Steam restart prompt** — Choose whether to request a Steam restart after adding files.

## Getting started

### Option 1 — Windows executable

Use the portable executable or the installer from the project's GitHub Releases when available.

| File | Use |
| --- | --- |
| `Depot-Desk-Beta-1.0.exe` | Run the portable app |
| `Depot-Desk-Beta-1.0-Setup.exe` | Install the app on Windows |

The Beta 1.0 executables are unsigned, so Windows may display a security warning.

### Option 2 — Run from source

Install **Node.js 22.12 or newer** with npm. From the project folder, double-click `run.bat` or run

```powershell
npm install
npm start
```

`run.bat` installs dependencies when the local Electron command is missing.

## How to use Depot Desk

1. Open **Settings** and confirm the Steam folder containing `steam.exe`. Depot Desk attempts to detect it automatically.
2. Choose a GitHub source preset or enter your own public repository. Select its repository layout and save your settings.
3. In **Add to Steam**, search for a game in the explorer or enter its App ID directly. Select a result to capture its ID.
4. Choose **Find files**, review the results, and select the files you want.
5. Choose **Add to Steam**. When prompted, choose **Restart Steam** or **Later**.

### Import your own files

Open **Local files** or use the drop area in **Add to Steam**. Drop `.lua` and `.manifest` files into the area, or click it to browse. Review the selection and choose **Add to Steam**.

### Where files go

| File type | Destination within the Steam folder |
| --- | --- |
| Lua | `config/stplug-in/` |
| Manifest | `config/depotcache/` |

Replacement is disabled by default. If enabled in Settings, backups of replaced files are saved under `backups` in the app's user-data folder. Only import scripts from sources you trust and files you have permission to use.

## GitHub repository layouts

Depot Desk supports two layouts.

**One branch per App ID** looks for `<appid>.lua` and any `.manifest` files at the root of the matching branch. Some repositories provide Lua files only.

**Files in default branch** looks for `<appid>.lua` in the repository tree. Manifests can be in the App ID folder, begin with `<appid>_`, or match IDs referenced by `setManifestid` in the Lua file.

An example folder layout

```text
730/
  730.lua
  123_456.manifest
```

GitHub's anonymous API rate limits apply. Repositories with a truncated tree response cannot be searched in default-branch mode.

## Troubleshooting

| Issue | What to try |
| --- | --- |
| Steam folder is missing | Select the folder containing `steam.exe` in Settings. |
| No files found | Check the App ID, selected source, and repository layout. |
| File already exists | Keep the existing file or enable **Replace existing files** in Settings. |
| SteamDB will not load | Use the external-browser button or enter the App ID manually. |
| Permission denied | Check your Windows permissions for the Steam installation folder. |
| Restart does not work | Make sure Steam is installed and registered to handle `steam://` links. |

## Development

```powershell
npm test          # Run file-handling tests
npm run build     # Build the portable EXE and Windows installer
```

Build output is written to `dist/`. Packaging may download Electron and installer components.

### Project structure

```text
assets/        App icon files
lib/           File matching and installation logic
ui/            Desktop interface
test/          Automated tests
main.js        Electron main process
preload.js     Bridge between the interface and main process
run.bat        Windows source launcher
```

## Project status

Depot Desk is in **Beta 1.0**. SteamDB and GitHub access depend on their respective services. This is an independent project and is not affiliated with Valve or SteamDB.
