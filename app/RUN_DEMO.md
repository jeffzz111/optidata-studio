# How to run the demo

## 1. Open a terminal in the app folder

```powershell
cd "C:\Users\Administrator\Documents\kimi\tasks\2026-12-13\12-38-23-c22be35a\app"
```

> Do not run npm from `C:\Windows\system32` - it must be the app folder.

## 2. Make sure Node.js is available

Node.js (which includes `npm`) must be installed on the machine. Check with:

```powershell
node --version
npm --version
```

If either command says "not recognized", install Node.js LTS from
<https://nodejs.org> (Windows installer, x64), then close and reopen the terminal.

### Portable Node (already downloaded on this machine)

A portable copy of Node lives in the temp folder. To use it in a session:

```powershell
$nodeDir = "C:\Users\Administrator\AppData\Local\Temp\opencode\nodejs\node-v26.15.0-win-x64"
$env:PATH = "$nodeDir;$env:PATH"
& "$nodeDir\npm.cmd" run dev
```

Note: `npm.ps1` may be blocked by the PowerShell execution policy; calling
`npm.cmd` directly (as above) avoids that.

## 3. Install dependencies (only needed once)

`node_modules` is already present in this project. If it is ever missing:

```powershell
npm install
```

## 4. Start the demo

```powershell
npm run dev
```

Vite prints a URL - open **http://localhost:3000** in your browser.

Two pages:

- **SQL Studio** (`/`) - SQL queries over the book-library DuckDB database
- **Digitization Planner** (`/planner`) - scanner scheduling with a Gantt chart

Press `Ctrl+C` in the terminal to stop the dev server.

## Optional: production build

```powershell
npm run build     # type-check + bundle into dist/
npm run preview   # serve the built version
```
