#!/usr/bin/env node
/* Adapted from https://github.com/Baek-Seunghyun/ai-coding-usage-card
MIT License

Copyright (c) 2026 BAEKSEUNGHYEON (DGO0)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// Run with Node 22+ and GitHub CLI. Default is a local preview.
// node usage.mjs [--publish] [--install] 
// node usage.mjs --import chatgpt|claude|gemini|grok FILE.json ... [--publish]
// Import a full account export each time. Keep exports outside Git.
// Public data: totals by source and dates of activity. No daily counts.
/*
Setup on each computer with Node 22+, Git, and GitHub CLI
  gh auth login
  gh repo clone XU1hEEE/XU1hEEE marina-profile
  cd marina-profile
  node usage.mjs
  node usage.mjs --publish --install

Preview is ~/.marina-ai/preview.svg. Keep the clone in place.
Daily local coding refresh runs at 19:00 on macOS and 19:15 on Windows.
Remove with Task Scheduler (MarinaAIUsage), or on Mac run
  launchctl bootout gui/$(id -u)/io.github.xu1heee.aiusage
  rm ~/Library/LaunchAgents/io.github.xu1heee.aiusage.plist

Web and mobile (manual, from one computer per provider)
Extract the full account export outside this repository. Example commands
  node usage.mjs --import chatgpt "/path/to/conversations.json"
  node usage.mjs --import claude "/path/to/conversations.json"
  node usage.mjs --import grok "/path/to/prod-grok-backend.json"
  node usage.mjs --import gemini "/path/to/MyActivity.json"
Append --publish after checking each preview. Include all numbered parts
of a split export as separate paths together. Avoid overlapping files.
For Gemini use Takeout My Activity > Gemini Apps in JSON format.
Export schemas vary. Missing replies, attachments, hidden reasoning and
context reuse are excluded. Regenerated branches can count separately.
Chat estimates use about 4 characters/token or 1 for CJK. CLI totals may
include cache reads. Do not sync coding logs between machines.
Keep ~/.marina-ai for daily maxima. Dates and source totals are public
in Git history after publishing, even if later removed from the README.
*/
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,existsSync,renameSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const win=process.platform==='win32', root=join(homedir(),'.marina-ai');
mkdirSync(root,{recursive:true,mode:0o700});
const args=process.argv.slice(2), publish=args.includes('--publish');
const sources=['mac','windows','chatgpt','claude','gemini','grok'];
const input=args.filter(x=>!['--publish','--install'].includes(x));
const importing=input[0]==='--import';
const source=importing?input[1]:win?'windows':'mac';
if(importing?(!sources.slice(2).includes(source)||input.length<3):input.length)
 throw Error('Use --import chatgpt|claude|gemini|grok followed by the extracted JSON file(s).');
