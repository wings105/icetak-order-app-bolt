import { supabase } from './supabase';
type Data=Record<string,any>;
export async function knowledgeApi(body:Data){
 const {data,error}=await supabase.functions.invoke('admin-ai-knowledge',{body});
 if(error){let message=error.message;try{message=(await error.context?.json())?.error||message;}catch{}throw Error(message);}
 if(!data?.ok)throw Error(data?.error||'Permintaan gagal');return data;
}
