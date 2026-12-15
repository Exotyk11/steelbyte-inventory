// @ts-nocheck
import { NextResponse } from 'next/server';
import fs from 'fs'; import path from 'path';
import * as XLSX from 'xlsx';
import { db,all,one,run,round2,enrich,recordCash,solveBasePrice,calcFee,calcStatus,autoCategory,groupKey,daysBetween,DB_PATH } from '@/lib/core';
export const runtime='nodejs'; export const dynamic='force-dynamic';
const J=(o,s=200)=>NextResponse.json(o,{status:s});
const stamp=()=>new Date().toISOString().replace(/[-:T]/g,'').slice(0,15).replace(/(\d{8})(\d{6})/,'$1_$2');
function vacuumFile(prefix){ const name=`${prefix}_${stamp()}.db`; const dir=path.dirname(DB_PATH);
 const p=path.join(dir,name); db().prepare('VACUUM INTO ?').run(p); return{name,buf:fs.readFileSync(p)}; }
const fileRes=(buf,name,type)=>new NextResponse(buf,{headers:{'Content-Type':type,'Content-Disposition':`attachment; filename=${name}`}});

async function handle(req,ctx){ const {path:seg}=await ctx.params; const p='/'+seg.join('/'); const m=req.method;
 const body=m==='GET'?{}:await req.clone().json().catch(()=>({}));
 // cash
 if(p==='/cash/balance') return J({free_cash:round2(one('SELECT COALESCE(SUM(amount),0) t FROM cash_ledger').t)});
 if(p==='/cash/adjust'&&m==='POST'){ if(!('new_balance'in body))return J({error:'new_balance is required'},400);
  const nb=Number(body.new_balance); if(isNaN(nb))return J({error:'new_balance must be a number'},400);
  const cur=one('SELECT COALESCE(SUM(amount),0) t FROM cash_ledger').t, delta=round2(nb-cur);
  if(delta!==0)run("INSERT INTO cash_ledger(entry_type,amount,item_id,note,created_at) VALUES(?,?,?,?,?)",'manual_adjustment',delta,null,body.note||'Manual balance adjustment',Date.now());
  return J({free_cash:round2(one('SELECT COALESCE(SUM(amount),0) t FROM cash_ledger').t)}); }
 if(p==='/admin/fix_historical_fees'&&m==='POST'){ let made=0;
  for(const item of all("SELECT * FROM items WHERE sale_date IS NOT NULL")){
   if(one("SELECT 1 x FROM cash_ledger WHERE item_id=? AND entry_type='sale_correction'",item.id))continue;
   const orig=one("SELECT * FROM cash_ledger WHERE item_id=? AND entry_type='sale' ORDER BY id LIMIT 1",item.id); if(!orig)continue;
   const correct=item.list_price?solveBasePrice(item.list_price):0, delta=round2(correct-orig.amount);
   if(delta!==0){run("INSERT INTO cash_ledger(entry_type,amount,item_id,note,created_at) VALUES(?,?,?,?,?)",'sale_correction',delta,item.id,`Fee formula correction: ${item.name||''}`,Date.now());made++;} }
  return J({corrections_made:made,new_free_cash:round2(one('SELECT COALESCE(SUM(amount),0) t FROM cash_ledger').t)}); }
 // expenses
 if(p==='/expenses'&&m==='GET')return J(all('SELECT * FROM expenses ORDER BY purchase_date DESC,id DESC'));
 if(p==='/expenses'&&m==='POST'){ const name=(body.name||'').trim(); if(!name)return J({error:'name is required'},400);
  const cost=Number(body.cost); if(body.cost==null||isNaN(cost))return J({error:'cost must be a number'},400);
  const type=['business','personal'].includes(body.expense_type)?body.expense_type:'business';
  const now=Date.now(); const r=run('INSERT INTO expenses(name,cost,purchase_date,expense_type,note,source,created_at) VALUES(?,?,?,?,?,?,?)',name,cost,body.purchase_date||null,type,body.note||null,(body.source||'').trim()||null,now);
  const id=Number(r.lastInsertRowid);
  run("INSERT INTO cash_ledger(entry_type,amount,item_id,expense_id,note,created_at) VALUES(?,?,?,?,?,?)",'expense',-cost,null,id,`${type[0].toUpperCase()+type.slice(1)} expense: ${name}`,now);
  return J(one('SELECT * FROM expenses WHERE id=?',id),201); }
 let mm=p.match(/^\/expenses\/(\d+)$/);
 if(mm&&m==='PATCH'){ const id=+mm[1],row=one('SELECT * FROM expenses WHERE id=?',id); if(!row)return J({error:'not found'},404);
  const cur={...row}; for(const f of['name','cost','purchase_date','expense_type','note','source'])if(f in body)cur[f]=body[f];
  run('UPDATE expenses SET name=?,cost=?,purchase_date=?,expense_type=?,note=?,source=? WHERE id=?',cur.name,cur.cost,cur.purchase_date,cur.expense_type,cur.note,cur.source,id);
  const o=row.cost||0,n=cur.cost||0; if(o!==n)run("INSERT INTO cash_ledger(entry_type,amount,item_id,expense_id,note,created_at) VALUES(?,?,?,?,?,?)",'expense_adjustment',o-n,null,id,`Expense cost corrected: ${cur.name}`,Date.now());
  return J(one('SELECT * FROM expenses WHERE id=?',id)); }
 if(mm&&m==='DELETE'){ const id=+mm[1],row=one('SELECT * FROM expenses WHERE id=?',id);
  if(row)run("INSERT INTO cash_ledger(entry_type,amount,item_id,expense_id,note,created_at) VALUES(?,?,?,?,?,?)",'expense_reversal',row.cost||0,null,id,`Refunded (deleted expense): ${row.name||''}`,Date.now());
  run('DELETE FROM expenses WHERE id=?',id); return J({ok:true}); }
 // items batch
 if(p==='/items/batch_save'&&m==='POST'){ if(!Array.isArray(body))return J({error:'Expected a list of items'},400);
  try{ db().exec('BEGIN');
   for(const item of body){ const name=(item.name||'').trim(); if(!name)continue; const now=Date.now();
    if(item.id){ const before=one('SELECT * FROM items WHERE id=?',item.id)||null;
     run('UPDATE items SET name=?,category=?,cost=?,list_price=?,bought_date=?,list_date=?,sale_date=?,updated_at=? WHERE id=?',name,item.category??'Other',item.cost??null,item.list_price??null,item.bought_date||null,item.list_date||null,item.sale_date||null,now,item.id);
     recordCash(item.id,before,item);
    } else { const r=run('INSERT INTO items(name,category,cost,list_price,bought_date,list_date,sale_date,updated_at) VALUES(?,?,?,?,?,?,?,?)',name,item.category??'Other',item.cost??null,item.list_price??null,item.bought_date||null,item.list_date||null,item.sale_date||null,now);
     recordCash(Number(r.lastInsertRowid),null,item); } }
   db().exec('COMMIT');
  }catch(e){ try{db().exec('ROLLBACK')}catch{} return J({error:String(e.message||e)},500); }
  return J({status:'success',message:'All changes saved to database!'}); }
 if(p==='/items'&&m==='GET')return J(all('SELECT * FROM items ORDER BY id DESC').map(enrich));
 if(p==='/items'&&m==='POST'){ const name=(body.name||'').trim(); if(!name)return J({error:'name is required'},400);
  const r=run('INSERT INTO items(name,category,cost,list_price,bought_date,list_date,sale_date,updated_at) VALUES(?,?,?,?,?,?,?,?)',name,body.category??'Other',body.cost??null,body.list_price??null,body.bought_date||null,body.list_date||null,body.sale_date||null,Date.now());
  const id=Number(r.lastInsertRowid); recordCash(id,null,body); return J(enrich(one('SELECT * FROM items WHERE id=?',id)),201); }
 mm=p.match(/^\/items\/(\d+)\/notes$/);
 if(mm&&m==='POST'){ const notes=(body.notes||'').trim(); run('UPDATE items SET notes=? WHERE id=?',notes,+mm[1]); return J({success:true,notes}); }
 mm=p.match(/^\/items\/(\d+)\/price_alert$/);
 if(mm&&m==='POST'){ run('INSERT OR REPLACE INTO price_alerts(item_id,target_price,alert_type,created_at) VALUES(?,?,?,?)',+mm[1],body.target_price??null,body.alert_type||'sell',Date.now()); return J({success:true}); }
 mm=p.match(/^\/items\/(\d+)$/);
 if(mm&&m==='PATCH'){ const id=+mm[1],row=one('SELECT * FROM items WHERE id=?',id); if(!row)return J({error:'not found'},404);
  const cur={...row}; for(const f of['name','category','cost','list_price','bought_date','list_date','sale_date'])if(f in body)cur[f]=body[f];
  run('UPDATE items SET name=?,category=?,cost=?,list_price=?,bought_date=?,list_date=?,sale_date=?,updated_at=? WHERE id=?',cur.name,cur.category,cur.cost,cur.list_price,cur.bought_date,cur.list_date,cur.sale_date,Date.now(),id);
  recordCash(id,row,cur); return J(enrich(one('SELECT * FROM items WHERE id=?',id))); }
 if(mm&&m==='DELETE'){ const id=+mm[1],row=one('SELECT * FROM items WHERE id=?',id);
  if(row&&row.bought_date&&!row.sale_date)run("INSERT INTO cash_ledger(entry_type,amount,item_id,note,created_at) VALUES(?,?,?,?,?)",'purchase_reversal',row.cost||0,id,`Refunded (deleted unsold item): ${row.name||''}`,Date.now());
  run('DELETE FROM items WHERE id=?',id); return J({ok:true}); }
 if(p==='/bulk_delete'&&m==='POST'){ const ids=body.item_ids||[]; if(!ids.length)return J({error:'No items selected'},400); let deleted=0;
  for(const id of ids){ const row=one('SELECT * FROM items WHERE id=?',id);
   if(row&&row.bought_date&&!row.sale_date)run("INSERT INTO cash_ledger(entry_type,amount,item_id,note,created_at) VALUES(?,?,?,?,?)",'purchase_reversal',row.cost||0,id,`Refunded (bulk deleted unsold item): ${row.name||''}`,Date.now());
   run('DELETE FROM items WHERE id=?',id); deleted++; } return J({deleted}); }
 if(p==='/undo_delete'&&m==='POST'){ const d=body.item_data||{}; if(!Object.keys(d).length)return J({error:'No item data provided'},400);
  run('INSERT INTO items(name,category,cost,list_price,bought_date,list_date,sale_date,updated_at) VALUES(?,?,?,?,?,?,?,?)',d.name||'',d.category||'',d.cost??null,d.list_price??null,d.bought_date||null,d.list_date||null,d.sale_date||null,Date.now());
  return J({success:true}); }
 if(p==='/duplicate_check'&&m==='POST'){ const name=(body.name||'').trim().toLowerCase(),cost=body.cost??null,date=(body.purchased_date||'').trim();
  if(!name)return J({is_duplicate:false,items:[]});
  let q='SELECT id,name,category,cost,list_price FROM items WHERE LOWER(name)=?',a=[name];
  if(cost!=null){q+=' AND cost=?';a.push(cost);} if(date){q+=' AND bought_date=?';a.push(date);}
  const items=all(q,...a); return J({is_duplicate:items.length>0,items}); }
 if(p==='/backup'&&m==='GET'){ const{name,buf}=vacuumFile('ledger_backup'); return fileRes(buf,name,'application/octet-stream'); }
 if(p==='/export'&&m==='POST'){ const fmt=body.format||'excel'; const items=all('SELECT * FROM items ORDER BY id DESC');
  const headers=['ID','Name','Category','Cost','List Price','Bought Date','Listed Date','Sold Date','Updated At'];
  const rows=items.map(i=>[i.id,i.name,i.category,i.cost??'',i.list_price??'',i.bought_date||'',i.list_date||'',i.sale_date||'',i.updated_at]);
  if(fmt==='excel'){ const ws=XLSX.utils.aoa_to_sheet([headers,...rows]); const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,ws,'Inventory');
   const buf=XLSX.write(wb,{type:'buffer',bookType:'xlsx'}); return fileRes(buf,`steelbyte_export_${stamp()}.xlsx`,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); }
  if(fmt==='text'){ const esc=v=>`"${String(v??'').replace(/"/g,'""')}"`;
   const csv=[headers,...rows].map(r=>r.map(esc).join(',')).join('\r\n');
   return fileRes(csv,`steelbyte_export_${stamp()}.csv`,'text/csv'); }
  if(fmt==='db'){ const{name,buf}=vacuumFile('ledger_export'); return fileRes(buf,name,'application/octet-stream'); }
  return J({error:'Invalid format'},400); }
 if(p==='/import'&&m==='POST'){ const form=await req.formData().catch(()=>null); const file=form?.get('file');
  if(!file)return J({error:'No file uploaded'},400); const fn=(file.name||'').toLowerCase();
  if(!/\.(csv|xlsx|xls)$/.test(fn))return J({error:'Invalid file format. Upload .csv or .xlsx'},400);
  try{ const buf=Buffer.from(await file.arrayBuffer());
   const wb=XLSX.read(buf,{type:'buffer',cellDates:true}); const ws=wb.Sheets[wb.SheetNames[0]];
   const raw=XLSX.utils.sheet_to_json(ws,{defval:null});
   const rows=raw.map(r=>{const o={};for(const k in r)o[String(k).trim().toLowerCase()]=r[k];return o;});
   const cols=rows.length?Object.keys(rows[0]):[];
   const map={name:['name','item','title','part','description'],category:['category','type','part type'],cost:['cost (£)','cost(£)','cost','buy price','purchase price','paid'],list_price:['listing price','listing price (£)','list_price','list price','price','sell price'],bought_date:['bought date','bought_date','purchase date','bought'],list_date:['listed date','list date','list_date','date listed','listed'],sale_date:['sold date','sale date','sale_date','date sold','sold']};
   const col={}; for(const f in map)for(const a of map[f])if(cols.includes(a)){col[f]=a;break;}
   if(!col.name)return J({error:'Could not find a "Name" or "Item" column in your spreadsheet'},400);
   const num=v=>v==null||v===''?null:(isNaN(Number(v))?null:Number(v));
   const dt=v=>{ if(!v)return null; const d=v instanceof Date?v:new Date(v); if(isNaN(d))return null;
    // dayfirst for d/m/y strings
    if(typeof v==='string'){const mm2=v.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/); if(mm2)return`${mm2[3]}-${mm2[2].padStart(2,'0')}-${mm2[1].padStart(2,'0')}`;}
    return d.toISOString().slice(0,10); };
   let count=0; db().exec('BEGIN');
   for(const row of rows){ const name=String(row[col.name]??'').trim(); if(!name||name.toLowerCase()==='nan')continue;
    let category=col.category&&row[col.category]?String(row[col.category]).trim():null; if(!category)category=autoCategory(name);
    const item={name,category,cost:num(row[col.cost]),list_price:num(row[col.list_price]),bought_date:dt(row[col.bought_date]),list_date:dt(row[col.list_date]),sale_date:dt(row[col.sale_date])};
    const r=run('INSERT INTO items(name,category,cost,list_price,bought_date,list_date,sale_date,updated_at) VALUES(?,?,?,?,?,?,?,?)',item.name,item.category,item.cost,item.list_price,item.bought_date,item.list_date,item.sale_date,Date.now());
    recordCash(Number(r.lastInsertRowid),null,item); count++; }
   db().exec('COMMIT'); return J({message:`Successfully imported ${count} items!`});
  }catch(e){ try{db().exec('ROLLBACK')}catch{} return J({error:String(e.message||e)},500); } }
 if(p==='/financials'&&m==='GET')return J(financials());
 if(p==='/insights'&&m==='GET')return J(insights());
 return J({error:'not found'},404);
}
function financials(){ const items=all('SELECT * FROM items').map(enrich);
 let tr=0,tp=0,tcs=0,td=0,sold=0,unsold=0; const catP={},monthly={};
 for(const i of items){ if(i.status==='SOLD'){ const rev=i.sale_rev||0,prof=i.profit||0;
   tr+=rev;tp+=prof;tcs+=i.cost||0;td+=i.days||0;sold++;
   const cat=i.category||'Other'; catP[cat]=(catP[cat]||0)+prof;
   if(i.sale_date){const k=i.sale_date.slice(0,7); monthly[k]=monthly[k]||{revenue:0,profit:0}; monthly[k].revenue+=rev;monthly[k].profit+=prof;}
  } else if(['LISTED','ARRIVING'].includes(i.status))unsold+=i.cost||0; }
 const margin=tr>0?round2(tp/tr*100):0, avgRoi=tcs>0?round2(tp/tcs*100):0, avgDays=sold?Math.round(td/sold*10)/10:0;
 const free=round2(one('SELECT COALESCE(SUM(amount),0) t FROM cash_ledger').t), inv=round2(unsold), assets=round2(free+inv);
 const util=assets>0?round2(inv/assets*100):0;
 let biz=0,per=0; for(const r of all("SELECT expense_type,COALESCE(SUM(cost),0) t FROM expenses GROUP BY expense_type")){
  if(r.expense_type==='business')biz=round2(r.t); if(r.expense_type==='personal')per=round2(r.t); }
 const expList=all('SELECT id,name,expense_type,source,cost,purchase_date,note FROM expenses');
 const expMonthly={}; for(const e of expList){ if(!e.purchase_date)continue; const k=e.purchase_date.slice(0,7); expMonthly[k]=round2((expMonthly[k]||0)+(e.cost||0)); }
 let pp=0,pr=0; const rois=[]; let soldC=0,listed=0,arr=0;
 for(const row of all('SELECT * FROM items')){ const st=calcStatus(row.bought_date,row.list_date,row.sale_date);
  if(st==='SOLD')soldC++; else if(st==='LISTED')listed++; else if(st==='ARRIVING')arr++;
  const lp=row.list_price||0,cost=row.cost||0;
  if(lp>0||st==='SOLD'){ const rev=round2(lp-calcFee(lp)),prof=round2(rev-cost); pp+=prof;pr+=rev;
   if(cost>0)rois.push(Math.round(prof/cost*1000)/10); } }
 const cashFlow={}; for(const r of all('SELECT amount,created_at FROM cash_ledger')){ if(!r.created_at)continue;
  const k=new Date(r.created_at).toISOString().slice(0,7); cashFlow[k]=cashFlow[k]||{in:0,out:0};
  if(r.amount>=0)cashFlow[k].in+=r.amount; else cashFlow[k].out+=Math.abs(r.amount); }
 for(const k in cashFlow){cashFlow[k].in=round2(cashFlow[k].in);cashFlow[k].out=round2(cashFlow[k].out);}
 return{kpis:{total_revenue:round2(tr),total_profit:round2(tp),overall_margin_percent:margin,average_roi_percent:avgRoi,average_days_to_sell:avgDays,items_sold:soldC,capital_tied_up:round2(unsold),free_cash:free,inventory_cost:inv,total_business_assets:assets,cash_utilisation_percent:util,roi_on_deployed_capital_percent:avgRoi,total_business_expenses:biz,total_personal_expenses:per,total_expenses:round2(biz+per),projected_profit:round2(pp),projected_revenue:round2(pr),projected_roi:rois.length?Math.round(rois.reduce((a,b)=>a+b,0)/rois.length*10)/10:0,sold_count:soldC,total_items:items.length,active_stock:listed+arr,avg_profit_per_sale:soldC?round2(tp/soldC):0},
  charts:{category_profit:catP,monthly_trend:monthly,cash_flow:cashFlow,expense_monthly_trend:expMonthly},expenses:expList}; }
