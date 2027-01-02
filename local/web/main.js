/* Linienwerk – Hauptprozess: Fenster, Menü, Dateien, PDF */
const { app, BrowserWindow, Menu, dialog, ipcMain, shell, session } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os');
let win, dirty = false, title = '', closing = false, lastExport = null;
const known = new Set(); // Pfade, die über einen Dateidialog oder „Zuletzt geöffnet“ freigegeben sind
const recentFile = () => path.join(app.getPath('userData'), 'zuletzt.json');
let recent = [];
const FILT = [{ name: 'Linienwerk-Plan', extensions: ['netzplan'] }];
const cmd = (c, v) => win && win.webContents.send('cmd', c, v);
const addRecent = p => { known.add(p); recent = [p, ...recent.filter(x => x !== p)].slice(0, 8); try { fs.writeFileSync(recentFile(), JSON.stringify(recent)); } catch {} menu(); };
const read = p => { const text = fs.readFileSync(p, 'utf8'); addRecent(p); return { path: p, text }; };
const argFile = argv => argv.slice(1).find(a => /\.netzplan$/i.test(a) && fs.existsSync(a));
// Erst vollständig in eine Nachbardatei schreiben, dann ersetzen: ein Abbruch zerstört nie den alten Stand
const write = (p, data) => { const t = p + '.tmp'; fs.writeFileSync(t, data); fs.renameSync(t, p); };
// Pläne aus Version 1.0.0 vor dem ersten Überschreiben einmalig sichern
const keepOld = p => { if (!fs.existsSync(p)) return; let v; try { v = JSON.parse(fs.readFileSync(p, 'utf8')).v; } catch { return; } if (v !== 1) return; const b = p.replace(/\.netzplan$/i, '') + ' (Sicherung 1.0.0).netzplan'; if (!fs.existsSync(b)) fs.copyFileSync(p, b); };
const fail = e => ({ error: e.code === 'EBUSY' || e.code === 'EPERM' || e.code === 'EACCES' ? 'Die Datei ist gesperrt oder schreibgeschützt. Schließe sie in anderen Programmen oder wähle einen anderen Ort.' : e.code === 'ENOENT' ? 'Die Datei wurde nicht gefunden.' : e.code === 'ENOSPC' ? 'Auf dem Datenträger ist kein Platz mehr frei.' : e.message });
const safe = n => (n || 'Plan').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim() || 'Plan';