const opts={encoding:'utf8',maxBuffer:128*1024*1024,windowsHide:true};
const days={};
const iso=d=>d.toISOString().slice(0,10);
function add(time,text){
 if(typeof text!=='string'||!text.trim()||!time)return;
 const raw=time?.$date?.$numberLong??time?.$date??time;
 const d=new Date(/^\d+(\.\d+)?$/.test(raw)?Number(raw)*(Number(raw)<1e11?1000:1):raw);
 if(!Number.isFinite(+d))return;
 // Rough visible-text estimate weighted for CJK characters.
 const wide=(text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)||[]).length;
 const k=iso(d);
 days[k]=(days[k]||0)+Math.ceil((text.length-wide)/4+wide);
}
if(importing){
 for(const path of new Set(input.slice(2))){
  let data;
  try{data=JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''))}
  catch{throw Error('Expected an extracted JSON file. Check its format and size.')}
  const list=Array.isArray(data)?data:data.conversations??data.data?.conversations??[data];
  for(const c of list){
   if(source==='chatgpt')for(const node of Object.values(c.mapping||{})){
    const m=node.message;
    if(['user','assistant'].includes(m?.author?.role)&&!m.metadata?.is_visually_hidden_from_conversation&&(!m.recipient||m.recipient==='all'))
     add(m.create_time,m.content?.parts?.filter(x=>typeof x==='string').join(' '));
   }
   if(source==='claude')for(const m of c.chat_messages||[])
    add(m.created_at,m.text||m.content?.filter(x=>x.type==='text').map(x=>x.text).join(' '));
   if(source==='grok')for(const item of c.responses||[]){
    const m=item.response??item;
    add(m.create_time??m.createTime??c.conversation?.create_time,m.message);
   }
   if(source==='gemini'&&/gemini|bard/i.test([c.header,...(c.products||[])].join(' '))){
    add(c.time,c.title?.replace(/^Prompted /,''));
    for(const h of c.safeHtmlItem||[])add(c.time,h.html?.replace(/<[^>]*>/g,' '));
   }
  }
 }
}else{
 const report=JSON.parse(execFileSync(win?'cmd.exe':'npx',win?['/d','/c','npx -y ccusage@latest daily --json --no-cost']:['-y','ccusage@latest','daily','--json','--no-cost'],opts));
 for(const d of report.daily||[]){
  const key=d.period??d.date;
  if(/^\d{4}-\d{2}-\d{2}$/.test(key)&&Number.isSafeInteger(d.totalTokens)&&d.totalTokens>0)
   days[key]=(days[key]||0)+d.totalTokens;
 }
}
if(!Object.keys(days).length)throw Error('No supported usage found. Nothing published.');
const ledger=join(root,source+'.json');
const prior=existsSync(ledger)?JSON.parse(readFileSync(ledger,'utf8')):{};
for(const [k,v] of Object.entries(prior))days[k]=Math.max(days[k]||0,v);
const gh=(path,body)=>JSON.parse(execFileSync('gh',['api','repos/XU1hEEE/XU1hEEE/'+path,...(body?['--method',body.method||'POST','--input','-']:[])],{...opts,input:body?JSON.stringify(body.data):undefined}));
const head=gh('git/ref/heads/main').object.sha;
const tree=gh('git/commits/'+head).tree.sha;
const entries=gh('git/trees/'+tree+'?recursive=1').tree;
function read(path){
 const entry=entries.find(x=>x.path===path);
 return entry?Buffer.from(gh('git/blobs/'+entry.sha).content,'base64').toString():'';
}
const statePath='cards/activity.json',cardPath='cards/ai-usage.svg';
const state=JSON.parse(read(statePath)||'{}');
const total=Object.values(days).reduce((a,b)=>a+b,0);
if(total<(state[source]?.total||0))throw Error('Existing total is larger. Restore the local ledger or use a complete export.');
state[source]={total,active:Object.keys(days).sort()};
const active=new Set(),counts={};
for(const key of sources){
 counts[key]=state[key]?.total||0;
 if(!Number.isSafeInteger(counts[key])||counts[key]<0)throw Error('Invalid total');
 for(const day of state[key]?.active||[])active.add(day);
}
const coding=counts.mac+counts.windows;
const chat=sources.slice(2).reduce((n,k)=>n+counts[k],0);
const USER='@XU1hEEE', A='#65db92',today=iso(new Date());
const GRASS_RAMP=['#202830','#39d353'];
const fmtTok = (n) =>
  n >= 1e12 ? (n / 1e12).toFixed(1) + 'T'
  : n >= 1e9 ? (n / 1e9).toFixed(1) + 'B'
  : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M'
  : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K'
  : String(n);
const STYLE = `<style>
.t{font:600 18px 'Segoe UI',Ubuntu,sans-serif;fill:${A}}
.user{font:600 14px 'Segoe UI',Ubuntu,sans-serif;fill:#9e9e9e}
.hdr{font:600 11px 'Segoe UI',Ubuntu,sans-serif;fill:#9ca6b3;letter-spacing:1.5px}
.big{font:800 44px 'Segoe UI',Ubuntu,sans-serif;fill:${A}}
.sub{font:400 13px 'Segoe UI',Ubuntu,sans-serif;fill:#9e9e9e}
.lbl{font:400 13px 'Segoe UI',Ubuntu,sans-serif;fill:#a3a3a3}
.val{font:700 14px 'Segoe UI',Ubuntu,sans-serif;fill:${A}}
.foot{font:400 11px 'Segoe UI',Ubuntu,sans-serif;fill:#9ca6b3}
.fade{opacity:1}
</style>`;

const frame = (W, H, body) => `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="AI usage">
${STYLE}
<rect width="${W - 1}" height="${H - 1}" x="0.5" y="0.5" rx="4.5" fill="#000000" stroke="#262626" stroke-width="1"/>
${body}
</svg>
`;

const header = (W, titleY = 38) => `<text x="30" y="${titleY}" class="t fade">&#9889; AI Activity</text>
<text x="${W - 30}" y="${titleY}" text-anchor="end" class="user fade">${USER}</text>
<text x="${W - 30}" y="${titleY + 15}" text-anchor="end" class="foot fade">Coding logs + chat exports &#183; ${today}</text>`;

