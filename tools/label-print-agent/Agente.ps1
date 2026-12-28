$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
# A single local process; restarting never resubmits a claimed job.
$created=$false
$mutex=New-Object Threading.Mutex($true,'Local\Stock360LabelPrinter',[ref]$created)
if(-not $created){$mutex.Dispose();exit}
$dir=$PSScriptRoot
$ledger=Join-Path $dir 'pending.json'
function Save-Pending($record) {
  $temporary=$ledger+'.tmp'
  $record|ConvertTo-Json -Compress|Set-Content -Encoding UTF8 $temporary
  Move-Item -Force $temporary $ledger
}
function Api($body) {
  Invoke-RestMethod -Uri $script:config.endpoint -Method Post -Headers @{'x-print-token'=$script:key} -ContentType 'application/json' -Body ($body|ConvertTo-Json -Depth 5 -Compress) -TimeoutSec 30
}
# Windows print driver receives PNG pages; no guessed TSPL/ZPL commands.
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.IO;
using System.Drawing;
using System.Drawing.Printing;
public static class StockLabelPrinter {
  public static void Print(string printer, string[] pages) {
    using (var doc = new PrintDocument()) {
      doc.PrinterSettings.PrinterName=printer;
      if(!doc.PrinterSettings.IsValid) throw new Exception("Impressora instalada não encontrada.");
      doc.DocumentName="Stock 360 - Etiquetas";
      doc.PrintController=new StandardPrintController();
      doc.DefaultPageSettings.PaperSize=new PaperSize("Etiqueta 100x50",394,197);
      doc.DefaultPageSettings.Margins=new Margins(0,0,0,0);
      doc.DefaultPageSettings.Landscape=false;
      int index=0;
      doc.PrintPage += (sender,e) => {
        byte[] bytes=Convert.FromBase64String(pages[index].Substring(22));
        using(var stream=new MemoryStream(bytes)) using(var image=Image.FromStream(stream)) {
          e.Graphics.TranslateTransform(-e.PageSettings.HardMarginX,-e.PageSettings.HardMarginY);
          e.Graphics.DrawImage(image,new Rectangle(0,0,394,197));
        }
        index++;e.HasMorePages=index<pages.Length;
      };
      doc.Print();
    }
  }
}
'@
try {
  $script:config=Get-Content (Join-Path $dir 'config.json') -Raw|ConvertFrom-Json
  $secure=ConvertTo-SecureString $config.token
  $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try{$script:key=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}
  [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
  while($true) {
    try {
      if(Test-Path $ledger) {
        $pending=Get-Content $ledger -Raw|ConvertFrom-Json
        # Includes uncertain sentinel persisted BEFORE submitting to Windows.
        $null=Api @{action='finish';jobId=$pending.id;status=$pending.status;message=$pending.message}
        Remove-Item $ledger
      }
      $response=Api @{action='poll'}
      if($null -ne $response.job) {
        $job=$response.job
        Save-Pending @{id=$job.id;status='uncertain';message='O computador interrompeu o envio. Confira a impressora antes de repetir.'}
        try {
          [StockLabelPrinter]::Print($config.printer,[string[]]$job.pages)
          Save-Pending @{id=$job.id;status='submitted';message='O Windows recebeu as etiquetas. Confira a saída física na ISD 15.'}
        } catch {
          # A driver exception may occur after partial spooling: never retry.
          Save-Pending @{id=$job.id;status='uncertain';message='O Windows não confirmou o envio completo. Confira a impressora antes de repetir.'}
        }
        continue
      }
      Start-Sleep -Seconds 15
    } catch {
      # No body, customer data or credentials are logged. Pending ack retries only.
      Start-Sleep -Seconds 30
    }
  }
} finally { $script:key=$null;$mutex.ReleaseMutex();$mutex.Dispose() }
