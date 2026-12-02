const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const color = fills => {
  const c = fills?.[0]?.color;
  return c ? '#' + [c.r,c.g,c.b].map(v => Math.round(v*255).toString(16).padStart(2,'0')).join('') : 'none';
};
const roots=[];
function plan(type, props, children=[]) {
  const node={type,...props,children};
  if(type==='frame' && props.name.match(/^(Budget|Investments|FIRE) \/ (Phone|Desktop)$/)) roots.push(node);
  return {node};
}
const builder={
  component:(p,c)=>plan('component',p,c), frame:(p,c)=>plan('frame',p,c),
  text:p=>plan('text',p), rectangle:p=>plan('rectangle',p),svg:(svg,p)=>plan('svg',{...p,svg}),
  instance:(ref,p)=>plan('instance',{...p,name:ref.node.name,ref:ref.node}),done:async()=>{
    for(const n of roots)n.findAllWithCriteria=()=>[];
  }
};
const figma={currentPage:{},viewport:{scrollAndZoomIntoView(){}}};
function surface(n){
  if(!n.width||!n.height||(!n.fills?.length&&!n.strokes?.length))return '';
  const sw=n.strokes?.length?(n.strokeWeight??1):0;
  return '<rect x="'+(sw/2)+'" y="'+(sw/2)+'" width="'+(n.width-sw)+'" height="'+(n.height-sw)+'" rx="'+(n.cornerRadius??0)+'" fill="'+color(n.fills)+'"'+(sw?' stroke="'+color(n.strokes)+'" stroke-width="'+sw+'"':'')+'/>';
}
function render(n,top=false){
  const x=top?0:(n.x??0),y=top?0:(n.y??0);
  let out='<g aria-label="'+esc(n.name)+'" transform="translate('+x+' '+y+')">';
  if(n.type==='text'){
    const family=n.fontName.family==='Inter'?"Inter, Arial, sans-serif":"'PT Serif', Georgia, serif";
    const anchor={LEFT:'start',RIGHT:'end',CENTER:'middle'}[n.textAlignHorizontal];
    const x=anchor==='end'?n.width:anchor==='middle'?n.width/2:0;
    const weight={'Regular':400,'Medium':500,'Semi Bold':600,'Bold':700}[n.fontName.style]??400;
    const lines=n.characters.split('\n');
    out+='<text x="'+x+'" y="'+(n.fontSize*.99)+'" font-family="'+family+'" font-weight="'+weight+'" font-size="'+n.fontSize+'" text-anchor="'+anchor+'" fill="'+color(n.fills)+'"'+(n.letterSpacing?' letter-spacing="'+(n.fontSize*n.letterSpacing.value/100)+'"':'')+'>';
    out+=lines.map((l,i)=>'<tspan x="'+x+'" dy="'+(i?n.fontSize*1.25:0)+'">'+esc(l)+'</tspan>').join('')+'</text>';
  }else if(n.type==='svg'){
    out+=n.svg;
  }else if(n.type==='instance'){
    out+=render(n.ref,true);
  }else{
    out+=surface(n);
    out+=n.children.map(c=>render(c.node)).join('');
  }
  return out+'</g>';
}
(async()=>{
  fs.mkdirSync(root,{recursive:true});
  const code=fs.readFileSync(path.join(__dirname,'workspaces.mjs'),'utf8');
  const run=new Function('$fig','figma','return (async()=>{'+code+'})()');
  await run(builder,figma);
  assert.equal(roots.length,6);
  for(const n of roots){
    const [area,device]=n.name.toLowerCase().split(' / ');
    const text='<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="design-title" viewBox="0 0 '+n.width+' '+n.height+'" width="'+n.width+'" height="'+n.height+'">\n<title id="design-title">Finance Lab · '+esc(n.name)+'</title>\n'+render(n,true)+'\n</svg>\n';
    const folder=path.join(root,area);fs.mkdirSync(folder,{recursive:true});
    fs.writeFileSync(path.join(folder,device+'.svg'),text);
  }
})().catch(e=>{console.error(e);process.exitCode=1});
