// «الجواد في كلاود وشات جي بي تي» · the result shown inside the conversation: the price with its approve button, then the
// pictures, videos and sounds themselves (MCP Apps, io.modelcontextprotocol/ui 2026-01-26; ChatGPT draws the same page). A
// client that draws no pages ignores all of this and reads the tool's text and links as before.
//
// The button calls the connector's own tool with exactly the price on the card (approval() below says what it sends), so the
// price is checked again there, and one priced request starts once however many times it is pressed.

import { LOGO } from "./view-logo";

type Json = Record<string, unknown>;

/** A new address whenever the page changes: clients keep a page by its address. */
export const VIEW_URI = "ui://jawad/result-5.html";
/** This page's address and its older ones: a conversation from before still opens, with today's page. */
export const isViewUri = (uri: unknown): uri is string => typeof uri === "string" && /^ui:\/\/jawad\/result-\d+\.html$/.test(uri);
export const VIEW_MIME = "text/html;profile=mcp-app";
/** Where a tool's answer keeps what the approve button sends (read by the page; clients do not give it to the model). */
export const APPROVE_META = "jawad/approve";

/** On a tool whose answer the page draws. */
export const VIEW_META = { ui: { resourceUri: VIEW_URI, visibility: ["model", "app"] }, "openai/outputTemplate": VIEW_URI, "openai/widgetAccessible": true, "openai/resultCanProduceWidget": true };

/** What the approve button sends: the same tool with the very price in the answer, or null when nothing waits for a yes. */
export function approval(tool: string, args: Json, out: Json): { tool: string; arguments: Json } | null {
  const price = out.price_halalas;
  if (out.needs_confirmation !== true || typeof price !== "number") return null;
  if (typeof out.work_id === "string") return { tool: "anime_confirm", arguments: { work_id: out.work_id, quote_id: out.quote_id, confirm_price_halalas: price } };
  return { tool, arguments: { ...args, quote_id: out.quote_id, confirm_price_halalas: price } };
}

/** The hosts the results are kept on (the page may load pictures and videos from nowhere else). */
function mediaHosts(origin: string) {
  const r2 = process.env.R2_ACCOUNT_ID?.trim();
  const old = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return [origin, ...(r2 ? [`https://${r2}.r2.cloudflarestorage.com`] : []), ...(old ? [new URL(old).origin] : [])];
}

/** resources/read for the page. */
export function viewResource(origin: string, uri: string = VIEW_URI) {
  const hosts = mediaHosts(origin);
  return {
    uri,
    mimeType: VIEW_MIME,
    text: VIEW_HTML.replaceAll(SITE, new URL(origin).origin),
    _meta: {
      ui: { csp: { connectDomains: [], resourceDomains: hosts }, prefersBorder: false },
      "openai/widgetCSP": { connect_domains: [], resource_domains: hosts },
      "openai/widgetPrefersBorder": false,
      "openai/widgetDescription": "The price with its approve button, or the finished pictures, videos and sounds.",
    },
  };
}

/** Put in place of the site's address (the fonts come from it: public/jawad-ai/card, open to other origins in next.config). */
const SITE = "https://site.invalid";