const row = (x, y, label, value, wEnd) =>
  `<text x="${x}" y="${y}" class="lbl">${label}</text><text x="${wEnd}" y="${y}" text-anchor="end" class="val">${value}</text>`;

let cells='';
const now=new Date();
for(let i=0;i<26*7;i++){
 const back=25*7+now.getUTCDay()-i;
 if(back<0)continue;
 const date=iso(new Date(+now-back*86400000));
 cells+='<rect x="'+(446+Math.floor(i/7)*14)+'" y="'+(77+i%7*14)+'" width="11" height="11" rx="2" fill="'+GRASS_RAMP[Number(active.has(date))]+'"/>';
}
const svg=frame(846,203,header(846,31)+
 '<text class="hdr" x="30" y="66">CODING TOKENS</text>'+
 '<text class="big" x="30" y="116">'+fmtTok(coding)+'</text>'+
 row(30,145,'Mac',fmtTok(counts.mac),191)+row(30,169,'Windows',fmtTok(counts.windows),191)+
 '<text class="hdr" x="226" y="66">CHAT TOKENS · EST.</text>'+
 ['ChatGPT','Claude','Gemini','Grok'].map((label,i)=>row(226,91+i*25,label,counts[sources[i+2]]?fmtTok(counts[sources[i+2]]):'—',400)).join('')+
 '<text class="hdr" x="446" y="66">ACTIVE DAYS · LAST 26 WEEKS</text>'+cells);
const preview=join(root,'preview.svg');
writeFileSync(preview,svg);
console.log({preview,source,total,coding,estimatedChat:chat});
if(!publish){console.log('Preview only. Add --publish to share totals per source and active dates.');process.exit(0)}
const readme=read('README.md');
if(!readme)throw Error('Missing README');
const changes=[[cardPath,svg],[statePath,JSON.stringify(state,null,2)+'\n']];
if(!readme.includes(cardPath))changes.push(['README.md',readme.trimEnd()+'\n\n[![AI activity — coding tokens and approximate chat tokens](./cards/ai-usage.svg)](./usage.mjs)\n']);
const updates=changes.filter(([path,value])=>read(path)!==value).map(([path,content])=>({path,content,mode:'100644',type:'blob'}));
if(updates.length){
 const next=gh('git/trees',{data:{base_tree:tree,tree:updates}}).sha;
 const commit=gh('git/commits',{data:{message:'Refresh AI activity card',tree:next,parents:[head]}}).sha;
 gh('git/refs/heads/main',{method:'PATCH',data:{sha:commit,force:false}});
}
writeFileSync(ledger+'.tmp',JSON.stringify(days),{mode:0o600});
renameSync(ledger+'.tmp',ledger);
console.log('Profile up to date.');
if(args.includes('--install')&&!importing){
 const script=fileURLToPath(import.meta.url);
 if(win){
  const action='"'+process.execPath+'" "'+script+'" --publish';
  execFileSync('schtasks.exe',['/Create','/SC','DAILY','/ST','19:15','/TN','MarinaAIUsage','/TR',action,'/F'],opts);
 }else if(process.platform==='darwin'){
  const label='io.github.xu1heee.aiusage',dir=join(homedir(),'Library','LaunchAgents');
  mkdirSync(dir,{recursive:true});
  const file=join(dir,label+'.plist'),domain='gui/'+process.getuid();
  const esc=x=>x.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  writeFileSync(file,'<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>Label</key><string>'+label+'</string><key>ProgramArguments</key><array><string>'+esc(process.execPath)+'</string><string>'+esc(script)+'</string><string>--publish</string></array><key>EnvironmentVariables</key><dict><key>PATH</key><string>'+esc(process.env.PATH)+'</string></dict><key>StartCalendarInterval</key><dict><key>Hour</key><integer>19</integer><key>Minute</key><integer>0</integer></dict><key>StandardErrorPath</key><string>'+esc(join(root,'error.log'))+'</string></dict></plist>');
  try{execFileSync('launchctl',['bootout',domain+'/'+label],{stdio:'ignore'})}catch{}
  execFileSync('launchctl',['bootstrap',domain,file],opts);
 }else throw Error('Automatic scheduling requires Mac or Windows');
 console.log('Daily coding updates installed. Keep this script in place.');
}