function menu() {
  const it = (label, c, acc) => ({ label, accelerator: acc, registerAccelerator: false, click: () => cmd(c) });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Datei', submenu: [it('Neu', 'new', 'Ctrl+N'), it('Öffnen …', 'open', 'Ctrl+O'), { label: 'Zuletzt geöffnet', enabled: recent.length > 0, submenu: recent.map(p => ({ label: path.basename(p, '.netzplan'), toolTip: p, click: () => cmd('openPath', p) })) }, it('Plan importieren …', 'import', 'Ctrl+I'), it('Beispielplan öffnen', 'sample'), { type: 'separator' }, it('Speichern', 'save', 'Ctrl+S'), it('Speichern unter …', 'saveas', 'Ctrl+Shift+S'), { type: 'separator' }, it('Exportieren …', 'export', 'Ctrl+E'), it('Linienverzeichnis', 'directory', 'Ctrl+L'), { type: 'separator' }, { label: 'Beenden', click: () => win.close() }] },
    { label: 'Bearbeiten', submenu: [it('Rückgängig', 'undo', 'Ctrl+Z'), it('Wiederholen', 'redo', 'Ctrl+Y'), { type: 'separator' }, it('Ausschneiden', 'cut', 'Ctrl+X'), it('Kopieren', 'copy', 'Ctrl+C'), it('Einfügen', 'paste', 'Ctrl+V'), it('Verdoppeln', 'dup', 'Ctrl+D'), { type: 'separator' }, it('Station suchen', 'find', 'Ctrl+F'), it('Alle Stationen auswählen', 'all', 'Ctrl+A'), it('Löschen', 'delete', 'Delete')] },
    { label: 'Ansicht', submenu: [it('Vergrößern', 'zoomin', 'Plus'), it('Verkleinern', 'zoomout', '-'), it('Ganzen Plan zeigen', 'fit', '0'), { type: 'separator' }, { label: 'Vollbild', role: 'togglefullscreen' }] },
    { label: 'Hilfe', submenu: [it('Bedienung und Tasten', 'help', 'F1')] }
  ]));
}
function create() {
  try { recent = JSON.parse(fs.readFileSync(recentFile(), 'utf8')).filter(p => typeof p === 'string' && fs.existsSync(p)); recent.forEach(p => known.add(p)); } catch {}
  win = new BrowserWindow({ width: 1500, height: 940, minWidth: 940, minHeight: 600, show: false, backgroundColor: '#ffffff', title: 'Linienwerk', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false } });
  menu(); win.loadFile(path.join(__dirname, 'index.html'));
  const show = () => { if (win && !win.isDestroyed() && !win.isVisible()) { win.maximize(); win.show(); } };
  win.once('ready-to-show', show); setTimeout(show, 4000); // Rückfall, falls das Signal ausbleibt
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('page-title-updated', e => e.preventDefault());
  win.on('close', e => {
    if (!dirty || closing) return; e.preventDefault();
    const r = dialog.showMessageBoxSync(win, { type: 'warning', title: 'Linienwerk', message: `Änderungen an „${title}“ speichern?`, detail: 'Ohne Speichern gehen die letzten Änderungen verloren.', buttons: ['Speichern', 'Nicht speichern', 'Abbrechen'], defaultId: 0, cancelId: 2, noLink: true });
    if (r === 0) cmd('saveclose'); else if (r === 1) { cmd('discard'); }
  });
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_, argv) => { if (!win) return; if (win.isMinimized()) win.restore(); win.focus(); const f = argFile(argv); if (f) { known.add(path.resolve(f)); cmd('openPath', path.resolve(f)); } });
  app.whenReady().then(() => { session.defaultSession.setSpellCheckerEnabled(false); create(); }); app.on('window-all-closed', () => app.quit());
}
ipcMain.on('state', (_, s) => { dirty = !!s.dirty; title = String(s.name || ''); win.setTitle((dirty ? '● ' : '') + title + ' – Linienwerk'); });
ipcMain.on('closeNow', () => { closing = true; win.close(); });
ipcMain.handle('start', () => { const f = argFile(process.argv); try { return f ? read(path.resolve(f)) : null; } catch (e) { return fail(e); } });
ipcMain.handle('open', async () => { const r = await dialog.showOpenDialog(win, { title: 'Plan öffnen', filters: FILT, properties: ['openFile'] }); if (r.canceled) return null; try { return read(r.filePaths[0]); } catch (e) { return fail(e); } });
ipcMain.handle('importFile', async () => { const r = await dialog.showOpenDialog(win, { title: 'Plan importieren', filters: FILT, properties: ['openFile'] }); if (r.canceled) return null; try { return { text: fs.readFileSync(r.filePaths[0], 'utf8') }; } catch (e) { return fail(e); } });
ipcMain.handle('openPath', (_, p) => { if (!known.has(p)) return { error: 'Bitte öffne die Datei über „Öffnen“.' }; try { return read(p); } catch (e) { return fail(e); } });
ipcMain.handle('dropped', (_, p) => { if (!/\.netzplan$/i.test(p)) return { error: 'Bitte eine .netzplan-Datei hineinziehen.' }; try { return read(p); } catch (e) { return fail(e); } });
ipcMain.handle('save', async (_, p, name, text) => {
  if (!p || !known.has(p)) { const r = await dialog.showSaveDialog(win, { title: 'Plan speichern', defaultPath: path.join(p ? path.dirname(p) : app.getPath('documents'), safe(name) + '.netzplan'), filters: FILT }); if (r.canceled) return null; p = r.filePath; }
  try { keepOld(p); write(p, text); addRecent(p); return { path: p }; } catch (e) { return fail(e); }
});
const target = async (name, ext) => { const r = await dialog.showSaveDialog(win, { title: 'Exportieren', defaultPath: path.join(lastExport ? path.dirname(lastExport) : app.getPath('documents'), safe(name) + '.' + ext), filters: [{ name: ext.toUpperCase() + '-Datei', extensions: [ext] }] }); return r.canceled ? null : r.filePath; };
ipcMain.handle('exportFile', async (_, name, ext, data) => { if (!['png', 'svg', 'csv'].includes(ext)) return { error: 'Unbekanntes Format' }; const p = await target(name, ext); if (!p) return null; try { write(p, typeof data === 'string' ? data : Buffer.from(data)); lastExport = p; return { path: p }; } catch (e) { return fail(e); } });
ipcMain.handle('exportPdf', async (_, name, o) => {
  const p = await target(name, 'pdf'); if (!p) return null; let w, dir;
  try {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linienwerk-')); const f = path.join(dir, 'plan.html'); fs.writeFileSync(f, o.html);
    w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } }); await w.loadFile(f); await new Promise(r => setTimeout(r, 300));
    write(p, await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, pageSize: o.size, landscape: o.landscape })); lastExport = p; return { path: p };
  } catch (e) { return fail(e); } finally { if (w) w.destroy(); if (dir) fs.rmSync(dir, { recursive: true, force: true }); }
});
ipcMain.handle('reveal', () => { if (lastExport) shell.showItemInFolder(lastExport); });
