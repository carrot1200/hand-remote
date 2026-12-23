# Hand Remote mouse helper for Windows.
# Chrome starts this when Hand Remote is on, and it moves the real mouse when you point.
# It only reads messages from Chrome and moves or clicks the mouse: nothing else.
$ErrorActionPreference = 'Stop'

if ($env:HR_FAKE) {
  # For testing on a computer without Windows: pretend to be the mouse and log what happens.
  Add-Type -TypeDefinition @'
public struct HRPoint { public int X; public int Y; }
public static class HRMouse {
  public static int X = 960, Y = 540;
  public static bool SetProcessDPIAware() { return true; }
  public static int GetSystemMetrics(int i) { return i == 0 ? 1920 : 1080; }
  public static bool GetCursorPos(out HRPoint p) { p.X = X; p.Y = Y; return true; }
  public static bool SetCursorPos(int x, int y) { X = x; Y = y; System.Console.Error.WriteLine("move " + x + "," + y); return true; }
  public static void mouse_event(uint f, int dx, int dy, int data, System.UIntPtr extra) { System.Console.Error.WriteLine("button " + f + " " + data); }
}
'@
} else {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public struct HRPoint { public int X; public int Y; }
public static class HRMouse {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out HRPoint p);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int dx, int dy, int data, UIntPtr extra);
}
'@
}

[void][HRMouse]::SetProcessDPIAware()  # real pixels, so the pointer covers the whole screen
$w = [HRMouse]::GetSystemMetrics(0); $h = [HRMouse]::GetSystemMetrics(1)
$stdin = [Console]::OpenStandardInput(); $stdout = [Console]::OpenStandardOutput()

# Chrome's messages: 4 bytes of length, then that much JSON.
function Read-Bytes([int]$n) {
  $buf = New-Object byte[] $n; $got = 0
  while ($got -lt $n) { $r = $stdin.Read($buf, $got, $n - $got); if ($r -le 0) { return $null }; $got += $r }
  return , $buf
}
function Send-Message($o) {
  $b = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $o -Compress))
  $stdout.Write([BitConverter]::GetBytes([int]$b.Length), 0, 4); $stdout.Write($b, 0, $b.Length); $stdout.Flush()
}

Send-Message @{ ok = $true; w = $w; h = $h; abs = $true }
$down = $false; $fx = 0.0; $fy = 0.0
try {
  while ($true) {
    $head = Read-Bytes 4; if ($null -eq $head) { break }
    $len = [BitConverter]::ToInt32($head, 0); if ($len -le 0 -or $len -gt 65536) { break }
    $body = Read-Bytes $len; if ($null -eq $body) { break }
    $m = ConvertFrom-Json ([Text.Encoding]::UTF8.GetString($body))
    # Go to a place on the screen (0 to 1), so a pinch clicks exactly where you left the pointer.
    if ($null -ne $m.x -and $null -ne $m.y) { [void][HRMouse]::SetCursorPos([int]([double]$m.x * ($w - 1)), [int]([double]$m.y * ($h - 1))) }
    # Move by how much the hand moved (parts of the screen), keeping leftover fractions of a pixel.
    if ($m.dx -or $m.dy) {
      $fx += [double]$m.dx * $w; $fy += [double]$m.dy * $h
      $ix = [int][Math]::Truncate($fx); $iy = [int][Math]::Truncate($fy)
      if ($ix -or $iy) {
        $p = New-Object HRPoint; [void][HRMouse]::GetCursorPos([ref]$p)
        [void][HRMouse]::SetCursorPos($p.X + $ix, $p.Y + $iy); $fx -= $ix; $fy -= $iy
      }
    }
    if ($m.b -eq 'down' -and -not $down) { [HRMouse]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero); $down = $true }
    if ($m.b -eq 'up' -and $down) { [HRMouse]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero); $down = $false }
    if ($m.wheel) { [HRMouse]::mouse_event(0x0800, 0, 0, [int]$m.wheel, [UIntPtr]::Zero) }
    if ($m.ping) { Send-Message @{ pong = $true } }
  }
} finally {
  if ($down) { [HRMouse]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero) }  # never leave the button held down
}
