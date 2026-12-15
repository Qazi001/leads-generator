const {chromium}=require('playwright');const fs=require('fs');
const D=__dirname+'/';
const c=JSON.parse(fs.readFileSync(process.argv[2]));
(async()=>{
 const b=await chromium.launch();const out={};
 const all=Object.entries(c).flatMap(([k,v])=>v.map(x=>[k,x]));
 let i=0;
 async function worker(){
  while(i<all.length){const [k,x]=all[i++];
   const ctx=await b.newContext({viewport:{width:1280,height:900},userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',ignoreHTTPSErrors:true});
   const p=await ctx.newPage();const r={};
   try{await p.goto(x.final,{waitUntil:'domcontentloaded',timeout:30000});await p.waitForTimeout(3500);
    const t=await p.evaluate(()=>document.body?document.body.innerText:'');
    const ys=[];const re=/(©|\(c\)|copyright)/ig;let m;
    while((m=re.exec(t))){const seg=t.slice(m.index,m.index+80);(seg.match(/\b(19[89]\d|20[0-2]\d)\b/g)||[]).forEach(y=>ys.push(+y));}
    r.rendered_copyright=ys.length?Math.max(...ys):null;
    r.allyears=[...new Set((t.match(/\b20(1\d|2[0-6])\b/g)||[]))].sort();
    const links=await p.evaluate(()=>[...document.querySelectorAll('a[href]')].map(a=>a.href));
    r.mailto=[...new Set(links.filter(h=>h.startsWith('mailto:')).map(h=>h.slice(7).split('?')[0].toLowerCase()))];
    r.tel=[...new Set(links.filter(h=>h.startsWith('tel:')).map(h=>h.slice(4)))];
    r.wa=[...new Set(links.filter(h=>/wa\.me|whatsapp\.com/.test(h)))];
    r.wa_text=[];{const re2=/whats\s?app/ig;let q;while((q=re2.exec(t))){const s=t.slice(Math.max(0,q.index-40),q.index+70);(s.match(/\+?\d[\d\s().-]{8,18}\d/g)||[]).forEach(n=>r.wa_text.push(n.trim()))}}
    r.text_emails=[...new Set((t.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,10}/g)||[]).map(e=>e.toLowerCase()))];
    r.text_phones=[...new Set((t.match(/(\+?\d[\d\s().-]{9,16}\d)/g)||[]).map(s=>s.trim()).filter(s=>s.replace(/\D/g,'').length>=10&&s.replace(/\D/g,'').length<=13))].slice(0,4);


   }catch(e){r.err=String(e).slice(0,100)}
   out[x.final]=r;await ctx.close();process.stdout.write('.');
  }}
 await Promise.all([1,2,3,4,5,6].map(worker));
 fs.writeFileSync(process.argv[3],JSON.stringify(out,null,1));await b.close();console.log('done');
})();
