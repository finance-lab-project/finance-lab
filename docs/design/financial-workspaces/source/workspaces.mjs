const palette = {ink:'#132c29',muted:'#51665f',green:'#164840',hero:'#103b36',paper:'#f5f7f4',line:'#dbe3dd',mint:'#b5efae',tan:'#e6b888',blue:'#7ea7b6',white:'#ffffff',nav:'#fafcf9',active:'#deecdf',soft:'#d8eade'};
const paint=hex=>[{type:'SOLID',color:{r:parseInt(hex.slice(1,3),16)/255,g:parseInt(hex.slice(3,5),16)/255,b:parseInt(hex.slice(5,7),16)/255}}];
const box=(name,x,y,width,height,fill,radius=0)=>$fig.rectangle({name,x,y,width,height,cornerRadius:radius,fills:paint(fill)});
const shell=(name,x,y,w,h,children=[],fill=null,radius=0,edge=null)=>$fig.frame({name,x,y,width:w,height:h,fills:fill?paint(fill):[],cornerRadius:radius,clipsContent:false,...(edge?{strokes:paint(edge),strokeWeight:1,strokeAlign:'INSIDE'}:{})},children);
function label(str,x,y,width,size=16,color=palette.ink,opts={}) {
  const family=opts.serif?'PT Serif':'Inter';
  return $fig.text({name:opts.name||str,characters:str,x,y,width,height:Math.ceil(size*1.32),textAutoResize:'HEIGHT',
    fontName:{family,style:opts.serif?'Regular':opts.weight||'Regular'},fontSize:size,fills:paint(color),
    textAlignHorizontal:opts.align||'LEFT',lineHeight:{unit:'PERCENT',value:125},...(opts.serif?{letterSpacing:{unit:'PERCENT',value:-3}}:{})});
}
const iconPaths=[
  '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 9h18m-6 5h3"/>',
  '<path d="M4 19h16M6 15v-4m6 4V5m6 10V8"/>',
  '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'
];
function icon(k,x,y,size) {
  return $fig.svg('<svg xmlns="http://www.w3.org/2000/svg" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="#425b53" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">'+iconPaths[k]+'</svg>',{name:['Budget icon','Investments icon','FIRE icon'][k],x,y});
}
const components=[];let itemNo=0;
function comp(name,w,h,children) {
  const node=$fig.component({name,x:2200,y:itemNo,width:w,height:h,fills:[],clipsContent:false},children);
  itemNo+=h+60; components.push(node);return node;
}
const instance=(c,x,y)=>$fig.instance(c,{x,y});
function logo(x,y,n) {
  return $fig.svg('<svg xmlns="http://www.w3.org/2000/svg" width="'+n+'" height="'+n+'" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#163b37"/><path d="M8 23v-6m8 6V9m8 14V13" stroke="white" stroke-width="4" stroke-linecap="round"/></svg>',{name:'Finance Lab mark',x,y});
}
function header(m) {
  const w=m?390:1440,h=m?60:74,lh=m?26:32,p=m?14:44, bw=m?74:178;
  return comp('Header / '+(m?'Phone':'Desktop'),w,h,[
    box('Header surface',0,0,w,h,palette.white),box('Divider',0,h-1,w,1,palette.line),
    logo(p,(h-lh)/2,lh),label('Finance Lab',p+lh+10,(h-(m?22:26))/2,m?107:180,m?17:21,palette.ink,{weight:'Semi Bold'}),
    shell('Language switch',w-p-bw-(m?8:16)-120,(h-48)/2,120,48,[
      label('EN',0,16,24,13,palette.muted,{weight:'Medium',align:'CENTER'}),
      $fig.svg("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"60\" height=\"32\" viewBox=\"0 0 60 32\" aria-hidden=\"true\"><defs><clipPath id=\"locale-track\"><rect width=\"60\" height=\"32\" rx=\"16\"/></clipPath></defs><g clip-path=\"url(#locale-track)\"><rect width=\"60\" height=\"32\" fill=\"#fff\"/><path fill=\"#0039A6\" d=\"M0 10.667h60v10.667H0z\"/><path fill=\"#D52B1E\" d=\"M0 21.333h60V32H0z\"/></g><rect x=\".5\" y=\".5\" width=\"59\" height=\"31\" rx=\"15.5\" fill=\"none\" stroke=\"#172331\" stroke-opacity=\".25\"/><circle cx=\"44\" cy=\"17\" r=\"13\" fill=\"#172331\" opacity=\".26\"/><circle cx=\"44\" cy=\"16\" r=\"12.5\" fill=\"#f8fafb\" stroke=\"#fff\"/></svg>",{name:'Russian flag and thumb',x:30,y:8}),
      label('RU',96,16,24,13,palette.ink,{weight:'Bold',align:'CENTER'})
    ]),
    shell('Owner sign-in',w-p-bw,(h-42)/2,bw,42,[label(m?'Войти':'Вход для владельца',2,12,bw-4,m?13:14,palette.green,{weight:'Semi Bold',align:'CENTER'})],palette.white,7,palette.line)]);
}
function period(m) {
  const w=m?103:122,h=m?31:36;
  return comp('Period / '+(m?'Phone':'Desktop'),w,h,[
    box('Surface',0,0,w,h,palette.white,7),
    shell('Calendar',11,Math.floor((h-13)/2),14,13,[box('Calendar line',1,4,12,1,palette.muted)],null,2,palette.muted),
    label('Март 2027',31,(h-(m?16:18))/2,w-34,m?13:14,palette.muted,{weight:'Semi Bold'})]);
}
const H=[header(false),header(true)],T=[period(false),period(true)];
const areas=['Бюджет','Инвестиции','FIRE'];
function nav(m,active) {
  const w=m?390:240,h=m?82:826;
  const children=[box('Navigation surface',0,0,w,h,palette.nav),m?box('Divider',0,h-1,w,1,palette.line):box('Divider',w-1,0,1,h,palette.line)];
  if(!m)children.push(label('Рабочее место',36,39,180,13,palette.muted,{weight:'Semi Bold'}));
  areas.forEach((n,i)=>{
    const x=m?10+i*124:24,y=m?5:72+i*52,iw=m?121:192;
    children.push(shell('Navigation / '+n,x,y,iw,44,[
      ...(i===active?[box('Selected',0,0,iw,44,palette.active,8)]:[]),
      icon(i,m?(i===1?7:18):12,m?13:12,m?17:19),
      label(n,m?(i===1?28:41):45,13,iw-(m?(i===1?28:41):45)-3,m?13:15,i===active?palette.ink:palette.muted,{weight:i===active?'Semi Bold':'Medium'})]));
  });
  children.push(label(m?'Вымышленные данные · только просмотр':'Вымышленные данные ·\nтолько просмотр',m?15:36,m?57:h-74,m?355:182,13,palette.muted));
  return shell('Primary navigation',0,m?60:74,w,h,children);
}
const views=[
 {key:'Budget',num:'52 700 ₽',kpi:'Расходы за месяц',chart:'Распределение дохода',legend:['Расходы','Инвестиции','Свободно'],weights:[52700,20000,22300],title:'Расходы по категориям',cols:['Категория','План','Факт'],rows:[['Жильё','30 000 ₽','29 000 ₽'],['Продукты','18 000 ₽','16 500 ₽'],['Транспорт','8 000 ₽','7 200 ₽']],ratios:[29/30,16.5/18,7.2/8],side:'Сводка месяца',details:[['Доход','95 000 ₽'],['Взносы в инвестиции','20 000 ₽'],['Свободно','22 300 ₽']]},
 {key:'Investments',num:'1 200 000 ₽',kpi:'Стоимость портфеля',chart:'Структура портфеля',legend:['Брокерский счёт','Вклад'],weights:[780000,420000],title:'Счета',cols:['Счёт','Остаток','Доход'],rows:[['Брокерский счёт','780 000 ₽','2 400 ₽'],['Вклад','420 000 ₽','4 100 ₽']],side:'Зачисленный доход',value:'6 500 ₽'},
 {key:'FIRE',num:'20%',kpi:'Прогресс по капиталу',chart:'Цель по капиталу',title:'FIRE · Цель по капиталу',entries:[['Капитал','1 200 000 ₽'],['Цель','6 000 000 ₽']],side:'Осталось накопить',value:'4 800 000 ₽'}
];
const tones=[palette.mint,palette.tan,palette.blue];
function figure(m,v,w) {
  const children=[label(v.chart,0,0,w,15,palette.soft,{weight:'Medium'})], y=35;
  if(v.weights){
    const total=v.weights.reduce((a,b)=>a+b,0), distributable=w-4*(v.weights.length-1);
    let pos=0, keyPos=0;
    v.weights.forEach((weight,i)=>{
      const width=weight*distributable/total;
      children.push(box(v.legend[i]+' allocation',pos,y,width,18,tones[i],2));pos+=width+4;
      const legendWidth=(v.legend[i]==='Брокерский счёт'?125:v.legend[i]==='Инвестиции'?96:79);
      children.push(box(v.legend[i]+' swatch',keyPos,69,8,8,tones[i],2),label(v.legend[i],keyPos+13,64,legendWidth-13,12.6,'#e9f2ea'));
      keyPos+=legendWidth;
    });
  } else {
    children.push(box('Capital goal',0,y,w,18,'#44655d',4),box('Capital progress',0,y,w*.2,18,palette.mint,3));
    ['0%','25%','50%','75%','100%'].forEach((s,i)=>children.push(label(s,i*(w-40)/4,62,40,12.5,palette.soft,{align:i===0?'LEFT':i===4?'RIGHT':'CENTER'})));
  }
  return shell(v.chart,m?22:594,m?126:83,w,93,children);
}
function hero(m,v,w){
  const h=m?233:255;
  return shell('Monthly overview',0,m?66:110,w,h,[
    label(v.kpi,m?22:50,m?20:72,m?w-44:495,15,palette.soft,{weight:'Medium'}),
    label(v.num,m?22:50,m?46:97,m?w-44:505,m?39:65,'#f6fff4',{serif:true}),
    m?box('Divider',22,106,w-44,1,'#42635d'):box('Divider',554,69,1,116,'#42635d'),
    figure(m,v,m?w-44:w-644)],palette.hero,16);
}
function tablePanel(m,v,w) {
  const p=m?17:30;const cols=m?[.39,.31,.30]:[.46,.27,.27],space=w-2*p;
  const cw=cols.map(n=>space*n);const left=[p,p+cw[0],p+cw[0]+cw[1]];
  const top=m?56:73, step=m?49:58, rowY=top+36;
  const h=rowY+step*v.rows.length+(m?12:17);
  const a=[label(v.title,p,m?16:23,w-2*p,m?22:26,palette.ink,{serif:true})];
  v.cols.forEach((s,i)=>a.push(label(s,left[i],top,cw[i],13,palette.muted,{align:i?'RIGHT':'LEFT',weight:'Medium'})));
  v.rows.forEach((r,j)=>{
    const y=rowY+j*step;a.push(box('Row divider '+j,p,y-8,space,1,palette.line));
    r.forEach((s,i)=>a.push(label(s,left[i],y+(v.ratios?3:5),cw[i],m?14:16,palette.ink,{align:i?'RIGHT':'LEFT',weight:i===1?'Regular':'Semi Bold'})));
    if(v.ratios){const bar=m?87:109;a.push(box('Monthly plan',p,y+(m?28:30),bar,5,'#e5eee6',2),box(r[0]+' spent',p,y+(m?28:30),bar*v.ratios[j],5,'#598576',2));}
  });return {h,children:a};
}
function metricsPanel(m,title,data,w,large=null) {
  const p=m?17:30;const start=m?64:81, step=m?48:54;
  const items=[label(title,p,m?16:23,w-2*p,m?22:26,palette.ink,{serif:true})];
  if(large){items.push(label(large,p,m?56:75,w-p*2,m?30:35,palette.green,{serif:true}));return {h:m?110:153,children:items};}
  data.forEach(([s,amt],i)=>{
    const y=start+i*step,last=s==='Свободно';items.push(box('Row divider',p,y-8,w-2*p,1,palette.line));
    const aw=w-2*p, split=aw*.57;
    items.push(label(s,p,y+4,split, m?14:15,last?'#1a614a':palette.muted,{weight:last?'Semi Bold':'Regular'}),
      label(amt,p+split,y+3,aw-split,m?14:16,last?'#1a614a':palette.ink,{weight:'Semi Bold',align:'RIGHT'}));
  });return {h:start+data.length*step+(m?6:10),children:items};
}
const roots=[];
for(let i=0;i<3;i++){
 const v=views[i];
 for(const m of [false,true]){
  const idx=m?1:0,w=m?390:1440,cw=m?362:1076,wx=m?14:302,wy=m?164:124;
  const pw=m?cw:666,sw=m?cw:388,gap=m?14:22;
  const left=v.rows?tablePanel(m,v,pw):metricsPanel(m,v.title,v.entries,pw);
  const side=metricsPanel(m,v.side,v.details||[],sw,v.value);
  const py=m?315:390, sy=m?py+left.h+gap:py,h=m?Math.max(844,wy+sy+side.h+28):900;
  const content=shell('Workspace content',wx,wy,cw,h-wy,[
   label(areas[i],0,0,m?243:800,m?38:67,palette.ink,{serif:true}),instance(T[idx],cw-(m?103:122),m?8:23),
   hero(m,v,cw),
   shell(v.title,0,py,pw,left.h,left.children,palette.white,14,palette.line),
   shell(v.side,m?0:pw+gap,sy,sw,side.h,side.children,palette.white,14,palette.line)]);
  roots.push(shell(v.key+' / '+(m?'Phone':'Desktop'),m?1512:0,i*1150,w,h,[instance(H[idx],0,0),nav(m,i),content],palette.paper));
 }
}
await $fig.done();
figma.currentPage.name='Financial workspaces';
figma.viewport.scrollAndZoomIntoView([roots[0].node,roots[1].node]);
return roots.map(p=>({id:p.node.id,name:p.node.name,w:p.node.width,h:p.node.height,texts:p.node.findAllWithCriteria({types:['TEXT']}).length}));
