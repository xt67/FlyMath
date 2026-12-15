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
  function split(seed=9139) {
    const pairs=[];
    for(let a=0;a<10;a++) for(let b=a+1;b<10;b++) pairs.push(10*a+b);
    const test = shuffle(pairs, random(seed)).slice(0,10).flatMap(id=>[id,10*(id%10)+Math.floor(id/10)]);
    return {test,train:Array.from({length:100},(_,i)=>i).filter(i=>!test.includes(i))};
  }
  const SIZE=96, OUTPUT_GAIN=1024;
  class Circuit {
    constructor(data, rewire=false, seed=109) {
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
      this.rewire=rewire;
      if(rewire) shuffle(this.to,random(seed));
      // Select strong existing edges terminating at distinct internal cells.
      // Half originate in the input population and half in the recurrent network.
      const byWeight=Array.from({length:edges},(_,i)=>i).sort((i,j)=>Math.abs(this.w[j])-Math.abs(this.w[i]));
      const from=new Uint16Array(edges);
      for(let i=0;i<n;i++) from.fill(i,this.ptr[i],this.ptr[i+1]);
      const targets=new Set(), selected=[];
      for(const group of [0,1]){
        let found=0;
        for(const j of byWeight){
          const dest=this.to[j];
          if(this.mask[from[j]]!==group||!this.mask[dest]||targets.has(dest)) continue;
          selected.push({j,src:from[j],dest,sign:found%2?1:-1});
          targets.add(dest);
          if(++found===SIZE/2) break;
        }
      }
      if(selected.length!==SIZE) throw Error('Too few eligible connections');
      this.selected=selected;
      this.reference=new Map();
    }
    // Forward simulation. Each lesson has its own mutable edge weights.
    forward(id,weights,training=false){
      const {ptr,to,channel,n}=this;
      const a=Math.floor(id/10)/9,b=(id%10)/9;
      const input=new Float64Array(n),drive=new Float64Array(n);
      for(let i=0;i<n;i++){
        const c=channel[i];
        if(c>=0&&c<20) input[i]=(c<10?a:b)*(.15+.085*(c%10));
        else if(c>=20) input[i]=.35;
      }
      const frames=[new Float64Array(n)], slopes=[];
      for(let t=1;t<=12;t++){
        const previous=frames[t-1],state=new Float64Array(n);
        drive.fill(0);
        for(let i=0;i<n;i++){
          const v=previous[i];
          if(!v)continue;
          for(let j=ptr[i];j<ptr[i+1];j++)drive[to[j]]+=v*weights[j];
        }
        if(training)slopes[t]=new Float64Array(n);
        for(let i=0;i<n;i++){
          const u=Math.tanh(1.6*drive[i]+(t<=8?input[i]:0));
          state[i]=.45*previous[i]+.55*u;
          if(training)slopes[t][i]=.88*(1-u*u);
        }
        frames.push(state);
      }
      // A fixed signed sum over internal cells. Subtract the untrained response
      // to this stimulus, without using the answer, to give a zero baseline.
      let value=0;
      for(const {dest,sign} of this.selected)value+=sign*frames[9][dest]*OUTPUT_GAIN;
      return {value,frames,slopes};
    }
    encode(id,weights=this.w,training=false){
      if(!this.reference.has(id)) this.reference.set(id,this.forward(id,this.w).value);
      const sample=this.forward(id,weights,training);
      sample.value-=this.reference.get(id);
      return sample;
    }
    gradient(sample,weights) {
      const {ptr,to,n,selected}=this;
      const grad=new Float64Array(SIZE),local=new Float64Array(n),adj=new Float64Array(n);
      for(const {dest,sign} of selected)adj[dest]=sign*OUTPUT_GAIN;
      // Backpropagate through each state transition up to the decision at t=9.
      for(let t=9;t>1;t--){
        const slope=sample.slopes[t], prev=sample.frames[t-1];
        for(let i=0;i<n;i++)local[i]=adj[i]*slope[i];
        for(let k=0;k<SIZE;k++){
          const edge=selected[k];
          grad[k]+=prev[edge.src]*local[edge.dest];
        }
        if(t>2)for(let i=0;i<n;i++){
          let sum=.45*adj[i];
          for(let j=ptr[i];j<ptr[i+1];j++)sum+=weights[j]*local[to[j]];
          adj[i]=sum;
        }
      }
      return grad;
    }
  }
  class Session {
    constructor(circuit,key,saved,seed=9139) {
      this.circuit=circuit;
      this.key=key;
      this.task=lessons[key];
      this.seed=seed;
      this.sets=split(seed);
      this.edgeWeights=Float64Array.from(circuit.w);
      this.weights=new Float64Array(SIZE);
      this.cov=new Float64Array(SIZE*SIZE);
      for(let i=0;i<SIZE;i++)this.cov[(SIZE+1)*i]=10;
      this.trials=0;
      this.history=[];
      this.recent=[];
      if(saved?.version===2 && saved.seed===seed && saved.key===key && saved.rewire===circuit.rewire &&
        saved.weights?.length===SIZE && saved.weights.every(Number.isFinite) &&
        saved.cov?.length===this.cov.length && saved.cov.every(Number.isFinite) &&
        Number.isSafeInteger(saved.trials) && saved.trials>=0){
        this.cov.set(saved.cov);
        this.weights.set(saved.weights);
        this.apply();
        this.trials=saved.trials;
        this.history=saved.history;
        this.recent=saved.recent;
      }
    }
    save(){
      return {version:2,key:this.key,seed:this.seed,rewire:this.circuit.rewire,trials:this.trials,
        weights:Array.from(this.weights),cov:Array.from(this.cov),history:this.history,recent:this.recent};
    }
    apply(){
      const {selected,w}=this.circuit;
      for(let i=0;i<SIZE;i++){
        const j=selected[i].j,limit=.8*Math.abs(w[j]);
        this.weights[i]=Math.max(-limit,Math.min(limit,this.weights[i]));
        this.edgeWeights[j]=w[j]+this.weights[i];
      }
    }
    predict(id,training=false) {
      const sample=this.circuit.encode(id,this.edgeWeights,training);
      const raw=sample.value*this.task.scale;
      const step=this.task.step||1;
      if(!Number.isFinite(raw)) throw Error('Nonfinite prediction');
      return {raw,guess:Math.round(raw/step)*step||0,sample};
    }
    score(id,training=false) {
      const a=Math.floor(id/10),b=id%10;
      const {guess,raw,sample}=this.predict(id,training);
      if(training)this.lastSample=sample;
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
      const id=this.next(), row=this.score(id,true);
      const x=this.circuit.gradient(this.lastSample,this.edgeWeights);
      // Recursive Gauss-Newton update on synaptic weights, using the current
      // network Jacobian as the regressor and a unit measurement variance.
      const n=x.length,gain=new Float64Array(n);
      let denom=1;
      for(let i=0;i<n;i++){
        for(let j=0;j<n;j++)gain[i]+=this.cov[i*n+j]*x[j];
        denom+=gain[i]*x[i];
      }
      for(let i=0;i<n;i++){
        this.weights[i]+=gain[i]/denom*row.error/this.task.scale;
        for(let j=0;j<n;j++) this.cov[i*n+j]-=gain[i]*gain[j]/denom;
      }
      this.apply();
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

