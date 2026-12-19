import {useEffect,useState} from 'react';
import {supabase} from '../lib/supabase';

type Item={k:string;size?:string;style?:string;n90:number;n180:number};
type Profile={id:string;name?:string;suffix?:string;candidate:boolean;blocked:boolean;revision:number;policy:string;preferred:string;
 counts:{total90:number;total180:number;pickups:number;pickups180:number;unsettled:boolean};
 products:Item[];variants:Item[];last:Item[]};
const product=(k:string)=>k==='mirror'?'Mirror Gold Artpaper':k;
const label=(x:Item)=>[product(x.k),x.size,x.k==='mirror'?'':x.style].filter(Boolean).join(' ');
const eligible=(p:Profile)=>p.candidate&&!p.blocked;
async function call(action:string,payload:object){
 const {data,error}=await supabase.functions.invoke('customer-agent',{body:{action,payload}});
 if(error||!data?.ok)throw Error(data?.error||'Semakan gagal. Muat semula dan semak akses.');
 return data;
}
const policyLabel={trusted:'Pickup dipercayai',normal:'Biasa',prepaid:'Prepaid sahaja',manual:'Staf sahaja'};
function status(p:Profile){
 if(p.blocked)return 'Profil disekat';
 if(p.counts.unsettled)return 'Ada tunggakan pickup';
 if(p.policy==='trusted')return eligible(p)?'Pickup dipercayai':'Pickup dipercayai · perlu semakan';
 if(p.policy!=='normal')return policyLabel[p.policy as keyof typeof policyLabel];
 return eligible(p)?'Layak diluluskan':'Boleh diluluskan secara manual';
}
export default function CustomerHabits({masterId,onSaved}:{masterId?:string;onSaved?:()=>void}){
 const [rows,setRows]=useState<Profile[]>([]),[selected,select]=useState<string[]>([]);
 const [manage,allow]=useState(false),[busy,wait]=useState(false),[note,notify]=useState('');
 async function refresh(updates:Profile[]=[]){
   if(busy)return;
   if(updates.length&&!window.confirm('Simpan perubahan polisi untuk '+updates.length+' pelanggan? Pickup dipercayai boleh diproses sebelum bayaran apabila Auto diaktifkan.'))return;
   wait(true);notify('');select([]);
   try{
     if(updates.length)await call('preferences',{updates:updates.map(({id,policy,preferred,revision})=>({id,policy,preferred,revision}))});
     if(updates.length)onSaved?.();
     const data=masterId?await call('profile',{id:masterId}):await call('candidates',{});
     const list=masterId?[data.profile].filter(Boolean):data.rows;
     allow(!masterId||data.manage);setRows(list);
     notify(!list.length?'Tiada profil layak dipaparkan.':updates.length?'Polisi disimpan.':'');
   }catch(e){notify((e as Error).message);}finally{wait(false);}
 }
 useEffect(()=>{if(masterId)void refresh();},[masterId]);
 return <details className={masterId?'crm-card crm-habits crm-span-two':''} open={masterId?true:undefined}
   onToggle={e=>{if(!masterId&&e.currentTarget.open&&!rows.length)void refresh();}}>
   <summary>{masterId?'Kebiasaan dan polisi WhatsApp':'Pelanggan tetap · calon pickup dipercayai'}</summary>
   {!masterId&&<p><a href="/?admin=v2&view=customers&crm_group=trusted">Lihat dan tapis pelanggan dalam CRM</a></p>}
   <p>Cadangan automatik ikut 3 pickup berbayar dalam 90 hari. Pengurus boleh luluskan satu profil lebih awal. Bayar masa pickup tak dikira tunggakan selagi barang belum diambil.</p>
   <button className={masterId?'crm-link':undefined} type="button" disabled={busy} onClick={()=>void refresh()}>{busy?'Memuatkan…':'Muat semula profil'}</button>
   {!masterId&&<button type="button" disabled={busy||!selected.length||selected.length>50} onClick={()=>void refresh(rows.filter(p=>selected.includes(p.id)).map(p=>({...p,policy:'trusted'})))}>Lulus pickup terpilih ({selected.length}/50)</button>}
   {note&&<p role="status">{note}</p>}
   <div style={{maxHeight:420,overflowY:'auto'}}>
   {rows.map(p=><section key={p.id}>
     {!masterId&&<label className="ca-check"><input type="checkbox" disabled={busy||!eligible(p)||p.policy!=='normal'} checked={selected.includes(p.id)}
       onChange={e=>select(e.target.checked?[...selected,p.id]:selected.filter(id=>id!==p.id))}/>{p.name} · …{p.suffix}</label>}
     <p><strong>{status(p)}</strong> · 90 hari — {p.counts.total90} order siap, {p.counts.pickups} pickup · 180 hari — {p.counts.total180} order siap, {p.counts.pickups180} pickup</p>
     <p>Produk {p.products.map(x=>product(x.k)+' '+x.n90+'/'+x.n180).join(', ')||'—'}</p>
     <p>Kerap dipesan · {p.variants.map(x=>label(x)+' ('+x.n90+'/'+x.n180+')').join(', ')||'—'}</p>
     <p>Terakhir · {p.last.map(label).join(', ')||'—'}</p>
     <fieldset disabled={!manage||busy}>
       <label>Polisi <select value={p.policy} onChange={e=>void refresh([{...p,policy:e.target.value}])}>
         <option value="normal">Biasa</option><option value="trusted" disabled={p.blocked||p.counts.unsettled}>Pickup dipercayai</option>
         <option value="prepaid">Prepaid sahaja</option><option value="manual">Staf sahaja</option>
       </select></label>
       <label>Cadangan <select value={p.preferred} onChange={e=>void refresh([{...p,preferred:e.target.value}])}>
         <option value="learn">Ikut sejarah</option><option value="pickup">Pickup</option><option value="courier">Pos</option><option value="ask">Sentiasa tanya</option>
       </select></label>
     </fieldset>
   </section>)}
   </div>
 </details>;
}
