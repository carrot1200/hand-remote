$p = Start-Process powershell -ArgumentList '-NoProfile','-Sta','-File',"$PWD\form.ps1" -PassThru; Start-Sleep 5
foreach ($m in 'x', 'P') { foreach ($apt in '-Sta', '-Mta') { "=== $m $apt"; powershell -NoProfile $apt -File "$PWD\probe.ps1" -mode $m } }
Stop-Process $p
