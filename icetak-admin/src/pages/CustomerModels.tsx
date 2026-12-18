import {useEffect,useState} from 'react';
import {supabase} from '../lib/supabase';

type Config={chat:string;vision:string;version:number};
type Rate={model:string;input_per_million:number;output_per_million:number};
export default function CustomerModels({rates}:{rates:Rate[]}){
 const [cfg,setCfg]=useState<Config>(),[choices,setChoices]=useState<string[]>([]),[saved,setSaved]=useState<Config>();
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const run=async(write=false)=>{
   setBusy(true);setError('');setNotice('');
   try{
     const {data,error}=await supabase.functions.invoke('customer-agent',{body:{action:write?'set_models':'models',payload:write?cfg:{}}});
     if(error||!data?.ok||!data.data?.chat||!data.data?.vision)throw Error(data?.error||'Tak dapat sahkan model. Muat semula dan semak akses pengurus.');
     setCfg(data.data);setSaved(data.data);setChoices(data.models);
     if(write)setNotice('Model disimpan dan dibaca semula. Perubahan digunakan untuk panggilan baharu.');
   }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 };
 useEffect(()=>{void run();},[]);
 return <section className="panel" style={{marginBottom:18}}>
   <div className="panel-header"><div><h2 className="panel-title">Admin Pelanggan</h2>
     <p className="panel-subtitle">Pilih model untuk WhatsApp dan Shopee. Suis Auto, Vision dan had harian kekal seperti sedia ada.</p></div>
     <button disabled={busy} className="btn btn-outline" onClick={()=>void run()}>Muat semula</button></div>
   {cfg&&<form className="oa-form" onSubmit={e=>{e.preventDefault();if(!busy)void run(true);}}>
     {(['chat','vision'] as const).map(key=>{
       const rate=rates.find(r=>r.model===cfg[key]);
       return <label key={key}>{key==='chat'?'Chat · bantu faham mesej':'Vision · gambar dan PDF'}
       <select disabled={busy} value={cfg[key]} onChange={e=>{setCfg({...cfg,[key]:e.target.value});setNotice('');}}>
         {Array.from(new Set([...choices,cfg[key]])).map(m=><option key={m} value={m}>{m}</option>)}
       </select>
       <small>{rate?'USD '+rate.input_per_million+' input / '+rate.output_per_million+' output bagi 1 juta token teks':'Semak kadar token di bawah'}</small>
       </label>;
     })}
     <button className="btn btn-primary" type="submit" disabled={busy||cfg.chat===saved?.chat&&cfg.vision===saved.vision}>Simpan model</button>
   </form>}
   <div className="oa-info">Anggaran kos ikut penggunaan dalam Log API. Pilih semula model lama untuk pulih jika akses masih tersedia.</div>
   {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 </section>;
}