function insights(){ const rows=all("SELECT * FROM items WHERE sale_date IS NOT NULL");
 const groups={},labels={};
 for(const item of rows){ const[key,label]=groupKey(item); if(!key)continue; (groups[key]=groups[key]||[]).push(item); if(label)labels[key]=label; }
 const today=Date.now(),out=[];
 for(const key in groups){ const g=groups[key].sort((a,b)=>(b.sale_date||'').localeCompare(a.sale_date||''));
  let ws=0,wt=0,wroi=0,wtroi=0,wdays=0,wtdays=0,count=0;
  for(const i of g){ const age=Math.max((today-Date.parse(i.sale_date))/86400000,0); const w=Math.pow(0.5,age/180);
   if(!(w>0))continue; const rev=i.list_price?solveBasePrice(i.list_price):0,cost=i.cost||0;
   ws+=rev*w;wt+=w;count++;
   if(cost>0){wroi+=(rev-cost)/cost*w;wtroi+=w;}
   const d=daysBetween(i.bought_date,i.sale_date); if(d!=null&&d>=0){wdays+=d*w;wtdays+=w;} }
  if(!wt||!count)continue;
  const sell=round2(ws/wt), roi=wtroi?wroi/wtroi:null;
  let trend=null;
  if(count>=2){ const by=[...g].sort((a,b)=>(a.sale_date||'').localeCompare(b.sale_date||''));
   const mid=Math.floor(by.length/2)||1, older=by.slice(0,mid), recent=by.slice(mid).length?by.slice(mid):by.slice(mid-1);
   const avg=l=>{const v=l.filter(x=>x.list_price).map(x=>solveBasePrice(x.list_price));return v.length?v.reduce((a,b)=>a+b,0)/v.length:null;};
   const oa=avg(older),ra=avg(recent);
   if(oa&&ra)trend=ra>oa*1.03?'up':ra<oa*0.97?'down':'flat'; }
  out.push({name:labels[key]||g[0].name,category:g[0].category||'Other',recommended_buy_price:roi!=null&&roi>-1?round2(sell/(1+roi)):null,recommended_sell_price:sell,expected_days_to_sell:wtdays?Math.round(wdays/wtdays*10)/10:null,avg_roi_percent:roi!=null?Math.round(roi*1000)/10:null,sample_count:count,confidence:count>=5?'high':count>=2?'medium':'low',trend,last_sale_date:g[0].sale_date}); }
 return out.sort((a,b)=>(b.last_sale_date||'').localeCompare(a.last_sale_date||'')); }
export const GET=handle,POST=handle,PATCH=handle,DELETE=handle;
