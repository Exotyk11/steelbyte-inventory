// @ts-nocheck
import fs from 'fs';import path from 'path';
export const runtime='nodejs';export const dynamic='force-dynamic';
export function GET(){const html=fs.readFileSync(path.join(process.cwd(),'public/index.html'),'utf8');
 return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8'}});}
