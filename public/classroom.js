// Classroom display and playback only. Python computes every neural state and update.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const config = JSON.parse($('config').textContent);
  const icon = id => '<svg><use href="#'+id+'"/></svg>';
  const memory = new Map();
  const lastKey = 'flymath-python-last';
  let model, exam, sample, cursor=8, speed=1, playing=false, busy=false;
  let timer, revision=0, animation=0, remaining=0, lastSave=0, seed=config.seed;

  function key() {
    return ['flymath-python',seed,model.wiring,model.key].join('-');
  }
  function persist() {
    lastSave=Date.now();
    const data=JSON.stringify(model);
    memory.set(key(),data);
    try {
      localStorage.setItem(key(),data);
      localStorage.setItem(lastKey,JSON.stringify([seed,model.key,model.wiring]));
      $('saved').textContent='Saved locally';
    } catch {
      $('saved').textContent='Memory only';
    }
  }
  function buttons() {
    $('toggle').innerHTML=playing?icon('pause')+'Pause':
      icon('play')+(model.trials?'Resume':'Start training');
    $('status').textContent=busy?'Syncing':playing?
      (remaining?remaining+' left':'Training'):model.trials?'Paused':'Ready';
    $('status').classList.toggle('go',playing);
    for (const id of ['lesson','wiring','single','pass','toggle','load','test','inspect','probe','all','export','resetBtn','notes'])
      $(id).disabled=busy;
    $('pass').disabled=$('single').disabled=busy||playing;
    $('load').hidden=model.wiring==='shuffle';
    $('single').title=playing?'Pause before stepping':'Train one example';
  }
  function stop() {
    clearTimeout(timer);
    playing=false;
    remaining=0;
    return ++revision;
  }
  function failure(err) {
    stop();
    busy=false;
    buttons();
    $('error').hidden=false;
    $('error').textContent=err.message+' ';
    const retry=document.createElement('button');
    retry.textContent='Retry';
    retry.onclick=()=>sync(true);
    $('error').append(retry);
  }
  async function api(action,extra={}) {
    const body={action,lesson:model.key,wiring:model.wiring,seed,
                base:model.base,skip:model.skip,...extra};
    const response=await fetch('/api/index',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(body),signal:AbortSignal.timeout(45000)
    });
    if(!response.ok){
      const info=await response.json().catch(()=>({}));
      throw Error(info.error||'Python service unavailable. Your saved progress is unchanged.');
    }
    return action==='download'?response.blob():response.json();
  }
  function record(result) {
    exam=result.exam;
    model.base=result.base;
    model.skip=0;
    model.changed=result.changed;
    model.trials=result.base.trial;
    if(model.history.at(-1)?.trial!==exam.trial)
      model.history.push({trial:exam.trial,percent:exam.percent});
    model.history=model.history.slice(-120);
  }
  function metrics() {
    $('changes').textContent=model.changed+' / 96 weights changed';
    $('count').textContent=model.trials.toLocaleString('en-US');
    $('score').textContent=exam.percent+'%';
    $('mae').textContent=exam.mae.toFixed(2);
    $('summary').textContent=exam.hits+' / '+exam.total+' correct at trial '+exam.trial;
    drawAccuracy();
  }
  function show(event,preview=false) {
    const id=++animation;
    const {row}=event;
    sample=event.sample;
    sample.frameBytes=Uint8Array.from(atob(sample.cells),s=>s.charCodeAt(0));
    const start=performance.now(), duration=playing?900/speed:900;
    let revealed=false;
    lab.show({...row,guess:null,answer:null,correct:null});
    $('recent').innerHTML=table(model.recent.slice(0,5));
    function frame() {
      if(id!==animation)return;
      cursor=preview?8:Math.min(12,1+Math.floor(12*(performance.now()-start)/duration));
      lab.signal?.(sample.drive[cursor-1],sample.balance[cursor-1]);
      if(cursor>=9&&!revealed){lab.show(row,true);revealed=true}
      $('phase').textContent=preview?'Next problem':cursor<9?'Processing':row.correct?'Correct':'Correction';
      $('frameNo').textContent='Step '+cursor+' / 12';
      drawTrace();drawCells();
      if(!preview&&cursor<12)requestAnimationFrame(frame);
    }
    frame();
  }
  async function sync(preview=false,load=false) {
    const token=stop();
    busy=true;buttons();$('error').hidden=true;
    try {
      const result=await api(load?'load':'sync');
      if(token!==revision)return false;
      if(load){model.history=result.history;model.recent=result.recent}
      record(result);
      if(preview||!sample)show(result.preview,true);
      busy=false;
      metrics();buttons();persist();
      return true;
    } catch(e) {
      if(token===revision)failure(e);
      return false;
    }
  }
  function openLesson(reset=false) {
    stop();
    const lesson=$('lesson').value,wiring=$('wiring').value;
    model={key:lesson,wiring,base:null,skip:0,trials:0,changed:0,history:[],recent:[]};
    if(!reset) {
      try {
        const saved=JSON.parse(memory.get(key())||localStorage.getItem(key())||'null');
        if(saved?.key===lesson&&saved.wiring===wiring)model=saved;
      } catch {}
    }
    $('circuitLabel').textContent=wiring==='fly'?'FlyWire v783':'Shuffled control';
    sample=exam=null;
    ++animation;
    return sync(true);
  }

  // Each response contains a checkpoint at the end of its batch. During
  // playback, only the preceding checkpoint and the visible prefix are saved.
  function start(count=0) {
    const token=stop();
    remaining=count;
    playing=true;
    $('error').hidden=true;
    buttons();
    let packet, upcoming, index=0;
    function prepare(base,skip,left) {
      const size=Math.min(left||20,20-((base?.trial||0)+skip)%20);
      return api('advance',{base,skip,count:size}).catch(error=>({error}));
    }
    async function tick() {
      if(token!==revision)return;
      if(!packet||index===packet.batch.length) {
        packet=await upcoming;
        if(token!==revision)return;
        if(packet.error){failure(packet.error);return}
        index=0;
        upcoming=null;
      }
      const event=packet.batch[index++];
      model.trials=event.row.trial;
      model.skip++;
      model.changed=event.changed;
      model.recent.unshift(event.row);
      model.recent=model.recent.slice(0,40);
      const end=index===packet.batch.length;
      if(end)record(packet);
      if(remaining>0){ remaining--; if(remaining===0)stop(); }
      // Start fetching ahead only as playback approaches the next boundary.
      const buffered=packet.batch.length-index;
      if(playing&&!upcoming&&buffered<=Math.ceil(speed*1.2)&&(!remaining||remaining>buffered))
        upcoming=prepare(packet.base,0,remaining?remaining-buffered:0);
      show(event);metrics();buttons();
      if(end||Date.now()-lastSave>2500)persist();
      if(playing)timer=setTimeout(()=>tick().catch(failure),1000/speed);
    }
    upcoming=prepare(model.base,model.skip,remaining);
    tick().catch(failure);
  }
  function pause() {
    if(model.skip)return sync();
    stop();buttons();persist();
    return Promise.resolve(true);
  }
  function setSpeed(n) {
    speed=n;
    for(const btn of $('speeds').children)btn.setAttribute('aria-pressed',+btn.value===n);
  }
  function dialog(title,html) {
    $('title').textContent=title;
    $('content').innerHTML=html;
    if(!$('dialog').open)$('dialog').showModal();
    $('dialog').scrollTop=0;
  }
  function action(id,fn) {
    $(id).onclick=async()=>{
      if(busy)return;
      if(playing&&!(await pause()))return;
      const token=revision;
      try{await fn(token)}catch(err){if(token===revision)failure(err)}
    };
  }
  function saveFile(blob,ext) {
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download=key()+'-'+model.trials+'.'+ext;
    link.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
  }
  for(const [id,name] of Object.entries(config.lessons))
    $('lesson').add(new Option(name,id));
  for(const n of [1,2,4,16]) {
    const button=document.createElement('button');
    button.textContent=n+'x';button.title=n+' trials per second';button.value=n;
    button.onclick=()=>setSpeed(n);$('speeds').append(button);
  }
  setSpeed(1);
  $('toggle').onclick=()=>playing?pause():start();
  $('pass').onclick=()=>start(80);
  $('single').onclick=()=>start(1);
  $('center').onclick=()=>lab.reset();
  $('closeBtn').onclick=()=>$('dialog').close();
  $('lesson').onchange=$('wiring').onchange=()=>{persist();openLesson()};
  window.addEventListener('pagehide',()=>{stop();persist()});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)pause()});
  action('notes',()=>dialog('About the simulation',$('about').innerHTML));
  action('all',()=>dialog('Training log','<p>Up to 40 recent predictions, each made before learning the answer.</p>'+table(model.recent)));
  action('test',()=>dialog(config.lessons[model.key]+' · held-out test',
    '<p>'+exam.hits+' of 20 correct after '+exam.trial+' trials. These pairs never update the model.</p>'+table(exam.rows)));
  action('load',()=>{
    dialog('Load trained '+config.lessons[model.key].toLowerCase()+' model?',
      '<p>Replace this run with its 240-trial checkpoint. Export first to keep your current weights.</p><button class="primary" id="confirmLoad">Load checkpoint</button>');
    $('confirmLoad').onclick=()=>{$('dialog').close();sync(true,true)};
  });
  action('resetBtn',()=>{
    dialog('Reset this run?','<p>Clear '+config.lessons[model.key]+' with '+$('wiring').selectedOptions[0].text+
      ' wiring. All other runs stay saved.</p><div class="row"><button id="cancel">Cancel</button><button id="clear" class="danger">Reset run</button></div>');
    $('cancel').onclick=()=>$('dialog').close();
    $('clear').onclick=()=>{$('dialog').close();openLesson(true)};
  });
  action('inspect',async token=>{
    const data=await api('weights');
    if(token!==revision)return;
    const rows=data.connections.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
    const body=rows.map(r=>'<tr><td>'+r.src+' → '+r.dest+'</td><td>'+r.initial.toFixed(5)+'</td><td>'+r.current.toFixed(5)+'</td><td>'+r.delta.toExponential(2)+'</td></tr>').join('');
    dialog('Connection strengths','<p>96 trainable edges, largest changes first. Numbers identify cells in this subset.</p><table class="weights"><thead><tr><th>Edge</th><th>Start</th><th>Now</th><th>Change</th></tr></thead><tbody>'+body+'</tbody></table>');
  });
  action('export',()=>{
    dialog('Export session','<p>Continue training locally with an NPZ checkpoint or save a JSON report with weights, optimizer state, test answers and recent trials.</p><div class="actions"><button id="npz" class="primary">Python checkpoint</button><button id="report">JSON report</button></div>');
    action('npz',async()=>saveFile(await api('download'),'npz'));
    action('report',async()=>{
      const {weights,cov,...data}=await api('export');
      const payload={version:3,wiring:model.wiring,source:'FlyWire v783 via krezio/fly-arithmetic',
        ...data,state:{key:model.key,seed,rewire:model.wiring==='shuffle',trials:model.trials,
        weights,cov,history:model.history,recent:model.recent}};
      saveFile(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),'json');
    });
  });
  action('probe',()=>{
    const choices=Array.from({length:10},(_,i)=>'<option>'+i+'</option>').join('');
    dialog('Try a pair','<p>Preview a prediction without training. Each split has separate progress.</p><div class="selectors"><label>Input a<select id="a">'+choices+'</select></label><label>Input b<select id="b">'+choices+'</select></label></div><p><label>Split<select id="seed">'+config.seeds.map(n=>'<option>'+n+'</option>').join('')+'</select></label></p><button class="primary" id="predict">Run simulation</button>');
    $('a').value=3;$('b').value=6;$('seed').value=seed;
    $('predict').onclick=async()=>{
      const next=+$('seed').value,pair=10*(+$('a').value)+(+$('b').value);
      $('dialog').close();
      if(next!==seed){persist();seed=next;if(!(await openLesson()))return}
      const token=revision;
      try {
        const result=await api('probe',{pair});
        if(token===revision&&!playing)show(result);
      }catch(err){if(token===revision)failure(err)}
    };
  });

  function table(rows){
    const headers='<table><thead><tr><th>#</th><th>Problem</th><th>Guess</th><th>Target</th><th></th></tr></thead>';
    if(!rows.length) return headers+'</table><div class="empty"><strong>No trials yet</strong>Start training or step through one problem.</div>';
    return headers+'<tbody>'+rows.map((r,i)=>{
      const a=Math.floor(r.id/10), b=r.id%10;
      const text=model.key==='diff'?'('+a+'x²)′ at '+b:model.key==='area'?'∫ '+a+'x, 0→'+b:String(r.question).replaceAll('&','&amp;').replaceAll('<','&lt;');
      return '<tr><td>'+(r.trial??i+1)+'</td><td>'+text+'</td><td>'+r.guess+'</td><td>'+r.answer+
       '</td><td class="'+(r.correct?'ok':'')+'">'+(r.correct?'✓':'×')+'</td></tr>';
    }).join('')+'</tbody></table>';
  }
  // Responsive canvas charts. All values come from the selected run.
  const mint='#7ae6c2', violet='#b4a0ff';
  function plot(id){
    const el=$(id),w=el.clientWidth,h=el.clientHeight,d=Math.min(devicePixelRatio,2);
    if(el.width!==Math.round(w*d)||el.height!==Math.round(h*d)){
      el.width=Math.round(w*d);el.height=Math.round(h*d);
    }
    const c=el.getContext('2d');c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);
    c.strokeStyle='#2b3744';c.lineWidth=1;c.font='11px Consolas,monospace';c.fillStyle='#95a5b5';
    return {c,w,h};
  }
  function grid(c,w,h,x,count){
    c.setLineDash([3,4]);
    for(let i=0;i<=count;i++){
      const y=7+i*(h-14)/count;
      c.beginPath();c.moveTo(x,y);c.lineTo(w,y);c.stroke();
    }
    c.setLineDash([]);
  }
  function line(c,points,color,h){
    c.beginPath();c.strokeStyle=color;c.lineWidth=2;c.lineJoin='round';
    points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.stroke();
    const [x,y]=points.at(-1);
    c.lineTo(x,h-6);c.lineTo(points[0][0],h-6);c.closePath();
    const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,color+'36');g.addColorStop(1,color+'02');c.fillStyle=g;c.fill();
    c.fillStyle=color;c.beginPath();c.arc(x,y,3.2,0,2*Math.PI);c.fill();
  }
  function drawAccuracy(){
    const {c,w,h}=plot('accuracy');grid(c,w,h,38,2);
    [100,50,0].forEach((v,i)=>c.fillText(v+'%',0,11+i*(h-14)/2));
    const start=model.history[0].trial;
    const range=Math.max(20,exam.trial-start);
    line(c,model.history.map(s=>[40+(s.trial-start)/range*(w-45),7+(100-s.percent)/100*(h-14)]),mint,h);
    if(!model.trials){c.fillStyle='#98aabd';c.fillText('Baseline · 20 unseen pairs',52,h*.5-5)}
  }
  function drawTrace(){
    const {c,w,h}=plot('trace');grid(c,w,h,0,4);
    const series=sample.traces;
    const max=Math.max(.05,...series.flat())*1.1;
    series.forEach((v,k)=>line(c,v.slice(0,cursor).map((y,i)=>[2+(w-7)*i/11,h-7-y/max*(h-14)]),k?violet:mint,h));
    c.fillStyle='#9babb7';c.fillText(max.toFixed(2),1,10);
  }
  const points=config.positions;
  const projected=Array.from({length:config.mask.length},(_,i)=>[points[i*3]-.5*points[i*3+2],-points[i*3+1]+.15*points[i*3+2]]);
  const xs=projected.map(p=>p[0]),ys=projected.map(p=>p[1]);
  const bounds=[Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)];
  function drawCells(){
    const {c,w,h}=plot('cells'),[x1,x2,y1,y2]=bounds;
    const scale=Math.min((w-12)/(x2-x1),(h-12)/(y2-y1));
    const state=sample.frameBytes.subarray((cursor-1)*config.mask.length);
    projected.forEach(([x,y],i)=>{
      const v=state[i]/255,r=1.25+v*2.6;
      c.globalAlpha=Math.min(.98,.32+v*2.3);
      c.fillStyle=config.mask[i]?violet:mint;
      c.fillRect(w/2+scale*(x-(x1+x2)/2)-r/2,h/2+scale*(y-(y1+y2)/2)-r/2,r,r);
    });
    c.globalAlpha=1;
  }


  try{
    const last=JSON.parse(localStorage.getItem(lastKey)||'null');
    if(last&&config.seeds.includes(last[0])&&config.lessons[last[1]]&&['fly','shuffle'].includes(last[2])){
      seed=last[0];$('lesson').value=last[1];$('wiring').value=last[2];
    }
  }catch{}
  if(config.lesson){
    seed=config.seed;$('lesson').value=config.lesson;$('wiring').value=config.wiring;
  }
  openLesson();
  new ResizeObserver(()=>{if(sample&&exam){drawAccuracy();drawTrace();drawCells()}}).observe($('stage'));
})();
