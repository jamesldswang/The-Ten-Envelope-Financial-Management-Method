// apps-script.gs 測試：用記憶體裡的假試算表，檢查寫入再讀回、版面位置、手動補記
// 執行：node test/apps-script.test.js
const fs=require('fs'),path=require('path'),assert=require('assert');
const chain=o=>new Proxy(o,{get:(t,k,r)=>k in t?t[k]:(()=>r)});
class Sheet{constructor(n){this.n=n;this.g={}}getName(){return this.n}clear(){this.g={}}
 getLastRow(){return Math.max(0,...Object.keys(this.g).filter(k=>this.g[k]!=='').map(k=>+k.split(',')[0]))}
 getRange(r,c,h=1,w=1){const g=this.g;return chain({getValues:()=>Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>g[[r+i,c+j]]??'')),
  setValues(v){assert(v.length===h&&v.every(x=>x.length===w),`setValues size ${h}x${w}`);v.forEach((x,i)=>x.forEach((y,j)=>g[[r+i,c+j]]=y));return this},setValue(v){g[[r,c]]=v;return this}})}
}
const mk=()=>{const s=[];return{s,getSheetByName:n=>s.find(x=>x.n===n)||null,insertSheet(n){const x=new Proxy(new Sheet(n),{get:(t,k)=>k in t?(typeof t[k]==='function'?t[k].bind(t):t[k]):()=>{}});s.push(x);return x},getSheets:()=>s.slice(),getSpreadsheetTimeZone:()=>'Asia/Taipei'}};
const p2=n=>String(n).padStart(2,'0');
const Utilities={formatDate:(d,_,f)=>`${d.getFullYear()}-${p2(d.getMonth()+1)}`+(f.endsWith('dd')?'-'+p2(d.getDate()):''),parseDate:s=>{const[y,m,d]=s.split('-');return new Date(y,m-1,d)},getUuid:()=>'abcdef-1234567890'};
const any=()=>chain({});const SpreadsheetApp={newDataValidation:any,newConditionalFormatRule:any};
const load=src=>new Function('SpreadsheetApp','Utilities',src+';return{readState_,writeState_,applyOps_,handle_}')(SpreadsheetApp,Utilities);
const N=load(fs.readFileSync(path.join(__dirname,'../apps-script.gs'),'utf8'));
const st0=()=>({settings:{income:100,incomes:[{name:'薪水',amount:100}],envelopes:Array.from({length:10},(_,i)=>({id:'e'+(i+1),name:'信封'+(i+1),amount:10})),setupAt:5},months:{},items:{},tx:[]});
const ym=Utilities.formatDate(new Date(),'','yyyy-MM'),Y=ym.slice(0,4);
const tx=(id,by)=>({op:'put',tx:{id,date:ym+'-03',note:id,env:'e1',amount:7,by}});
// v0.7 的舊版面沒有記帳人（F 欄空白）
const ss=mk(),a=st0();N.applyOps_(a,[tx('old')]);N.writeState_(ss,a);delete ss.getSheetByName(Y).g['3,6'];
let r=N.readState_(ss);assert.equal(r.tx.length,1);assert.equal(r.tx[0].by,'');
N.applyOps_(r,[tx('new','爸爸')]);N.writeState_(ss,r);r=N.readState_(ss);
assert.deepEqual(r.tx.map(t=>[t.id,t.by,t.amount,t.env]),[['old','',7,'e1'],['new','爸爸',7,'e1']]);
const g=ss.getSheetByName(Y).g;assert.equal(g['3,6'],'記帳人');assert.equal(g['3,7'],undefined);assert.equal(g['3,8'],'收入');assert.equal(g['3,21'],'全年');
// 每月總表：標籤在 H 欄，1~12 月在 I~T；本月花費公式指到同一欄的標籤和 D 欄金額
const mc=8+ +ym.slice(5),L=String.fromCharCode(64+mc),labels=Object.keys(g).filter(k=>k.endsWith(',8')&&g[k]==='信封1').map(k=>+k.split(',')[0]).sort((x,y)=>x-y);
assert.equal(labels.length,3); // 預算、花費、剩餘
assert.equal(g[[labels[0],mc]],10);
assert(g[[labels[1],mc]].startsWith('=SUMIFS($D$4:$D,$C$4:$C,$H'+labels[1]+','));
assert.equal(g[[labels[2],mc]],`=${L}${labels[0]}-${L}${labels[1]}`);
assert.equal(g[[labels[0],21]],`=SUM(I${labels[0]}:T${labels[0]})`);
// 每人花費：有名字的各一列、沒填名字的用全部減掉有名字的；儲蓄不算
const rowOf=(g,s)=>{const k=Object.keys(g).find(k=>k.endsWith(',8')&&g[k]===s);return k&&+k.split(',')[0]};
const save=labels[1]+9,mon=+ym.slice(5),cond=`$C$4:$C,"<>"&$H$${save},$A$4:$A,">="&DATE(${Y},${mon},1),$A$4:$A,"<"&DATE(${Y},${mon+1},1)`;
const pr=rowOf(g,'爸爸');assert.equal(g[[save,8]],'信封10');assert.equal(rowOf(g,'每人花費（不含儲蓄）'),pr-1);
assert.equal(g[[pr,mc]],`=SUMIFS($D$4:$D,$F$4:$F,$H${pr},${cond})`);
assert.equal(rowOf(g,'（沒填名字）'),pr+1);assert.equal(g[[pr+1,mc]],`=SUMIFS($D$4:$D,${cond})-SUM(${L}${pr}:${L}${pr})`);
assert.equal(g[[pr,21]],`=SUM(I${pr}:T${pr})`);
assert.equal(rowOf(g,'儲蓄那一列：預算是目標，花費是已存，剩餘是還差多少（0 或負數＝達標）。'),pr+2);
const sheetOf=txs=>{const s=mk(),a=st0();N.applyOps_(a,txs);N.writeState_(s,a);return s.getSheetByName(Y).g};
assert.equal(rowOf(sheetOf([tx('x')]),'每人花費（不含儲蓄）'),undefined);      // 都沒名字：不顯示
const g2=sheetOf([tx('x','Amy'),tx('y','amy'),tx('z','媽媽')]);                // 大小寫算同一人
assert(rowOf(g2,'Amy')&&rowOf(g2,'媽媽'));assert.equal(rowOf(g2,'amy'),undefined);assert.equal(rowOf(g2,'（沒填名字）'),undefined);
// 在試算表手動補記的一列
Object.assign(g,{'6,1':new Date(+Y,0,9),'6,2':'手動','6,3':'信封2','6,4':50,'6,5':'','6,6':'媽媽'});
r=N.readState_(ss);const m=r.tx.find(t=>t.note==='手動');assert(m.by==='媽媽'&&m.env==='e2'&&m.id&&r.dirty);
// 自己新增的信封：花費型排在儲蓄前、存錢型不算花費；隱藏的只有用過的年份才列
{
  const s=mk(),a=st0(),E=a.settings.envelopes;E.push({id:'xinv',name:'投資',amount:30,type:'save'},{id:'xtrip',name:'旅遊',amount:20},{id:'xold',name:'沒用過',amount:0,hidden:true});
  const put=(id,env,by)=>({op:'put',tx:{id,date:ym+'-04',note:id,env,amount:9,by}});
  N.applyOps_(a,[put('a','xinv','爸爸'),put('b','xtrip','爸爸')]);N.writeState_(s,a);
  const g=s.getSheetByName(Y).g,rows=n=>Object.keys(g).filter(k=>k.endsWith(',8')&&g[k]===n).map(k=>+k.split(',')[0]).sort((x,y)=>x-y);
  const [b1]=rows('信封1'),[bt]=rows('旅遊'),[bs]=rows('信封10'),[bi,si]=rows('投資'),tot=rows('可花預算（不含儲蓄）')[0];
  assert.deepEqual([bt,bs,bi],[b1+9,b1+10,b1+11]);assert.equal(g[[tot,mc]],`=SUM(${L}${b1}:${L}${bt})`);
  assert.equal(g[[rows('花費合計（不含儲蓄）')[0],mc]],`=SUM(${L}${rows('信封1')[1]}:${L}${rows('旅遊')[1]})`);
  assert(g[[rows('爸爸')[0],mc]].includes(`$C$4:$C,"<>"&$H$${si-1},$C$4:$C,"<>"&$H$${si},$A$4`));
  assert.equal(rows('投資（還差）').length,1);assert.equal(rows('沒用過').length,0);
  assert.deepEqual(N.readState_(s).tx.map(t=>t.env).sort(),['xinv','xtrip']);
  // 舊版 App 沒送 envs：擋下來，什麼都不改
  const src=fs.readFileSync(path.join(__dirname,'../apps-script.gs'),'utf8').replace('"請改成你自己的密碼";','"pw";');
  const H=new Function('SpreadsheetApp','Utilities','LockService','ContentService',src+';return handle_')({...SpreadsheetApp,getActiveSpreadsheet:()=>s,newDataValidation:any,newConditionalFormatRule:any},Utilities,{getScriptLock:()=>({waitLock(){},releaseLock(){}})},{createTextOutput:t=>({setMimeType:()=>JSON.parse(t)}),MimeType:{}});
  const before=JSON.stringify(g),del=[{op:'del',id:'a'}];
  const no=H({key:'pw',ops:del});assert(!no.ok&&/舊版/.test(no.error));assert.equal(JSON.stringify(s.getSheetByName(Y).g),before);
  const yes=H({key:'pw',ops:del,envs:true});assert(yes.ok&&yes.envs&&yes.state.tx.length===1);
}
console.log('GS OK');
