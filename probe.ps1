param([string]$mode)
$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase
$A0 = [Windows.Automation.AutomationElement]
if ($mode -match 'T') { Add-Type -AssemblyName UIAutomationClientsideProviders; try { $tb = [UIAutomationClientsideProviders.UIAutomationClientSideProviders]::ClientSideProviderDescriptionTable; "table $($tb.Count)"; [Windows.Automation.ClientSettings]::RegisterClientSideProviders($tb); "registered" } catch { "reg: $($_.Exception.Message) / $($_.Exception.InnerException)" } }
if ($mode -match 'N') { Add-Type -AssemblyName UIAutomationClientsideProviders; try { [Windows.Automation.ClientSettings]::RegisterClientSideProviderAssembly([UIAutomationClientsideProviders.UIAutomationClientSideProviders].Assembly.GetName()); "registered" } catch { "reg: $($_.Exception.Message) / $($_.Exception.InnerException)" } }
$A = [Windows.Automation.AutomationElement]; $sw = [Diagnostics.Stopwatch]::StartNew()
$h = (Get-Process powershell | Where-Object { $_.MainWindowTitle -eq 'HR Settings' } | Select-Object -First 1).MainWindowHandle; "handle $h"
$root = $A::FromHandle($h); "root $($root.Current.Name) $($root.Current.ClassName) fw=$($root.Current.FrameworkId)"
$on = New-Object Windows.Automation.PropertyCondition $A::IsOffscreenProperty, $false
"live true: $($root.FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition).Count)  $($sw.ElapsedMilliseconds)"
"live on:   $($root.FindAll('Descendants', $on).Count)"
foreach ($e in $root.FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition)) { "   $($e.Current.ControlType.ProgrammaticName) '$($e.Current.Name)' off=$($e.Current.IsOffscreen) $($e.Current.ClassName) r=$($e.Current.BoundingRectangle)" }
foreach ($m in 'None', 'Full') { $c = New-Object Windows.Automation.CacheRequest; $c.AutomationElementMode = $m; $c.TreeFilter = [Windows.Automation.Automation]::ControlViewCondition; $c.Add($A::NameProperty); $k = $c.Activate(); try { "cached $m true: $($root.FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition).Count) on: $($root.FindAll('Descendants', $on).Count)" } catch { "cached $m : $($_.Exception.InnerException.Message)" } finally { $k.Dispose() } }
"took $($sw.ElapsedMilliseconds)"
