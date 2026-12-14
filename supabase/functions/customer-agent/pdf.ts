import {PDFDocument,PDFDict,PDFName,PDFStream,PDFPageLeaf,PDFPageTree} from 'npm:pdf-lib@1.17.1';

// Traverse physical pages, not a supplied page Count. Reject actions, attachments,
// password protection and cyclic or oversized trees before reserving a call.
export async function countPages(bytes:Uint8Array){
 const bad=()=>{throw Error('PDF');};
 try{
   // Prevent small compressed object streams expanding unchecked in the parser.
   const prefix=new TextDecoder('latin1').decode(bytes);
   let expanded=0;
   for(const match of prefix.matchAll(/\/(?:ObjStm|XRef)\b/g)){
     const start=prefix.lastIndexOf('<<',match.index);
     const pos=prefix.indexOf('stream',match.index),end=prefix.indexOf('endstream',pos+6);
     if(start<0||pos<0||pos-match.index>4096||end<0)bad();
     const dict=prefix.slice(start,pos);
     if(/\/N\s+(\d+)/.test(dict)&&Number(dict.match(/\/N\s+(\d+)/)?.[1])>4000)bad();
     if(!/\/Filter\b/.test(dict))continue;
     if(!/\/Filter\s*\/FlateDecode\b/.test(dict))bad();
     const offset=pos+6+(prefix.slice(pos+6,pos+8)==='\r\n'?2:1);
     const n=Number(dict.match(/\/Length\s+(\d+)\b/)?.[1]);
     if(!n||offset+n>end||end-offset-n>2)bad();
     const stream=new Blob([bytes.slice(offset,offset+n)]).stream().pipeThrough(new DecompressionStream('deflate'));
     const reader=stream.getReader();
     while(true){
       const {done,value}=await reader.read();
       if(done)break;
       expanded+=value.length;
       if(expanded>4*1024*1024){await reader.cancel();bad();}
     }
   }
   const doc=await PDFDocument.load(bytes,{ignoreEncryption:false,updateMetadata:false,throwOnInvalidObject:true});
   const objects=doc.context.enumerateIndirectObjects();
   if(objects.length>4000||doc.isEncrypted)bad();
   for(const [,obj] of objects){
     const dict=obj instanceof PDFStream?obj.dict:obj;
     if(!(dict instanceof PDFDict))continue;
     if(dict.keys().some(k=>/^(?:JavaScript|JS|AA|OpenAction|Launch|EmbeddedFiles?|EF|RichMedia|XFA|AcroForm|Encrypt)$/i.test(k.decodeText())))bad();
     const subtype=dict.get(PDFName.of('Subtype'));
     if(String(subtype)==='/Image'){
       const w=Number(String(dict.lookup(PDFName.of('Width')))),h=Number(String(dict.lookup(PDFName.of('Height'))));
       if(!(w>0&&h>0&&w*h<=25000000))bad();
     }
   }
   const seen=new Set<unknown>();
   let pages=0;
   function visit(node:unknown,depth:number){
     if(depth>12||seen.has(node)||seen.size>60)bad();
     seen.add(node);
     if(node instanceof PDFPageLeaf){if(++pages>3)bad();return;}
     if(!(node instanceof PDFPageTree))return bad();
     const kids=node.Kids();
     for(let i=0;i<kids.size();i++)visit(kids.lookup(i),depth+1);
   }
   visit(doc.catalog.Pages(),0);
   if(!pages||pages!==doc.catalog.Pages().Count().asNumber())bad();
   return pages;
 }catch{throw Error('PDF');}
}
