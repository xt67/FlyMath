// Shared by the browser and the reproducible Node tests. No DOM dependency.
(function () {
  'use strict';
  const lessons = {
    add: {name:'Addition', symbol:'+', question:(a,b)=>a+' + '+b, answer:(a,b)=>a+b, scale:18, commutes:true},
    sub: {name:'Subtraction', symbol:'−', question:(a,b)=>a+' − '+b, answer:(a,b)=>a-b, scale:9},
    mul: {name:'Multiplication', symbol:'×', question:(a,b)=>a+' × '+b, answer:(a,b)=>a*b, scale:81, commutes:true},
    diff: {name:'Derivatives', symbol:'d/dx', question:(a,b)=>'f(x) = '+a+'x²', detail:(a,b)=>'Find f′('+b+')', answer:(a,b)=>2*a*b, scale:162, commutes:true},
    area: {name:'Definite integrals', symbol:'∫', question:(a,b)=>'∫ '+a+'x dx', detail:(a,b)=>'From 0 to '+b, answer:(a,b)=>a*b*b/2, scale:364.5, step:0.5}
  };
  function random(seed) {
    return () => {
      seed = (Math.imul(1664525,seed) + 1013904223) >>> 0;
      return seed/4294967296;
    };
  }
  function shuffle(list, rand) {
    for(let i=list.length-1;i>0;i--) {
      const j=Math.floor(rand()*(i+1));
      [list[i],list[j]]=[list[j],list[i]];
    }
    return list;
  }
  // Fixed test set, 10 off-diagonal unordered pairs, including both orders.
  function split() {
    const pairs=[];
    for(let a=0;a<10;a++) for(let b=a+1;b<10;b++) pairs.push(10*a+b);
    const test = shuffle(pairs, random(452)).slice(0,10).flatMap(id=>[id,10*(id%10)+Math.floor(id/10)]);
    return {test,train:Array.from({length:100},(_,i)=>i).filter(i=>!test.includes(i))};
  }
  class Circuit {
    constructor(data, rewire=false) {
      const {n,edges}=data;
      const bin=Uint8Array.from(atob(data.csr),s=>s.charCodeAt(0)).buffer;
      if(bin.byteLength!==4*(n+1)+8*edges+3*n) throw Error('Invalid circuit size');
      this.n=n;
      this.ptr=new Int32Array(bin,0,n+1);
      this.to=new Int32Array(bin,4*(n+1),edges);
      this.w=new Float32Array(bin,4*(n+1+edges),edges);
      this.channel=new Int16Array(bin,4*(n+1+2*edges),n);
      this.mask=new Uint8Array(bin,bin.byteLength-n,n);
      this.out=this.mask.reduce((a,b)=>a+b,0);
      if(rewire) shuffle(this.to,random(109));
      this.cache=new Map();
    }
    // Each digit position drives its own bank of input cells. The amplitude
    // codes magnitude. Neither the target nor its arithmetic enters this routine.
    encode(id) {
      if(this.cache.has(id)) return this.cache.get(id);
      const {ptr,to,w,channel,mask,n}=this;
      const a=Math.floor(id/10)/9, b=(id%10)/9;
      const input=new Float32Array(n), state=new Float32Array(n), drive=new Float32Array(n);
      const features=new Float32Array(this.out*2);
      let k=0;
      for(let i=0;i<n;i++) {
        const c=channel[i];
        if(c>=0 && c<20) input[i]=(c<10?a:b)*(0.15+0.085*(c%10));
        else if(c>=20) input[i]=0.35;
      }
      const frames=[input];
      for(let t=1;t<=12;t++) {
        drive.fill(0);
        for(let i=0;i<n;i++) {
          const v=state[i];
          for(let j=ptr[i];j<ptr[i+1];j++) drive[to[j]]+=v*w[j];
        }
        for(let i=0;i<n;i++) {
          state[i]=0.45*state[i]+0.55*Math.tanh(1.6*drive[i]+(t<=8?input[i]:0));
          if((t===3||t===9)&&mask[i]) features[k++]=state[i];
        }
        frames.push(state.slice());
      }
      // Signed pooling, followed by a quadratic expansion of pooled activity.
      const pooled=new Float64Array(32);
      for(let i=0;i<k;i++) pooled[i%32]+=features[i]*((i&32)?-1:1);
      const basis=new Float64Array(65);
      basis[64]=1;
      for(let i=0;i<32;i++) {
        basis[i]=pooled[i];
        basis[i+32]=pooled[i]*pooled[i];
      }
      const sample={features:basis,frames};
      this.cache.set(id,sample);
      return sample;
    }
  }
  function dot(a,b) {
    let s=0;
    for(let i=0;i<a.length;i++) s+=a[i]*b[i];
    return s;
  }
  class Session {
    constructor(circuit,key,saved) {
      this.circuit=circuit;
      this.key=key;
      this.task=lessons[key];
      this.sets=split();
      this.weights=new Float64Array(65);
      this.cov=new Float64Array(65*65);
      for(let i=0;i<65;i++) this.cov[66*i]=1e5;
      this.trials=0;
      this.history=[];
      this.recent=[];
      if(saved && saved.key===key && saved.weights?.length===this.weights.length &&
          saved.weights.every(Number.isFinite) && saved.cov?.length===this.cov.length &&
          saved.cov.every(Number.isFinite) && Number.isSafeInteger(saved.trials) && saved.trials>=0) {
        this.cov.set(saved.cov);
        this.weights.set(saved.weights);
        this.trials=saved.trials;
        this.history=saved.history;
        this.recent=saved.recent;
      }
    }
    save() {
      return {key:this.key,trials:this.trials,weights:Array.from(this.weights),cov:Array.from(this.cov),history:this.history,recent:this.recent};
    }
    predict(id) {
      const features=this.circuit.encode(id).features;
      const raw=dot(features,this.weights)*this.task.scale;
      const step=this.task.step||1;
      return {raw,guess:Math.round(raw/step)*step||0};
    }
    score(id) {
      const a=Math.floor(id/10),b=id%10;
      const {guess,raw}=this.predict(id);
      const answer=this.task.answer(a,b);
      return {id,question:this.task.question(a,b),detail:this.task.detail?.(a,b)||'',guess,answer,correct:guess===answer,error:answer-raw};
    }
    next() {
      const epoch=Math.floor(this.trials/80);
      if(epoch!==this.epoch) {
        this.epoch=epoch;
        this.order=shuffle(this.sets.train.slice(),random(9187+epoch));
        if(!epoch) {
          const first=this.order.indexOf(11);
          [this.order[0],this.order[first]]=[11,this.order[0]];
        }
      }
      return this.order[this.trials%80];
    }
    train() {
      const id=this.next(), row=this.score(id);
      const x=this.circuit.encode(id).features;
      // Recursive least squares on the 65 basis functions. Only this
      // readout changes. The reservoir and encoder stay fixed.
      const n=x.length, gain=new Float64Array(n);
      for(let i=0;i<n;i++) {
        for(let j=0;j<n;j++) gain[i]+=this.cov[i*n+j]*x[j];
      }
      const inv=1/(1+dot(gain,x));
      for(let i=0;i<n;i++) {
        this.weights[i]+=gain[i]*inv*row.error/this.task.scale;
        for(let j=0;j<n;j++) this.cov[i*n+j]-=gain[i]*inv*gain[j];
      }
      row.trial=++this.trials;
      this.recent.unshift(row);
      this.recent.length=Math.min(40,this.recent.length);
      return row;
    }
    evaluate() {
      const rows=this.sets.test.map(id=>this.score(id));
      const hits=rows.filter(row=>row.correct).length;
      const mae=rows.reduce((s,row)=>s+Math.abs(row.answer-row.guess),0)/rows.length;
      const result={trial:this.trials,hits,mae,total:rows.length,percent:100*hits/rows.length};
      if(this.history.at(-1)?.trial!==this.trials) this.history.push(result);
      this.history=this.history.slice(-120);
      return {...result,rows};
    }
  }
  globalThis.FlyMath={Circuit,Session,lessons,split};
})();

