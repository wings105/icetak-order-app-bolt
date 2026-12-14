// Only the private worker can request bytes. No URL or storage key from a client.
type Data=Record<string,any>;
const maxFile=2*1024*1024;
const requireMatch=(condition:unknown)=>{if(!condition)throw Error('MEDIA_UNAVAILABLE');};
const b64=(b:Uint8Array)=>{
 let s='';
 for(let i=0;i<b.length;i+=16384)s+=String.fromCharCode(...b.subarray(i,i+16384));
 return btoa(s);
};
export function mediaSource(row:Data,cache:Data|undefined,base:string){
 if(row.channel==='shopee'){
   const url=new URL(row.media_url);
   requireMatch(url.origin==='https://img.sp.mms.shopee.sg'&&!url.username&&!url.password&&!url.hash);
   return {url:url.href,private:false};
 }
 const id=/^wasapflow-media:\/\/([0-9]{1,40})$/.exec(row.media_url)?.[1];
 requireMatch(id&&row.channel==='whatsapp');
 if(cache?.download_status==='ready'&&cache.message_id===row.id&&cache.provider_media_id===id&&
     new RegExp('^incoming/[0-9]{4}/[0-9]{2}/'+id+'-[a-zA-Z0-9_.-]+$').test(cache.storage_path)){
   requireMatch(!cache.file_size||cache.file_size<=maxFile);
   return {url:base+'/storage/v1/object/authenticated/whatsapp-media/'+cache.storage_path,private:true,mime:cache.mime_type};
 }
 const msg=row.raw_payload?.data?.raw?.message,media=msg?.[row.message_type];
 requireMatch(msg?.type===row.message_type&&String(media?.id)===id);
 const url=new URL(media.url);
 requireMatch(url.origin==='https://lookaside.fbsbx.com'&&!url.username&&!url.password&&!url.hash);
 return {url:url.href,private:false,mime:media.mime_type,sha:media.sha256};
}

export async function binary(r:Response) {
 if(!r.ok||!r.body||Number(r.headers.get('content-length'))>maxFile){await r.body?.cancel();throw Error('MEDIA_UNAVAILABLE');}
 const reader=r.body.getReader(),bytes=new Uint8Array(maxFile);
 let offset=0;
 while(true){
   const {value,done}=await reader.read();
   if(done)break;
   if(offset+value.length>maxFile){await reader.cancel();throw Error('MEDIA_SIZE');}
   bytes.set(value,offset);offset+=value.length;
 }
 return bytes.slice(0,offset);
}
export async function retrieve(p:Data,read:Data,cfg:Data,db:(path:string)=>Promise<any>,base:string,key:string) {
 const c=read?.conversation;
 const pending=c?.messages?.slice(c.messages.findLastIndex((m:Data)=>m.direction==='outbound')+1);
 const files=pending?.filter((m:Data)=>m.message_type!=='text');
 const file=files?.[0];
 requireMatch(['auto','draft'].includes(read?.mode)&&c?.id===p.conversation_id&&c?.revision===p.revision&&
   files?.length===1&&file.id===p.message_id&&/^[a-f0-9-]{36}$/.test(file.id)&&file.sender_type==='customer'&&
   file.direction==='inbound'&&!file.is_history&&['image','document','file'].includes(file.message_type)&&
   Date.parse(file.created_at)>Date.now()-900000);
 requireMatch(cfg?.enabled&&cfg.vision_enabled&&cfg.vision_limit>0&&cfg.daily_limit>0&&Date.parse(file.created_at)>=Date.parse(cfg.changed_at));
 const [row]=await db('messages?id=eq.'+file.id+'&conversation_id=eq.'+c.id+'&channel=eq.'+c.channel+
  '&direction=eq.inbound&sender_type=eq.customer&status=eq.received&select=id,channel,message_type,media_url,raw_payload');
 requireMatch(row&&row.message_type===file.message_type);
 const [cache]=row.channel==='whatsapp'?await db('message_media?message_id=eq.'+row.id+
  '&download_status=eq.ready&select=message_id,provider_media_id,download_status,storage_path,mime_type,file_size&limit=1'):[];
 const src=mediaSource(row,cache,base);
 const r=await fetch(src.url,{redirect:'error',signal:AbortSignal.timeout(7500),
   headers:src.private?{apikey:key,authorization:'Bearer '+key}:{}});
 const mime=String(src.mime||r.headers.get('content-type')||'').split(';')[0].toLowerCase();
 const bytes=await binary(r);
 if(src.sha)requireMatch(b64(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)))===src.sha);
 return {mime,data:b64(bytes)};
}
