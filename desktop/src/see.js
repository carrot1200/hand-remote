// Reads what is in a window as a list (buttons, links, boxes, text) through Windows' own accessibility service, the one
// screen readers use. One quiet PowerShell stays open for it, so a look takes a moment instead of seconds.
import { spawn } from 'node:child_process';
const PS = String.raw`
$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false; [Console]::InputEncoding = New-Object Text.UTF8Encoding $false
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase
try { Add-Type -Name D -Namespace HR -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);'; [void][HR.D]::SetThreadDpiAwarenessContext([IntPtr](-4)) } catch {}
# Older programs need Windows' translators. Called from PowerShell, the first try always fails and the second one works.
Add-Type -AssemblyName UIAutomationClientsideProviders; foreach ($i in 1, 2) { try { [Windows.Automation.ClientSettings]::RegisterClientSideProviders([UIAutomationClientsideProviders.UIAutomationClientSideProviders]::ClientSideProviderDescriptionTable) } catch {} }
$A = [Windows.Automation.AutomationElement]; $ValueP = [Windows.Automation.ValuePattern]; $ToggleP = [Windows.Automation.TogglePattern]
$c = New-Object Windows.Automation.CacheRequest; $c.AutomationElementMode = 'None'; $c.TreeFilter = [Windows.Automation.Automation]::ControlViewCondition
foreach ($p in $A::NameProperty, $A::ControlTypeProperty, $A::BoundingRectangleProperty, $A::IsEnabledProperty, $A::IsPasswordProperty, $A::HasKeyboardFocusProperty, $ValueP::ValueProperty, $ToggleP::ToggleStateProperty) { $c.Add($p) }
$on = New-Object Windows.Automation.PropertyCondition $A::IsOffscreenProperty, $false
function Row($e) { $r = $e.Cached.BoundingRectangle; if ($r.IsEmpty -or $r.Width -lt 3 -or $r.Height -lt 3) { return $null }
  $t = $e.Cached.ControlType.ProgrammaticName -replace '^ControlType\.', ''; $n = [string]$e.Cached.Name; if ($n.Length -gt 160) { $n = $n.Substring(0, 160) }; $v = ''
  if (-not $e.Cached.IsPassword) { $x = $e.GetCachedPropertyValue($ValueP::ValueProperty, $true); if ($x -is [string]) { $v = $x } elseif ($txt.Count -and ($t -eq 'Document' -or $t -eq 'Edit')) { $v = [string]$txt["$([int]$r.X),$([int]$r.Y)"] }; if ($v.Length -gt 400) { $v = $v.Substring(0, 400) } }; $g = $e.GetCachedPropertyValue($ToggleP::ToggleStateProperty, $true); if ($g -is [Windows.Automation.ToggleState]) { $v = [string]$g }
  return ,@($t, $n, [int]$r.X, [int]$r.Y, [int]$r.Width, [int]$r.Height, [int]$e.Cached.IsEnabled, $v, [int]$e.Cached.HasKeyboardFocus) }
# Editors like Notepad only give their text when asked for it: where each one is, and what's written in it.
$pages = New-Object Windows.Automation.OrCondition (New-Object Windows.Automation.PropertyCondition $A::ControlTypeProperty, ([Windows.Automation.ControlType]::Document)), (New-Object Windows.Automation.PropertyCondition $A::ControlTypeProperty, ([Windows.Automation.ControlType]::Edit))
function Written($root) { $m = @{}; $c2 = New-Object Windows.Automation.CacheRequest; foreach ($p in $A::BoundingRectangleProperty, $A::IsPasswordProperty, $A::IsValuePatternAvailableProperty, $A::IsTextPatternAvailableProperty) { $c2.Add($p) }; $k2 = $c2.Activate()
  try { $n = 0; foreach ($e in $root.FindAll('Descendants', (New-Object Windows.Automation.AndCondition $on, $pages))) { if ($n++ -ge 12) { break }; if ($e.Cached.IsPassword -or $e.GetCachedPropertyValue($A::IsValuePatternAvailableProperty) -or -not $e.GetCachedPropertyValue($A::IsTextPatternAvailableProperty)) { continue }
    $r = $e.Cached.BoundingRectangle; if (-not $r.IsEmpty) { try { $m["$([int]$r.X),$([int]$r.Y)"] = $e.GetCurrentPattern([Windows.Automation.TextPattern]::Pattern).DocumentRange.GetText(2000) } catch {} } } } catch {} finally { $k2.Dispose() }; return $m }
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $o = @{ id = 0 }
  $txt = @{}; try { $q = $line | ConvertFrom-Json; $o.id = $q.id; if ($q.h) { $root = $A::FromHandle([IntPtr][long]$q.h); $b = $root.Current.BoundingRectangle }; $k = $c.Activate()
    try {
      if ($q.h) { if (-not $b.IsEmpty) { $o.box = @([int]$b.X, [int]$b.Y, [int]$b.Width, [int]$b.Height) }
        $txt = Written $root; $L = New-Object Collections.ArrayList; $w = [Diagnostics.Stopwatch]::StartNew(); foreach ($e in $root.FindAll('Descendants', $on)) { $r = Row $e; if ($r) { [void]$L.Add($r) }; if ($L.Count -ge 1500 -or $w.ElapsedMilliseconds -gt 6000) { break } }; $o.rows = $L }
      else { $e = $A::FromPoint((New-Object Windows.Point $q.x, $q.y)); $o.rows = @(,(Row $e)) }
    } finally { $k.Dispose() }
  } catch { $o.error = [string]$_.Exception.Message }
  [Console]::Out.WriteLine((ConvertTo-Json $o -Depth 5 -Compress)); [Console]::Out.Flush()
}`;
export function makeSee(rect) {
  let p = null, n = 0, buf = ''; const wait = new Map();
  function start() {
    p = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(PS, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    const me = p, gone = () => { if (p === me) p = null; for (const f of wait.values()) f({ error: 'The window reader stopped' }); wait.clear(); buf = ''; }; p.on('error', gone); p.on('exit', gone); p.stdin.on('error', () => {});
    p.stdout.setEncoding('utf8').on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); try { const o = JSON.parse(l); wait.get(o.id)?.(o); } catch {} } });
  }
  const call = (q, ms) => new Promise(res => { if (!p) start(); const id = ++n, end = o => { clearTimeout(t); wait.delete(id); res(o); }, t = setTimeout(() => { end({ error: 'That window is too slow to read' }); p?.kill(); p = null; }, ms); wait.set(id, end); p.stdin.write(JSON.stringify({ id, ...q }) + '\n'); });
  const item = ([type, name, x, y, w, h, on, value, focus]) => ({ type, name: String(name || '').replace(/\s+/g, ' ').trim(), x, y, w, h, on: !!on, value: String(value || '').replace(/\s+/g, ' ').trim(), focus: !!focus });
  return {
    // Everything visible in a window, in real screen pixels. (On a scaled screen the two services can count pixels differently, so match them up by the window's own size.)
    async list(h) { const o = await call({ h: String(h) }, 12000); if (o.error) throw new Error(o.error); const L = (o.rows || []).map(item), a = o.box, b = rect(h); if (a && b && a[2] > 50 && Math.abs(b.w / a[2] - 1) > .05) { const k = b.w / a[2]; for (const i of L) { i.x = Math.round(b.x + (i.x - a[0]) * k); i.y = Math.round(b.y + (i.y - a[1]) * k); i.w = Math.round(i.w * k); i.h = Math.round(i.h * k); } } return L; },
    async at(x, y) { const o = await call({ x, y }, 4000); return o.rows?.[0] ? item(o.rows[0]) : null; },
    close() { p?.kill(); p = null; },
  };
}
const KIND = { Button: 'button', SplitButton: 'button', Hyperlink: 'link', Edit: 'text box', Document: 'page', CheckBox: 'checkbox', RadioButton: 'option', ComboBox: 'dropdown', ListItem: 'item', MenuItem: 'menu item', TabItem: 'tab', TreeItem: 'item', Slider: 'slider', DataItem: 'row', Image: 'picture' };
// The list in words, with a number for everything you can click. → { text, items }
export function describe(L, title, max = 90) {
  const items = [], out = [], seen = new Set(); let texts = 0, more = 0;
  for (const i of L) {
    const kind = KIND[i.type]; if (kind === 'page' && !i.value && i.w * i.h > 4e5 && L.length > 20) continue;
    if (kind) { if (!i.name && kind !== 'text box' && kind !== 'dropdown' && kind !== 'page' || kind === 'picture' && i.name.length < 3) continue; const k = kind + i.name + Math.round(i.x / 8) + ',' + Math.round(i.y / 8); if (seen.has(k)) continue; seen.add(k); if (items.length >= max) { more++; continue; } items.push(i); seen.add(i.name); out.push(`[${items.length}] ${kind}${i.name ? ` "${i.name.slice(0, 80)}"` : ''}${i.value && i.value !== i.name ? ` = "${i.value.slice(0, kind === 'text box' || kind === 'page' ? 400 : 80)}"` : ''}${i.on ? '' : ' (greyed out)'}${i.focus ? ' (typing goes here)' : ''}`); }
    else if (i.type === 'Text' && i.name.length > 1 && !seen.has(i.name)) { seen.add(i.name); if (texts++ < 60) out.push(`text: ${i.name.slice(0, 120)}`); }
  }
  return { items, text: `Window: ${title}\n${out.join('\n') || 'Nothing in it can be read this way.'}${more ? `\n(${more} more. Scroll, or search in the page.)` : ''}` };
}
