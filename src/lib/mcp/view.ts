// «الجواد في كلاود وشات جي بي تي» · the result shown inside the conversation: the price with its approve button, then the
// pictures, videos and sounds themselves (MCP Apps, io.modelcontextprotocol/ui 2026-01-26; ChatGPT draws the same page). A
// client that draws no pages ignores all of this and reads the tool's text and links as before.
//
// The button calls the connector's own tool with exactly the price on the card (approval() below says what it sends), so the
// price is checked again there, and one priced request starts once however many times it is pressed.

type Json = Record<string, unknown>;

/** A new address whenever the page changes: clients keep a page by its address. */
export const VIEW_URI = "ui://jawad/result-3.html";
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
export function viewResource(origin: string) {
  const hosts = mediaHosts(origin);
  return {
    uri: VIEW_URI,
    mimeType: VIEW_MIME,
    text: VIEW_HTML,
    _meta: {
      ui: { csp: { connectDomains: [], resourceDomains: hosts }, prefersBorder: true },
      "openai/widgetCSP": { connect_domains: [], resource_domains: hosts },
      "openai/widgetPrefersBorder": true,
      "openai/widgetDescription": "The price with its approve button, or the finished pictures, videos and sounds.",
    },
  };
}

const CSS = `
:root{color-scheme:light dark;--ink:#1d1830;--soft:#6b6480;--line:rgba(120,100,170,.22);--tile:rgba(139,92,246,.07);--bad:#b42318}
[data-theme=light]{color-scheme:light}[data-theme=dark]{color-scheme:dark;--ink:#f3f0fb;--soft:#b3abc9;--line:rgba(200,185,255,.2);--tile:rgba(190,170,255,.1);--bad:#ff9b8f}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--ink:#f3f0fb;--soft:#b3abc9;--line:rgba(200,185,255,.2);--tile:rgba(190,170,255,.1);--bad:#ff9b8f}}
*{box-sizing:border-box}body{margin:0;background:transparent;color:var(--ink);font:500 14px/1.6 system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif}
#app{padding:14px;display:grid;gap:12px}
h1{margin:0;font-size:15px;font-weight:800;overflow-wrap:anywhere}p{margin:0}.soft{color:var(--soft);font-size:13px}.bad{color:var(--bad)}
.price{display:flex;align-items:baseline;gap:8px;font-size:26px;font-weight:900}.price small{font-size:13px;font-weight:700;color:var(--soft)}
.parts{display:flex;flex-wrap:wrap;gap:6px}.parts span{background:var(--tile);border-radius:999px;padding:3px 10px;font-size:12.5px;font-weight:700}
.row{display:flex;flex-wrap:wrap;gap:8px}
button{font:inherit;font-weight:800;border-radius:12px;padding:10px 18px;min-height:44px;border:1px solid var(--line);background:transparent;color:inherit;cursor:pointer}
button.go{border:0;color:#fff;background:linear-gradient(100deg,#c2410c,#be185d 50%,#6d28d9)}button:disabled{opacity:.55;cursor:default}button:focus-visible{outline:3px solid #8b5cf6;outline-offset:2px}
.grid{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(min(100%,210px),1fr))}.grid.one{grid-template-columns:minmax(0,1fr)}
figure{margin:0;border:1px solid var(--line);border-radius:14px;overflow:hidden;display:grid;align-content:start}
figure img,figure video{display:block;width:100%;max-height:440px;object-fit:contain;background:var(--tile)}figure audio{width:calc(100% - 16px);margin:10px 8px 0}
figcaption{padding:8px 10px;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:13px;font-weight:700}figcaption span{overflow-wrap:anywhere}
figcaption button{padding:4px 10px;min-height:32px;border-radius:9px;font-size:12.5px;flex:none}
.wait{display:grid;place-items:center;min-height:110px;background:var(--tile);font-size:13px;font-weight:700;color:var(--soft);padding:12px;text-align:center}
.wait.on{animation:p 1.6s ease-in-out infinite}@keyframes p{50%{opacity:.5}}@media (prefers-reduced-motion:reduce){.wait.on{animation:none}}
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
  if(w){
    (w.videos||[]).forEach(function(v,i){add("video",v.url,{name:"فيديو "+(i+1),state:v.status==="generating"?"wait":v.status==="failed"?"bad":"done",error:v.error})});
    (w.elements||[]).forEach(function(e){if(e.picture!=="not_drawn")add("image",e.picture_url,{name:e.name,state:e.picture==="drawing"?"wait":e.picture==="failed"?"bad":"done",error:e.error})});
  }
  (a.slides||[]).forEach(function(s){add(s.video?"video":"image",s.video||s.url,{download:s.video_download||s.download,name:"شريحة "+s.n})});
  (a.failed||[]).forEach(function(s){add("none",null,{name:"شريحة "+(s.n||""),state:"bad",error:s.error})});
  (a.items||[]).forEach(function(x){add(x.kind,x.url,{download:x.download,name:x.name,state:x.error?"bad":x.url?"done":"wait",error:x.error})});
  var work=a.work_id||(w&&w.work_id),follow=null;
  var open=jobs.filter(function(j){return ["succeeded","failed","cancelled"].indexOf(j.status)<0});
  if(jobs.length&&open.length)follow={tool:"studio_job_status",arguments:{job_ids:jobs.map(function(j){return j.job_id})}};
  else if(work&&!a.needs_confirmation&&(a.state==="working"||(a.last_step&&a.last_step.state==="working")||(w&&w.still_making)||(a.started&&!w)||(a.already&&a.state!=="failed"&&a.state!=="stale")))follow={tool:"anime_works",arguments:{work_id:work}};
  if(a.batch_id)follow=a.state==="working"?{tool:"studio_batch",arguments:{batch_id:a.batch_id}}:null;
  if(a.effects_of&&a.state==="working")follow={tool:"haidara_video_effects",arguments:{upload_id:a.effects_of}};
  var again=a.batch_id?{tool:"studio_batch",arguments:{batch_id:a.batch_id}}:a.effects_of?{tool:"haidara_video_effects",arguments:{upload_id:a.effects_of}}:jobs.length?{tool:"studio_job_status",arguments:{job_ids:jobs.map(function(j){return j.job_id})}}:work?{tool:"anime_works",arguments:{work_id:work}}:null;
  var error=a.error||(a.last_step&&a.last_step.error)||"";
  return {cards:cards,follow:follow,again:again,error:error,warning:a.warning||"",topup:a.top_up&&a.error?a.top_up:"",site:a.open_on_site||(w&&w.open_on_site)||""};
}`;

