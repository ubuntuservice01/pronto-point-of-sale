// Shared ZIP32 (stored entries), UTF-8 names and CRC-32; no remote service.
const utf8=new TextEncoder();
const u16=n=>[n&255,n>>>8&255];
const u32=n=>[n&255,n>>>8&255,n>>>16&255,n>>>24&255];
let crcTable;
function crc32(bytes){
 if(!crcTable)crcTable=Array.from({length:256},(_,i)=>{
  let n=i;for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;
 });
 let c=0xffffffff;for(const x of bytes)c=crcTable[(c^x)&255]^(c>>>8);
 return (c^0xffffffff)>>>0;
}
export function buildZIP(entries){
 if(!Array.isArray(entries)||!entries.length||entries.length>65535)throw Error('zip_entries_invalid');
 const names=new Set();let total=0;
 for(const entry of entries){
  if(!Array.isArray(entry)||entry.length!==2)throw Error('zip_entry_invalid');
  const [name,data]=entry;
  if(typeof name!=='string'||!name||name.length>512||!name.split('/').every(s=>s&&s!=='.'&&s!=='..')||/[\x00-\x1f\\:]/.test(name)||names.has(name))throw Error('zip_entry_invalid');
  if(typeof data!=='string'&&!(data instanceof Uint8Array))throw Error('zip_entry_invalid');
  names.add(name);total+=typeof data==='string'?utf8.encode(data).length:data.length;
  if(total>64*1024*1024)throw Error('zip_too_large');
 }
 const out=[],directory=[];let offset=0;
 const append=bytes=>{out.push(bytes);offset+=bytes.length;};
 for(const [name,data] of entries){
  const filename=utf8.encode(name),bytes=typeof data==='string'?utf8.encode(data):data;
  const size=bytes.length,crc=crc32(bytes),start=offset;
  append(Uint8Array.from([...u32(0x04034b50),...u16(20),...u16(0x0800),...u16(0),...u16(0),...u16(0),
   ...u32(crc),...u32(size),...u32(size),...u16(filename.length),...u16(0)]));
  append(filename);append(bytes);
  directory.push({filename,bytes,crc,start});
 }
 const centralStart=offset;
 for(const e of directory){
  append(Uint8Array.from([...u32(0x02014b50),...u16(20),...u16(20),...u16(0x0800),...u16(0),
   ...u16(0),...u16(0),...u32(e.crc),...u32(e.bytes.length),...u32(e.bytes.length),
   ...u16(e.filename.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(e.start)]));
  append(e.filename);
 }
 const centralSize=offset-centralStart;
 append(Uint8Array.from([...u32(0x06054b50),...u16(0),...u16(0),...u16(directory.length),
  ...u16(directory.length),...u32(centralSize),...u32(centralStart),...u16(0)]));
 const bytes=new Uint8Array(offset);let i=0;for(const part of out){bytes.set(part,i);i+=part.length;}
 return bytes;
}
