// A small jumping game on real Windows, played by reflex: red blocks slide in, Space jumps over them.
import test from 'node:test'; import assert from 'node:assert'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import * as win from '../../src/win.js'; import { makeTools } from '../../src/tools.js'; const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = path.join(os.tmpdir(), 'hr-game.txt'); fs.writeFileSync(log, ''); const read = () => fs.readFileSync(log, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
const ps = `Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $f = New-Object Windows.Forms.Form; $f.Text = 'HR Game'; $f.StartPosition = 'Manual'; $f.Location = '100,100'; $f.Size = '720,300'; $f.TopMost = $true; $f.KeyPreview = $true; $f.BackColor = 'White'
function W($s) { [IO.File]::AppendAllText('${log.replace(/\\/g, '\\\\')}', $s + "\`n") }
$b = New-Object Windows.Forms.Panel; $b.BackColor = 'Red'; $b.Size = '30,30'; $b.Location = '680,150'; $p = New-Object Windows.Forms.Panel; $p.BackColor = 'Blue'; $p.Size = '30,30'; $p.Location = '80,150'; $f.Controls.AddRange(@($b, $p))
$script:up = [DateTime]::MinValue; $script:hit = $false; $script:gap = 0; $r = New-Object Random 5; $sw = [Diagnostics.Stopwatch]::StartNew(); $script:x = 680.0; $script:last = 0
$f.Add_KeyDown({ if ($_.KeyCode -eq 'Space' -and $script:up -lt [DateTime]::Now) { $script:up = [DateTime]::Now.AddMilliseconds(650) } })
$t = New-Object Windows.Forms.Timer; $t.Interval = 15; $t.Add_Tick({ $n = $sw.ElapsedMilliseconds; $script:x -= ($n - $script:last) * 0.36; $script:last = $n; $air = $script:up -gt [DateTime]::Now; $p.Top = $(if ($air) { 80 } else { 150 }); if ($script:x -lt 105 -and $script:x -gt 55 -and -not $air) { $script:hit = $true }; if ($script:x -lt -30) { W($(if ($script:hit) { 'hit' } else { 'over' })); $script:hit = $false; $script:x = 680 + $r.Next(0, 300) }; $b.Left = [int]$script:x })
$f.Add_Shown({ $f.Activate(); $o = $f.PointToScreen('0,0'); W("ready " + $o.X + "," + $o.Y); $t.Start() }); [Windows.Forms.Application]::Run($f)`;
const child = spawn('powershell.exe', ['-NoProfile', '-Sta', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { stdio: 'ignore' }); test.after(() => child.kill());
test('plays a jumping game', async () => {
  let o = null; for (let i = 0; i < 100 && !o; i++) { await sleep(200); o = read().find(x => x.startsWith('ready'))?.slice(6).split(',').map(Number); } assert.ok(o); await win.focus(win.findWindow('HR Game').h);
  const tools = makeTools({ win, memory: {}, encode() {}, ask: async () => false, quiet: async () => {}, around: (k, f) => f(), abilities: () => ({}) }), v = tools.view(), k = v.sw / v.w, score = () => { const L = read().filter(x => x === 'hit' || x === 'over').splice(0); return L; };
  await sleep(7000); const before = score(), n = before.length; const r = await tools.run('reflex', { seconds: 26, rules: [{ spot: [(o[0] + 150) * k, (o[1] + 160) * k, 40 * k, 8 * k], when: 'color', color: '#ff0000', key: 'space', wait_ms: 700 }] }, {});
  const L = score().slice(n + 1); console.log(`doing nothing: ${before.join(' ')} | playing: ${L.join(' ')} | ${r.content}`); assert.ok(before.every(x => x === 'hit')); const over = L.filter(x => x === 'over').length; assert.ok(L.length >= 8 && over / L.length >= .85, `${over} of ${L.length}`);
});
