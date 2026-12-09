import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import {installOpenAiTelemetry} from '../_shared/openai-telemetry.mjs';
import {createAcrylicDesignReview} from './handler.ts';

const url=Deno.env.get('SUPABASE_URL')||'';
const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'';
const originalFetch=fetch.bind(globalThis);
installOpenAiTelemetry('acrylic-design-review',{record:async data=>{
 await originalFetch(url+'/rest/v1/rpc/icetak_openai_record',{
  method:'POST',headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json'},
  body:JSON.stringify({p_data:{...data,instructions:null}}),signal:AbortSignal.timeout(4000),
 });
}});
Deno.serve(createAcrylicDesignReview({
 url,key,aiKey:Deno.env.get('OPENAI_API_KEY')||'',
 schedule:work=>EdgeRuntime.waitUntil(work),
}));