/* «كوبالت», the site's own look (src/app/jawad-ai/jawad.css): the same blues, buttons with depth, Readex Pro, gold for money. */
const CSS = `
@font-face{font-family:Readex;font-weight:400 700;font-display:swap;src:url(${SITE}/jawad-ai/card/readex-ar.woff2) format("woff2");unicode-range:U+0600-06FF,U+0750-077F,U+08A0-08FF,U+200C-200E,U+FB50-FDFF,U+FE70-FEFC}
@font-face{font-family:Readex;font-weight:400 700;font-display:swap;src:url(${SITE}/jawad-ai/card/readex-la.woff2) format("woff2");unicode-range:U+0000-00FF,U+2000-206F,U+20AC,U+2122,U+2212}
:root{color-scheme:light;--card:#fff;--well:#eef3ff;--ink:#0e1b4d;--soft:#46558c;--line:#d3defa;--blue:#1f3fe0;--hi:#4a6bff;--deep:#1a35c2;--rim:#142aa0;--tint:#d6e1ff;--gold:#8a5a00;--goldbg:#fff3cf;--bad:#b42318;--badbg:#ffe9e6;--a:#c4d4ff;--b:#8fabff;--c:#eaf0ff}
[data-theme=dark]{color-scheme:dark;--card:#0d1330;--well:#151e46;--ink:#eef2ff;--soft:#b6c3ee;--line:#2a3670;--blue:#3d5cff;--hi:#6582ff;--deep:#2e4be8;--rim:#1f36b8;--tint:#1d2b6b;--gold:#ffc83d;--goldbg:#3a3014;--bad:#ff9b92;--badbg:#3b1a2b;--a:#2e4be8;--b:#3d5cff;--c:#151e46}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){color-scheme:dark;--card:#0d1330;--well:#151e46;--ink:#eef2ff;--soft:#b6c3ee;--line:#2a3670;--blue:#3d5cff;--hi:#6582ff;--deep:#2e4be8;--rim:#1f36b8;--tint:#1d2b6b;--gold:#ffc83d;--goldbg:#3a3014;--bad:#ff9b92;--badbg:#3b1a2b;--a:#2e4be8;--b:#3d5cff;--c:#151e46}}
*{box-sizing:border-box}html,body{background:transparent}body{margin:0;color:var(--ink);font:400 14px/1.65 Readex,system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;-webkit-font-smoothing:antialiased}
p,h1{margin:0}
#app{background:var(--card);border:1px solid var(--line);border-radius:22px;overflow:hidden}
.head{display:flex;align-items:center;gap:10px;padding:14px 16px}
.head img{width:34px;height:34px;flex:none}.head b{font-size:15px;font-weight:700;flex:1;min-width:0}
.pill{display:inline-flex;align-items:center;gap:7px;border-radius:99px;padding:5px 12px;font-size:12px;font-weight:600;line-height:1.5;background:var(--tint);color:var(--blue);white-space:nowrap}
.pill i{width:7px;height:7px;border-radius:50%;background:currentColor}.pill.ask{background:var(--goldbg);color:var(--gold)}.pill.bad{background:var(--badbg);color:var(--bad)}
.pill.on i{animation:beat 1.4s ease-in-out infinite}@keyframes beat{50%{opacity:.25;transform:scale(.7)}}
.pad{padding:2px 16px 16px;display:grid;gap:12px}
h1{font-size:19px;line-height:1.5;font-weight:700;overflow-wrap:anywhere}
.soft{color:var(--soft);font-size:12.5px}.note{border-radius:13px;padding:10px 13px;background:var(--well);font-size:13px;overflow-wrap:anywhere}.note.bad{background:var(--badbg);color:var(--bad);font-weight:600}
.quote{color:var(--soft);font-size:13.5px;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.chips{display:flex;flex-wrap:wrap;gap:6px}.chips span{background:var(--well);border-radius:9px;padding:3px 10px;font-size:12px;font-weight:600}
.parts{display:grid;gap:8px;max-height:232px;overflow:auto}.parts div{display:flex;align-items:baseline;gap:8px;font-size:13.5px}.parts span{overflow-wrap:anywhere}.parts u{flex:1;min-width:16px;border-bottom:2px dotted var(--line);text-decoration:none}.parts b{font-weight:600;white-space:nowrap}
.pay{position:relative;border-top:2px dashed var(--line);padding:16px;display:grid;gap:12px;background:var(--well)}
.pay:before,.pay:after{content:"";position:absolute;top:-11px;width:20px;height:20px;border-radius:50%;background:var(--card);border:1px solid var(--line);clip-path:inset(0 0 0 50%)}
.pay:before{left:-11px}.pay:after{right:-11px;clip-path:inset(0 50% 0 0)}
.sum{display:flex;align-items:center;gap:10px}.sum>span{flex:1;color:var(--soft);font-size:13px;font-weight:600}.sum s{color:var(--soft);font-size:13px}
.sum b{font-size:36px;line-height:1.1;font-weight:700;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.coin{display:inline-flex;align-items:center;gap:.25em;direction:ltr;white-space:nowrap;vertical-align:bottom}s .coin{text-decoration:line-through}.coin svg{width:1em;height:1em;flex:none}
.center{text-align:center}
.row{display:flex;flex-wrap:wrap;gap:8px}
button{font:inherit;font-weight:600;font-size:13.5px;line-height:1.2;display:inline-flex;align-items:center;justify-content:center;gap:7px;border:0;border-radius:12px;padding:0 15px;min-height:42px;color:var(--ink);background:var(--card);box-shadow:inset 0 -2px 0 rgba(20,40,120,.1),0 0 0 1.5px var(--line);cursor:pointer;transition:transform .3s cubic-bezier(.34,1.56,.64,1),filter .15s}
button svg{width:17px;height:17px;flex:none}
button.go{width:100%;min-height:52px;border-radius:15px;font-size:16px;color:#fff;background:linear-gradient(180deg,var(--hi),var(--blue) 48%,var(--deep));box-shadow:inset 0 1px 0 rgba(255,255,255,.35),inset 0 -3px 0 rgba(10,20,90,.24),0 0 0 1px var(--rim),0 12px 22px -12px var(--blue)}
@media (hover:hover){button:hover{filter:brightness(1.05);transform:translateY(-1px)}}button:active{transform:translateY(1px) scale(.97);transition-duration:.08s}
button:disabled{opacity:.6;cursor:default;transform:none;filter:none}button:focus-visible{outline:3px solid var(--hi);outline-offset:3px}
.bar{height:8px;border-radius:9px;background:var(--tint);overflow:hidden}.bar i{display:block;height:100%;border-radius:9px;background:linear-gradient(90deg,var(--hi),var(--blue));transition:width .6s}
.grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(min(100%,136px),1fr))}.grid.one{grid-template-columns:minmax(0,1fr)}.grid:empty{display:none}
figure{margin:0;border-radius:17px;overflow:hidden;background:var(--well);display:flex;flex-direction:column}
figure img,figure video{display:block;width:100%;max-height:460px;object-fit:contain;animation:show .6s cubic-bezier(.2,.8,.2,1) both}
.grid:not(.one) figure>img,.grid:not(.one) video{aspect-ratio:1;object-fit:cover}.grid:not(.one) .make{aspect-ratio:1;min-height:0;padding:12px;font-size:12.5px;overflow:auto}.grid figure:has(audio){grid-column:1/-1}
@media (min-width:560px){.grid{grid-template-columns:repeat(auto-fill,minmax(200px,1fr))}}
.grid:not(.one) figure:not(:has(audio)) figcaption button{width:40px;padding:0}
@keyframes show{from{opacity:0;transform:scale(1.03)}}
.sound{padding:18px 12px 4px;display:grid;gap:12px}.wave{display:flex;align-items:center;justify-content:center;gap:4px;height:46px;direction:ltr}.wave i{width:4px;border-radius:4px;background:linear-gradient(180deg,var(--hi),var(--blue))}audio{width:100%;height:42px}
figcaption{margin-top:auto;padding:10px 12px;display:flex;align-items:center;gap:10px}figcaption div{flex:1;min-width:0;font-size:13.5px;font-weight:600;line-height:1.5;overflow-wrap:anywhere}figcaption small{display:block;font-size:12px;font-weight:400;color:var(--soft)}
figcaption button{min-height:40px;padding:0 13px;flex:none}
button.play{width:100%;max-height:400px;padding:0;border-radius:0;box-shadow:none;background:radial-gradient(circle at 50% 120%,var(--b),transparent 62%),var(--c)}button.play:hover{transform:none}button.play:focus-visible{outline-offset:-4px}button.play span{display:grid;place-items:center;width:64px;height:64px;border-radius:50%;color:#fff;background:linear-gradient(180deg,var(--hi),var(--blue) 48%,var(--deep));box-shadow:inset 0 1px 0 rgba(255,255,255,.35),inset 0 -3px 0 rgba(10,20,90,.24),0 12px 22px -10px var(--blue)}button.play svg{width:28px;height:28px}button.play path{fill:currentColor}
.make{position:relative;overflow:hidden;min-height:150px;max-height:400px;display:grid;place-items:center;align-content:center;gap:10px;padding:18px;text-align:center;font-size:13.5px;font-weight:600;background:var(--c);isolation:isolate}
.make:before{content:"";position:absolute;inset:-60%;z-index:-1;background:radial-gradient(closest-side at 32% 38%,var(--b),transparent),radial-gradient(closest-side at 68% 62%,var(--a),transparent);animation:turn 9s linear infinite}@keyframes turn{to{transform:rotate(1turn)}}
.make img{width:52px;height:52px;max-height:none;object-fit:contain;aspect-ratio:1;animation:turn 7s linear infinite}
.pad>div>.make{border-radius:17px}
[data-theme=dark] :is(.head,.make) img{background:#eaf0ff;border-radius:50%}@media (prefers-color-scheme:dark){:root:not([data-theme=light]) :is(.head,.make) img{background:#eaf0ff;border-radius:50%}}
.make.bad{background:var(--badbg);color:var(--bad)}.make.bad:before{display:none}
@media (max-width:360px){.sum b{font-size:31px}.head{padding:12px}.pad,.pay{padding-left:12px;padding-right:12px}}
@media (prefers-reduced-motion:reduce){*,*:before{animation:none!important;transition:none!important}}
[data-theme=dark] .pill:not(.ask,.bad){color:#a9baff}@media (prefers-color-scheme:dark){:root:not([data-theme=light]) .pill:not(.ask,.bad){color:#a9baff}}
`;

