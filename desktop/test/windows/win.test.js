// Runs on real Windows: a little window records what the mouse and keyboard really do.
import test from 'node:test'; import assert from 'node:assert'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const win = await import('../../src/win.js'), sleep = ms => new Promise(r => setTimeout(r, ms));
const log = path.join(os.tmpdir(), 'hr-events.txt'); fs.writeFileSync(log, '');
const read = () => fs.readFileSync(log, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean), clear = () => fs.writeFileSync(log, '');
const ps = `
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type 'using System.Runtime.InteropServices; public class D { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'; [void][D]::SetProcessDPIAware()
$f = New-Object Windows.Forms.Form; $f.Text = 'HR Test Window'; $f.StartPosition = 'Manual'; $f.Location = '100,100'; $f.Size = '600,420'; $f.TopMost = $true; $f.KeyPreview = $true
function W($s) { [IO.File]::AppendAllText('${log.replace(/\\/g, '\\\\')}', $s + "\`n") }
$b = New-Object Windows.Forms.Button; $b.Text = 'Press'; $b.Location = '50,50'; $b.Size = '120,40'; $b.Add_MouseDown({ W("down " + $_.Button) }); $b.Add_MouseUp({ W("up " + $_.Button) }); $b.Add_MouseClick({ W("click " + $_.Button) })
$p = New-Object Windows.Forms.Panel; $p.BackColor = [Drawing.Color]::FromArgb(255, 106, 77); $p.Location = '300,50'; $p.Size = '200,150'; $p.Add_MouseDown({ W("pdown " + $_.X + "," + $_.Y) }); $p.Add_MouseUp({ W("pup " + $_.X + "," + $_.Y) }); $p.Add_DoubleClick({ W("dbl") })
$t = New-Object Windows.Forms.TextBox; $t.Multiline = $true; $t.AcceptsTab = $true; $t.Location = '50,220'; $t.Size = '300,100'; $t.Add_TextChanged({ W("text " + ($t.Text -replace "\`r\`n", '|')) })
$f.Add_KeyDown({ W("key " + $_.KeyData) }); $f.Add_MouseWheel({ W("wheel " + $_.Delta) }); $f.Controls.AddRange(@($b, $p, $t)); $f.Add_Shown({ $f.Activate(); W("ready " + $f.PointToScreen('0,0').X + "," + $f.PointToScreen('0,0').Y) }); [Windows.Forms.Application]::Run($f)`;
const child = spawn('powershell.exe', ['-NoProfile', '-Sta', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { stdio: 'inherit' });
let ox = 0, oy = 0; for (let i = 0; i < 100; i++) { const r = read().find(x => x.startsWith('ready')); if (r) { [ox, oy] = r.slice(6).split(',').map(Number); break; } await sleep(200); }
const W = win.windows().find(w => w.title === 'HR Test Window');
test.after(() => child.kill());
test('finds windows and brings them to the front', async () => { assert.ok(W, JSON.stringify(win.windows())); assert.equal(win.findWindow('hr test').h, W.h); assert.ok(await win.focus(W.h)); assert.equal(win.active().title, 'HR Test Window'); });
test('moves the mouse exactly', () => { for (const [x, y] of [[321, 234], [5, 700], [900, 40]]) { win.move(x, y); assert.deepEqual({ ...win.cursor() }, { x, y }); } });
const till = async f => { for (let i = 0; i < 40 && !f(read()); i++) await sleep(100); return read(); };
test('clicks, right-clicks and double-clicks', async () => {
  clear(); await win.click({ x: ox + 100, y: oy + 70 }); assert.deepEqual(await till(L => L.length > 2), ['down Left', 'click Left', 'up Left']);
  clear(); await win.click({ x: ox + 100, y: oy + 70, button: 'right' }); assert.ok((await till(L => L.includes('up Right'))).includes('down Right'), read().join());
  clear(); await win.click({ x: ox + 400, y: oy + 120, count: 2 }); assert.ok((await till(L => L.includes('dbl') && L.filter(x => x.startsWith('pup')).length > 1)).includes('dbl'), read().join());
});
test('drags', async () => { await sleep(600); clear(); await win.drag(ox + 320, oy + 70, ox + 450, oy + 150); const L = await till(L => L.at(-1)?.startsWith('pup')); assert.ok(L[0].startsWith('pdown 20,20'), L.join(' ')); assert.ok(L.at(-1).startsWith('pup 150,100'), L.join(' ')); });
test('scrolls', async () => { win.move(ox + 450, oy + 300); await sleep(50); clear(); win.wheel(-3); assert.ok((await till(L => L.length)).some(x => x === 'wheel -360'), read().join()); });
test('types, with accents, new lines and shortcuts', async () => {
  await win.click({ x: ox + 200, y: oy + 270 }); clear(); await win.type('Olá, Jarvis! 1+1=2 ✓\nline two'); await sleep(400); assert.equal(read().filter(x => x.startsWith('text')).at(-1), 'text Olá, Jarvis! 1+1=2 ✓|line two');
  clear(); await win.key('ctrl+Home'); await win.key('ctrl+shift+End'); await win.key('BackSpace'); await sleep(200); assert.equal(read().filter(x => x.startsWith('text')).at(-1), 'text ');
  clear(); await win.key('ctrl+shift+F5'); await win.key('Left', { repeat: 3 }); await sleep(200); assert.ok(read().includes('key F5, Shift, Control'), read().join(' ; ')); assert.equal(read().filter(x => x === 'key Left').length, 3);
});
test('sees the screen', async () => { const { w, h } = win.size(), t = Date.now(), s = win.grab(), ms = Date.now() - t; assert.equal(s.data.length, w * h * 4); const at = ((oy + 60) * w + ox + 310) * 4; assert.deepEqual([...s.data.subarray(at, at + 3)], [77, 106, 255]); const p = win.grab(ox + 310, oy + 60, 2, 2); assert.deepEqual([...p.data.subarray(0, 3)], [77, 106, 255]); let n = 0; const t2 = Date.now(); while (Date.now() - t2 < 1000) { win.grab(ox + 310, oy + 60, 4, 4); n++; } console.log(`screen ${w}x${h} seen in ${ms} ms; ${n} small looks a second`); });
test('runs PowerShell and lists apps', async () => { const r = await win.powershell('"é " + (1+2)'); assert.equal(r.out, 'é 3'); const e = await win.powershell('Get-Item C:\\nope -ErrorAction Stop'); assert.ok(!e.ok && /nope/.test(e.err), JSON.stringify(e)); const L = await win.listApps(); console.log(L.length, 'apps:', L.slice(0, 12).map(a => a.name).join(', ')); assert.ok(L.length > 3); });
test('minimizes and closes a window', async () => { win.show(W.h, 'minimize'); await sleep(400); assert.ok(win.windows().find(w => w.h === W.h).minimized); assert.ok(await win.focus(W.h)); win.show(W.h, 'close'); await sleep(800); assert.ok(!win.windows().some(w => w.h === W.h)); });
