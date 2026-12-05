import {useEffect,useState} from 'react';
import {supabase} from '../lib/supabase';

type Report={counts:Record<string,number>;rows:{checked_at:string;reason:string;task_suffix:string;version:string;rule_id:string}[]};
const reasons=['compliant','missing','invalid','wrong_scope','expired','stale'];

export default function SopCompliance(){
 const [days,setDays]=useState(7),[reason,setReason]=useState(''),[data,setData]=useState<Report|null>(null),[error,setError]=useState(false);
 useEffect(()=>{
  let active=true;
  setData(null);setError(false);
  void supabase.rpc('sop_gate_report',{p_days:days,p_reason:reason||null}).then(({data,error})=>{
   if(active){setError(!!error);setData(error?null:data as Report);}
  });
  return ()=>{active=false;};
 },[days,reason]);
 const total=Object.values(data?.counts||{}).reduce((n,v)=>n+v,0);
 return <section className="card"><h2>Compliance Dashboard · MONITOR</h2>
 <p>Print Alamat melalui Admin V2. Kiraan meliputi tindakan berjaya yang direkod. AWB Bulk, terminal, ClickUp langsung dan automasi luar tidak termasuk.</p>
 <label>Tempoh <select value={days} onChange={e=>setDays(Number(e.target.value))}>{[1,7,30].map(n=><option key={n} value={n}>{n} hari</option>)}</select></label>
 {error?<p role="alert">Laporan tidak dapat dimuatkan.</p>:!data?<p>Memuatkan laporan…</p>:<>
 <p>{total?((data.counts.compliant||0)+' / '+total+' dengan pengakuan semakan sah. '+(total-(data.counts.compliant||0))+' would-block.'):'Tiada tindakan direkod dalam tempoh ini.'}</p>
 <ul>{Object.entries(data.counts).map(([k,v])=><li key={k}>{k} · {v}</li>)}</ul></>}
 <h3>Audit Log</h3><label>Keputusan <select value={reason} onChange={e=>setReason(e.target.value)}><option value="">Semua</option>{reasons.map(r=><option key={r}>{r}</option>)}</select></label>
 <p>100 rekod terkini. Pengakuan staf merekod semakan kendiri sahaja.</p>
 <table><thead><tr><th>Masa (MYT)</th><th>Task</th><th>Keputusan</th><th>SOP</th></tr></thead><tbody>{data?.rows.map((r,i)=><tr key={i}><td>{new Date(r.checked_at).toLocaleString('ms-MY',{timeZone:'Asia/Kuala_Lumpur'})}</td><td>…{r.task_suffix}</td><td>{r.reason}</td><td>{r.version} · {r.rule_id}</td></tr>)}</tbody></table></section>;
}