/**
 * What the page shows, read from any tool's answer: one list of cards (pictures, videos and sounds, each with its state),
 * whether something is still being made, and what to call to follow it. Runs inside the page (and in the tests).
 */
export const READ_ANSWER = `function readAnswer(a){
  a=a||{};var cards=[];
  var add=function(kind,url,o){cards.push({kind:kind,url:url||null,download:o.download||url||null,name:o.name||"",state:o.state||(url?"done":"wait"),error:o.error||"",price:o.price||""})};
  var jobs=a.jobs||(a.job?[a.job]:[]);
  jobs.forEach(function(j){
    var outs=j.outputs||[],end=j.status==="succeeded"?"done":j.status==="failed"||j.status==="cancelled"?"bad":"wait";
    if(!outs.length)add("none",null,{name:j.label||j.generator,state:end==="done"?"wait":end,error:j.error,price:j.price});
    outs.forEach(function(o){add(o.kind,o.url,{download:o.download,name:o.name||j.label||j.generator,price:j.price})});
  });
  (a.waiting||[]).forEach(function(x){add("none",null,{name:x.label,state:"wait",price:x.price})});
  (a.not_started||[]).forEach(function(x){add("none",null,{name:x.label,state:"bad",error:x.error})});
  var w=a.work||(a.videos&&a.elements?a:null);
  var more=0,made=w&&w.step_results;
  if(w){
    // (a long work holds hundreds of these: only what the last step made; before any step, the newest few)
    var vids=w.videos||[],pics=(w.elements||[]).filter(function(e){return e.picture!=="not_drawn"}),all=vids.length+pics.length;
    if(made){vids=vids.filter(function(v){return made.videos.indexOf(v.video_id)>=0});pics=pics.filter(function(e){return made.elements.indexOf(e.element_id)>=0})}
    vids=vids.slice(0,made?20:6);pics=pics.slice(0,made?20:Math.max(0,6-vids.length));more=all-vids.length-pics.length;
    vids.forEach(function(v,i){add("video",v.url,{name:"فيديو "+(i+1),state:v.status==="generating"?"wait":v.status==="failed"?"bad":"done",error:v.error})});
    pics.forEach(function(e){add("image",e.picture_url,{name:e.name,state:e.picture==="drawing"?"wait":e.picture==="failed"?"bad":"done",error:e.error})});
  }
  (a.slides||[]).forEach(function(s){add(s.video?"video":"image",s.video||s.url,{download:s.video_download||s.download,name:"شريحة "+s.n})});
  (a.failed||[]).forEach(function(s){add("none",null,{name:"شريحة "+(s.n||""),state:"bad",error:s.error})});
  (a.items||[]).forEach(function(x){add(x.kind,x.url,{download:x.download,name:x.name,state:x.error?"bad":x.url?"done":"wait",error:x.error})});
  var work=a.work_id||(w&&w.work_id),follow=null;
  var open=jobs.filter(function(j){return ["succeeded","failed","cancelled"].indexOf(j.status)<0});
  if(jobs.length&&open.length)follow={tool:"studio_job_status",arguments:{job_ids:jobs.map(function(j){return j.job_id})}};
  else if(work&&!a.needs_confirmation&&(a.state==="working"||(a.last_step&&a.last_step.state==="working")||(w&&(made?made.still_making:w.still_making))||(a.started&&!w)||(a.already&&a.state!=="failed"&&a.state!=="stale")))follow={tool:"anime_works",arguments:{work_id:work,last_step_only:true}};
  if(a.batch_id)follow=a.state==="working"?{tool:"studio_batch",arguments:{batch_id:a.batch_id}}:null;
  if(a.effects_of&&a.state==="working")follow={tool:"haidara_video_effects",arguments:{upload_id:a.effects_of}};
  var again=a.batch_id?{tool:"studio_batch",arguments:{batch_id:a.batch_id}}:a.effects_of?{tool:"haidara_video_effects",arguments:{upload_id:a.effects_of}}:jobs.length?{tool:"studio_job_status",arguments:{job_ids:jobs.map(function(j){return j.job_id})}}:work?{tool:"anime_works",arguments:{work_id:work,last_step_only:true}}:null;
  var error=a.error||(a.last_step&&a.last_step.error)||"";
  return {cards:cards,follow:follow,again:again,error:error,warning:a.warning||"",topup:a.top_up&&a.error?a.top_up:"",more:more,done:!!(a.last_step&&a.last_step.state==="done"),step:(a.last_step&&a.last_step.step)||"",site:a.open_on_site||(w&&w.open_on_site)||""};
}`;

