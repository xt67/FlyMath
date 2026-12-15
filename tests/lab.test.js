'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
require('../data/flywire');
require('../engine');
const {Circuit,Session,split,lessons}=FlyMath;
const c=new Circuit(FLY_DATA);
const step=(s,n)=>{for(let i=0;i<n;i++)s.train()};
test('original CSR blob, valid layout and input mask',()=>{
  const b=Buffer.from(FLY_DATA.csr,'base64');
  const hash=createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
  assert.equal(hash,'f1fa72b10cf40dcb1f061dc9a186681ab6dd7b04');
  assert.equal(c.n,1997);assert.equal(c.out,1656);
  assert.equal(c.ptr.at(-1),86137);
  assert.ok(c.to.every(i=>i>=0&&i<c.n));assert.ok(c.w.every(Number.isFinite));
  assert.equal(FLY_DATA.positions.length,c.n*3);
});
test('80/20 disjoint split, no reversed leakage, each training pair once per pass',()=>{
  const {train,test}=split();
  assert.equal(new Set([...train,...test]).size,100);
  assert.equal(test.length,20);
  for(const id of test) assert.ok(!train.includes(10*(id%10)+Math.floor(id/10)));
  const s=new Session(c,'add');
  for(let epoch=0;epoch<2;epoch++){
    const ids=Array.from({length:80},()=>s.train().id);
    assert.deepEqual(ids.sort(),train.slice().sort());
  }
});
test('questions use the correct reference values',()=>{
  const expected=[9,-3,18,36,54];
  assert.deepEqual(Object.values(lessons).map(x=>x.answer(3,6)),expected);
  assert.equal(lessons.area.answer(1,3),4.5);
});
test('no evaluation updates, no nonfinite output and reproducible resume',()=>{
  const s=new Session(c,'area');step(s,37);
  const clone=new Session(c,'area',JSON.parse(JSON.stringify(s.save())));
  const w=s.weights.slice(),p=s.cov.slice();
  s.evaluate();s.evaluate();
  assert.deepEqual(s.weights,w);assert.deepEqual(s.cov,p);
  step(s,100);step(clone,100);
  assert.deepEqual(s.weights,clone.weights);
  assert.deepEqual(s.evaluate(),clone.evaluate());
  assert.ok(s.weights.every(Number.isFinite));
});
test('shuffled control preserves degrees and weights',()=>{
  const control=new Circuit(FLY_DATA,true);
  assert.deepEqual(c.ptr,control.ptr);
  assert.notDeepEqual(c.to,control.to);
  assert.deepEqual(c.to.slice().sort(),control.to.slice().sort());
  assert.deepEqual(c.w,control.w);
});
test('held-out benchmark after 80 examples per lesson',()=>{
  for(const wiring of [false,true]){
    const circuit=wiring?new Circuit(FLY_DATA,true):c;
    for(const key of Object.keys(lessons)){
      const s=new Session(circuit,key),before=s.evaluate();
      step(s,80);
      const e=s.evaluate();
      console.log(wiring?'Shuffled':'FlyWire',key,e.hits+'/20','MAE',e.mae);
      assert.ok(e.mae<before.mae);
      assert.ok(e.rows.every(r=>Number.isFinite(r.guess)));
    }
  }
});

