// Extract only explicit fields. Never copy free-form chat into a summary.
const months=[
 'jan(?:uari|uary)?','feb(?:ruari|ruary)?','ma(?:c|rch|r)','apr(?:il)?','mei|may',
 'jun(?:e)?','jul(?:ai|y)?','ogos|aug(?:ust)?','sep(?:t(?:ember)?)?','o[ck]t(?:ober)?',
 'nov(?:ember)?','dis(?:ember)?|dec(?:ember)?'
];
const datePattern=new RegExp('\\b(?:(20\\d\\d)-(\\d{2})-(\\d{2})|(\\d{1,2})(?:hb)?(?:[/-](\\d{1,2})|\\s+('+months.join('|')+'))(?:[ /-](20\\d\\d))?)\\b','gi');

function eventDate(s:string,at:string){
 const hits=Array.from(s.matchAll(datePattern));
 if(!hits.length)return;
 if(hits.length>1)return false;
 const [raw,y,m,d,day,month,word,year]=hits[0];
 if(!y&&!year&&/[/-]\d/.test(s.slice(s.indexOf(raw)+raw.length,s.indexOf(raw)+raw.length+2)))return false;
 const mm=Number(m||month)||months.findIndex(p=>new RegExp('^(?:'+p+')$','i').test(word))+1;
 const stamp=Date.parse(at);
 const today=Number.isFinite(stamp)?new Date(stamp+8*3600000).toISOString().slice(0,10):'';
 const iso=[y||year||today.slice(0,4),String(mm).padStart(2,'0'),(d||day).padStart(2,'0')].join('-');
 // A yearless date in the past is ambiguous, especially around New Year.
 if(!Number.isFinite(Date.parse(iso))||new Date(iso).toISOString().slice(0,10)!==iso||
    (!y&&!year&&(!today||iso<today)))return false;
 return iso;
}

const cakePattern=/\b(?:kek|cake)\s*(?:size|saiz|sz|diameter)?\s*(\d+(?:[.,]\d+)?)\s*-?\s*(?:inci\b|inch(?:es)?\b|["”])|(?:^|[^\w.,])(\d+(?:[.,]\d+)?)\s*-?\s*(?:inci|inch(?:es)?|["”])\s*(?:kek|cake)\b/gi;
const namePattern=/\b(?:nama|name|tulis(?:an)?|wording|teks|text)\b\s*[:=]?\s*(?:["“]([^"”\r\n]+)["”]|(?:ialah\s+)?(.+?)(?=[,.;\n]|$|\s+(?:(?:nak|nk|warna|saiz|size|sz|kek|cake|pos|pickup|guna|tarikh|qty|kuantiti|font|a[4567])\b|\d+\s*(?:pc|unit|biji|helai))))/gi;
const unsafe=/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]|[<>#@/:=]|(?:[\w-]+\.)+[a-z]{2,}|\d(?:[ -]?\d){5,}|\b(?:wasap|whats\s*app|watsap|wa|telegram|tiktok|shopee|bayar\w*|payment|rm\s*\d|transfer|password|otp|qr|lulus|approved?|confirm|ignore|prompt|https?|link|checkout|admin|staff?|urgent|tukar|ubah|order|alamat|batal|bank|resit)\b/i;
export function fields(input:string,at:string){
 const names=[...input.matchAll(namePattern)];
 const name=(names[0]?.[1]||names[0]?.[2]||'').trim();
 if(names.length>1||name.length>80||unsafe.test(name)||name.includes('"')||
    names[0]?.[2]&&/\b(?:gold|black|white|silver|pink|red|blue|pcs?|pickup|pos|spx|kurier|jnt|j&t|guna|tarikh|keping|inch|inci)\b/i.test(name))
    return {error:'Semak ejaan dan asingkan wording daripada variasi'};
 const rest=input.replace(namePattern,' ').trim();
 const cakes=Array.from(rest.matchAll(cakePattern));
 const cake=cakes.length?Number((cakes[0][1]||cakes[0][2]).replace(',','.')):undefined;
 if(cakes.length>1||cake!==undefined&&(cake<2||cake>18))return {error:'Semak ukuran kek'};
 const text=rest.replace(cakePattern,' ').trim();
 const date=eventDate(text,at);
 if(date===false)return {error:'Sahkan satu tarikh lengkap DD/MM/YYYY'};
 return {text,name,cake,date};
}