const SCRIPT = `
${READ_ANSWER}
(function(){
  var app=document.getElementById("app"),gen=0,args={},answer=null,approve=null,busy=false,agreed="",oops="",timer=0,rounds=0,refreshed=0,n=0,waiting={},ready=false;
  var openai=function(){return window.openai};
  function send(m){window.parent.postMessage(Object.assign({jsonrpc:"2.0"},m),"*")}
  function ask(method,params){return new Promise(function(ok,no){var id=++n;waiting[id]={ok:ok,no:no};send({id:id,method:method,params:params})})}
  function call(tool,a){return !ready&&openai()&&openai().callTool?openai().callTool(tool,a):ask("tools/call",{name:tool,arguments:a})}
  function link(url){if(!/^https:\\/\\//.test(url||""))return;if(!ready&&openai()&&openai().openExternal)openai().openExternal({href:url});else ask("ui/open-link",{url:url}).catch(function(){})}
  function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)say(e,String(text));return e}
  // (a price comes as ¤ and its amount, and is drawn as the site draws one: the coin, never a currency word)
  function coin(){
    var ns="http://www.w3.org/2000/svg",s=document.createElementNS(ns,"svg"),put=function(tag,a){var x=document.createElementNS(ns,tag);Object.keys(a).forEach(function(k){x.setAttribute(k,a[k])});s.appendChild(x)};
    s.setAttribute("viewBox","0 0 24 24");s.setAttribute("role","img");s.setAttribute("aria-label","ريال");
    put("rect",{x:1,y:1,width:22,height:22,rx:7,fill:"#1a9fe0",stroke:"#0369a1"});
    ["M9.2 5.2v9.6c0 1.9 1.3 3.1 3.1 3.1h.6","M13.4 5.2v8.2","M6 12.8l10.6-2.4M6.4 16.9l10.2-2.3"].forEach(function(d){put("path",{d:d,fill:"none",stroke:"#fff7ed","stroke-width":1.9,"stroke-linecap":"round","stroke-linejoin":"round"})});
    return s;
  }
  function say(e,t){
    var re=/¤\\s?([\\d.,]*\\d)/g,at=0,m;
    while((m=re.exec(t))){if(m.index>at)e.appendChild(document.createTextNode(t.slice(at,m.index)));var c=document.createElement("span");c.className="coin";c.appendChild(coin());c.appendChild(document.createTextNode(m[1]));e.appendChild(c);at=re.lastIndex}
    if(at<t.length)e.appendChild(document.createTextNode(t.slice(at)));
  }
  function button(text,cls,run){var b=el("button",cls,text);b.type="button";b.onclick=run;return b}
  function take(r){
    if(!r)return;
    var a=r.structuredContent;
    if(!a){var t=(r.content||[]).filter(function(c){return c.type==="text"})[0];try{a=JSON.parse(t.text)}catch(e){a={error:t?t.text:"ما وصلت النتيجة."}}}
    if(r.isError&&answer&&!answer.error){oops=a.error||"صار خطأ.";answer.top_up=a.top_up||answer.top_up;draw();return}
    oops="";answer=a;
    approve=a.needs_confirmation?(r._meta&&r._meta["${APPROVE_META}"])||approveFrom(a):null;
    draw();follow();
  }
  // (a client that did not pass the answer's own note: the same from the request it showed the page)
  function approveFrom(a){
    if(a.work_id)return {tool:"anime_confirm",arguments:{work_id:a.work_id,quote_id:a.quote_id,confirm_price_halalas:a.price_halalas}};
    var tool=a.approve_with;return tool&&Object.keys(args).length?{tool:tool,arguments:Object.assign({},args,{quote_id:a.quote_id,confirm_price_halalas:a.price_halalas})}:null;
  }
  function yes(){
    if(busy||!approve)return;var p=approve,price=answer.price;busy=true;oops="";draw();
    call(p.tool,p.arguments).then(function(r){
      busy=false;var a=r&&r.structuredContent;
      if(r&&!r.isError&&!(a&&a.needs_confirmation)){agreed=price;tell("وافق الشخص على "+price+" من البطاقة وبدأ التنفيذ. لا تبدأه مرة ثانية؛ تابعه بس.",a)}
      take(r);
    },function(e){busy=false;oops=(e&&e.message)||"ما وصل الطلب؛ جرّب مرة ثانية.";draw()});
  }
  function tell(text,a){if(ready)ask("ui/update-model-context",{content:[{type:"text",text:text+(a?" "+JSON.stringify({job:a.job&&a.job.job_id,jobs:a.jobs&&a.jobs.map(function(j){return j.job_id}),batch_id:a.batch_id,work_id:a.work_id}):"")}]}).catch(function(){})}
  function follow(){
    clearTimeout(timer);var f=readAnswer(answer).follow;if(!f||rounds>=120)return;
    timer=setTimeout(function(){rounds++;call(f.tool,f.arguments).then(function(r){if(r&&!r.isError)take(r);else follow()},follow)},rounds<20?8000:15000);
  }
  function refresh(){var v=readAnswer(answer);if(v.again)call(v.again.tool,v.again.arguments).then(function(r){gen++;take(r)},function(){})}
  var ICON={play:"M8 5.5v13l10.5-6.5z",down:"M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 20h14",check:"M5 12.5l4.5 4.5L19 7.5",open:"M9 7h8v8M17 7 7 17",plus:"M12 5v14M5 12h14"};
  function icon(d){var ns="http://www.w3.org/2000/svg",s=document.createElementNS(ns,"svg"),p=document.createElementNS(ns,"path");s.setAttribute("viewBox","0 0 24 24");s.setAttribute("aria-hidden","true");p.setAttribute("d",ICON[d]);p.setAttribute("fill","none");p.setAttribute("stroke","currentColor");p.setAttribute("stroke-width","2.2");p.setAttribute("stroke-linecap","round");p.setAttribute("stroke-linejoin","round");s.appendChild(p);return s}
  function withIcon(b,d){b.insertBefore(icon(d),b.firstChild);return b}
  function logo(){var i=el("img");i.alt="";i.src="${LOGO}";return i}
  // what was asked for, in the request's own settings: the picture's shape, its quality, its length
  function asked(){
    var s=args.settings||{},out={ratio:"",chips:[]};
    Object.keys(s).forEach(function(k){var v=String(s[k]);
      if(/^\\d{1,2}:\\d{1,2}$/.test(v)){out.ratio=v.replace(":"," / ");out.chips.push(v)}
      else if(/^\\d+(p|k)$/i.test(v))out.chips.push(v);
      else if(/duration|seconds/i.test(k)&&/^\\d+(\\.\\d+)?s?$/.test(v))out.chips.push(parseFloat(v)+" ث")});
    return out;
  }
  function making(text,bad,ratio){var m=el("div","make"+(bad?" bad":""));if(ratio)m.style.aspectRatio=ratio;if(!bad)m.appendChild(logo());m.appendChild(el("div","",text));return m}
  function media(c,alone){
    var f=el("figure"),m;
    if(c.url&&(c.kind==="image"||c.kind==="video"||c.kind==="audio")){
      m=el(c.kind==="image"?"img":c.kind);
      if(c.kind==="image"){m.alt=c.name;if(!alone)m.loading="lazy"}else{m.controls=true;m.preload="metadata";m.playsInline=true}
      // (a link lasts an hour: an old conversation opened again asks for a fresh one, at most once a minute)
      m.onerror=function(){if(Date.now()-refreshed>6e4){refreshed=Date.now();refresh()}};
      m.onload=m.onloadedmetadata=size;if(c.kind!=="video")m.src=c.url;
      if(c.kind==="audio"){var box=el("div","sound"),w=el("div","wave");for(var i=0;i<27;i++){var b=el("i");b.style.height=Math.round(18+70*Math.abs(Math.sin(i*1.7)*Math.cos(i*.45)))+"%";w.appendChild(b)}box.appendChild(w);box.appendChild(m);f.appendChild(box)}
      else if(c.kind==="image")f.appendChild(m);
      else{
        // (a video is fetched when it is pressed, never before)
        var play=button("","play",function(){m.src=c.url;f.replaceChild(m,play);m.focus();var p=m.play();if(p)p.catch(function(){});size()});
        play.setAttribute("aria-label","شغّل "+c.name);var disc=el("span");disc.appendChild(icon("play"));play.appendChild(disc);
        play.style.aspectRatio=alone&&asked().ratio?asked().ratio:alone?"16 / 9":"1";f.appendChild(play);
      }
    }else f.appendChild(c.state==="bad"?making(c.error||"ما ضبطت هذي.",true):making("ينصنع الحين…",false,alone?asked().ratio:""));
    var cap=el("figcaption"),name=el("div","",c.name);if(c.price&&c.state!=="bad")name.appendChild(el("small","",c.price));cap.appendChild(name);
    if(c.download&&c.url){var get=withIcon(button(alone||c.kind==="audio"?"تحميل":"","",function(){link(c.download)}),"down");get.setAttribute("aria-label","تحميل "+c.name);cap.appendChild(get)}
    f.appendChild(cap);return f;
  }
  // four fixed places: the top and the two ends are written again, the results are changed one by one (a playing video is
  // not touched when another result arrives)
  var drawn="",place={};
  ["head","top","grid","foot"].forEach(function(k){place[k]=el("div")});
  var mid=el("div","pad");mid.appendChild(place.top);mid.appendChild(place.grid);
  app.appendChild(place.head);app.appendChild(mid);app.appendChild(place.foot);place.head.className="head";place.top.style.cssText="display:grid;gap:12px";
  function state(v){
    if(!answer)return ["لحظة","on"];
    if(answer.needs_confirmation)return busy?["يبدأ الحين","on"]:["بانتظار موافقتك","ask"];
    var bad=v.cards.filter(function(c){return c.state==="bad"}).length;
    if(v.follow)return ["ينصنع الحين","on"];
    if(v.error||(bad&&bad===v.cards.length))return ["ما اكتمل","bad"];
    if(v.cards.some(function(c){return c.state==="wait"}))return ["ينصنع الحين","on"];
    return v.cards.length||v.done?["جاهز",""]:null;
  }
  function price(v,top,foot){
    var old=answer.old_price&&answer.price_changed,q=asked(),names={video:"الفيديو",director_writing_estimate:"كتابة المخرج (تقدير)",pictures_estimate:"الصور (تقدير)"};
    var many=answer.requests||[];
    top.appendChild(el("h1","",answer.step||answer.generator||(many.length?many.length+" توليدات بموافقة وحدة":"جاهز يبدأ")));
    if(args.prompt)top.appendChild(el("p","quote",args.prompt)).dir="auto";
    if(q.chips.length){var ch=el("div","chips");q.chips.forEach(function(t){ch.appendChild(el("span","",t)).dir="auto"});top.appendChild(ch)}
    var parts=many.map(function(x){return [x.label,x.price]});
    Object.keys(answer.price_parts||{}).forEach(function(k){parts.push([names[k]||k,answer.price_parts[k]])});
    if(parts.length){var l=el("div","parts");if(parts.length>7)l.tabIndex=0;parts.forEach(function(x){var r=el("div");r.appendChild(el("span","",x[0]));r.appendChild(el("u"));r.appendChild(el("b","",x[1]));l.appendChild(r)});top.appendChild(l)}
    var pay=el("div","pay"),sum=el("div","sum"),n=el("b","",answer.price||"");
    sum.appendChild(el("span","",old?"تغيّر السعر":"المجموع"));if(old)sum.appendChild(el("s","",answer.old_price));
    sum.appendChild(n);pay.appendChild(sum);
    if(approve){var go=button(busy?"يبدأ الحين…":old?"موافق على السعر الجديد":"موافق، ابدأ","go",yes);go.disabled=busy;if(!busy)withIcon(go,"check");pay.appendChild(go)}
    pay.appendChild(el("p","soft center",approve?"ما ينخصم شي إلا إذا وافقت.":"اكتب موافقتك في المحادثة."));
    foot.appendChild(pay);
  }
  function draw(){
    var v=readAnswer(answer),key=JSON.stringify([v.cards.map(function(c){return [c.name,c.state,c.kind,c.error]}),v.error,v.warning,oops,busy,agreed,gen,!!v.follow,!!approve,answer&&answer.quote_id,answer&&answer.price]);
    if(key===drawn)return;drawn=key;
    var head=place.head,top=place.top,foot=place.foot,grid=place.grid,st=state(v),focus=document.activeElement&&foot.contains(document.activeElement);
    head.textContent=top.textContent=foot.textContent="";
    head.appendChild(logo());head.appendChild(el("b","","الجواد الذكي"));
    if(st){var pill=el("span","pill "+st[1]);pill.setAttribute("role","status");pill.appendChild(el("i"));pill.appendChild(document.createTextNode(st[0]));head.appendChild(pill)}
    if(answer&&answer.needs_confirmation)price(v,top,foot);
    else if(agreed)top.appendChild(el("p","soft","وافقت على "+agreed));
    if(v.error||oops)top.appendChild(el("p","note bad",oops||v.error)).setAttribute("role","alert");
    if(v.step&&v.done&&!v.cards.length)top.appendChild(el("h1","","تمت: "+v.step));
    if(v.warning)top.appendChild(el("p","note",v.warning));
    var ready=v.cards.filter(function(c){return c.state==="done"}).length;
    if(v.cards.length>1&&v.follow){top.appendChild(el("p","soft",ready+" من "+v.cards.length+" جاهزة"));var bar=el("div","bar"),fill=el("i");fill.style.width=Math.round(100*ready/v.cards.length)+"%";bar.appendChild(fill);top.appendChild(bar)}
    if(!answer||(!v.cards.length&&v.follow))top.appendChild(making(answer?"يشتغل عليه الحين…":"لحظة…"));
    top.style.display=top.childNodes.length?"grid":"none";
    grid.className="grid"+(v.cards.length===1?" one":"");
    v.cards.forEach(function(c,i){var k=JSON.stringify([c.name,c.state,c.kind,c.price,c.error,c.url&&gen,v.cards.length===1]),was=grid.childNodes[i];if(was&&was.cardKey===k)return;var f=media(c,v.cards.length===1);f.cardKey=k;if(was)grid.replaceChild(f,was);else grid.appendChild(f)});
    while(grid.childNodes.length>v.cards.length)grid.removeChild(grid.lastChild);
    var last=el("div","row");
    if(answer&&answer.top_up&&(oops||answer.error))last.appendChild(withIcon(button("اشحن رصيدك","",function(){link(answer.top_up)}),"plus"));
    if(v.site)last.appendChild(withIcon(button("افتحه في الجواد","",function(){link(v.site)}),"open"));
    if(v.more>0&&v.site){last.style.alignItems="center";last.appendChild(el("span","soft","وباقي المشروع هناك ("+v.more+")"))}
    if(last.childNodes.length){last.style.padding="0 16px 16px";foot.insertBefore(last,foot.firstChild)}
    mid.style.display=top.childNodes.length||v.cards.length?"grid":"none";
    if(focus&&foot.querySelector("button.go"))foot.querySelector("button.go").focus();
    size();
  }
  function size(){if(ready)send({method:"ui/notifications/size-changed",params:{width:document.documentElement.scrollWidth,height:Math.ceil(app.getBoundingClientRect().height)}})}
  function theme(t){if(t==="dark"||t==="light")document.documentElement.setAttribute("data-theme",t)}
  window.addEventListener("message",function(e){
    if(e.source!==window.parent)return;var m=e.data;if(!m||m.jsonrpc!=="2.0")return;
    if(m.id!=null&&!m.method){var w=waiting[m.id];delete waiting[m.id];if(w){if(m.error)w.no(m.error);else w.ok(m.result)}return}
    if(m.method==="ui/notifications/tool-input")args=(m.params&&m.params.arguments)||{};
    else if(m.method==="ui/notifications/tool-result")take(m.params);
    else if(m.method==="ui/notifications/host-context-changed")theme(m.params&&m.params.theme);
    else if(m.method==="ui/resource-teardown"){clearTimeout(timer);send({id:m.id,result:{}})}
    else if(m.method==="ping")send({id:m.id,result:{}});
  });
  if(window.ResizeObserver)new ResizeObserver(size).observe(app);
  draw();
  ask("ui/initialize",{appInfo:{name:"jawad-result",version:"1"},appCapabilities:{},protocolVersion:"2026-01-26"}).then(function(r){
    ready=true;theme(r&&r.hostContext&&r.hostContext.theme);send({method:"ui/notifications/initialized",params:{}});size();
  },function(){});
  // (an older ChatGPT hands the answer over on window.openai and not by message)
  setTimeout(function(){var o=openai();if(!answer&&o&&o.toolOutput){args=o.toolInput||{};theme(o.theme);take({structuredContent:o.toolOutput,_meta:o.toolResponseMetadata})}},1200);
})();
`;

export const VIEW_HTML = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>الجواد الذكي</title><style>${CSS}</style></head><body><main id="app"></main><script>${SCRIPT}</script></body></html>`;
