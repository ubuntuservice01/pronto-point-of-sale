const localDate=new Intl.DateTimeFormat('pt-MZ',{
 timeZone:'Africa/Maputo',day:'2-digit',month:'2-digit'
});

export function saleReference(id,createdAt){
 if(typeof id!=='string'||!id||createdAt==null)return '';
 const date=new Date(createdAt);
 if(!Number.isFinite(date.getTime()))return '';
 const parts=localDate.formatToParts(date);
 const day=parts.find(part=>part.type==='day').value;
 const month=parts.find(part=>part.type==='month').value;
 // Use the full identifier. The short code is for display; actions use the sale ID.
 let hash=0xcbf29ce484222325n;
 for(const char of id.toLowerCase()){
  hash=BigInt.asUintN(64,(hash^BigInt(char.codePointAt(0)))*0x100000001b3n);
 }
 const letter=String.fromCharCode(65+Number(hash%26n));
 const digit=String((hash/26n)%10n);
 const tail=((hash/260n)%(36n**4n)).toString(36).toUpperCase().padStart(4,'0');
 return day+month+letter+digit+tail;
}
