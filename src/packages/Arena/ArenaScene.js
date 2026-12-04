class ArenaScene {
    static async prepare(room, signal) {
        const world=new THREE.Scene();
        const steps=Arena_buildHall(world,room);
        let complete=false;
        try {
            let deadline=performance.now()+5;
            while (!signal.aborted) {
                const step=steps.next();
                if (step.done) {complete=true;return {world,hall:step.value};}
                if (performance.now()>=deadline) {
                    if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
                    else await new Promise(resolve=>setTimeout(resolve,0));
                    deadline=performance.now()+5;
                }
            }
            return null;
        } finally {
            steps.return();
            if (!complete) Arena_disposeObject(world);
        }
    }
    constructor(field, screen, people, selectBlock, prepared) {
        this.field=field; this.screen=screen; this.people=people; this.selectBlock=selectBlock;
        this.events=new AbortController(); this.near=new Map(); this.actions=new Map();
        this.seat=null; this.mode="overview"; this.orbit=.38; this.elevation=.69; this.distance=157;
        this.zoom=68; this.face=0; this.ratio=Math.min(window.devicePixelRatio||1,1.2);
        this.world=prepared.world;
        try {
            this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
            this.renderer.setClearColor(0x080e18); this.renderer.setPixelRatio(this.ratio);
            Arena_lighting(this.world);
            this.camera=new THREE.PerspectiveCamera(52,1,.08,500);
            this.clip=new THREE.Matrix4(); this.corners=[new THREE.Vector4(),new THREE.Vector4(),new THREE.Vector4()];
            this.hall=prepared.hall; this.hall.roof.material.opacity=0; this.hall.roof.visible=false;
            this.positions=new Map();this.indices=new Map();this.ids=[];
            this.makeCrowd();
            this.draw=this.draw.bind(this);
            field.appendChild(this.renderer.domElement);
            this.renderer.domElement.className="ex-arena-world";
            this.bindVideo(screen.querySelector("video"));
            this.observe=new ResizeObserver(()=>this.resize()); this.observe.observe(field);
            this.resize();
        } catch(error) {this.dispose();throw error;}
    }
    makeCrowd() {
        const geo=new THREE.BufferGeometry(), count=Arena_catalog().capacity;
        this.attributes={};
        for(const [name,size] of [["position",3],["color",3],["animation",2],["scarfColor",3],["glowColor",3]]) {
            const attr=new THREE.BufferAttribute(new Float32Array(count*size),size).setDynamic(true);
            geo.addAttribute(name,attr); this.attributes[name]=attr;
        }
        geo.setDrawRange(0,0);
        this.uniforms={scale:{value:500},now:{value:0},wave:{value:-20},angle:{value:0},direction:{value:1}};
        const material=new THREE.ShaderMaterial({uniforms:this.uniforms,vertexShader:`
            attribute vec3 color; attribute vec2 animation;
            attribute vec3 scarfColor,glowColor;
            varying vec3 glow; varying float sway,pixel;
            uniform float scale,now,wave,angle,direction; varying vec3 shirt,scarf; varying float lift,motion;
            void main(){
                float delta=mod(direction*(atan(position.x,position.z)-angle)+6.2831853,6.2831853);
                float phase=(now-wave)-delta/1.05;
                float rise=max(0.,1.-abs(phase-.3)/.3);
                float age=now-animation.x;
                lift=(age>=0. && age<1.9)?animation.y:0.; motion=lift>1.5?sin(clamp(age/.32,0.,1.)*1.57):(.5+.5*cos(age*18.)); scarf=scarfColor;
                vec4 mv=modelViewMatrix*vec4(position+vec3(0.,.38*rise,0.),1.);
                gl_Position=projectionMatrix*mv;
                gl_PointSize=clamp(scale/max(.1,-mv.z),2.,48.); shirt=color;
                pixel=1./gl_PointSize; glow=glowColor;
                sway=sin(now*2.4+position.x*2.9+position.z*1.3);
            }`,fragmentShader:`
            varying vec3 shirt,scarf; varying float lift,motion;
            varying vec3 glow; varying float sway,pixel;
            void main(){
                vec2 p=gl_PointCoord; vec3 col=shirt;
                if(lift<.5 && p.x>.48){
                    vec2 hand=vec2(.69,.40),rod=vec2(.09+.16*sway,-.33);
                    vec2 v=p-hand;
                    float d=length(v-rod*clamp(dot(v,rod)/dot(rod,rod),0.,1.));
                    float width=max(.035,pixel*.48);
                    if(d<width*2.){
                        float core=1.-smoothstep(width*.36,width*1.15,d);
                        gl_FragColor=vec4(mix(glow*.48,glow*.76+vec3(.24),core),1.);return;
                    }
                }
                if(distance(p,vec2(.5,.24))<.18) col=vec3(.81,.63,.49);
                else if(lift>1.5 && abs(p.y-(.45-.34*motion))<.055 && abs(p.x-.5)<.43) col=scarf;
                else if(lift>.5 && abs(abs(p.x-.5)-(.15+.18*motion))<.06 && p.y>.25 && p.y<.56) col=vec3(.81,.63,.49);
                else if(p.y<.39||p.y>.86||abs(p.x-.5)>.28) discard;
                gl_FragColor=vec4(col*vec3(.55,.61,.69),1.);
            }`});
        this.crowd=new THREE.Points(geo,material); this.crowd.frustumCulled=false;this.world.add(this.crowd);
        this.crowdDirty=true;
    }
    bind(stage) {
        this.events.abort();
        this.events=new AbortController();
        this.drag=null;
        const opts={signal:this.events.signal}, f=this.field;
        const cameraTarget=target=>this.mode!=="focus" && (f.contains(target) ||
            (this.screen.contains(target) && !target.closest("#js-player-controlbar")));
        stage.addEventListener("pointerdown",e=>{
            if(!e.isPrimary||e.button!==0||!cameraTarget(e.target))return;
            const pickSeat=f.contains(e.target);
            if(!pickSeat){e.preventDefault();e.stopPropagation();}
            this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,pickSeat};
            f.setPointerCapture(e.pointerId);
        },{capture:true,...opts});
        f.addEventListener("pointermove",e=>{
            if(this.drag?.id!==e.pointerId)return;
            const dx=e.clientX-this.drag.x,dy=e.clientY-this.drag.y;
            if(!this.drag.moved && Math.abs(dx)+Math.abs(dy)<3)return;
            this.drag.x=e.clientX;this.drag.y=e.clientY;this.drag.moved=true;
            if(this.mode==="overview"){
                this.orbit+=dx*.006;this.elevation=Math.max(.28,Math.min(1.48,this.elevation-dy*.005));
            } else {this.yaw-=dx*.005;this.pitch=Math.max(-1.18,Math.min(1.22,this.pitch-dy*.005));}
            this.invalidate();
        },opts);
        f.addEventListener("pointerup",e=>{
            if(this.drag?.id!==e.pointerId)return;
            if(this.drag.pickSeat && !this.drag.moved && this.mode==="overview") {
                const rect=f.getBoundingClientRect(),ray=new THREE.Raycaster();
                ray.setFromCamera(new THREE.Vector2(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height),this.camera);
                const hit=ray.intersectObjects(this.hall.pickTargets)[0];
                if(hit)this.selectBlock(hit.object.userData.section);
            }
            this.drag=null;
        },opts);
        f.addEventListener("lostpointercapture",e=>{if(this.drag?.id===e.pointerId)this.drag=null;},opts);
        stage.addEventListener("wheel",e=>{
            if(!cameraTarget(e.target))return;
            e.preventDefault();e.stopPropagation();
            if(this.mode==="overview") this.distance=Math.max(80,Math.min(245,this.distance+Math.sign(e.deltaY)*6));
            else this.zoom=Math.max(29,Math.min(78,this.zoom+Math.sign(e.deltaY)*3));
            this.invalidate();
        },{passive:false,capture:true,...opts});
        document.addEventListener("visibilitychange",()=>{if(!document.hidden)this.invalidate();},opts);
    }
    view(mode,seat=null) {
        if(this.mode===mode && this.seat===seat)return;
        if(this.last)this.transition={start:performance.now(),p:this.camera.position.clone(),q:this.camera.quaternion.clone(),fov:this.camera.fov};
        this.mode=mode; this.seat=seat;
        if(seat!==null) {
            this.point=Arena_catalog().seat(seat);
            this.yaw=this.point.angle;
            this.face=(Math.round(this.yaw/(Math.PI/2))+4)%4;
            const mid=Arena_facePoint(this.face,0,ArenaDisplay.y);
            this.yaw=Math.atan2(this.point.x-mid[0],this.point.z-mid[2]);
            const screenPitch=Math.atan2(mid[1]-this.point.y-1.65,Math.hypot(this.point.x-mid[0],this.point.z-mid[2]));
            this.pitch=mode==="seat"?Math.max(-.13,Math.min(.18,screenPitch*.34-.035)):screenPitch-.05;
        }
        this.detailOrigin=null;this.crowdDirty=true; this.invalidate();
    }
    updateDetail() {
        const camera=this.camera, scale=this.height/(2*Math.tan(camera.fov*Math.PI/360));
        if(this.detailOrigin && this.detailOrigin.distanceToSquared(camera.position)<1 && this.detailScale===scale)return;
        this.detailOrigin=camera.position.clone();this.detailScale=scale;
        const fineRange=this.lowDetail?10:16;
        for (const bank of this.hall.seatBanks) {
            const distance=Math.max(1,camera.position.distanceTo(bank.bounds.center)-bank.bounds.radius);
            const detailed=this.mode!=="overview" && this.mode!=="focus" && distance<fineRange;
            bank.detail.visible=detailed;
            bank.ribbon.visible=!detailed && .56*scale/distance<1.6;
            bank.medium.visible=!detailed && !bank.ribbon.visible;
            if (!detailed) continue;
            for (const part of bank.parts) {
                const d=Math.max(1,camera.position.distanceTo(part.sphere.center)-part.sphere.radius);
                const fine=d<fineRange && .56*scale/d>10;
                if (fine && !part.fine) bank.detail.add(part.fine=part.makeFine());
                if (part.fine) part.fine.visible=fine;
                part.medium.visible=!fine;
            }
        }
    }
    location(id) {
        if(!this.positions.has(id))this.positions.set(id,Arena_catalog().seat(id));
        return this.positions.get(id);
    }
    writeFar(i,id,profile){
        const p=this.location(id),attr=this.attributes,tint=this.tint || (this.tint=new THREE.Color()),palette=Arena_catalog().palette;
        this.indices.set(id,i);this.ids[i]=id;
        attr.position.setXYZ(i,p.x,p.y+.88,p.z);
        tint.setHex(palette.scarf[profile.scarf]);attr.scarfColor.setXYZ(i,tint.r,tint.g,tint.b);
        tint.setHex(ArenaGlowColors[profile.scarf]);attr.glowColor.setXYZ(i,tint.r,tint.g,tint.b);
        tint.setHex(palette.jersey[profile.jersey]);attr.color.setXYZ(i,tint.r,tint.g,tint.b);
        const action=this.actions.get(id);
        attr.animation.setXY(i,action?.start??-20,action?.kind==="scarf"?2:1);
    }
    changed(ids){
        if(!ids || this.crowdDirty || ids.some(id=>{
            const p=this.location(id);
            return this.near.has(id) || (this.seat!==null && Math.hypot(this.point.x-p.x,this.point.z-p.z)<7);
        })){
            this.crowdDirty=true;this.invalidate();return;
        }
        for(const id of ids){
            const profile=this.people.get(id);
            let index=this.indices.get(id);
            if(profile){
                if(index===undefined)index=this.ids.length;
                this.writeFar(index,id,profile);
            }else{
                this.actions.delete(id);
                if(index===undefined)continue;
                this.indices.delete(id);
                const last=this.ids.pop();
                if(last===id)continue;
                const moved=this.people.get(last);
                if(!moved){this.crowdDirty=true;break;}
                this.writeFar(index,last,moved);
            }
            for(const name of Object.keys(this.attributes))this.dirtyRange(name,index);
        }
        this.crowd.geometry.setDrawRange(0,this.ids.length);this.invalidate();
    }
    resetEffects(){
        this.actions.clear();this.uniforms.wave.value=-20;
        this.until=0;this.crowdDirty=true;this.invalidate();
    }
    effect(id,kind,age=0,direction=1) {
        const start=(performance.now()-age)/1000;
        if(kind==="wave"){
            this.uniforms.wave.value=start;this.uniforms.angle.value=this.location(id).angle;
            this.uniforms.direction.value=direction===-1?-1:1;
        }else{
            this.actions.set(id,{kind,start});
            const i=this.indices.get(id);
            if(i!==undefined){
                this.attributes.animation.setXY(i,start,kind==="scarf"?2:1);
                this.dirtyRange("animation",i);
            }
        }
        this.until=Math.max(this.until||0,(start+(kind==="wave"?7:2))*1000);
        if(!this.frame && !this.closed && !document.hidden)this.frame=requestAnimationFrame(this.draw);
    }
    dirtyRange(name,index){
        const a=this.attributes[name],r=a.updateRange,offset=index*a.itemSize;
        const end=Math.max(offset+a.itemSize,r.count>0?r.offset+r.count:0);
        r.offset=r.count>0?Math.min(r.offset,offset):offset;
        r.count=end-r.offset;a.needsUpdate=true;
    }
    rebuildCrowd() {
        const near=new Map();
        if(this.seat!==null && ["seat","first","preview"].includes(this.mode)){
            const closest=[];
            for(const id of this.people.keys()){
                if(this.mode==="first" && id===this.seat)continue;
                const p=this.location(id);
                const distance=(this.point.x-p.x)**2+(this.point.z-p.z)**2;
                if(distance<49)closest.push({id,distance});
            }
            closest.sort((a,b)=>a.distance-b.distance);
            for(const {id,distance} of closest.slice(0,this.lowDetail?6:14)){
                // In eye-level views, immediate neighbours wave closer to their torso.
                const eyeLevel=this.mode==="first" || this.mode==="preview";
                near.set(id,eyeLevel?1-THREE.Math.smoothstep(distance,.85**2,1.55**2):0);
            }
        }
        for(const [id,rig] of this.near) if(!near.has(id)||this.people.get(id)!==rig.profile) {
            Arena_disposeObject(rig.root);this.near.delete(id);
        }
        this.indices.clear();this.ids.length=0;
        let i=0;
        const attr=this.attributes;
        for(const [id,profile] of this.people) {
            if(near.has(id)){
                if(!this.near.has(id)){
                    const p=this.location(id);
                    const actor=Arena_actor(profile,true); actor.profile=profile;
                    actor.root.position.set(p.x,p.y,p.z);actor.root.rotation.y=p.angle+Math.PI;
                    this.world.add(actor.root);this.near.set(id,actor);
                }
                this.near.get(id).closeSeat=near.get(id);
            } else if (!(id===this.seat&&this.mode==="first")){
                this.writeFar(i++,id,profile);
            }
        }
        for(const a of Object.values(attr)) { a.updateRange.offset=0;a.updateRange.count=Math.max(i*a.itemSize,1);a.needsUpdate=true; }
        this.crowd.geometry.setDrawRange(0,i); this.crowdDirty=false;
    }
    resize() {
        const width=Math.max(1,this.field.clientWidth),height=Math.max(1,this.field.clientHeight);
        if(width===this.width && height===this.height)return;
        this.width=width;this.height=height;this.sizeDirty=true;this.camera.aspect=width/height;
        this.invalidate();
    }
    cameraPosition() {
        const cam=this.camera;
        cam.near=.08;
        cam.fov=this.mode==="overview"?48:this.zoom;
        if(this.mode==="overview"){
            const r=this.distance*Math.max(1,1.38/cam.aspect), a=this.orbit, e=this.elevation;
            cam.position.set(r*Math.cos(e)*Math.sin(a),7+r*Math.sin(e),r*Math.cos(e)*Math.cos(a));
            cam.lookAt(new THREE.Vector3(0,8,0));
            this.face=(Math.round(a/(Math.PI/2))%4+4)%4;
        } else if(this.mode==="focus"){
            const w=Math.min(this.width*.96,(this.height-106)*16/9);
            const d=ArenaDisplay.width*this.height/(2*Math.max(100,w)*Math.tan(cam.fov*Math.PI/360));
            cam.position.fromArray(Arena_facePoint(this.face,0,ArenaDisplay.y,d));
            cam.lookAt(new THREE.Vector3(...Arena_facePoint(this.face,0,ArenaDisplay.y)));
        } else {
            const p=this.point, a=this.yaw, first=this.mode==="first"||this.mode==="preview";
            const back=first?0:2.45,side=first?0:.68;
            cam.position.set(p.x+Math.sin(a)*back+Math.cos(a)*side,p.y+(first?1.35:1.64),p.z+Math.cos(a)*back-Math.sin(a)*side);
            cam.rotation.set(this.pitch,this.yaw,0,"YXZ");
            // The shoulder camera sits in the next row. Clip the intervening
            // chair backs and risers just behind the fan, including while orbiting.
            if(!first)cam.near=Math.max(.08,back*Math.cos(this.pitch)-.54*Math.sin(this.pitch)-.42);
        }
        if(this.transition){
            const t=Math.min(1,(performance.now()-this.transition.start)/350),mix=t*t*(3-2*t);
            cam.position.lerp(this.transition.p,1-mix);
            cam.quaternion.slerp(this.transition.q,1-mix);
            cam.fov+=(this.transition.fov-cam.fov)*(1-mix);
            if(t===1)this.transition=null;
        }
        this.updateDetail();
        cam.updateProjectionMatrix();cam.updateMatrixWorld();cam.matrixWorldInverse.getInverse(cam.matrixWorld);
        this.uniforms.scale.value=this.height*this.ratio*.68/Math.tan(cam.fov*Math.PI/360);
        this.projectScreens();
    }
    bindVideo(video){
        if(this.video===video)return;
        this.video=video;this.videoSample=null;
    }
    projectScreens(){
        this.clip.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse);
        const matrix=this.projectPlane(this.face,ArenaDisplay,1280,720);
        this.screen.style.setProperty("--ex-arena-screen-visible",matrix?"visible":"hidden");
        if(matrix)this.screen.style.setProperty("--ex-arena-projection",matrix);
    }
    projectPlane(face,s,width,height) {
        const coords=[[-s.width/2,s.y+s.height/2],[s.width/2,s.y+s.height/2],[-s.width/2,s.y-s.height/2]];
        const [a,b,c]=this.corners;
        coords.forEach(([x,y],i)=>this.corners[i].set(...Arena_facePoint(face,x,y,s.offset??.07),1).applyMatrix4(this.clip));
        const visible=Math.min(a.w,b.w,c.w,b.w+c.w-a.w)>.12;
        if(!visible)return null;
        for(const p of this.corners){p.x=(p.x+p.w)*this.width/2;p.y=(p.w-p.y)*this.height/2;}
        const m=[(b.x-a.x)/width,(b.y-a.y)/width,0,(b.w-a.w)/width,
            (c.x-a.x)/height,(c.y-a.y)/height,0,(c.w-a.w)/height,0,0,1,0,a.x,a.y,0,a.w];
        return "matrix3d("+m.map(v=>v/a.w).join(",")+")";
    }
    invalidate() {
        this.dirty=true;
        if(!this.frame&&!this.closed&&!document.hidden)this.frame=requestAnimationFrame(this.draw);
    }
    updateRenderQuality(now) {
        const dt=now-this.last;
        this.slow=(this.wasAnimating||this.drag?.moved)&&dt>24&&dt<130?(this.slow||0)+1:Math.max(0,(this.slow||0)-1);
        let videoUnderLoad=false;
        if(now-(this.sampleTime||0)>1500 && this.video?.getVideoPlaybackQuality){
            const sample=this.video.getVideoPlaybackQuality(), old=this.videoSample;
            if(old){
                const frames=sample.totalVideoFrames-old.totalVideoFrames;
                const drops=sample.droppedVideoFrames-old.droppedVideoFrames;
                videoUnderLoad=frames>=20 && drops>=2 && drops/frames>.025;
            }
            this.videoSample=sample;this.sampleTime=now;
        }
        if(this.slow>14||videoUnderLoad){
            this.slow=0;
            if(now >= (this.nextQualityChange || 0) && this.ratio>.65){
                this.nextQualityChange=now+4500;
                this.lowDetail=true;this.detailOrigin=null;this.crowdDirty=true;this.dirty=true;
                this.ratio=Math.max(.65,this.ratio*.82);this.renderer.setPixelRatio(this.ratio);
            }
        }
    }
    draw(now) {
        clearTimeout(this.glowTimer);
        this.frame=0;if(this.closed||document.hidden)return;
        // Leave GPU time for the native video decoder on high refresh displays.
        if(this.last && now-this.last<15.6){this.frame=requestAnimationFrame(this.draw);return;}
        // Resizing clears WebGL's drawing buffer. Only resize in the frame that fills it.
        this.updateRenderQuality(now);
        if(this.sizeDirty){this.renderer.setSize(this.width,this.height,false);this.sizeDirty=false;}
        if(this.dirty||this.transition)this.cameraPosition();
        if(this.crowdDirty)this.rebuildCrowd();
        const seconds=now/1000;
        this.uniforms.now.value=seconds;
        const waveAge=seconds-this.uniforms.wave.value;
        const wave=angle=>Math.max(0,1-Math.abs(waveAge-(((angle-this.uniforms.angle.value)*this.uniforms.direction.value+2*Math.PI)%(2*Math.PI))/1.05-.3)/.3);
        if(this.mode!=="focus" && now >= (this.nextPlayerPose || 0)) {
            const far=this.camera.position.length()>65 || this.lowDetail;
            this.nextPlayerPose=now+(far?180:75);
            for(const {face,hands,phase} of this.hall.players){
                face.rotation.y=.10*Math.sin(seconds*.8+phase);
                face.rotation.z=-.09+.045*Math.sin(seconds*1.4+phase);
                hands[0].rotation.z=.055*Math.sin(seconds*6+phase);
                hands[1].rotation.y=.08*Math.sin(seconds*2.3+phase);
            }
        }
        for(const [id,rig] of this.near){
            const action=this.actions.get(id),age=seconds-(action?.start??-20);
            const p=this.location(id);
            rig.pose(age<1.9?action?.kind:null,age,wave(p.angle),Math.sin(seconds*2.4+p.x*2.9+p.z*1.3),rig.closeSeat);
        }
        if(waveAge<7||this.hasWave) {
            for(const [angle,strip] of this.hall.lights){
                strip.visible=wave(angle)>.08;
            }
            this.hasWave=waveAge<7;
        }
        const roof=this.hall.roof, goal=this.mode==="overview"?0:1;
        const step=Math.min(.25,Math.max(.04,(now-(this.last??now))/240));
        roof.material.opacity+=Math.sign(goal-roof.material.opacity)*Math.min(step,Math.abs(goal-roof.material.opacity));
        roof.visible=roof.material.opacity>.001;
        roof.material.transparent=roof.material.opacity<1;
        for(const panel of this.hall.feedback)panel.material.color.setHex(now<this.until?0xffbe85:0xffffff);
        this.renderer.render(this.world,this.camera);this.dirty=false;
        if(this.onFirstFrame){const ready=this.onFirstFrame;this.onFirstFrame=null;ready();}
        this.last=now;
        this.wasAnimating=!!(now<this.until||this.transition||roof.material.opacity!==goal);
        if(!this.frame && this.wasAnimating)this.frame=requestAnimationFrame(this.draw);
        else if(!this.frame && this.mode!=="focus"){
            // Idle crowd motion runs at a lower rate than camera moves and reactions.
            this.glowTimer=setTimeout(()=>{
                if(!this.closed&&!document.hidden&&!this.frame)this.frame=requestAnimationFrame(this.draw);
            },this.lowDetail || !this.people.size?185:105);
        }
    }
    dispose() {
        this.closed=true;clearTimeout(this.glowTimer);cancelAnimationFrame(this.frame);this.events.abort();this.observe?.disconnect();
        if(this.world)Arena_disposeObject(this.world);
        this.renderer?.dispose();this.renderer?.forceContextLoss?.();this.renderer?.domElement.remove();
    }
}
