const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const path=require('node:path');
const {formatSettings}=require('./local-print.cjs');
const run=promisify(execFile);

// Query the selected driver's dimensions for a matching paper form.
const script=String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$printer = New-Object System.Drawing.Printing.PrinterSettings
$printer.PrinterName = $env:PRONTO_PRINT_QUEUE
if (-not $printer.IsValid) { exit 1 }
$width = [double]$env:PRONTO_PRINT_WIDTH
$page = $printer.DefaultPageSettings
if ([Math]::Abs($page.PaperSize.Width * 0.254 - $width) -gt 1) {
  $forms = @($printer.PaperSizes | Where-Object { [Math]::Abs($_.Width * 0.254 - $width) -le 1 })
  if ($forms.Count -ne 1) { exit 1 }
  $page.PaperSize = $forms[0]
}
$page.Landscape = $false
$area = $page.PrintableArea
[pscustomobject]@{ paper = $page.PaperSize.Width; left = $area.X; width = $area.Width } | ConvertTo-Json -Compress
`;
const command=Buffer.from(script,'utf16le').toString('base64');

function printableMargins(format,info){
 const requested=Number(format);
 if(![58,80].includes(requested)||!info||![info.paper,info.left,info.width].every(Number.isFinite))return null;
 const paper=info.paper*0.254;
 const left=info.left*0.254;
 const right=paper-(info.left+info.width)*0.254;
 if(Math.abs(paper-requested)>1||left<0||right<-0.5||info.width*0.254<30)return null;
 const roundUp=value=>Math.ceil(Math.max(0,value)*10)/10;
 return {leftMm:roundUp(left),rightMm:roundUp(right+requested-paper)};
}

async function readPrintableArea(value){
 const selection=formatSettings(value);
 if(process.platform!=='win32'||!selection||selection.format==='a4')return null;
 const executable=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
 try{
  const {stdout}=await run(executable,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',command],{
   windowsHide:true,timeout:7000,maxBuffer:8192,
   env:{...process.env,PRONTO_PRINT_QUEUE:selection.printer,PRONTO_PRINT_WIDTH:selection.format}
  });
  return printableMargins(selection.format,JSON.parse(stdout.trim()));
 }catch{return null;}
}

module.exports={readPrintableArea,printableMargins};
