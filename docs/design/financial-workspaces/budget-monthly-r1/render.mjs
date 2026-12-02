import {writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
const out=dirname(fileURLToPath(import.meta.url));
export const fixture={locale:'ru-RU',currency:'RUB',asOf:'2027-03-15',month:'2027-03',carryoverBefore:'2027-03-01',categories:[{name:'Продукты',plan:24000,spent:6000,carry:-2000},{name:'Путешествия',plan:8000,spent:0,carry:5000}]};
export function calculate(plan,spent,carry){const remainder=plan==null||spent==null?null:plan-spent;return {remainder,available:remainder==null||carry==null?null:remainder+carry};}
const money=n=>n==null?'Неизвестно':new Intl.NumberFormat('ru-RU').format(n)+' ₽';
const signed=n=>n==null?'Нет данных о переносе':(n>0?'+':n<0?'−':'')+money(Math.abs(n));
const labels=['План','Потрачено','Остаток месяца','Перенос на 1 марта','Доступно с переносом'];
const values=c=>{const x=calculate(c.plan,c.spent,c.carry);return [money(c.plan),money(c.spent),money(x.remainder),signed(c.carry),money(x.available)];};
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;');
function svg(phone){
 const w=phone?390:1440,h=phone?844:900;
 const shapes=[];
 const box=(x,y,w,h,fill='#ffffff',r=12)=>shapes.push('<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'"/>');
 const text=(s,x,y,size=16,fill='#132c29',weight=400)=>shapes.push('<text x="'+x+'" y="'+y+'" font-family="Arial, sans-serif" font-size="'+size+'" font-weight="'+weight+'" fill="'+fill+'">'+esc(s)+'</text>');
 box(0,0,w,h,'#f5f7f4',0);box(0,0,w,64,'#ffffff',0);text('Finance Lab',phone?16:40,40,22,'#164840',700);text('RU · RUB',phone?287:1300,39,14);
 if(!phone){box(24,108,196,48,'#deecdf');text('Бюджет · Месяц',42,138,16,'#164840',700);text('Только просмотр',40,820,14,'#51665f');}
 const x=phone?16:280; text('Бюджет',x,phone?105:135,phone?32:48);
 text('Март 2027',phone?229:1135,phone?102:130,phone?18:24);
 text('Вымышленные данные · на 15 марта 2027',x,phone?134:175,phone?13:16,'#51665f');
 if(phone){text('Перенос: история до 01.03.2027;',16,161,13,'#51665f');text('завершённые месяцы · март исключён',16,179,13,'#51665f');}
 else {text('Перенос: синтетическая история завершённых месяцев до 01.03.2027 · март исключён',x,211,16,'#51665f');}
 fixture.categories.forEach((c,k)=>{
 const v=values(c);
 if(phone){
 const y=198+k*286;box(16,y,358,272);text(c.name,32,y+30,22,'#132c29',700);
 labels.slice(0,4).forEach((l,i)=>{text(l,32,y+60+i*31,13,'#51665f');text(v[i],245,y+60+i*31,16);});
 box(28,y+171,334,88,'#103b36',9);text(labels[4],40,y+193,13,'#d8eade');text(v[4],40,y+228,30,'#ffffff',700);
 text(k===0?'18 000 − 2 000 = 16 000 ₽':'8 000 + 5 000 = 13 000 ₽',40,y+248,12,'#d8eade');
 }else{
 const y=250+k*195;box(280,y,1112,175);text(c.name,304,y+34,25,'#132c29',700);
 const xs=[304,470,636,824,1064];
 box(1048,y+48,324,106,'#103b36',9);
 labels.forEach((l,i)=>{text(l,xs[i],y+73, i===4?15:14,i===4?'#d8eade':'#51665f');text(v[i],xs[i],y+111,i===4?34:23,i===4?'#ffffff':'#132c29',i===4?700:400);});
 text(k===0?'18 000 − 2 000 = 16 000 ₽':'8 000 + 5 000 = 13 000 ₽',1064,y+139,14,'#d8eade');
 }
 });
 if(phone){text('Остаток = план − потрачено.',16,792,13,'#51665f');text('Доступно = остаток + перенос; не баланс счёта.',16,814,12,'#51665f');}
 else{text('Остаток месяца = план − потрачено. Доступно с переносом = остаток месяца + перенос.',280,680,17,'#51665f');text('Доступное относится к категории и не является балансом счёта. Общий итог не рассчитывается.',280,714,16,'#51665f');}
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" role="img"><title>FIN-78 r1 · Бюджет · '+(phone?'phone':'desktop')+'</title>'+shapes.join('')+'</svg>';
}
const css=`*{box-sizing:border-box}body{margin:0;color:#132c29;background:#f5f7f4;font:16px/1.4 Arial,sans-serif}header{height:64px;background:white;padding:16px 40px;display:flex;align-items:center;justify-content:space-between}header strong{font-size:22px;color:#164840}main{margin:48px 48px 0 280px;max-width:1112px}h1{font:48px Georgia,serif;margin:0}.heading{display:flex;justify-content:space-between;align-items:center}.date{font-size:24px}p{color:#51665f}.meta{margin:14px 0 24px}.source{margin:0 0 32px}.category{background:white;border:1px solid #dbe3dd;border-radius:12px;padding:20px 24px;margin-bottom:20px}h2{font-size:25px;margin:0 0 14px}dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) 1.35fr 1.9fr;gap:12px;margin:0;align-items:start}dt{font-size:14px;color:#51665f}dd{margin:12px 0 0;font-size:23px;font-variant-numeric:tabular-nums}.available{background:#103b36;border-radius:9px;padding:12px 16px}.available dt,.available small{color:#d8eade}.available dd{color:white;font-size:34px;font-weight:700;margin-top:6px}.available small{display:block;font-size:14px;margin-top:6px}.notes{margin-top:36px}.state{border-top:1px solid #dbe3dd;padding-top:24px;margin-top:200px}.state dl{grid-template-columns:repeat(5,minmax(0,1fr))}.state dd{font-size:18px}a{color:#164840;display:inline-flex;align-items:center;min-height:44px}:focus-visible{outline:3px solid #164840;outline-offset:4px}footer{padding-bottom:40px} @media(max-width:700px){header{padding:16px;height:64px}main{margin:26px 16px 0;max-width:none}h1{font-size:32px}.date{font-size:18px}.meta,.source{font-size:13px}.meta{margin:10px 0 14px}.source{margin:0 0 16px}.category{padding:14px 16px;margin-bottom:14px}h2{font-size:22px;margin:0 0 12px}dl{display:block}dl>div{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin:0 0 9px}dt{font-size:13px}dd{font-size:16px;margin:0}.available{display:block;margin:12px -4px -2px;padding:9px 12px}.available dd{font-size:30px}.available small{font-size:12px}.notes{font-size:12px;margin-top:14px}.notes p{margin:4px 0}.state{margin-top:100px}.state dl{display:block}.state dl>div{align-items:start;flex-wrap:wrap}.state dd{font-size:16px}footer{font-size:13px}}`;
const card=c=>{const v=values(c);return '<article class="category"><h2>'+esc(c.name)+'</h2><dl>'+labels.map((l,i)=>'<div'+(i===4?' class="available"':'')+'><dt>'+l+'</dt><dd>'+v[i]+'</dd>'+(i===4?'<small>'+ (c.name==='Продукты'?'18 000 − 2 000 = 16 000 ₽':'8 000 + 5 000 = 13 000 ₽')+'</small>':'')+'</div>').join('')+'</dl></article>';};
const html='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FIN-78 r1 · Бюджет</title><style>'+css+'</style><header><strong>Finance Lab</strong><span>RU · RUB</span></header><main><div class="heading"><h1>Бюджет</h1><span class="date">Март 2027</span></div><p class="meta">Вымышленные данные · на 15 марта 2027</p><p class="source">Перенос: синтетическая история завершённых месяцев до 01.03.2027 · март исключён</p>'+fixture.categories.map(card).join('')+'<div class="notes"><p>Остаток месяца = план − потрачено.</p><p>Доступно = остаток + перенос; не баланс счёта.</p></div><section class="state" id="demo"><h2>Отдельная проверка · текущий demo</h2><p>Этот пример не входит в сравнение выше.</p><dl>'+labels.map((l,i)=>'<div><dt>'+l+'</dt><dd>'+['18 000 ₽','16 500 ₽','1 500 ₽','Нет данных о переносе','Неизвестно'][i]+'</dd></div>').join('')+'</dl><p>Без переноса доступное определить нельзя.</p></section><footer><a href="#demo">Проверка неизвестного переноса</a></footer></main></html>';
writeFileSync(join(out,'desktop.svg'),svg(false));writeFileSync(join(out,'phone.svg'),svg(true));writeFileSync(join(out,'budget.html'),html);
const cases=[[24000,6000,0,18000,18000],[24000,6000,2000,18000,20000],[24000,6000,-2000,18000,16000],[24000,6000,null,18000,null],[24000,25000,-2000,-1000,-3000],[24000,0,-2000,24000,22000],[24000,null,-2000,null,null],[18000,16500,null,1500,null]];
for(const [p,s,c,r,a] of cases){const got=calculate(p,s,c);if(got.remainder!==r||got.available!==a)throw Error('Arithmetic failed');}
writeFileSync(join(out,'checks.json'),JSON.stringify({kind:'expert source/arithmetic inspection; not browser or participant test',cases:cases.map(([plan,spent,carry,remainder,available])=>({plan,spent,carry,remainder,available,result:'pass'}))},null,2));
console.log('Generated desktop.svg 1440×900, phone.svg 390×844, budget.html; 8 arithmetic cases pass.');

