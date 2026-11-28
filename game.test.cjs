const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Run the actual game in a small DOM/canvas fixture. Inspection is injected only
// into this in-memory copy so the shipped game has no debug controls.
function load(width=1440,height=850) {
  const nodes = new Map();
  const context = new Proxy({}, {get:(_,key)=>key==='createLinearGradient'?()=>({addColorStop(){}}):()=>{},set:()=>true});
  function element(){return {textContent:'',style:{},classList:{add(){},remove(){}},replaceChildren(){},append(){},setAttribute(){},blur(){},querySelector(){return element();},getContext(){return context;},setPointerCapture(){}};}
  const sandbox={console,innerWidth:width,innerHeight:height,devicePixelRatio:1,requestAnimationFrame(){},addEventListener(){},localStorage:{getItem(){return null;},setItem(){}},document:{getElementById(id){if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);},querySelector(){return element();},createElement:element,addEventListener(){}},window:{}};
  let source=fs.readFileSync(require.resolve('./game.js'),'utf8');
  const at=source.lastIndexOf('})();');
  source=source.slice(0,at)+`globalThis.probe={beginWalk,jump,update,collides,spawnPattern,frame,stageFor,stages,animateObstacle,recoveryWindow,rageLevel,paceAt,
    get:()=>({state,distance,speed,stageIndex,ducking,jumps,y,unit,obstacles,nextSpawn,tutorialType,gaitPhase,px:playerX()}),
    set:(v)=>{if('distance'in v)distance=v.distance;if('y'in v)y=v.y;if('ducking'in v)ducking=v.ducking;if('jumps'in v)jumps=v.jumps;if('nextSpawn'in v)nextSpawn=v.nextSpawn;if('obstacles'in v)obstacles=v.obstacles;if('time'in v)animationTime=v.time;}};`+source.slice(at);
  vm.runInNewContext(source,sandbox);return sandbox.probe;
}
test('distance unlocks nine stages and introduces the new hazard first',()=>{
  const g=load();g.beginWalk();
  for(const [meters,index,type,count,first] of [[60,1,'crate',1,'crate'],[140,2,'pit',1,'pit'],[240,3,'bird',1,'bird'],[380,4,'pair',2,'rock'],[520,5,'saw',1,'saw'],[700,6,'spikes',1,'spikes'],[900,7,'triple',3,'rock'],[1200,8,'gauntlet',3,'pit']]){
    assert.equal(g.stageFor(meters-.01),index-1);assert.equal(g.stageFor(meters),index);
    g.set({distance:meters,obstacles:[],nextSpawn:0});g.update(.01);
    assert.equal(g.get().stageIndex,index);assert.equal(g.get().tutorialType,type);assert.ok(g.get().nextSpawn>2);
    g.set({nextSpawn:0});g.update(.01);
    assert.equal(g.get().obstacles.length,count);
    assert.equal(g.get().obstacles[0].type,first);
  }
});
test('ground obstacles, gaps and birds use their distinct collision rules',()=>{
  const g=load();g.beginWalk();const x=g.get().px;
  assert.ok(g.collides({type:'crate',x,width:48,height:78,bottom:0}));
  g.set({y:100});assert.equal(g.collides({type:'crate',x,width:48,height:78,bottom:0}),false);
  const pit={type:'pit',x,width:130,height:0,bottom:0};
  assert.equal(g.collides(pit),false);g.set({y:0});assert.ok(g.collides(pit));
  assert.equal(g.collides({...pit,x:x+100}),false);
  const bird={type:'bird',x,width:44,height:27,bottom:72};
  assert.ok(g.collides(bird));g.set({ducking:true});assert.equal(g.collides(bird),false);
  g.set({ducking:false,y:110});assert.equal(g.collides(bird),false);
});
test('jump limit, landing and a fresh run reset all progression',()=>{
  const g=load();g.beginWalk();g.jump();g.jump();g.jump();assert.equal(g.get().jumps,2);
  for(let i=0;i<90;i++)g.update(1/60);
  assert.equal(g.get().y,0);assert.equal(g.get().jumps,0);
  g.set({distance:400,ducking:true});g.update(.01);g.beginWalk();
  assert.equal(g.get().distance,0);assert.equal(g.get().stageIndex,0);assert.equal(g.get().ducking,false);assert.equal(g.get().obstacles.length,0);assert.equal(g.get().tutorialType,null);
});
test('patterns reserve a landing window and remain playable on narrow screens',()=>{
  for(const width of [360,700,1440]){
    const g=load(width);g.beginWalk();g.set({distance:800});g.update(.01);g.set({obstacles:[]});
    for(const type of ['rock','log','crate','pit','bird','pair','saw','spikes','longpit','triple','switchback','gauntlet']){
      g.set({obstacles:[]});g.spawnPattern(type);const s=g.get();
      assert.ok(s.nextSpawn>=.62);assert.ok(s.obstacles[0].x-s.px>=s.speed*s.unit*1.64);
      assert.ok(s.speed<=1500);g.frame(100); // exercise all obstacle render branches
    }
  }
});
test('a grounded player loses when entering a gap',()=>{
  const g=load();g.beginWalk();g.set({obstacles:[{type:'pit',x:g.get().px,width:130,height:0,bottom:0}]});g.update(.001);assert.equal(g.get().state,'over');
});
test('spikes telegraph before activation and only hurt while extended',()=>{
  const g=load();g.beginWalk();const o={type:'spikes',x:g.get().px,width:76,height:0,bottom:0,phase:0};
  g.set({time:.2});g.animateObstacle(o);assert.equal(o.active,false);assert.equal(g.collides(o),false);
  g.set({time:.7});g.animateObstacle(o);assert.equal(o.warning,true);assert.equal(o.active,false);assert.equal(g.collides(o),false);
  g.set({time:1.3});g.animateObstacle(o);assert.equal(o.active,true);assert.ok(g.collides(o));
  g.set({y:90});assert.equal(g.collides(o),false);
  g.set({time:2.0,y:0});g.animateObstacle(o);assert.equal(o.active,false);assert.equal(g.collides(o),false);
});
test('moving saws alternate between jump and duck clearance',()=>{
  const g=load();g.beginWalk();const o={type:'saw',x:g.get().px,width:48,height:48,bottom:0,phase:0};
  g.set({time:Math.PI/2/2.7});g.animateObstacle(o);assert.equal(o.bottom,98);assert.equal(g.collides(o),false);
  g.set({time:Math.PI*1.5/2.7});g.animateObstacle(o);assert.equal(o.bottom,2);assert.ok(g.collides(o));
  g.set({y:60});assert.equal(g.collides(o),false);
  g.set({time:0,y:0,ducking:true});g.animateObstacle(o);assert.equal(g.collides(o),false);
});
test('late game escalates speed and density without shrinking recovery below its floor',()=>{
  const g=load(1920);g.beginWalk();let priorSpeed=0,priorRecovery=2;
  for(const meters of [380,520,700,900,1200,1400,1800,3000,10000]){
    g.set({distance:meters,obstacles:[],nextSpawn:100});g.update(.001);const s=g.get();
    assert.ok(s.speed>=priorSpeed);assert.ok(s.speed<=1500);assert.ok(g.recoveryWindow()<=priorRecovery);assert.ok(g.recoveryWindow()>=.62);
    priorSpeed=s.speed;priorRecovery=g.recoveryWindow();
  }
  assert.ok(g.rageLevel()>1);g.beginWalk();assert.equal(g.rageLevel(),0);assert.equal(g.recoveryWindow(),1.75);
});
test('long gaps fit within double jump range, and mixed hazards have room to land',()=>{
  for(const viewport of [360,960,1920]){
    const g=load(viewport);g.beginWalk();g.set({distance:1600});g.update(.001);g.set({obstacles:[]});g.spawnPattern('gauntlet');
    const s=g.get(),[pit,bird,saw]=s.obstacles;
    assert.ok(pit.width/s.speed<=.58);assert.equal(bird.type,'bird');assert.equal(saw.type,'saw');
    const pitExit=(pit.x+pit.width*s.unit/2-s.px)/(s.speed*s.unit);
    const birdEntry=(bird.x-bird.width*s.unit/2-s.px)/((s.speed+45)*s.unit);
    assert.ok(birdEntry-pitExit>.6,'landing before ducking needs room');
    const birdExit=(bird.x+bird.width*s.unit/2-s.px)/((s.speed+45)*s.unit);
    const sawEntry=(saw.x-saw.width*s.unit/2-s.px)/((s.speed+65)*s.unit);
    assert.ok(sawEntry-birdExit>.6,'duck then jump needs room');
  }
});
test('running speed and gait accelerate with distance on desktop and mobile',()=>{
  for(const width of [360,960,1920]){
    const g=load(width);g.beginWalk();const startingSpeed=g.get().speed;let previousSpeed=0;
    for(const meters of [0,100,300,600,1000,1500,2000]){
      g.set({distance:meters,obstacles:[],nextSpawn:100});const before=g.get().gaitPhase;g.update(.01);const s=g.get();
      assert.ok(s.speed>previousSpeed);assert.ok(s.gaitPhase>before);
      assert.ok(Math.abs((s.gaitPhase-before)/.01-11*s.speed/startingSpeed)<.0001);
      previousSpeed=s.speed;
    }
    assert.ok(g.get().speed>startingSpeed*3);g.beginWalk();assert.equal(g.get().speed,startingSpeed);assert.equal(g.get().gaitPhase,0);
  }
});
