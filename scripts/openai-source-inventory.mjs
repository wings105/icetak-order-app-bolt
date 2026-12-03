// Maintainer utility: extract prompt expressions from live-reviewed source snapshots.
import ts from 'typescript';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
export function extractPrompts(text, filename) {
 const source=ts.createSourceFile(filename,text,ts.ScriptTarget.Latest,true),rows=[];
 const add=(title,node)=>{if(!node)return;const content=node.getText(source);if(content.length<90||content.length>80000)return;const line=source.getLineAndCharacterOfPosition(node.getStart(source)).line+1;if(rows.some(r=>r.content===content))return;rows.push({title,content,source_file:filename+':'+line,fingerprint:createHash('md5').update(filename+'\n'+content).digest('hex')});};
 const walk=node=>{
  if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name)&&/^(sys|system|instructions|prompt)$|prompt|instruction/i.test(node.name.text)&&node.initializer&&(ts.isStringLiteralLike(node.initializer)||ts.isTemplateExpression(node.initializer)||ts.isArrayLiteralExpression(node.initializer)||ts.isCallExpression(node.initializer)))add(node.name.text,node.initializer);
  if(ts.isPropertyAssignment(node)&&['instructions','system_prompt','prompt'].includes(node.name.getText(source).replace(/['"]/g,''))&&(ts.isStringLiteralLike(node.initializer)||ts.isTemplateExpression(node.initializer)))add(node.name.getText(source),node.initializer);
  if(ts.isCallExpression(node)&&node.expression.getText(source)==='textAI')add('Arahan planning / QC',node.arguments[0]);
  ts.forEachChild(node,walk);
 };walk(source);return rows;
}
const root=process.argv[2];
if(root){
 const files=[];const walk=dir=>{for(const name of readdirSync(dir)){const p=join(dir,name);if(statSync(p).isDirectory())walk(p);else if(/\.(ts|mjs|js)$/.test(p))files.push(p)}};walk(root);
 const rows=files.flatMap(file=>extractPrompts(readFileSync(file,'utf8'),file.slice(root.length+1)).map(r=>({...r,module_id:file.slice(root.length+1).split('/')[0].replace(/^inbox-/, 'inbox-')})));
 writeFileSync('/tmp/icetak-openai-prompts.json',JSON.stringify(rows));console.log(`${rows.length} source prompt expressions extracted`);
}
