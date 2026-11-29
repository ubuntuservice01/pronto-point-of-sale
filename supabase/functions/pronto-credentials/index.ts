// Creates merchant or employee credentials without dispatching invitation emails.
// Only Supabase Edge runtime may read the service-role key; it is never bundled.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const origin=Deno.env.get("SUPABASE_URL")||"";
const anon=Deno.env.get("SUPABASE_ANON_KEY")||"";
const secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const cors={
 "Access-Control-Allow-Origin":"*",
 "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info",
 "Access-Control-Allow-Methods":"POST, OPTIONS"
};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{
 status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}
});
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(v);
const emailOk=(v:unknown):v is string=>typeof v==="string"&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
function secureIndex(max:number):number{
 const limit=Math.floor(256/max)*max;
 for(;;){const value=crypto.getRandomValues(new Uint8Array(1))[0];if(value<limit)return value%max;}
}
function randomPassword():string{
 const groups=["ABCDEFGHJKLMNPQRSTUVWXYZ","abcdefghjkmnpqrstuvwxyz","23456789","!@#_-."];
 const chars=groups.map(group=>group[secureIndex(group.length)]);
 const alphabet=groups.join("");
 while(chars.length<24)chars.push(alphabet[secureIndex(alphabet.length)]);
 // Shuffle so required character classes cannot be inferred from fixed positions.
 for(let i=chars.length-1;i>0;i--){const j=secureIndex(i+1);[chars[i],chars[j]]=[chars[j],chars[i]];}
 return chars.join("");
}

Deno.serve(async request=>{
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(request.method!=="POST")return json({error:"method"},405);
 if(!origin||!anon||!secret)return json({error:"configuration"},503);
 const bearer=request.headers.get("Authorization")||"";
 const token=bearer.match(/^Bearer ([-\w.]+)$/)?.[1];
 if(!token)return json({error:"unauthorized"},401);
 let createdId:string|null=null;
 try{
  const inbound=await request.json().catch(()=>null);
  if(!inbound||typeof inbound!=="object"||JSON.stringify(inbound).length>22000)return json({error:"invalid_input"},400);
  const business_id=inbound.business_id;
  const email=String(inbound.email||"").trim().toLowerCase();
  const display_name=String(inbound.display_name||"").trim();
  const role=inbound.role;
  const scope=inbound.scope;
  const branchIds=inbound.branch_ids??null;
  if(!uuid(business_id)||!emailOk(email)||display_name.length<2||display_name.length>120||
   !["owner","manager","cashier","stock","finance","kitchen","comanda"].includes(role)||
   (["kitchen","comanda"].includes(role)&&scope!=="owner")||
   !["admin","owner"].includes(scope)||
   (scope==="owner"&&role==="owner")||
   (branchIds!==null&&(scope!=="owner"||!Array.isArray(branchIds)||!branchIds.length||
    branchIds.length>(["kitchen","comanda"].includes(role)?500:40)||!branchIds.every(uuid)||new Set(branchIds).size!==branchIds.length)))return json({error:"invalid_input"},400);
  const userResp=await fetch(origin+"/auth/v1/user",{
   headers:{apikey:anon,Authorization:"Bearer "+token},signal:AbortSignal.timeout(10000)
  });
  if(!userResp.ok)return json({error:"unauthorized"},401);
  const requester=await userResp.json().catch(()=>null);
  if(!uuid(requester?.id))return json({error:"unauthorized"},401);
  const rpc=async(name:string,body:Record<string,unknown>)=>fetch(origin+"/rest/v1/rpc/"+name,{
   method:"POST",headers:{apikey:anon,Authorization:"Bearer "+token,
    "Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)
  });
  const permission=scope==="admin"?
   await rpc("pronto_admin_status",{}):
   await rpc("pronto_owner_invite_allowed",{p_business:business_id});
  if(!permission.ok||await permission.json().catch(()=>null)!==true)return json({error:"not_authorized"},403);
  const password=randomPassword();
  // Admin createUser does NOT send an invitation or password-reset email.
  const created=await fetch(origin+"/auth/v1/admin/users",{
   method:"POST",headers:{apikey:secret,Authorization:"Bearer "+secret,
    "Content-Type":"application/json"},
   body:JSON.stringify({email,password,email_confirm:true,user_metadata:{display_name},
    app_metadata:{pronto_password_change_required:true}}),
   signal:AbortSignal.timeout(15000)
  });
  const createdUser=await created.json().catch(()=>null);
  if(!created.ok)return json({error:created.status===422?"account_exists":"creation_failed"},
   created.status===422?409:502);
  const uid=createdUser?.id??createdUser?.user?.id;
  if(!uuid(uid))return json({error:"provision_partial_contact_support"},503);
  createdId=uid;
  const assigned=scope==="admin"?
   await rpc("pronto_admin_mutation",{p_action:"member_assign",
    p_data:{business_id,user_id:uid,display_name,role}}):
   await rpc(branchIds===null?"pronto_owner_assign_staff":"pronto_owner_assign_staff_with_branches",
    {p_business:business_id,p_user:uid,p_display_name:display_name,p_role:role,
     ...(branchIds===null?{}:{p_branches:branchIds})});
  if(!assigned.ok){
   // Compensate ONLY the fresh identity created above; no existing account is touched.
   const undone=await fetch(origin+"/auth/v1/admin/users/"+uid,{
    method:"DELETE",headers:{apikey:secret,Authorization:"Bearer "+secret},
    signal:AbortSignal.timeout(12000)
   }).catch(()=>null);
   return json({error:undone?.ok?"association_failed":"provision_partial_contact_support"},409);
  }
  const assignment=branchIds===null?null:await assigned.json().catch(()=>null);
  if(branchIds!==null&&(!Array.isArray(assignment?.branch_ids)||assignment.branch_ids.length!==branchIds.length||
    !branchIds.every((id:string)=>assignment.branch_ids.includes(id))))
   return json({error:"provision_partial_contact_support"},503);
  return json({ok:true,email,temporary_password:password,
   account_code:"POS-"+uid.slice(0,8).toUpperCase(),user_id:uid,role,business_id,...(assignment?{branch_ids:assignment.branch_ids}:{})},201);
 }catch{
  // A network failure after creation may leave an incomplete association.
  // Never suggest blindly repeating that action or expose credentials/secrets.
  return json({error:createdId?"provision_partial_contact_support":"provision_unavailable"},503);
 }
});
