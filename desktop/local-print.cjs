const WEB_ORIGIN='https://pronto-pos-ubuntu.lovable.app';
const formats=new Set(['58','80','a4']);

function formatSettings(value){
 if(!formats.has(value?.format)||typeof value.printer!=='string'||
  !value.printer.trim()||value.printer.length>256||/[\u0000-\u001f]/.test(value.printer))return null;
 return {printer:value.printer,format:value.format};
}

function trustedPage(url){
 try{const parsed=new URL(url);return parsed.protocol==='https:'&&parsed.origin===WEB_ORIGIN;}catch{return false;}
}

function receiptPrintOptions(settings,job){
 const config=formatSettings(settings);
 if(!config||config.format!==job?.format)return null;
 const pageSize=config.format==='a4'?'A4':
  Number.isSafeInteger(job.heightMm)&&job.heightMm>=60&&job.heightMm<=3000?
   {width:Number(config.format)*1000,height:job.heightMm*1000}:null;
 if(!pageSize)return null;
 return {silent:true,deviceName:config.printer,pageSize,copies:1,color:false,
  margins:{marginType:config.format==='a4'?'default':'none'}};
}

module.exports={WEB_ORIGIN,formatSettings,trustedPage,receiptPrintOptions};
