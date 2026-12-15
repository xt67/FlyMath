// Original procedural classroom. Units are local to the display, not anatomical scale.
(function(){
  const T=globalThis.THREE, host=document.querySelector('#stage');
  let renderer;
  try {
    renderer=new T.WebGLRenderer({antialias:true,alpha:false,canvas:document.querySelector('#world')});
  } catch(e) {
    host.classList.add('flat');
    window.lab={show(row){
      const el=document.querySelector('#fallback');
      el.textContent=row.question+(row.detail?'\n'+row.detail:' = ?');
      const sub=document.createElement('span');
      sub.textContent='Guess  '+(row.guess??'—')+'   ·   Target  '+(row.answer??'—');
      el.append(sub);
    },reset(){}};
    return;
  }
  renderer.setPixelRatio(Math.min(1.7,devicePixelRatio));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  const scene=new T.Scene(), cam=new T.PerspectiveCamera(31,2,.05,60);
  const vec=(...a)=>new T.Vector3(...a);
  scene.background=new T.Color(0x101d26);
  scene.fog=new T.FogExp2(0x101923,.041);
  function group(parent,x=0,y=0,z=0){
    const o=new T.Group();parent.add(o);o.position.set(x,y,z);return o;
  }
  const mat=(color,roughness=.6,metalness=.04)=>new T.MeshStandardMaterial({color,roughness,metalness});
  const lit=(color)=>new T.MeshBasicMaterial({color});
  function mesh(p,geo,m,x=0,y=0,z=0){
    const o=new T.Mesh(geo,m);o.position.set(x,y,z);o.castShadow=!m.transparent;o.receiveShadow=true;p.add(o);return o;
  }
  const sphere=new T.SphereGeometry(1,32,22);
  function egg(p,m,x,y,z,a,b=a,c=a){
    const o=mesh(p,sphere,m,x,y,z);o.scale.set(a,b,c);return o;
  }
  const box=(p,m,x,y,z,w,h,d)=>mesh(p,new T.BoxGeometry(w,h,d),m,x,y,z);
  function rod(p,m,a,b,r,s=r,n=10) {
    const from=vec(...a), to=vec(...b), d=to.clone().sub(from);
    const o=mesh(p,new T.CylinderGeometry(s,r,d.length(),n),m);
    o.position.copy(from.lerp(to,.5));o.quaternion.setFromUnitVectors(vec(0,1,0),d.normalize());return o;
  }
  function curve(p,m,points,r){
    const path=new T.CatmullRomCurve3(points.map(a=>vec(...a)));
    return mesh(p,new T.TubeGeometry(path,18,r,6,false),m);
  }
  const metal=mat(0x314553,.34,.63), ebony=mat(0x131d24), teal=lit(0x72f4ce), brass=mat(0xbb7740,.4,.5);
  const wall=mat(0x22333f), trim=mat(0x121c27), warm=lit(0xffc680);
  const sun=new T.DirectionalLight(0xffe4bd,2.05);
  sun.position.set(-2,6,4);sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-5,right:5,top:5,bottom:-4,near:.3,far:16});
  sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.012;sun.shadow.bias=-.0002;
  scene.add(sun,new T.HemisphereLight(0xe0f5ff,0x917251,1.22));
  function lamp(x,y,z,c,power,range){
    const o=new T.PointLight(c,power,range);o.position.set(x,y,z);scene.add(o);
  }
  lamp(2.6,3.4,-1.7,0xffad5b,18,7);lamp(-.7,2.1,.1,0x70ffde,2,3);
  lamp(-3,3,-2,0x51d4ff,9,5);
  box(scene,wall,0,2,-4.6,30,16,.1);
  for(let i=-6;i<=6;i++) box(scene,trim,i*1.55,2,-4.48,.033,10,.1);
  for(let i=0;i<4;i++) box(scene,trim,0,i*1.85,-4.48,28,.035,.11);
  // Louvered observation window and equipment behind the bench.
  box(scene,metal,2.2,2.7,-4.25,4.9,3.25,.24);
  box(scene,lit(0x2c485a),2.2,2.7,-4.08,4.68,3.05,.1);
  for(let i=0;i<14;i++) box(scene,lit(0x162632),2.2,1.25+i*.22,-3.96,4.68,.155,.2).rotation.x=-.38;
  box(scene,metal,2.3,2.7,-3.85,.08,3.12,.12);
  for(let i=-2;i<=2;i++){
    box(scene,trim,i*4,4.24,-3.45,3.5,.2,.48);
    box(scene,i===1?warm:lit(0x9de2e9),i*4,4.16,-3.22,3.3,.09,.06);
  }
  for(const x of [-4.4,-3.55,4.3,5.15]){
    box(scene,metal,x,1.38,-2.8,.8,2.8,1.05);
    for(let i=0;i<6;i++) {
      box(scene,ebony,x,.36+i*.415,-2.26,.73,.37,.04);
      box(scene,i%2?teal:warm,x-.23,.38+i*.415,-2.21,.08,.038,.02);
      box(scene,metal,x+.13,.38+i*.415,-2.21,.22,.058,.04);
    }
  }
  const desk=mat(0x494640,.56);
  box(scene,desk,0,-.11,.55,14,.22,5.4);
  box(scene,metal,0,-.27,3.2,14,.13,.11);
  for(let i=-5;i<=5;i++)box(scene,ebony,i*1.4,.001,.58,.01,.003,5.2);
  // Analog terminal with a live canvas texture
  const display=group(scene,-1.48,0,-.35);display.rotation.y=.22;
  box(display,metal,0,.06,0,1.58,.12,1);
  box(display,ebony,0,.48,-.1,.37,.91,.3);
  box(display,metal,0,1.72,-.08,3.43,2.38,.32);
  box(display,ebony,0,1.72,.09,3.32,2.28,.055);
  const board=document.createElement('canvas');board.width=1060;board.height=680;
  const ctx=board.getContext('2d'), tex=new T.CanvasTexture(board);
  tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
  mesh(display,new T.PlaneGeometry(3.14,2.01),new T.MeshBasicMaterial({map:tex}),0,1.76,.126);
  for(let j=0;j<4;j++) box(display,j===0?teal:metal,1.15+j*.1,.65,.127,.065,.026,.02);
  for(const x of [-1.57,1.57])for(const y of [.64,2.8])egg(display,metal,x,y,.128,.032);
  curve(display,ebony,[[-.1,.9,-.24],[-.64,.21,-.56],[-1.6,.04,-.38],[-2.8,.035,-1]],.039);
  const pad=group(scene,.53,0,.91);pad.rotation.y=-.18;
  box(pad,ebony,0,.06,0,.75,.12,.83);
  const keyMat=mat(0x48aa96,.4);keyMat.emissive.setHex(0x226255);
  box(pad,keyMat,0,.16,0,.57,.1,.59);
  for(let i=0;i<3;i++)box(pad,metal,0,.06,.421,.047,.02,.01).position.x=-.19+i*.08;
  const fly=group(scene,1.45,0,.49);fly.rotation.y=.32;
  const body=group(fly,0,1.21);
  const shell=mat(0x995227,.52),gold=mat(0xe29b44,.42), fur=mat(0x372419,.65), joint=mat(0x513327);
  const eyeMat=mat(0xc92e19,.26,.13);eyeMat.flatShading=true;
  const head=group(body,-.59,.33,0);
  egg(head,shell,0,0,0,.49,.53,.59);
  egg(head,gold,-.14,-.06,0,.392,.417,.52);
  // Both compound eyes use a faceted surface and a lattice of ommatidia.
  for(const side of [-1,1]){
    const eye=group(head,-.12,.052,side*.352);
    eye.rotation.y=-side*.31;eye.rotation.z=.17;
    const eyeGeo=new T.IcosahedronGeometry(1,9);
    const o=mesh(eye,eyeGeo,eyeMat);o.scale.set(.395,.465,.287);
    const dots=[];
    for(let i=0;i<1600;i++){
      const y=1-2*(i+.5)/1600,t=i*2.399963,r=Math.sqrt(1-y*y);
      dots.push(.396*r*Math.cos(t),.466*y,.288*r*Math.sin(t));
    }
    const dotGeo=new T.BufferGeometry();dotGeo.setAttribute('position',new T.Float32BufferAttribute(dots,3));
    eye.add(new T.Points(dotGeo,new T.PointsMaterial({color:0x6a2017,size:.016})));
    egg(head,fur,-.494,.12,side*.115,.082,.1,.066);
    curve(head,fur,[[-.51,.16,side*.12],[-.6,.33,side*.19],[-.71,.41,side*.26]],.012);
    for(let j=0;j<5;j++)rod(head,fur,[-.57-j*.021,.3+j*.024,side*(.173+j*.016)],[-.65-j*.02,.33+j*.031,side*(.15+j*.015)],.008,.002,5);
  }
  rod(head,joint,[-.25,-.25,0],[-.43,-.55,0],.108,.067);
  egg(head,fur,-.45,-.55,0,.087,.055,.11);
  egg(body,shell,0,.02,0,.57,.51,.51);
  egg(body,fur,.015,.205,0,.5,.359,.44);
  for(let i=0;i<86;i++){
    const a=i*2.39996,y=(i+.5)/86,r=Math.sqrt(1-y*y);
    const v=[r*Math.cos(a),y,r*Math.sin(a)];
    rod(body,fur,[v[0]*.48,.19+y*.35,v[2]*.435],[v[0]*.58+.046,.19+y*.46,v[2]*.525],.008,.001,4);
  }
  const abdomen=group(body,.19,-.076,0);abdomen.rotation.z=-.32;
  const shape=[.257,.39,.47,.48,.435,.35,.244,.13,.012];
  for(let i=0;i<shape.length-1;i++){
    const x=.183*i,mid=.115;
    const rad=shape[i]+(shape[i+1]-shape[i])*mid/.183;
    rod(abdomen,i>5?shell:gold,[x,0,0],[x+mid,0,0],shape[i],rad,36);
    rod(abdomen,fur,[x+mid,0,0],[x+.183,0,0],rad,shape[i+1],36);
  }
  const wings=[], feet=[];
  const membrane=new T.MeshPhysicalMaterial({color:0xc5f6ff,transparent:true,opacity:.4,
    roughness:.26,metalness:.21,side:T.DoubleSide,depthWrite:false});
  const vein=mat(0x78634a,.4);
  for(const side of [-1,1]){
    const wing=group(body,.07,.365,side*.28);
    wing.rotation.y=-side*.37;wing.rotation.z=.32;
    wings.push(wing);
    const contour=[[0,0],[.51,.19],[1.48,.305],[2.04,.26],[2.26,.1],[2.19,-.105],[1.7,-.29],[.96,-.29],[.31,-.14],[0,0]];
    const edge=new T.CatmullRomCurve3(contour.map(([x,y])=>vec(x,y,0)));
    const wingGeo=new T.ShapeGeometry(new T.Shape(edge.getPoints(60).map(v=>new T.Vector2(v.x,v.y))));
    mesh(wing,wingGeo,membrane);
    mesh(wing,new T.TubeGeometry(edge,50,.012,5),vein);
    for(const line of [
      [[.03,0],[.54,.09],[1.12,.1],[2.24,.06]],[[.08,.01],[.74,-.09],[1.34,-.122],[2.11,-.155]],
      [[.41,-.05],[.85,-.215],[1.12,-.29]],[[.88,.1],[1.01,-.104]],[[1.48,.08],[1.59,-.13]],[[1.1,.1],[1.36,.3]]
    ])curve(wing,vein,line.map(([x,y])=>[x,y,0]),.007);
    for(let i=0;i<3;i++){
      const root=[-.32+.33*i,1.04,side*.22];
      const knee=[[-.93,.91,.48],[-.06,.85,.8],[.94,.89,.65]][i].slice();
      const ankle=[[-1.13,.32,.49],[-.19,.13,1.07],[1.26,.14,1.02]][i].slice();
      knee[2]*=side;ankle[2]*=side;
      if(i===0&&side===1){ankle[0]=-.92;ankle[2]=.24}
      if(i===0&&side===-1)ankle[1]=.12;
      const foot=[ankle[0]-.26,i===0&&side===1?.215:.036,ankle[2]+side*.042];
      rod(fly,shell,root,knee,.077,.053);
      egg(fly,joint,...knee,.059);
      rod(fly,joint,knee,ankle,.047,.024);
      rod(fly,fur,ankle,foot,.031,.013);
      egg(fly,fur,...foot,.072,.026,.034);feet.push(foot);
      for(let k=1;k<5;k++){
        const p=ankle.map((v,j)=>v+(knee[j]-v)*k/5);
        rod(fly,fur,p,[p[0]+.047,p[1]-.06,p[2]+side*.052],.009,.001,4);
      }
    }
  }
  let yaw=0,pitch=0,down=null,zoom=1,last=-10000,active=false;
  let activity=0,balance=0,drive=0,tilt=0;
  function signal(rate,asymmetry){drive=rate;tilt=asymmetry}
  const canvas=renderer.domElement;
  canvas.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY,yaw,pitch];canvas.setPointerCapture(e.pointerId)});
  canvas.addEventListener('pointermove',e=>{
    if(!down)return;
    yaw=T.MathUtils.clamp(down[2]-(e.clientX-down[0])*.004,-.66,.66);
    pitch=T.MathUtils.clamp(down[3]+(e.clientY-down[1])*.004,-.12,.5);
  });
  canvas.addEventListener('lostpointercapture',()=>down=null);
  function reset(){yaw=pitch=0;zoom=1}
  function fit(){
    const w=host.clientWidth,h=host.clientHeight;
    renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();
  }
  new ResizeObserver(fit).observe(host);fit();
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let prev=0;
  function frame(ms){
    requestAnimationFrame(frame);
    if(!down && ms-prev<(reduce?125:33))return;
    prev=ms;
    const t=reduce?0:ms*.001,kick=reduce?0:Math.exp(-Math.max(0,ms-last)/230);
    const distance=Math.max(7.45,14.8/cam.aspect)*zoom;
    cam.position.set(.18+distance*Math.sin(yaw),1.26+distance*(.155+pitch),distance*Math.cos(yaw));
    cam.lookAt(.18,1.26,0);
    activity+=.42*((reduce?0:drive)-activity);
    balance+=.42*((reduce?0:tilt)-balance);
    body.position.y=1.21+.038*activity+.006*Math.sin(3*t);
    head.rotation.z=.29*activity;
    head.rotation.y=balance*.9;
    wings.forEach((w,i)=>{
      w.rotation.z=.30+activity*(.34+.13*Math.sin(29*t+i*.8));
      w.rotation.y=(i?-1:1)*(.37+.26*activity)+balance*.3;
    });
    keyMat.emissiveIntensity=.42+activity*2+(active?kick:0);
    renderer.render(scene,cam);
  }
  requestAnimationFrame(frame);
  function show(row,training=false){
    active=training;
    if(training)last=performance.now();
    const g=ctx.createLinearGradient(0,0,1060,680);g.addColorStop(0,'#153b3b');g.addColorStop(1,'#0b2026');
    ctx.fillStyle=g;ctx.fillRect(0,0,1060,680);
    ctx.strokeStyle='#baffff10';ctx.lineWidth=2;
    for(let i=0;i<1060;i+=53){ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,680);ctx.stroke();ctx.beginPath();ctx.moveTo(0,i);ctx.lineTo(1060,i);ctx.stroke()}
    ctx.textAlign='left';ctx.fillStyle='#95e9ce';ctx.font='bold 34px monospace';
    ctx.fillText('LESSON  /  '+row.name.toUpperCase(),60,83);
    ctx.fillStyle='#70f6c1';ctx.fillRect(60,115,940,3);
    ctx.textAlign='center';ctx.fillStyle='#f4fff9';
    ctx.font='italic bold '+(row.detail?122:162)+'px Georgia';
    ctx.fillText(row.question+(row.detail?'':' = ?'),530,row.detail?317:395,950);
    if(row.detail){ctx.font='72px Georgia';ctx.fillText(row.detail,530,422)}
    ctx.fillStyle='#092125';ctx.fillRect(45,507,970,125);
    ctx.font='bold 44px monospace';ctx.fillStyle='#a4dce4';
    ctx.fillText('GUESS  '+(row.guess??'—'),284,586);
    ctx.fillStyle=row.correct===false?'#ffb58a':'#8ef1c0';
    ctx.fillText('TARGET  '+(row.answer??'—'),761,586);
    tex.needsUpdate=true;
  }
  window.lab={show,reset,signal};
})();

