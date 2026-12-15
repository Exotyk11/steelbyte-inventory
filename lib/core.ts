// @ts-nocheck
import { DatabaseSync } from 'node:sqlite';
import fs from 'fs'; import path from 'path';
export const DB_PATH = process.env.DB_PATH || path.join(process.cwd(), 'ledger.db');
let _db;
export function db(){ if(!_db){ _db=new DatabaseSync(DB_PATH); _db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=30000;"); init(_db);} return _db; }
function init(c){ c.exec(`CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,category TEXT DEFAULT 'Other',cost REAL,list_price REAL,bought_date TEXT,list_date TEXT,sale_date TEXT,notes TEXT,updated_at INTEGER);
CREATE TABLE IF NOT EXISTS cash_ledger(id INTEGER PRIMARY KEY AUTOINCREMENT,entry_type TEXT NOT NULL,amount REAL NOT NULL,item_id INTEGER,note TEXT,created_at INTEGER,expense_id INTEGER);
CREATE TABLE IF NOT EXISTS expenses(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,cost REAL NOT NULL,purchase_date TEXT,expense_type TEXT NOT NULL DEFAULT 'business',note TEXT,created_at INTEGER,source TEXT);
CREATE TABLE IF NOT EXISTS price_alerts(id INTEGER PRIMARY KEY AUTOINCREMENT,item_id INTEGER NOT NULL,target_price REAL NOT NULL,alert_type TEXT NOT NULL DEFAULT 'sell',created_at INTEGER,FOREIGN KEY(item_id) REFERENCES items(id));
CREATE INDEX IF NOT EXISTS idx_items_sale_date ON items(sale_date);CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);CREATE INDEX IF NOT EXISTS idx_cash_item ON cash_ledger(item_id);CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(purchase_date);`);
 for(const q of ["ALTER TABLE cash_ledger ADD COLUMN expense_id INTEGER","ALTER TABLE expenses ADD COLUMN source TEXT","ALTER TABLE items ADD COLUMN category TEXT DEFAULT 'Other'","ALTER TABLE items ADD COLUMN notes TEXT"]) try{c.exec(q)}catch{} }
export const all=(q,...a)=>db().prepare(q).all(...a);
export const one=(q,...a)=>db().prepare(q).get(...a);
export const run=(q,...a)=>db().prepare(q).run(...a);
export const round2=n=>Math.round((n+Number.EPSILON)*100)/100;
let rules; function feeRules(){ if(!rules) rules=JSON.parse(fs.readFileSync(path.join(process.cwd(),'public/static/fee_rules.json'),'utf8')); return rules; }
function segments(){ const r=feeRules(); let prev=0,cum=r.base_fee; const segs=[];
 for(const t of r.tiers){ const th=t.threshold==='Infinity'?Infinity:Number(t.threshold);
  const feeAt=th===Infinity?null:cum+t.rate*(th-prev);
  segs.push({base_start:prev,rate:t.rate,final_end:th===Infinity?Infinity:th+feeAt,cum_fee_at_start:cum});
  if(th!==Infinity)cum=feeAt; prev=th; } return segs; }
export function solveBasePrice(fp){ if(fp==null||fp<=0)return 0; const F=Number(fp);
 for(const s of segments()) if(F<=s.final_end) return round2((F-(s.cum_fee_at_start-s.rate*s.base_start))/(1+s.rate)); return round2(F); }
export function calcFee(price){ if(price==null||price<0)return 0; const r=feeRules(),p=Number(price); let fee=r.base_fee,prev=0;
 for(const t of r.tiers){ const th=t.threshold==='Infinity'?Infinity:Number(t.threshold); const upper=Math.min(p,th);
  if(upper>prev)fee+=t.rate*(upper-prev); prev=th; if(p<=th)break; } return round2(fee); }
export const calcStatus=(b,l,s)=>b&&l&&s?'SOLD':b&&l?'LISTED':b?'ARRIVING':'PLANNED';
export function recordCash(itemId,before,after){ const now=Date.now(); before=before||{};
 const wp=!!before.bought_date,ws=!!before.sale_date,ip=!!after.bought_date,is=!!after.sale_date;
 const name=after.name||before.name||'item';
 const ins=(type,amt,note)=>run("INSERT INTO cash_ledger(entry_type,amount,item_id,note,created_at) VALUES(?,?,?,?,?)",type,amt,itemId,note,now);
 if(!wp&&ip) ins('purchase',-(after.cost||0),`Purchased: ${name}`);
 else if(wp&&!ip&&!ws) ins('purchase_reversal',before.cost||0,`Unmarked as bought: ${name}`);
 else if(wp&&ip&&!ws&&!is){ const o=before.cost||0,n=after.cost||0; if(o!==n)ins('cost_adjustment',o-n,`Cost corrected: ${name}`); }
 if(!ws&&is){ const lp=after.list_price||0,rev=lp?solveBasePrice(lp):0,profit=round2(rev-(after.cost||0));
  ins('sale',rev,`Sold: ${name} (profit ${profit>=0?'+':''}${profit.toFixed(2)})`); } }
export function daysBetween(a,b){ if(!a||!b)return null; const d=(Date.parse(b)-Date.parse(a))/86400000; return isNaN(d)?null:Math.round(d); }
export function enrich(row){ const d={...row},cost=d.cost||0,lp=d.list_price||0;
 const base=lp?solveBasePrice(lp):0; d.fee=lp?round2(lp-base):0; d.sale_rev=lp?base:null;
 d.profit=null;d.roi=null;
 if(d.sale_rev!=null&&d.cost!=null){ d.profit=round2(d.sale_rev-cost); if(cost>0)d.roi=round2(d.profit/cost*100); }
 d.status=calcStatus(d.bought_date,d.list_date,d.sale_date);
 const today=new Date().toISOString().slice(0,10);
 d.days=d.status==='SOLD'?daysBetween(d.bought_date,d.sale_date):d.status==='LISTED'?daysBetween(d.list_date,today):d.status==='ARRIVING'?daysBetween(d.bought_date,today):null;
 return d; }
export function autoCategory(name){ if(!name)return'Other'; const n=name.toLowerCase();
 if(/\b(rtx|gtx|radeon|geforce|arc)\b/.test(n)||/\brx\s?\d{3,4}\b/.test(n))return'GPU';
 const mobo=['b350','b450','b550','b650','x370','x470','x570','x670','a320','a520','a620','h610','b660','b760','z490','z590','z690','z790','z390','motherboard','mobo'];
 if(mobo.some(k=>n.includes(k)))return'Motherboard';
 if((n.includes('gb')&&n.includes('mhz'))||/\b(ddr3|ddr4|ddr5|ram|memory)\b/.test(n))return'RAM';
 if(/\b(ssd|hdd|nvme|m\.2|sata|hard drive)\b/.test(n))return'Storage';
 if(/\b(ryzen|intel|amd|threadripper|xeon|cpu)\b/.test(n)||/\bi[3579][ -]?\d{4,5}/.test(n))return'CPU';
 if(/\b(psu|power supply)\b/.test(n))return'PSU';
 if(/\b(cooler|aio|heatsink)\b/.test(n))return'Cooler';
 return'Other'; }
const norm=n=>(n||'').trim().toLowerCase().split(/\s+/).join(' ');
function ramKey(name){ const n=(name||'').toLowerCase(); let gb=null; const m=n.match(/(\d+)\s*x\s*(\d+)\s*gb/);
 if(m)gb=+m[1]*+m[2]; else {const s=n.match(/(\d+)\s*gb/); if(s)gb=+s[1];}
 const mhz=n.match(/(\d+)\s*mhz/); return gb&&mhz?`ram ${gb}gb ${mhz[1]}mhz`:null; }
function gpuKey(name){ const m=(name||'').toLowerCase().match(/\b(rtx|gtx|rx|arc)[\s-]?([a-z]?\d{3,5})(?:[\s-]?(ti[\s-]?super|ti|super|xt|xtx))?\b/);
 if(!m)return null; let k=`gpu ${m[1]} ${m[2]}`; if(m[3])k+=' '+m[3].replace(/[\s-]+/g,' ').trim(); return k; }
function moboKey(name){ const n=(name||'').toLowerCase(); for(const c of ['b350','b450','b550','b650','x370','x470','x570','x670','a320','a520','a620','h610','b660','b760','z490','z590','z690','z790','z390']) if(n.includes(c))return`mobo ${c}`; return null; }
function storageKey(name){ const n=(name||'').toLowerCase(); let t;
 if(n.includes('nvme')||n.includes('pcie')||/\bm\.?2\b/.test(n))t='nvme';
 else if(/\bhdd\b/.test(n)||/\d\s*rpm/.test(n))t='hdd';
 else if(n.includes('sata')||n.includes('ssd'))t='sata'; else return null;
 const m=n.match(/(\d+(?:\.\d+)?)\s*(tb|gb)/); if(!m)return null;
 const cap=m[2]==='tb'?Math.round(+m[1]*1000):Math.round(+m[1]); return`storage ${t} ${cap}gb`; }
export function groupKey(item){ const cat=(item.category||'').trim().toLowerCase();
 if(cat==='ram'){const s=ramKey(item.name); if(s){const m=s.match(/ram (\d+)gb (\d+)mhz/);return[s,`${m[1]}GB ${m[2]}MHz RAM`];}}
 if(cat==='gpu'){const s=gpuKey(item.name); if(s){const m=s.match(/gpu (rtx|gtx|rx|arc) ([a-z]?\d{3,5})(?: (.+))?/);
  const disp={ti:'Ti',super:'Super','ti super':'Ti Super',xt:'XT',xtx:'XTX'};
  let label=`${m[1].toUpperCase()} ${/^[a-z]/.test(m[2])?m[2].toUpperCase():m[2]}`; if(m[3])label+=' '+(disp[m[3]]||m[3]); return[s,label];}}
 if(cat==='motherboard'){const s=moboKey(item.name); if(s)return[s,`${s.split(' ')[1].toUpperCase()} Motherboard`];}
 if(cat==='storage'){const s=storageKey(item.name); if(s){const m=s.match(/storage (nvme|sata|hdd) (\d+)gb/);const cap=+m[2];
  const cd=cap%1000===0&&cap>=1000?`${cap/1000}TB`:`${cap}GB`;
  return[s,`${cd} ${{nvme:'NVMe SSD',sata:'SATA SSD',hdd:'HDD'}[m[1]]}`];}}
 return[norm(item.name),null]; }
