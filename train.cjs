// Run the exact deployed learner and produce resumable browser checkpoints.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
require('./data/flywire.js');
require('./engine.js');
const {Circuit,Session,lessons}=FlyMath;
const results=[],trained={};
const seeds=[9139,19421,32801,43933,59801];
for(const seed of seeds){
  for(const control of [false,true]){
    const circuit=new Circuit(FLY_DATA,control,109+seeds.indexOf(seed));
    for(const key in lessons){
      const model=new Session(circuit,key,null,seed);
      const start=model.evaluate();
      for(let i=1;i<=240;i++){
        model.train();
        if(i%20===0&&seed===seeds[0]&&!control)model.evaluate();
      }
      const {hits,mae}=model.evaluate();
      assert.ok(model.weights.every(Number.isFinite));
      results.push({seed,control,shuffleSeed:control?109+seeds.indexOf(seed):null,key,trials:model.trials,
        test:model.sets.test,baselineMAE:start.mae,hits,mae});
      if(!control&&seed===seeds[0]){
        const state=model.save();
        state.cov=Buffer.from(model.cov.buffer).toString('base64');
        state.recent=state.recent.slice(0,5);
        trained[key]=state;
      }
      console.log(seed,control?'shuffle':'fly',key,hits+'/20',mae);
    }
  }
}
fs.writeFileSync(path.join(__dirname,'data/trained.js'),'globalThis.FLY_TRAINED='+JSON.stringify(trained)+';\n');
fs.writeFileSync(path.join(__dirname,'data/benchmark.json'),JSON.stringify(results,null,2)+'\n');