const SCRIPT = `
${READ_ANSWER}
(function(){
  var app=document.getElementById("app"),args={},answer=null,approve=null,busy=false,agreed="",oops="",timer=0,rounds=0,refreshed=false,n=0,waiting={},ready=false;
  var openai=function(){return window.openai};
  function send(m){window.parent.postMessage(Object.assign({jsonrpc:"2.0"},m),"*")}
  function ask(method,params){return new Promise(function(ok,no){var id=++n;waiting[id]={ok:ok,no:no};send({id:id,method:method,params:params})})}
  function call(tool,a){return !ready&&openai()&&openai().callTool?openai().callTool(tool,a):ask("tools/call",{name:tool,arguments:a})}
  function link(url){if(!/^https:\\/\\//.test(url||""))return;if(!ready&&openai()&&openai().openExternal)openai().openExternal({href:url});else ask("ui/open-link",{url:url}).catch(function(){})}
  function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=riyals(text);return e}
  // (the site draws ¤ as its coin; here a price is said in words)
  function riyals(t){return String(t).replace(/¤\\s?([\\d.,]+)/g,"$1 ريال")}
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
  function refresh(){var v=readAnswer(answer);if(v.again)call(v.again.tool,v.again.arguments).then(take,function(){})}
  function media(c){
    var f=el("figure"),m;
    if(c.url&&(c.kind==="image"||c.kind==="video"||c.kind==="audio")){
      m=el(c.kind==="image"?"img":c.kind);
      if(c.kind==="image")m.alt=c.name;else{m.controls=true;m.preload="metadata";m.playsInline=true}
      // (a link lasts an hour: an old conversation opened again asks for a fresh one, once)
      m.onerror=function(){if(!refreshed){refreshed=true;refresh()}};
      m.onload=m.onloadedmetadata=size;m.src=c.url;f.appendChild(m);
    }else f.appendChild(el("div","wait"+(c.state==="wait"?" on":""),c.state==="bad"?(c.error||"ما ضبطت هذي."):"ينصنع الحين…"));
    var cap=el("figcaption");cap.appendChild(el("span","",c.name+(c.price?" · "+c.price:"")));
    if(c.download&&c.url)cap.appendChild(button("تحميل","",function(){link(c.download)}));
    f.appendChild(cap);return f;
  }
  var drawn="";
  function draw(){
    var v=readAnswer(answer),key=JSON.stringify([v.cards.map(function(c){return [c.name,c.state,c.kind,refreshed&&c.url]}),v.error,v.warning,oops,busy,agreed,answer&&answer.quote_id,answer&&answer.price]);
    // (a playing video is not restarted by a look that changed nothing)
    if(key===drawn)return;drawn=key;app.textContent="";
    if(!answer){app.appendChild(el("p","soft","لحظة…"));return}
    if(answer.needs_confirmation){
      app.appendChild(el("h1","",answer.price_changed?"تغيّر السعر، توافق؟":answer.step||"توافق على السعر؟"));
      var p=el("div","price",answer.price);if(answer.price_changed&&answer.old_price)p.appendChild(el("small","","كان "+answer.old_price));app.appendChild(p);
      var parts=(answer.requests||[]).map(function(x){return x.label+": "+x.price});
      var names={video:"الفيديو",director_writing_estimate:"كتابة المخرج (تقدير)",pictures_estimate:"الصور (تقدير)"};
      Object.keys(answer.price_parts||{}).forEach(function(k){parts.push((names[k]||k)+": "+answer.price_parts[k])});
      if(parts.length){var b=el("div","parts");parts.forEach(function(t){b.appendChild(el("span","",t))});app.appendChild(b)}
      var row=el("div","row"),go=button(busy?"يبدأ الحين…":"موافق، ابدأ بـ "+answer.price,"go",yes);go.disabled=busy||!approve;row.appendChild(go);app.appendChild(row);
      app.appendChild(el("p","soft",approve?"ما ينخصم شي إلا إذا وافقت.":"اكتب موافقتك في المحادثة."));
    }else if(agreed)app.appendChild(el("h1","","✓ وافقت على "+agreed));
    if(v.error||oops)app.appendChild(el("p","bad",oops||v.error));
    if(v.warning)app.appendChild(el("p","soft",v.warning));
    if(v.cards.length){var g=el("div","grid"+(v.cards.length===1?" one":""));v.cards.forEach(function(c){g.appendChild(media(c))});app.appendChild(g)}
    else if(v.follow)app.appendChild(el("div","wait on","يشتغل عليه الحين…"));
    var last=el("div","row");
    if(answer.top_up&&(oops||answer.error))last.appendChild(button("اشحن رصيدك","",function(){link(answer.top_up)}));
    if(v.site)last.appendChild(button("افتحه في الجواد","",function(){link(v.site)}));
    if(last.childNodes.length)app.appendChild(last);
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

export const VIEW_HTML = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>الجواد الذكي</title><style>${CSS}</style></head><body><main id="app" aria-live="polite"></main><script>${SCRIPT}</script></body></html>`;
