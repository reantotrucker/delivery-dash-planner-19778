# Instala por usuário, sem abrir portas e sem exigir administrador.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$window = New-Object Windows.Forms.Form
$window.Text = 'Stock 360 - Impressora ISD 15'
$window.Size = New-Object Drawing.Size(590,390)
$window.StartPosition = 'CenterScreen'
$window.FormBorderStyle = 'FixedDialog'
$window.MaximizeBox = $false
function Field($caption, $top, $password=$false) {
  $label=New-Object Windows.Forms.Label
  $label.Text=$caption; $label.SetBounds(20,$top,540,22);$window.Controls.Add($label)
  $input=New-Object Windows.Forms.TextBox
  $input.SetBounds(20,($top+24),540,25);$input.UseSystemPasswordChar=$password;$window.Controls.Add($input)
  return $input
}
$endpoint=Field 'Endereço do instalador (copie de Configurar ISD 15 no aplicativo)' 15
$token=Field 'Credencial do computador (não compartilhe)' 78 $true
$label=New-Object Windows.Forms.Label
$label.Text='Impressora já instalada neste Windows (etiqueta 100 x 50 mm)';$label.SetBounds(20,143,540,22);$window.Controls.Add($label)
$printer=New-Object Windows.Forms.ComboBox
$printer.SetBounds(20,167,540,30);$printer.DropDownStyle='DropDownList';$window.Controls.Add($printer)
foreach($name in [Drawing.Printing.PrinterSettings]::InstalledPrinters) { [void]$printer.Items.Add($name) }
for($i=0;$i -lt $printer.Items.Count;$i++) { if($printer.Items[$i] -match 'ISD|15'){$printer.SelectedIndex=$i;break} }
$note=New-Object Windows.Forms.Label
$note.Text='A impressora de referência é 10.0.0.128, porta 9100. Será usado o driver que já funciona neste PC. O agente inicia ao entrar no Windows e precisa de internet.'
$note.SetBounds(20,210,540,55);$window.Controls.Add($note)
$save=New-Object Windows.Forms.Button
$save.Text='Instalar e iniciar';$save.SetBounds(350,280,210,40);$window.Controls.Add($save)
$save.Add_Click({
  try {
    $url=$endpoint.Text.Trim();$key=$token.Text.Trim()
    # Restrict destination to the Cloud function. No arbitrary credential destinations.
    if($url -notmatch '^https://[a-z0-9]+\.supabase\.co/functions/v1/label-print$'){throw 'Copie o endereço completo mostrado no aplicativo.'}
    if($key -notmatch '^[a-f0-9]{64}$'){throw 'Copie a credencial de 64 caracteres mostrada no aplicativo.'}
    if($printer.SelectedIndex -lt 0){throw 'Selecione a impressora que já funciona neste computador.'}
    $dir=Join-Path $env:LOCALAPPDATA 'Stock360LabelAgent';[void](New-Item -ItemType Directory -Force $dir)
    # DPAPI ciphertext can only be decrypted by this Windows user on this PC.
    $secret=ConvertTo-SecureString $key -AsPlainText -Force
    $config=@{endpoint=$url;token=($secret|ConvertFrom-SecureString);printer=[string]$printer.SelectedItem}
    $config|ConvertTo-Json|Set-Content -Encoding UTF8 (Join-Path $dir 'config.json')
    Copy-Item (Join-Path $PSScriptRoot 'Agente.ps1') (Join-Path $dir 'Agente.ps1') -Force
    $ps=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $start=Join-Path ([Environment]::GetFolderPath('Startup')) 'Stock360-Impressora.vbs'
    $cmd='"'+$ps+'" -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+(Join-Path $dir 'Agente.ps1')+'"'
    $vbs='CreateObject("WScript.Shell").Run "'+$cmd.Replace('"','""')+'", 0, False'
    $vbs|Set-Content -Encoding Unicode $start
    Start-Process -FilePath 'wscript.exe' -ArgumentList ('"'+$start+'"')
    [void][Windows.Forms.MessageBox]::Show('Instalado. Confira no aplicativo se o computador aparece conectado e envie UMA etiqueta de teste. A saída física precisa ser verificada na impressora.','Stock 360')
    $window.Close()
  } catch { [void][Windows.Forms.MessageBox]::Show($_.Exception.Message,'Não foi possível instalar') }
})
[void]$window.ShowDialog()