// Run the real scene graph, camera and app scripts. Stub only host interfaces.
// This does not exercise rasterization, browser layout or the GPU.
test('offline classroom, step, pause, test review, lesson change and reset',()=>{
  const T=require('../vendor/three.min.js');
  const root=path.resolve(__dirname,'..');
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const noop=()=>{};
  const ctx=new Proxy({createLinearGradient:()=>({addColorStop:noop})},{get:(o,k)=>o[k]||noop});
  const node=()=>({children:[],classList:{toggle:noop,add:noop},style:{},value:'',innerHTML:'',
    append(o){this.children.push(o)},add(o){this.value=this.value||o.value},
    getContext:()=>ctx,clientWidth:840,clientHeight:470,addEventListener:noop,setAttribute:noop,
    selectedOptions:[{text:'FlyWire'}],showModal:noop,close:noop});
  const els=Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],node()]));
  els.wiring.value='fly';els.clear=node();els.cancel=node();
  const document={getElementById:id=>els[id],querySelector:s=>els[s.slice(1)],createElement:node,addEventListener:noop};
  let frame,objects=0;
  class Renderer{
    constructor(){this.domElement=els.world;this.shadowMap={}}
    setSize(){}setPixelRatio(){}
    render(scene,cam){
      scene.updateMatrixWorld();cam.updateMatrixWorld();
      scene.traverse(o=>{
        if(!o.isMesh)return;
        objects++;
        assert.ok(o.matrixWorld.elements.every(Number.isFinite));
        const v=new T.Vector3().setFromMatrixPosition(o.matrixWorld).project(cam);
        assert.ok([v.x,v.y,v.z].every(Number.isFinite));
      });
    }
  }
  const store=new Map();
  let scheduled;
  els.confirmLoad=node();
  const env={document,console,atob,devicePixelRatio:1,performance,addEventListener:noop,
    THREE:{...T,WebGLRenderer:Renderer},matchMedia:()=>({matches:false}),
    requestAnimationFrame:f=>{frame=f},setTimeout:f=>{scheduled=f},clearTimeout:()=>{scheduled=undefined},
    localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
    Option:class{constructor(text,value){this.value=value}},
    ResizeObserver:class{observe(){}}
  };
  env.window=env;
  const context=vm.createContext(env);
  for(const f of ['data/flywire.js','data/trained.js','engine.js','scene.js','app.js'])
    vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),context,{filename:f});
  frame(5000);assert.ok(objects>180);
  assert.equal(els.count.textContent,'0');els.single.onclick();
  assert.equal(els.count.textContent,'1');assert.match(els.recent.innerHTML,/1 \+ 1/);
  els.toggle.onclick();assert.equal(els.status.textContent,'Training');
  els.toggle.onclick();assert.equal(els.status.textContent,'Paused');
  els.test.onclick();assert.equal(els.content.innerHTML.match(/<tr>/g).length,21);
  els.lesson.value='diff';els.lesson.onchange();assert.equal(els.count.textContent,'0');
  els.lesson.value='add';els.lesson.onchange();assert.equal(els.count.textContent,'2');
  els.resetBtn.onclick();els.clear.onclick();assert.equal(els.count.textContent,'0');
  els.pass.onclick();for(let k=1;k<80;k++)scheduled();
  assert.equal(els.count.textContent,'80');assert.equal(els.score.textContent,'100%');
  els.wiring.value='shuffle';els.wiring.onchange();assert.equal(els.count.textContent,'0');
  els.wiring.value='fly';els.wiring.onchange();assert.equal(els.count.textContent,'80');
  els.load.onclick();els.confirmLoad.onclick();assert.equal(els.count.textContent,'240');
  els.inspect.onclick();assert.equal(els.content.innerHTML.match(/<tr>/g).length,97);
  els.single.onclick();assert.equal(els.count.textContent,'241');
  assert.ok(store.size>=3);
});

test('backprop matches central differences and updates only selected edges',()=>{
  const m=new Session(c,'mul');
  const sample=c.encode(67,m.edgeWeights,true),jac=c.gradient(sample,m.edgeWeights);
  for(const k of [0,12,33,48,79,95]){
    const j=c.selected[k].j,w=m.edgeWeights[j],eps=1e-6;
    m.edgeWeights[j]=w+eps;const plus=c.encode(67,m.edgeWeights).value;
    m.edgeWeights[j]=w-eps;const minus=c.encode(67,m.edgeWeights).value;
    m.edgeWeights[j]=w;
    const numeric=(plus-minus)/(2*eps);
    assert.ok(Math.abs(numeric-jac[k])<1e-5*(1+Math.abs(numeric)));
  }
  step(m,12);
  const selected=new Set(c.selected.map(e=>e.j));
  assert.equal(selected.size,96);
  let changed=0;
  m.edgeWeights.forEach((v,j)=>{
    if(v!==c.w[j]){ changed++;assert.ok(selected.has(j));assert.ok(v*c.w[j]>0) }
  });
  assert.ok(changed>0);
  assert.notEqual(m.predict(67).raw,0);
  assert.equal(new Session(c,'mul').predict(67).raw,0);
});
test('all published checkpoints match benchmark results and keep training',()=>{
  require('../data/trained');
  const records=require('../data/benchmark.json');
  assert.equal(records.length,50);
  for(const data of Object.values(FLY_TRAINED)){
    const cov=Array.from(new Float64Array(Uint8Array.from(atob(data.cov),c=>c.charCodeAt(0)).buffer));
    const m=new Session(c,data.key,{...data,cov,history:[],recent:[]});
    const expected=records.find(r=>!r.control&&r.key===data.key&&r.seed===data.seed);
    assert.equal(m.trials,240);
    assert.equal(m.evaluate().hits,expected.hits);
    assert.equal(m.evaluate().mae,expected.mae);
    m.train();assert.equal(m.trials,241);
  }
});
