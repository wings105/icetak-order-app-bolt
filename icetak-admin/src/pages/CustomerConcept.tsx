import {useRef,useState} from 'react';

const palettes={Gold:['#fffbf2','#a97020','#40311b'],Rose:['#fff3f6','#b23963','#642944'],Ocean:['#e5f8fc','#237e98','#113c55']};
export default function CustomerConcept({question=''}:{question?:string}){
 const [title,setTitle]=useState(question.match(/(?:nama|wording|tulis)\s*[:=]?\s*["“]([^"”\n]{1,34})["”]/i)?.[1]||'');
 const [caption,setCaption]=useState('Happy Birthday');
 const [color,setColor]=useState<keyof typeof palettes>('Gold');
 const [paper,ink,dark]=palettes[color];
 const drawing=useRef<SVGSVGElement>(null);
 const save=()=>{
  if(!drawing.current||!title.trim())return;
  const content=new XMLSerializer().serializeToString(drawing.current);
  const url=URL.createObjectURL(new Blob([content],{type:'image/svg+xml;charset=utf-8'}));
  const link=document.createElement('a');link.download='DecoCake-konsep.svg';link.href=url;link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 return <details><summary>Draf susun atur nama</summary>
  <p>Semak ejaan dengan mesej asal. Konsep ini untuk rujukan dalaman sahaja.</p>
  <div className="ca-split"><fieldset>
    <label>Ucapan<input type="text" maxLength={34} value={caption} onChange={e=>setCaption(e.target.value)}/></label>
    <label>Nama atau wording<input type="text" maxLength={34} value={title} placeholder="Masukkan ejaan tepat" onChange={e=>setTitle(e.target.value)}/></label>
    <label>Tema<select value={color} onChange={e=>setColor(e.target.value as keyof typeof palettes)}>{Object.keys(palettes).map(k=><option key={k}>{k}</option>)}</select></label>
    <button disabled={!title.trim()} onClick={save}>Muat turun konsep SVG</button>
    <a href="/?admin=v2&view=acrylic-production">Buka Workspace Acrylic</a>
   </fieldset>
   <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 335" ref={drawing} width="100%" style={{maxWidth:500}} role="img" aria-label="Konsep lettering">
    <rect width="560" height="335" fill={paper}/>
    <g stroke={ink} fill="none"><ellipse cx="280" cy="150" rx="240" ry="124"/><ellipse cx="280" cy="150" rx="231" ry="117"/>
    <path d="M210 218h52m36 0h52M280 204l4 10 10 4-10 4-4 10-4-10-10-4 10-4Z"/></g>
    <g textAnchor="middle"><text x="280" y="112" fontFamily="Georgia,serif" fontSize={Math.min(29,560/Math.max(1,caption.length))} fontStyle="italic" fill={ink}>{caption}</text>
    <text x="280" y="177" fontFamily="Georgia,serif" fontSize={Math.min(60,530/Math.max(1,title.length))} fontWeight="bold" fill={dark}>{title||'Nama'}</text>
    <text x="280" y="311" fontSize="12" fontFamily="sans-serif" letterSpacing="2" fill={dark}>KONSEP • BELUM UNTUK CETAKAN</text></g>
   </svg>
  </div>
 </details>;
}
