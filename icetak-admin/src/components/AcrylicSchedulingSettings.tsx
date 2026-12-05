import {useEffect,useState} from 'react';
import {supabase} from '../lib/supabase';
type Load='normal'|'busy'|'peak';
type Config={mode:'auto'|'manual';capacity:number;manual_load:Load;normal_below:number;busy_max:number;fallback_load:Load};
type Status={config:Config;load:Load;stale:boolean;reason?:'manual'|'fallback'|'threshold';snapshot?:{by_kind?:Record<string,number>;active_products?:number;due_today:number;overdue:number;urgent_additional:number;waiting_review:number;workload:number;source_latest_at:string;refreshed_at:string}};
const defaults={normal_below:40,busy_max:70,fallback_load:'busy' as Load};
const normalize=(c:Config):Config=>({...defaults,...c});
const valid=(c:Config)=>Number.isInteger(c.normal_below)&&c.normal_below>=1&&Number.isInteger(c.busy_max)&&c.busy_max>=c.normal_below&&c.busy_max<=9999;
const choices=['normal','busy','peak'] as const;
const color=(v:Load)=>v==='normal'?'#15803d':v==='busy'?'#a16207':'#b91c1c';
export default function AcrylicSchedulingSettings(){
 const [status,setStatus]=useState<Status|null>(null),[config,setConfig]=useState<Config|null>(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const fetchStatus=async()=>{const {data,error}=await supabase.rpc('icetak_admin_smart_scheduling');if(error)throw error;return data as Status;};
 useEffect(()=>{let active=true;void fetchStatus().then(x=>{if(active){setStatus(x);setConfig(normalize(x.config))}}).catch(e=>{if(active)setError(e.message||'Tetapan gagal dimuat')});return()=>{active=false}},[]);
 const save=async()=>{if(!config||!valid(config))return;setBusy(true);setError('');setMessage('');try{const {data,error}=await supabase.rpc('icetak_admin_smart_scheduling',{p_config:config});if(error)throw error;setStatus(data as Status);setConfig(normalize(data.config));setMessage('Tetapan disimpan. Digunakan untuk quotation baharu.')}catch(e:any){setError(e.message||'Simpan gagal')}finally{setBusy(false)}};
 const refresh=async()=>{setBusy(true);setError('');try{setStatus(await fetchStatus())}catch(e:any){setError(e.message||'Refresh gagal')}finally{setBusy(false)}};
 return <section className="panel"><div className="panel-header"><div><div className="panel-title">Production Load — Semua Produk</div><div className="panel-subtitle">Bilangan task unik · semua produk prepaid courier</div></div></div><div style={{padding:20,display:'grid',gap:12}}>
 {error&&<p role="alert">{error}</p>}{message&&<p role="status" style={{color:'#15803d'}}>{message}</p>}
 {status&&config?<><b style={{color:color(status.load)}}>Status semasa: {status.load.toUpperCase()}</b>
 <small>{status.reason==='manual'?'Manual override':status.reason==='fallback'?'Fallback: data ClickUp belum lengkap atau stale':'Auto: berdasarkan bilangan task'}</small>
 <div className="kv-list">{([['Due hari ini',status.snapshot?.due_today],['Overdue',status.snapshot?.overdue],['URGENT tambahan',status.snapshot?.urgent_additional],['Workload unik',status.snapshot?.workload],['Menunggu review',status.snapshot?.waiting_review]] as const).map(([label,value])=><div className="kv-row" key={label}><span>{label}</span><b>{value??'—'}</b></div>)}</div>
 {status.snapshot?.by_kind&&<small>Workload: {Object.entries(status.snapshot.by_kind).map(([k,v])=>k+' '+v).join(' · ')}</small>}
 <small>Snapshot: {status.snapshot?.refreshed_at?new Date(status.snapshot.refreshed_at).toLocaleString('ms-MY',{timeZone:'Asia/Kuala_Lumpur'}):'Belum tersedia'}</small>
 <label className="form-field"><span>Mode</span><select disabled={busy} value={config.mode} onChange={e=>setConfig({...config,mode:e.target.value as Config['mode']})}><option value="auto">Auto (snapshot ClickUp)</option><option value="manual">Manual override</option></select></label>
 <fieldset disabled={busy} style={{border:'1px solid #ddd',borderRadius:8,padding:12,display:'grid',gap:10}}><legend>Threshold Auto (bilangan task)</legend>
 <label className="form-field"><span style={{color:color('normal')}}>Normal — kurang daripada</span><input type="number" min={1} max={9999} step={1} value={config.normal_below||''} onChange={e=>setConfig({...config,normal_below:Number(e.target.value)})}/></label>
 <label className="form-field"><span style={{color:color('busy')}}>Busy — sehingga (termasuk)</span><input type="number" min={config.normal_below||1} max={9999} step={1} value={config.busy_max||''} onChange={e=>setConfig({...config,busy_max:Number(e.target.value)})}/></label>
 {valid(config)?<div className="kv-list"><div className="kv-row"><span>Normal</span><b>0–{config.normal_below-1}</b></div><div className="kv-row"><span>Busy</span><b>{config.normal_below}–{config.busy_max}</b></div><div className="kv-row"><span>Peak</span><b>{config.busy_max+1} ke atas</b></div></div>:<small role="alert">Masukkan had integer yang sah. Had Busy mesti sekurang-kurangnya sama dengan had Normal.</small>}
 <label className="form-field"><span>Fallback jika data ClickUp tidak lengkap / stale</span><select value={config.fallback_load} onChange={e=>setConfig({...config,fallback_load:e.target.value as Load})}>{choices.map(v=><option key={v} value={v}>{v[0].toUpperCase()+v.slice(1)}</option>)}</select></label></fieldset>
 <label className="form-field"><span>Manual load {config.mode==='auto'?'(digunakan jika pilih Manual)':''}</span><select disabled={busy} value={config.manual_load} onChange={e=>setConfig({...config,manual_load:e.target.value as Load})}>{choices.map(v=><option key={v} value={v}>{v[0].toUpperCase()+v.slice(1)}</option>)}</select></label>
 <small>Auto refresh setiap 15 minit. Cutoff 12 PM MYT kekal. Manual mengatasi threshold dan fallback. Perubahan berkuat kuasa selepas Simpan; tidak mengubah bayaran yang sudah dikunci.</small>
 <button className="btn btn-primary" disabled={busy||!valid(config)} onClick={()=>void save()}>{busy?'Memproses…':'Simpan'}</button><button className="btn btn-outline" disabled={busy} onClick={()=>void refresh()}>Refresh bacaan</button></>:<p>Memuatkan setting…</p>}</div></section>
}
