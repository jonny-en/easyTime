# easyTime

A minimal, self-hosted time tracker that runs in your browser. No accounts, no cloud, no tracking — just a local server and a clean UI.

## Features

- **Big project buttons** — one click to start, one to stop; only one timer active at a time
- **Live summary** — bar chart and total update in real time while a timer runs
- **Drag to reorder** project buttons directly on the main screen
- **Browse past days** via a mini calendar popup (only days with data are selectable)
- **Entries modal** — view, edit, sort, and delete individual sessions
- **Manage Projects** — add, rename, archive/restore, reorder, and delete projects; all-time tracked hours per project
- **Manage Records** — browse and delete entire days of recorded data
- **Time format toggle** — switch between `1h 30m` and `1.50h` decimal display
- **Persists across reloads** — active timer and all data survive page reloads and restarts
- **Plain JSON storage** — data lives on your machine, fully readable and portable

---

## Getting started

### Mac / Linux

```bash
chmod +x install_mac_linux.sh launch_mac_linux.sh
./install_mac_linux.sh
./launch_mac_linux.sh
```

### Windows

1. Double-click `install_win.bat`
2. Double-click `launch_win.bat`

The installer checks for Node.js (≥ 18) and installs it if missing.  
The app opens at **http://localhost:3000** in your default browser.

---

## Data

All data is stored as plain JSON files in a `data/` folder next to the app:

```
data/
├── projects.json
├── active.json              ← only present while a timer is running
├── sessions-2026-05-15.json
└── sessions-2026-05-16.json
```

This folder is excluded from git — your data never leaves your machine.

---

## Custom port

```bash
PORT=4000 ./launch_mac_linux.sh
```

Or edit the `set PORT=3000` line in `launch_win.bat`.

---

## Tech stack

- **Backend:** Node.js + Express
- **Frontend:** Vanilla JS / CSS — no framework, no build step
- **Storage:** Local JSON files

---

Made by [Jonas Englich](https://github.com/jonny-en)
