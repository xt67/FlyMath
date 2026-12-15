(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const {Circuit,Session,lessons}=FlyMath;
  const icon=id=>'<svg><use href="#'+id+'"/></svg>';
  const circuits={}, memory={};
  let model, key, exam, sample, playing=false, timer, speed=1, lastSave=0, remaining=0, sequence=0, cursor=12;
  for(const [id,task] of Object.entries(lessons)) $('lesson').add(new Option(task.name,id));
  function setSpeed(value){
    speed=value;
    for(const btn of $('speeds').children) btn.setAttribute('aria-pressed',btn.value==speed);
    if(playing) schedule();
  }
  for(const n of [1,2,4,16]){
    const b=document.createElement('button');
    b.textContent=n+'×';b.title=n+' trials per second';b.value=n;
    b.onclick=()=>setSpeed(n);$('speeds').append(b);
  }
  setSpeed(speed);
  function persist(){
    lastSave=Date.now();
    memory[key]=model.save();
    try{
      localStorage.setItem(key,JSON.stringify(memory[key]));
      localStorage.setItem('flymath-v2-last',key);
      $('saved').textContent='Saved locally';
    }catch{ $('saved').textContent='Memory only'; }
  }
  function openLesson(reset=false){
    if(model&&!reset) pause();
    const wiring=$('wiring').value, lesson=$('lesson').value;
    key='flymath-v2-'+wiring+'-'+lesson;
    if(!circuits[wiring]) circuits[wiring]=new Circuit(FLY_DATA,wiring==='shuffle');
    let saved=memory[key];
    if(!reset&&!saved){
      try{saved=JSON.parse(localStorage.getItem(key))}catch{}
    }
    model=new Session(circuits[wiring],lesson,reset?null:saved);
    $('circuitLabel').textContent=wiring==='fly'?'FlyWire v783':'Shuffled control';
    exam=model.evaluate();
    preview();buttons();metrics();persist();
  }
  function preview(){
    show({...model.score(model.next()),answer:null,guess:null,correct:null});
    $('load').hidden=model.circuit.rewire||!globalThis.FLY_TRAINED;
  }
  function buttons(){
    $('toggle').innerHTML=playing?icon('pause')+'Pause':icon('play')+(model.trials?'Resume':'Start training');
    $('status').textContent=playing?'Training':model.trials?'Paused':'Ready';
    $('status').classList.toggle('go',playing);
    $('pass').disabled=$('single').disabled=playing;
    $('single').title=playing?'Pause before stepping':'Train one example';
  }
  function pause(){
    clearTimeout(timer);playing=false;remaining=0;
    exam=model.evaluate();buttons();metrics();persist();
  }
  function schedule(){
    clearTimeout(timer);timer=setTimeout(tick,1000/speed);
  }
  function tick(){
    const row=model.train();
    if(!playing||model.trials%20===0) exam=model.evaluate();
    show(row);metrics();
    if(remaining){
      remaining--;
      if(!remaining){pause();return}
      $('status').textContent=remaining+' left';
    }
    if(!playing||Date.now()-lastSave>3000) persist();
    if(playing) schedule();else buttons();
  }
  $('toggle').onclick=()=>{if(playing)pause();else{playing=true;buttons();tick()}};
  $('single').onclick=tick;
  $('pass').onclick=()=>{remaining=80;playing=true;buttons();tick()};
  $('load').onclick=()=>{
    dialog('Load trained '+model.task.name.toLowerCase()+' model?',
      '<p>Replace this run with its 240-trial checkpoint. You can keep training from there. Export first if you want a copy of the current weights.</p><button id="confirmLoad" class="primary">Load checkpoint</button>');
    $('confirmLoad').onclick=()=>{
      const data=FLY_TRAINED[model.key];
      const cov=Array.from(new Float64Array(Uint8Array.from(atob(data.cov),c=>c.charCodeAt(0)).buffer));
      model=new Session(model.circuit,model.key,{...data,cov,history:data.history.slice(),recent:data.recent.slice()});
      $('dialog').close();preview();pause();
    };
  };
  $('inspect').onclick=()=>{
    const {selected,w}=model.circuit;
    const rows=selected.map(({j,src,dest},k)=>({src,dest,initial:w[j],current:model.edgeWeights[j],delta:model.weights[k]}));
    rows.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
    const body=rows.map(r=>'<tr><td>'+r.src+' → '+r.dest+'</td><td>'+r.initial.toFixed(5)+'</td><td>'+r.current.toFixed(5)+'</td><td>'+r.delta.toExponential(2)+'</td></tr>').join('');
    dialog('Connection strengths','<p>96 trainable edges, largest changes first. Numbers identify cells in this subset. All other connections stay fixed.</p><table class="weights"><thead><tr><th>Edge</th><th>Start</th><th>Now</th><th>Change</th></tr></thead><tbody>'+body+'</tbody></table>');
  };
  $('lesson').onchange=$('wiring').onchange=()=>openLesson();
  $('center').onclick=()=>lab.reset();
  window.addEventListener('pagehide',persist);
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)pause()});

  function table(rows){
    const headers='<table><thead><tr><th>#</th><th>Problem</th><th>Guess</th><th>Target</th><th></th></tr></thead>';
    if(!rows.length) return headers+'</table><div class="empty"><strong>No trials yet</strong>Start training or step through one problem.</div>';
    return headers+'<tbody>'+rows.map((r,i)=>{
      const a=Math.floor(r.id/10), b=r.id%10;
      const text=model.key==='diff'?'('+a+'x²)′ at '+b:model.key==='area'?'∫ '+a+'x, 0→'+b:r.question;
      return '<tr><td>'+(r.trial??i+1)+'</td><td>'+text+'</td><td>'+r.guess+'</td><td>'+r.answer+
       '</td><td class="'+(r.correct?'ok':'')+'">'+(r.correct?'✓':'×')+'</td></tr>';
    }).join('')+'</tbody></table>';
  }
  function metrics(){
    $('changes').textContent=model.weights.filter(v=>Math.abs(v)>1e-12).length+' / 96 weights changed';
    $('count').textContent=model.trials.toLocaleString('en-US');
    $('score').textContent=exam.percent+'%';
    $('mae').textContent=exam.mae.toFixed(2);
    $('summary').textContent=exam.hits+' / '+exam.total+' correct at trial '+exam.trial;
    drawAccuracy();
  }
  function show(row){
    const current=++sequence;
    sample=row.trial?model.lastSample:model.predict(row.id).sample;
    const message={...row,name:model.task.name};
    const start=performance.now(),duration=(playing?1000/speed:1000)*.90;
    let revealed=false;
    lab.show({...message,guess:null,answer:null,correct:null});
    $('recent').innerHTML=table(model.recent.slice(0,5));
    function playFrame(){
      if(current!==sequence)return;
      cursor=row.trial?Math.min(12,1+Math.floor(12*(performance.now()-start)/duration)):8;
      const state=sample.frames[cursor];
      let l=0,r=0;
      for(let i=0;i<state.length;i++)if(model.circuit.mask[i]){
        if(i%2)l+=Math.abs(state[i]);else r+=Math.abs(state[i]);
      }
      lab.signal?.(Math.min(1,(l+r)/model.circuit.out*12),(l-r)/(l+r+1e-8));
      if(cursor>=9&&!revealed){lab.show(message,true);revealed=true}
      $('phase').textContent=!row.trial?'Next problem':cursor<9?'Processing':row.correct?'Correct':'Correction';
      $('frameNo').textContent='Step '+cursor+' / 12';
      drawTrace();drawCells();
      if(row.trial&&cursor<12)requestAnimationFrame(playFrame);
    }
    playFrame();
  }
  function dialog(title,html){
    pause();
    $('title').textContent=title;
    $('content').innerHTML=html;
    $('dialog').showModal();$('dialog').scrollTop=0;
  }
  $('closeBtn').onclick=()=>$('dialog').close();
  $('notes').onclick=()=>dialog('About the simulation',$('about').innerHTML);
  $('all').onclick=()=>dialog('Training log','<p>Up to 40 recent predictions, each made before learning the answer.</p>'+table(model.recent));
  $('test').onclick=()=>{
    pause();
    dialog(model.task.name+' · held-out test','<p>'+exam.hits+' of 20 correct after '+exam.trial+
     ' trials. These pairs never update the model.</p>'+table(exam.rows));
  };
  $('resetBtn').onclick=()=>{
    dialog('Reset this run?','<p>Clear '+model.task.name+' with '+$('wiring').selectedOptions[0].text+
      ' wiring, including the saved weights and scores. All other runs will stay saved.</p><div class="row"><button id="cancel">Cancel</button><button class="danger" id="clear">Reset run</button></div>');
    $('cancel').onclick=()=>$('dialog').close();
    $('clear').onclick=()=>{$('dialog').close();openLesson(true)};
  };
  $('export').onclick=()=>{
    pause();
    const payload={version:2,wiring:$('wiring').value,source:'FlyWire v783 via krezio/fly-arithmetic',
      connections:model.circuit.selected.map(e=>({...e,initial:model.circuit.w[e.j],current:model.edgeWeights[e.j]})),
      state:model.save(),test:exam,trainingIds:model.sets.train};
    const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
    const link=document.createElement('a');link.href=url;link.download=key+'-'+model.trials+'.json';
    link.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
  };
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
    const {mask,out,n}=model.circuit;
    const series=[[],[]];
    for(const frame of sample.frames.slice(1)){
      let external=0,internal=0;
      for(let i=0;i<n;i++)if(mask[i])internal+=Math.abs(frame[i]);else external+=Math.abs(frame[i]);
      series[0].push(external/(n-out));series[1].push(internal/out);
    }
    const max=Math.max(.05,...series.flat())*1.1;
    series.forEach((v,k)=>line(c,v.slice(0,cursor).map((y,i)=>[2+(w-7)*i/11,h-7-y/max*(h-14)]),k?violet:mint,h));
    c.fillStyle='#9babb7';c.fillText(max.toFixed(2),1,10);
  }
  const points=FLY_DATA.positions;
  const projected=Array.from({length:FLY_DATA.n},(_,i)=>[points[i*3]-.5*points[i*3+2],-points[i*3+1]+.15*points[i*3+2]]);
  const xs=projected.map(p=>p[0]),ys=projected.map(p=>p[1]);
  const bounds=[Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)];
  function drawCells(){
    const {c,w,h}=plot('cells'),[x1,x2,y1,y2]=bounds;
    const scale=Math.min((w-12)/(x2-x1),(h-12)/(y2-y1));
    const state=sample.frames[cursor];
    projected.forEach(([x,y],i)=>{
      const v=Math.abs(state[i]),r=1.25+v*2.6;
      c.globalAlpha=Math.min(.98,.32+v*2.3);
      c.fillStyle=model.circuit.mask[i]?violet:mint;
      c.fillRect(w/2+scale*(x-(x1+x2)/2)-r/2,h/2+scale*(y-(y1+y2)/2)-r/2,r,r);
    });
    c.globalAlpha=1;
  }
  try {
    const last=localStorage.getItem('flymath-v2-last')?.split('-');
    if(last&&lessons[last[3]]&&['fly','shuffle'].includes(last[2])){
      $('lesson').value=last[3];$('wiring').value=last[2];
    }
  }catch{}
  openLesson();
  new ResizeObserver(()=>{drawAccuracy();drawTrace();drawCells()}).observe($('stage'));
})();
