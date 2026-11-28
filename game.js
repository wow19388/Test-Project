(() => {
  'use strict';
  const canvas = document.querySelector('#world'), ctx = canvas.getContext('2d');
  const $ = id => document.getElementById(id);
  const stages = [
    {at:0, name:'고요한 숲길', next:'높은 장애물 등장', hint:'SPACE 점프 · 두 번 눌러 더블 점프', types:['rock','log']},
    {at:60, name:'울퉁불퉁 오르막', next:'끊어진 길 등장', hint:'높은 나무 상자! 두 번 점프하면 여유로워요.', types:['rock','log','crate']},
    {at:140, name:'갈라진 산길', next:'낮게 나는 새 등장', hint:'끊어진 길! 땅에 닿기 전에 건너가세요.', types:['rock','crate','pit']},
    {at:240, name:'새들이 지나는 숲', next:'복합 장애물 등장', hint:'낮게 나는 새! ↓ 또는 S를 꾹 눌러 숙이세요.', types:['rock','crate','pit','bird']},
    {at:380, name:'깊은 숲의 도전', next:'추격하는 톱니 등장', hint:'연속 장애물! 더블 점프와 숙이기를 조합하세요.', types:['crate','pit','bird','pair'], unlock:'pair'},
    {at:520, name:'톱니바람 협곡', next:'분출 가시 등장', hint:'톱니가 위아래로 움직여요. 높이를 보고 점프하거나 숙이세요!', types:['crate','pit','bird','pair','saw'], unlock:'saw'},
    {at:700, name:'가시가 숨 쉬는 땅', next:'삼연속 · 장거리 함정 등장', hint:'붉은 신호 뒤 가시가 솟아요! 발판만 믿고 착지하지 마세요.', types:['saw','spikes','pit','pair','bird'], unlock:'spikes'},
    {at:900, name:'탈출 불가 지대', next:'끝없는 폭주 시작', hint:'긴 구덩이와 삼연속 장애물! 두 번째 점프를 아껴두세요.', types:['saw','spikes','longpit','triple','switchback'], unlock:'triple'},
    {at:1200, name:'한계 너머 · 폭주', next:null, hint:'구덩이 → 새 → 톱니! 착지 직후 숙이고 다음 점프를 준비하세요.', types:['saw','spikes','longpit','triple','switchback','gauntlet'], unlock:'gauntlet'}
  ];
  let stageIndex = 0, ducking = false, tutorialType = null, introGrace = 0, gaitPhase = 0;
  const viewportPace = () => Math.min(1,Math.max(.72,(w-playerX())/700));
  const paceAt = meters => Math.min(1500,290+meters*.48+Math.max(0,meters-1200)*.12)*viewportPace();
  function updatePace(){ $('pace').textContent='속도 '+(speed/(290*viewportPace())).toFixed(2)+'×'; }
  const stageFor = meters => stages.reduce((index, stage, i) => meters >= stage.at ? i : index, 0);
  function notify(title, hint, seconds = 5) { $('milestone').replaceChildren(); const strong = document.createElement('strong'), small = document.createElement('small'); strong.textContent = title; small.textContent = hint; $('milestone').append(strong, small); $('milestone').classList.add('show'); milestoneTimer = seconds; }
  const rageLevel = () => distance < 1200 ? 0 : 1+Math.floor((distance-1200)/200);
  function updateJourney() { const stage=stages[stageIndex], next=stages[stageIndex+1]; $('trailName').textContent=stage.name; $('chapter').textContent='/ '+String(stageIndex+1).padStart(2,'0'); $('mechanic').textContent=stage.hint; $('nextUnlock').textContent=next ? next.at+' m · '+stage.next : '폭주 Lv.'+rageLevel()+' · '+(1200+rageLevel()*200)+' m 다음 폭주'; $('journeyFill').style.width=next ? Math.min(100,(distance-stage.at)/(next.at-stage.at)*100)+'%' : ((distance-1200)%200/2)+'%'; $('journeyFill').style.background=stageIndex>=5?'#c64e4b':''; }
  let w, h, ground, unit, state = 'ready', previous = 0, travel = 0, distance = 0, speed = 290, nextSpawn = 1.7, obstacles = [], particles = [], jumps = 0, y = 0, vy = 0, best = 0, soundOn = false, audio, milestone = 0, milestoneTimer = 0;
  try { best = Number(localStorage.getItem('everwalk-best')) || 0; } catch {}
  $('best').textContent = best;
  function resize() {
    w = innerWidth; h = innerHeight; unit = Math.max(.65, Math.min(1.2, h / 850)); ground = h * .755;
    const dpr = Math.min(devicePixelRatio || 1, 2); canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  addEventListener('resize', resize); resize();
  const playerX = () => w < 700 ? w * .25 : w * .29;
  function tone(freq, duration = .1) { if (!soundOn) return; try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); const o = audio.createOscillator(), gain = audio.createGain(); o.connect(gain); gain.connect(audio.destination); o.frequency.setValueAtTime(freq, audio.currentTime); o.frequency.exponentialRampToValueAtTime(freq * .65, audio.currentTime + duration); gain.gain.setValueAtTime(.045, audio.currentTime); gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + duration); o.start(); o.stop(audio.currentTime + duration); } catch {} }
  function reset() { travel = 0; distance = 0; y = 0; vy = 0; jumps = 0; speed = 290; nextSpawn = 1.7; obstacles = []; particles = []; milestone = 0; $('distance').textContent = '0'; $('milestone').classList.remove('show'); state = 'playing'; $('overlay').classList.add('hidden'); $('pause').textContent = 'Ⅱ'; $('pause').setAttribute('aria-label', '일시정지'); }
  const baseReset = reset;
  function beginWalk() { stageIndex=0; ducking=false; tutorialType=null; introGrace=0; milestoneTimer=0; gaitPhase=0; baseReset(); speed=paceAt(0); updateJourney(); updatePace(); }
  function jump() { if (state === 'ready' || state === 'over') return beginWalk(); if (state !== 'playing' || jumps >= 2) return; ducking=false; vy = (jumps === 0 ? -660 : -570) * unit; jumps++; tone(jumps === 1 ? 580 : 780); for (let i = 0; i < 6; i++) particles.push({x:playerX(), y:ground-y-5*unit, vx:(Math.random()-.7)*100, vy:-Math.random()*90, life:.4}); }
  function showOverlay(eyebrow, heading, description, button, hint) { $('eyebrow').textContent = eyebrow; $('heading').innerHTML = heading; $('description').innerHTML = description; $('start').innerHTML = button + ' <span>⏵</span>'; $('startHint').textContent = hint; $('overlay').classList.remove('hidden'); }
  function pause() { if (state === 'playing') { state = 'paused'; showOverlay('A MOMENT TO YOURSELF', '잠깐,<br><em>쉬어가요.</em>', '숲은 어디 가지 않아요.<br>준비되면 다시 걸어볼까요?', '계속 걷기', 'P 또는 ESC 키로 계속하기'); } else if (state === 'paused') { state = 'playing'; $('overlay').classList.add('hidden'); } $('pause').textContent = state === 'paused' ? '▷' : 'Ⅱ'; $('pause').setAttribute('aria-label', state === 'paused' ? '계속하기' : '일시정지'); }
  function gameOver() { state = 'over'; tone(180, .3); const record = Math.floor(distance); const isBest = record > best; best = Math.max(best, record); try { localStorage.setItem('everwalk-best', best); } catch {} $('best').textContent = best; showOverlay(isBest ? 'A NEW PERSONAL BEST' : 'EVERY WALK IS A NEW BEGINNING', '잘 걸었어요.<br><em>' + record + '<span style="font-size:.45em;letter-spacing:0"> m</span></em>', '작은 걸림돌도 산책의 일부니까요.<br>다시 한 걸음, 이어가 볼까요?', '다시 산책하기', 'SPACE 키로 다시 시작'); }
  $('start').onclick = () => { $('start').blur(); state === 'paused' ? pause() : beginWalk(); }; $('pause').onclick = () => { $('pause').blur(); pause(); };
  $('sound').onclick = () => { soundOn = !soundOn; $('sound').querySelector('.slash').style.display = soundOn ? 'none' : ''; $('sound').setAttribute('aria-label', soundOn ? '효과음 끄기' : '효과음 켜기'); if (soundOn) tone(660); };
  $('touchJump').onpointerdown = event => { event.preventDefault(); jump(); };
  canvas.onpointerdown = event => { event.preventDefault(); jump(); };
  $('touchDuck').onpointerdown = event => { event.preventDefault(); if(state==='playing') { ducking=true; $('touchDuck').setPointerCapture(event.pointerId); } };
  $('touchDuck').onpointerup = $('touchDuck').onpointercancel = $('touchDuck').onlostpointercapture = () => { ducking=false; };
  addEventListener('keydown', event => { if (['Space','ArrowUp','KeyW'].includes(event.code) && (state==='playing' || !['BUTTON','A'].includes(event.target.tagName))) { event.preventDefault(); if (!event.repeat) jump(); } if(['ArrowDown','KeyS'].includes(event.code)){ event.preventDefault(); if(state==='playing')ducking=true; } if (['KeyP','Escape'].includes(event.code) && !event.repeat) { ducking=false; pause(); } });
  addEventListener('keyup', event => { if(['ArrowDown','KeyS'].includes(event.code))ducking=false; });
  addEventListener('blur', () => { ducking=false; if(state==='playing')pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'playing') {ducking=false;pause();} });
  function shape(color, draw) { ctx.fillStyle = color; ctx.beginPath(); draw(); ctx.fill(); }
  function ellipse(x,y,rx,ry,color) { shape(color,()=>ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2)); }
  function hill(base, height, color, shift, period) { shape(color,()=>{ctx.moveTo(0,h);ctx.lineTo(0,base);for(let x=0;x<=w+12;x+=12)ctx.lineTo(x,base-Math.sin((x+shift)/period)*height-Math.sin((x+shift)/period*.43)*height*.45);ctx.lineTo(w,h);}); }
  function tree(x, base, size, color) { ctx.fillStyle=color;ctx.fillRect(x-size*.028,base-size*.22,size*.056,size*.25);shape(color,()=>{ctx.moveTo(x,base-size);ctx.lineTo(x-size*.26,base-size*.45);ctx.lineTo(x-size*.17,base-size*.45);ctx.lineTo(x-size*.34,base-size*.15);ctx.lineTo(x+size*.34,base-size*.15);ctx.lineTo(x+size*.17,base-size*.45);ctx.lineTo(x+size*.26,base-size*.45);}); }
  function background(time) {
    const sky=ctx.createLinearGradient(0,0,0,h);sky.addColorStop(0,'#eaf4ef');sky.addColorStop(.7,'#dfeddf');sky.addColorStop(1,'#c9d9b1');ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
    ellipse(w*.72,h*.32,62*unit,62*unit,'#edbb8f');ellipse(w*.72,h*.32,83*unit,83*unit,'#edbb8f15');
    ctx.strokeStyle='#819d8b';ctx.lineWidth=1.2;for(let i=0;i<3;i++){let bx=w*.60+i*23+Math.sin(time*.3+i)*10,by=h*.24+i%2*12;ctx.beginPath();ctx.moveTo(bx-5,by+2);ctx.quadraticCurveTo(bx-2,by-2,bx,by+1);ctx.quadraticCurveTo(bx+3,by-2,bx+6,by+2);ctx.stroke();}
    hill(h*.61,h*.11,'#c5d9c7',travel*.08,230);hill(h*.66,h*.065,'#acc8b0',travel*.15+350,145);
    for(let i=-1;i<w/95+2;i++){const x=i*95-(travel*.22)%95;tree(x,h*.72,90*unit+(Math.sin(i*4+2)+1)*37*unit,'#94b49b');}
    hill(h*.73,h*.023,'#8ead8e',travel*.27,100);
    for(let i=-1;i<w/230+2;i++){const x=i*230-(travel*.42)%230;tree(x,h*.765,110*unit+(Math.sin(i*2)+1)*39*unit,'#739a7e');}
    ctx.fillStyle='#d6d7aa';ctx.fillRect(0,ground,w,h-ground);ctx.fillStyle='#f2e5bf';ctx.fillRect(0,ground+2,w,33*unit);ctx.fillStyle='#b3c397';ctx.fillRect(0,ground-4*unit,w,5*unit);ctx.fillStyle='#c3c99b';ctx.fillRect(0,ground+35*unit,w,3*unit);
    for(let i=-1;i<w/93+2;i++){let x=i*93-travel%93;ellipse(x,ground+18*unit,2.6*unit,1.1*unit,'#cbbd91');ellipse(x+39,ground+27*unit,1.8*unit,.8*unit,'#cbbd91');}
    for(let i=-1;i<w/67+2;i++){const x=i*67-(travel*.8)%67;const yy=ground+65*unit+((Math.sin(i*8)+1)*35)*unit;ctx.strokeStyle='#8da573';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x,yy);ctx.lineTo(x-3,yy-6*unit);ctx.moveTo(x,yy);ctx.lineTo(x+3,yy-9*unit);ctx.stroke();if(i%4===0){ellipse(x+3,yy-10*unit,2,2,'#eee7c6');}}
    if(stageIndex>=5){ctx.fillStyle=stageIndex>=7?'#292140':'#234050';ctx.globalAlpha=Math.min(.24,(stageIndex-4)*.055);ctx.fillRect(0,0,w,h);ctx.globalAlpha=1;ctx.strokeStyle='#fff8e735';ctx.lineWidth=1;for(let i=0;i<12;i++){const x=((i*157-travel*1.5)% (w+120)+w+120)%(w+120)-60;const sy=h*(.30+(i%5)*.085);ctx.beginPath();ctx.moveTo(x,sy);ctx.lineTo(x+30+stageIndex*5,sy);ctx.stroke();}}
  }
  function walker(time) { const x=playerX(), py=ground-y, phase=gaitPhase, swing=jumps? .6:Math.sin(phase)*.65;ctx.save();ctx.translate(x,py);ctx.scale(unit,unit);ellipse(0,2,25-Math.min(y/unit*.04,12),4,'#53684d25');if(ducking && !jumps)ctx.scale(1.15,.52);ctx.translate(0,jumps?0:Math.sin(phase*2)*1.3);
    ctx.lineCap='round';ctx.lineJoin='round';
    const limb=(color,width,pts)=>{ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(pts[0],pts[1]);for(let i=2;i<pts.length;i+=2)ctx.lineTo(pts[i],pts[i+1]);ctx.stroke();};
    limb('#365b52',8,[0,-30,-9-swing*13,-15,-5-swing*19,-4]);limb('#29483f',9,[2,-30,11+swing*11,-17,8+swing*19,-4]);limb('#e7dbc0',5,[-7-swing*19,-3,1-swing*19,-3]);limb('#e7dbc0',5,[6+swing*19,-3,14+swing*19,-3]);
    ctx.fillStyle='#b65e42';ctx.beginPath();ctx.roundRect(-19,-62,15,29,5);ctx.fill();ctx.fillStyle='#dc7d55';ctx.beginPath();ctx.roundRect(-11,-66,26,37,7);ctx.fill();limb('#efad7e',7,[6,-55,16+swing*9,-39,22+swing*9,-42]);limb('#936446',3,[-8,-63,-8,-35]);ellipse(3,-76,12,13,'#f0c89b');shape('#385143',()=>{ctx.moveTo(-10,-78);ctx.quadraticCurveTo(-14,-96,3,-94);ctx.quadraticCurveTo(19,-93,16,-81);ctx.lineTo(-10,-78);});limb('#385143',5,[-11,-81,24,-81]);ellipse(13,-75,1.1,1.1,'#385143');ctx.restore(); }
  function obstacle(o) { ctx.save();ctx.translate(o.x,ground);ctx.scale(unit,unit);ellipse(0,2,o.width*.65,4,'#50644923');if(o.type==='rock'){shape('#7c9180',()=>{ctx.moveTo(-o.width/2,0);ctx.lineTo(-o.width/2+3,-o.height*.65);ctx.lineTo(-6,-o.height);ctx.lineTo(o.width/2-5,-o.height*.83);ctx.lineTo(o.width/2,0);});shape('#97a58f',()=>{ctx.moveTo(-o.width/2+3,-o.height*.65);ctx.lineTo(-6,-o.height);ctx.lineTo(1,-o.height*.5);ctx.lineTo(-o.width*.1,-5);});}else{ctx.fillStyle='#996e4c';ctx.beginPath();ctx.roundRect(-o.width/2,-o.height,o.width,o.height,5);ctx.fill();ellipse(o.width/2-3,-o.height/2,7,o.height/2,'#c89c66');ellipse(o.width/2-3,-o.height/2,3,o.height/2-6,'#ae7f51');ctx.strokeStyle='#775c42';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-o.width/2+6,-o.height*.3);ctx.lineTo(o.width/2-13,-o.height*.3);ctx.stroke();}ctx.restore(); }
  const drawGroundObstacle = obstacle;
  function drawObstacle(o, time) {
    if(['rock','log'].includes(o.type))return drawGroundObstacle(o);
    ctx.save();ctx.translate(o.x,ground);ctx.scale(unit,unit);
    if(o.type==='crate') {ctx.fillStyle='#ae7950';ctx.fillRect(-o.width/2,-o.height,o.width,o.height);ctx.strokeStyle='#e0b27b';ctx.lineWidth=5;ctx.strokeRect(-o.width/2+4,-o.height+4,o.width-8,o.height-8);ctx.beginPath();ctx.moveTo(-o.width/2+6,-6);ctx.lineTo(o.width/2-6,-o.height+6);ctx.stroke();}
    if(o.type==='pit') {ctx.fillStyle='#3c5449';ctx.fillRect(-o.width/2,-4,o.width,42);ctx.fillStyle='#29453e';ctx.fillRect(-o.width/2+8,5,o.width-16,30);ctx.fillStyle='#c2c69a';ctx.fillRect(-o.width/2-5,-4,6,43);ctx.fillRect(o.width/2-1,-4,6,43);ctx.fillStyle='#f0c576';ctx.fillRect(-o.width/2-12,-19,5,17);ctx.fillRect(o.width/2+7,-19,5,17);}
    if(o.type==='bird') {ellipse(0,2,17,3,'#53684d25');ctx.translate(0,-o.bottom-13);ellipse(0,0,18,10,'#d27452');ellipse(-13,-3,8,8,'#345d54');shape('#e9b768',()=>{ctx.moveTo(-19,-4);ctx.lineTo(-28,0);ctx.lineTo(-18,2);});ctx.strokeStyle='#345d54';ctx.lineWidth=7;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(12,-10-Math.sin(time*15)*12);ctx.stroke();ellipse(-15,-5,1.5,1.5,'#fff3d8');}
    if(o.type==='saw'){ellipse(0,3,22,4,'#35494030');ctx.translate(0,-o.bottom-o.height/2);ctx.rotate(time*7);shape('#506975',()=>{for(let i=0;i<32;i++){const angle=i*Math.PI/16,r=i%2?20:29;ctx.lineTo(Math.cos(angle)*r,Math.sin(angle)*r);}});ellipse(0,0,15,15,'#aec0ba');ellipse(0,0,7,7,'#cf6651');}
    if(o.type==='spikes'){ctx.fillStyle='#6c6861';ctx.fillRect(-o.width/2,-3,o.width,8);if(o.warning){ctx.fillStyle='#df7554';ctx.fillRect(-o.width/2,-8,o.width,4);}for(let i=0;i<4;i++){const x=-o.width/2+i*o.width/4;shape(o.active?'#b64e4b':'#879283',()=>{ctx.moveTo(x,0);ctx.lineTo(x+o.width/8,-Math.max(6,o.height));ctx.lineTo(x+o.width/4,0);});}ellipse(0,12,3,3,o.active?'#bd4645':o.warning?'#e89d53':'#90a17e');}
    ctx.restore();
    if(o.type==='bird' && o.x>playerX()+45*unit && o.x<w-10){ctx.font='bold '+Math.max(12,12*unit)+'px sans-serif';ctx.fillStyle='#8c553c';ctx.textAlign='center';ctx.fillText('↓ 숙이기',o.x,ground-125*unit);ctx.textAlign='start';}
    if(['saw','spikes','pit'].includes(o.type) && o.x>playerX()+60*unit && o.x<w-20){ctx.font='bold '+Math.max(12,12*unit)+'px sans-serif';ctx.fillStyle='#924e42';ctx.textAlign='center';ctx.fillText(o.type==='saw'?'! 이동하는 톱니':o.type==='pit'?(o.width>175?'! 긴 구덩이':''):(o.warning?'! 곧 분출':o.active?'! 가시 분출':''),o.x,ground-(o.type==='saw'?160:90)*unit);ctx.textAlign='start';}
  }
  function addObstacle(type, x) { const sizes={rock:[42,34],log:[53,40],crate:[48,78],pit:[Math.min(175,110+(speed-290)*.2),0],longpit:[Math.min(280,speed*.58),0],bird:[44,27],saw:[48,48],spikes:[76,0]};const [width,height]=sizes[type];const o={type:type==='longpit'?'pit':type,x,width,height,bottom:type==='bird'?72:0,phase:Math.random()*Math.PI*2,active:false,warning:false};animateObstacle(o);obstacles.push(o);return width; }
  function animateObstacle(o){
    if(o.type==='saw')o.bottom=50+Math.sin(animationTime*(2.7+Math.min(1.8,rageLevel()*.07))+o.phase)*48;
    if(o.type==='spikes'){const period=2.2-Math.min(.35,rageLevel()*.015),phase=(animationTime+o.phase)%period;o.warning=phase>=.45&&phase<1.05;o.active=phase>=1.05&&phase<period-.3;o.height=o.active?65:0;}
  }
  function spawnX(){return Math.max(w+70*unit,playerX()+speed*unit*1.65);}
  function recoveryWindow(){return stageIndex>=8 ? Math.max(.62,.76-rageLevel()*.014) : Math.max(.77,1.75-stageIndex*.14);}
  function spawnPattern(type) {
    const x=spawnX();
    let width;
    if(type==='pair'){addObstacle('rock',x);addObstacle('log',x+115*unit);width=168;}
    else if(type==='triple'){const step=speed*.27;addObstacle('rock',x);addObstacle('log',x+step*unit);addObstacle('rock',x+step*2*unit);width=step*2+42;}
    else if(type==='switchback'){addObstacle('crate',x);addObstacle('bird',x+speed*1.65*unit);width=speed*1.65+44;}
    else if(type==='gauntlet'){addObstacle('longpit',x);addObstacle('bird',x+speed*1.75*unit);addObstacle('saw',x+speed*3.35*unit);width=speed*3.35+48;}
    else width=addObstacle(type,x);
    nextSpawn=width/speed+recoveryWindow()+Math.random()*.3;
  }
  function collides(o) {
    const half=o.width*unit*.5, px=playerX();
    if(o.type==='spikes'&&!o.active)return false;
    if(o.type==='pit')return px>o.x-half+7*unit && px<o.x+half-7*unit && y<=3*unit;
    if(o.x-half>=px+12*unit || o.x+half<=px-11*unit)return false;
    const head=(ducking && !jumps ? 50 : 92)*unit;
    return y < (o.bottom+o.height-4)*unit && y+head > (o.bottom+4)*unit;
  }
  function update(dt) {
    speed=paceAt(distance);gaitPhase+=11*(speed/(290*viewportPace()))*dt;travel+=speed*unit*dt;distance+=speed*dt/38;$('distance').textContent=Math.floor(distance);updatePace();
    const reached=stageFor(distance);
    if(reached>stageIndex){stageIndex=reached;const unlocked=stages[reached].unlock||['','crate','pit','bird','pair'][reached];tutorialType=unlocked;nextSpawn=Math.max(nextSpawn,2.5);introGrace=5;notify(stages[reached].name+' · 새로운 기믹',stages[reached].hint,5);tone(880,.2);}
    updateJourney(); introGrace=Math.max(0,introGrace-dt);
    if(jumps){vy+=1750*unit*dt;y-=vy*dt;if(y<=0){y=0;vy=0;jumps=0;}}
    nextSpawn-=dt;
    if(nextSpawn<=0){const types=stages[stageIndex].types;let type=tutorialType || types[Math.floor(Math.random()*types.length)];
      // A new pattern waits until the previous pattern has enough separation, even after speed changes.
      const last=obstacles[obstacles.length-1];const spacing=speed*unit*recoveryWindow();
      if(!last || last.x+last.width*unit/2+spacing<spawnX()){spawnPattern(type);tutorialType=null;}else nextSpawn=.1;
    }
    for(const o of obstacles){animateObstacle(o);o.x-=(speed+(o.type==='bird'?45:o.type==='saw'?65:0))*unit*dt;if(collides(o)){gameOver();break;}}
    obstacles=obstacles.filter(o=>o.x+o.width*unit/2>-100);
    if(Math.floor(distance/100)>milestone){milestone=Math.floor(distance/100);if(introGrace<=0 && milestoneTimer<=0){notify(milestone*100+' m · 좋은 걸음이에요!',stages[stageIndex].hint,3);tone(880,.2);}}
    milestoneTimer-=dt;if(milestoneTimer<=0)$('milestone').classList.remove('show');
    for(const p of particles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=200*dt;p.life-=dt;}particles=particles.filter(p=>p.life>0);
  }
  let animationTime=0;
  function frame(timestamp){const dt=Math.min((timestamp-previous)/1000||0, .033);previous=timestamp;if(state==='playing'){animationTime+=dt;update(dt);}else if(state==='ready'){animationTime+=dt*.6;gaitPhase+=dt*6.6;}background(animationTime);obstacles.forEach(o=>drawObstacle(o,animationTime));walker(animationTime);for(const p of particles){ctx.globalAlpha=p.life/.4;ellipse(p.x,p.y,2*unit,2*unit,'#f8edcf');}ctx.globalAlpha=1;requestAnimationFrame(frame);}
  updateJourney();
  requestAnimationFrame(frame);
})();
