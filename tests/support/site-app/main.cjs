// Test-only Electron entry point that opens a URL in a plain window.
const { app, BrowserWindow, Menu } = require("electron");

const targetUrl = process.argv[2];

app.commandLine.appendSwitch("disable-gpu");
app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  const window = new BrowserWindow({
    width: 1440,
    height: 1000,
    show: true,
    backgroundColor: "#071018",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  await window.loadURL(targetUrl);
});

app.on("window-all-closed", () => app.quit());
