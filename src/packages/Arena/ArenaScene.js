const Arena_nearbyFlagViewers=16;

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
        this.flagSeats=new Set();this.distantFlags=[];
        this.flyKeys=new Set();this.lightSeats=new Map();this.lightRows=new Map();
        this.seat=null; this.mode="overview"; this.orbit=.38; this.elevation=.69; this.distance=157;
        this.zoom=68; this.face=0; this.ratio=Math.min(window.devicePixelRatio||1,1.2);
        this.world=prepared.world;
        try {
            this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
            this.interiorSky=new THREE.Color(0x080e18);this.exteriorSky=new THREE.Color(0x92a7b3);this.sky=this.interiorSky.clone();
            this.renderer.setClearColor(this.interiorSky); this.renderer.setPixelRatio(this.ratio);
            Arena_lighting(this.world);
            this.camera=new THREE.PerspectiveCamera(52,1,.08,500);
            this.clip=new THREE.Matrix4(); this.corners=[new THREE.Vector4(),new THREE.Vector4(),new THREE.Vector4()];
            this.hall=prepared.hall; this.hall.roof.material.opacity=0; this.hall.roof.visible=false;
            this.positions=new Map();this.indices=new Map();this.ids=[];
            this.makeCrowd();
            this.draw=this.draw.bind(this);
            this.stageHits=new Map();
            this.stageHit=this.stageHit.bind(this);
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
        for(const [name,size] of [["position",3],["color",3],["animation",2],["scarfColor",3],["glowColor",3],["figure",3],["rowPulse",1]]) {
            const attr=new THREE.BufferAttribute(new Float32Array(count*size),size).setDynamic(true);
            geo.addAttribute(name,attr); this.attributes[name]=attr;
        }
        geo.setDrawRange(0,0);
        this.uniforms={scale:{value:500},now:{value:0},wave:{value:-20},angle:{value:0},direction:{value:1},lightStart:{value:-20},lightAngle:{value:0}};
        const material=new THREE.ShaderMaterial({uniforms:this.uniforms,vertexShader:`
            attribute vec3 color; attribute vec2 animation;
            attribute vec3 scarfColor,glowColor,figure; attribute float rowPulse; varying float fitted;
            varying vec3 skin,hair; varying float front;
            varying vec3 glow; varying float sway,pixel;
            uniform float scale,now,wave,angle,direction,lightStart,lightAngle; varying vec3 shirt,scarf; varying float lift,motion;
            vec3 unpackTint(float tint){
                return vec3(floor(tint/65536.),mod(floor(tint/256.),256.),mod(tint,256.))/255.;
            }
            void main(){
                skin=unpackTint(figure.y);hair=unpackTint(figure.z);
                vec2 toEye=cameraPosition.xz-position.xz;
                front=dot(-position.xz,toEye)/max(.001,length(position.xz)*length(toEye));
                float bearing=atan(position.x,position.z);
                float delta=mod(direction*(bearing-angle)+6.2831853,6.2831853);
                float phase=(now-wave)-delta/1.05;
                float rise=max(0.,1.-abs(phase-.3)/.3);
                float age=now-animation.x;
                float duration=animation.y==3.?.72:1.9;
                lift=(age>=0. && age<duration)?animation.y:0.;
                motion=lift==3.?smoothstep(0.,.18,age)*(1.-smoothstep(.18,.72,age)):
                    lift>1.5?smoothstep(0.,.34,min(age,1.9-age)):(.5+.5*cos(age*12.566)); scarf=scarfColor;
                vec4 mv=modelViewMatrix*vec4(position+vec3(0.,.38*rise,0.),1.);
                gl_Position=projectionMatrix*mv;
                gl_PointSize=clamp(scale/max(.1,-mv.z),2.,48.); shirt=color;
                pixel=1./gl_PointSize;
                float since=now-rowPulse;
                float pulse=since>=0. && since<1.8?sin(3.14159*since/1.8):0.;
                float lightPhase=now-lightStart-mod(bearing-lightAngle+6.2831853,6.2831853)*.80;
                float wash=smoothstep(0.,.18,lightPhase)*(1.-smoothstep(.32,.95,lightPhase));
                glow=mix(glowColor,vec3(.70,1.,.98),max(wash,pulse));
                shirt=mix(shirt,vec3(.43,.94,.90),wash*.8)+pulse*.48; fitted=figure.x;
                sway=sin(now*2.4+position.x*2.9+position.z*1.3);
            }`,fragmentShader:`
            varying vec3 shirt,scarf; varying float lift,motion;
            varying vec3 glow; varying float sway,pixel,fitted;
            varying vec3 skin,hair; varying float front;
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
                if(lift>3.5){
                    float edge=.34-.12*motion+.028*sin(p.x*13.+sway);
                    if(lift<4.5 && abs(p.x-.5)<.41 && p.y>edge-.17 && p.y<edge){
                        gl_FragColor=vec4(scarf,1.);return;
                    }
                    if(abs(abs(p.x-.5)-.34)<.05 && p.y>=edge && p.y<.48){
                        gl_FragColor=vec4(skin,1.);return;
                    }
                    p.y-=.13*motion;
                }
                if(lift==3. && distance(p,vec2(.72+.10*motion,.58-.33*motion))<.075) col=skin;
                else if(lift>1.5 && lift<2.5 && abs(p.y-(.61-.54*motion))<.050 && abs(p.x-.5)<.43) col=scarf;
                else if(distance(p,vec2(.5,.265))<.19) col=p.y<.30-.08*front+.22*abs(p.x-.5)?hair:skin;
                else if(lift>.5 && lift<1.5 && abs(abs(p.x-.5)-(.045+.36*motion))<.068 && p.y>.35 && p.y<.55) col=skin;
                else if(p.y<.39||p.y>.86||abs(p.x-.5)>.28-fitted*(.022+.045*(1.-smoothstep(.0,.22,abs(p.y-.65))))) discard;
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
            if(this.drag.pickSeat && !this.drag.moved) {
                const rect=f.getBoundingClientRect(),ray=new THREE.Raycaster();
                ray.setFromCamera(new THREE.Vector2(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height),this.camera);
                if(this.teamBoards?.[0].visible && !this.hall.grounds.visible && ray.intersectObjects(this.teamBoards).length){
                    this.openDistribution?.();
                }else if(this.mode==="overview"){
                    const hit=ray.intersectObjects(this.hall.pickTargets)[0];
                    if(hit)this.selectBlock(hit.object.userData.section);
                }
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
        const stopFlying=()=>this.flyKeys.clear();
        const moveKeys=["KeyW","KeyS","KeyA","KeyD","Space","KeyC"];
        document.addEventListener("keydown",e=>{
            if(this.mode!=="fly" || !moveKeys.includes(e.code) || e.ctrlKey || e.metaKey || e.altKey ||
                e.target.closest("input,textarea,select,[contenteditable=true],button,[role=dialog]") ||
                stage.querySelector(".ex-arena-shade:not([hidden]),.ex-arena-chatbox:not([hidden])"))return;
            e.preventDefault();e.stopImmediatePropagation();this.flyKeys.add(e.code);this.invalidate();
        },{capture:true,...opts});
        document.addEventListener("keyup",e=>this.flyKeys.delete(e.code),opts);
        document.addEventListener("focusin",e=>{if(e.target!==f)stopFlying();},opts);
        window.addEventListener("blur",stopFlying,opts);
        document.addEventListener("visibilitychange",()=>{stopFlying();if(!document.hidden)this.invalidate();},opts);
    }
    startFlight(){
        this.flightHome={mode:this.mode,seat:this.seat,yaw:this.yaw,pitch:this.pitch,zoom:this.zoom,face:this.face};
        this.flight=this.camera.position.clone();
        const angles=new THREE.Euler().setFromQuaternion(this.camera.quaternion,"YXZ");
        this.yaw=angles.y;this.pitch=angles.x;this.zoom=this.camera.fov;
        this.mode="fly";this.transition=null;this.flightAnchor=null;this.flyKeys.clear();this.invalidate();
    }
    endFlight(){
        const home=this.flightHome;
        if(!home)return;
        this.flightHome=null;this.flyKeys.clear();
        this.view(home.mode,home.seat);
        Object.assign(this,{yaw:home.yaw,pitch:home.pitch,zoom:home.zoom,face:home.face});
    }
    flyTo(place){
        const seat=this.seat!==null?this.location(this.seat):null;
        const target=new THREE.Vector3(0,2,0);
        this.transition={start:performance.now(),p:this.camera.position.clone(),q:this.camera.quaternion.clone(),fov:this.camera.fov};
        if(place==="self" && seat){
            target.set(seat.x,seat.y+1.12,seat.z);
            this.flight.copy(target).add(new THREE.Vector3(-2*Math.sin(seat.angle),.55,-2*Math.cos(seat.angle)));
        }else if(place==="exterior"){this.flight.set(52,56,139);target.y=11;}
        else if(place==="stage"){
            target.y=1.05;
            const pullback=THREE.Math.clamp(1.28/this.camera.aspect,1,2.2);
            this.flight.set(7.9*pullback,7.65,13.8*pullback);
        }
        else {this.flight.set(32,72,56);target.y=6;}
        const dx=this.flight.x-target.x,dz=this.flight.z-target.z;
        this.yaw=Math.atan2(dx,dz);this.pitch=Math.atan2(target.y-this.flight.y,Math.hypot(dx,dz));
        this.zoom=place==="stage"?69:56;this.invalidate();
    }
    advanceFlight(now){
        const k=this.flyKeys;
        if(!k.size)return;
        this.transition=null;
        const speed=Math.min(.06,Math.max(0,(now-this.last)/1000))*22;
        const forward=Number(k.has("KeyW"))-Number(k.has("KeyS")),side=Number(k.has("KeyD"))-Number(k.has("KeyA"));
        const lift=Number(k.has("Space"))-Number(k.has("KeyC"));
        const step=speed/Math.max(1,Math.hypot(forward,side,lift));
        const sin=Math.sin(this.yaw),cos=Math.cos(this.yaw),level=forward*Math.cos(this.pitch);
        this.flight.x=THREE.Math.clamp(this.flight.x+(side*cos-level*sin)*step,-140,140);
        this.flight.z=THREE.Math.clamp(this.flight.z+(-side*sin-level*cos)*step,-140,140);
        this.flight.y=THREE.Math.clamp(this.flight.y+(lift+forward*Math.sin(this.pitch))*step,.8,150);
        this.dirty=true;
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
            bank.ribbon.visible=!detailed && .56*scale/distance<3.7;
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
    teamDistribution(rows){
        const hasTeams=rows!==null;
        if(this.hasTeams!==hasTeams){this.hasTeams=hasTeams;this.crowdDirty=true;}
        if(rows===null){
            for(const board of this.teamBoards??[])board.visible=false;
            this.invalidate();return;
        }
        if(!this.teamBoards){
            const canvas=document.createElement("canvas");canvas.width=1536;canvas.height=112;
            this.teamBoardContext=canvas.getContext("2d");
            this.teamBoardTexture=new THREE.Texture(canvas);
            this.teamBoardTexture.minFilter=THREE.LinearFilter;
            this.teamBoardTexture.generateMipmaps=false;
            this.teamBoardTexture.arenaShared=true;
            this.teamBoards=Array.from({length:4},(_,face)=>{
                const point=Arena_facePoint(face,0,ArenaDisplay.y-ArenaDisplay.height/2-1.8,.13);
                const geometry=new THREE.PlaneGeometry(19,1.38);
                const material=new THREE.MeshBasicMaterial({map:this.teamBoardTexture});
                const board=new THREE.Mesh(geometry,material);
                board.position.fromArray(point);board.rotation.y=face*Math.PI/2;
                this.world.add(board);return board;
            });
        }
        const ctx=this.teamBoardContext;
        ctx.fillStyle="#142033";ctx.fillRect(0,0,1536,112);
        ctx.fillStyle="#283a54";ctx.fillRect(0,0,1536,4);ctx.fillRect(0,108,1536,4);
        ctx.textBaseline="middle";ctx.font="bold 46px Arial, Microsoft YaHei, sans-serif";
        ctx.fillStyle="#f2f6fb";ctx.fillText("主队分布",28,57,215);
        if(!rows.length){ctx.fillStyle="#aebecf";ctx.fillText("暂无主队数据",273,57,1190);}
        rows.slice(0,4).forEach(({team,count},i)=>{
            const x=268+i*310;
            const logo=this.teamLogo?.(team);
            if(logo)Arena_drawTeamLogo(ctx,logo,x+11,20,57,72);
            ctx.fillStyle="#f2f6fb";ctx.fillText(team.name,x+77,57,113);
            ctx.fillStyle="#c9def3";ctx.fillText(count.toLocaleString()+" 人",x+200,57,103);
        });
        this.teamBoardTexture.needsUpdate=true;
        for(const board of this.teamBoards)board.visible=true;
        this.invalidate();
    }
    writeFarAction(i,id,profile){
        const action=this.actions.get(id),tint=this.tint,attr=this.attributes;
        const texturedFlag=action?.kind==="flag" && this.flagSeats.has(id);
        attr.animation.setXY(i,action?.start??-20,texturedFlag?5:action?.animation??0);
        tint.setHex(action?.team?.color??Arena_catalog().palette.scarf[profile.scarf]);
        attr.scarfColor.setXYZ(i,tint.r,tint.g,tint.b);
    }
    writeFar(i,id,profile){
        const p=this.location(id),attr=this.attributes,tint=this.tint || (this.tint=new THREE.Color()),palette=Arena_catalog().palette;
        this.indices.set(id,i);this.ids[i]=id;
        attr.position.setXYZ(i,p.x,p.y+.88,p.z);
        attr.figure.setXYZ(i,profile.gender===1?1:0,palette.skin[profile.skin],palette.dye[profile.dye]);
        attr.rowPulse.setX(i,this.lightRows.get(id-p.col)??-20);
        tint.setHex(ArenaGlowColors[profile.scarf]);attr.glowColor.setXYZ(i,tint.r,tint.g,tint.b);
        tint.setHex(palette.jersey[profile.jersey]);attr.color.setXYZ(i,tint.r,tint.g,tint.b);
        this.writeFarAction(i,id,profile);
    }
    changed(ids){
        for(const id of ids??this.actions.keys())if(!this.people.has(id))this.actions.delete(id);
        const anchor=this.crowdAnchor();
        if(!ids || this.crowdDirty || ids.some(id=>{
            if(this.near.has(id))return true;
            if(!this.people.has(id))return this.flagSeats.has(id);
            return anchor && !this.indices.has(id) && (id===this.seat || this.crowdDistance(id,anchor)<=this.nearDistance);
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
        this.throws?.clear();
        clearTimeout(this.glowTimer);
        this.stageHits.clear();this.lastStageHit=this.stageSweepAt=-Infinity;this.stageBurst=false;
        this.hall.stageLED.material.uniforms.sweep.value=-1;
        this.actions.clear();this.uniforms.wave.value=-20;this.uniforms.lightStart.value=-20;this.light=null;this.lightSeats.clear();this.lightRows.clear();
        this.until=0;this.crowdDirty=true;this.invalidate();
    }
    effect(id,kind,age=0,direction=1,eventTime) {
        let throwAccepted;
        if(["egg","house","tomato","rose","poop","trophy"].includes(kind)){
            this.throws??=new ArenaThrows(this.world);
            throwAccepted=this.throws.launch(id,this.location(id),kind,age,eventTime);
            kind="throw";
        }
        const start=(performance.now()-age)/1000;
        if(kind==="lightwave"||kind==="lightjoin"){
            const p=this.location(id);
            if(kind==="lightwave"){
                this.light={start,angle:p.angle};this.uniforms.lightStart.value=start;this.uniforms.lightAngle.value=p.angle;
                this.lightSeats.clear();this.lightRows.clear();
            }
            if(!this.light || start<this.light.start-.02 || start>=this.light.start+6)return;
            this.lightSeats.set(id,start);
            const row=id-p.col;
            this.lightRows.set(row,start);
            for(let n=row;n<Math.min(row+p.block.columns,p.block.first+p.block.count);n++){
                const i=this.indices.get(n);
                if(i!==undefined){this.attributes.rowPulse.setX(i,start);this.dirtyRange("rowPulse",i);}
            }
            this.until=Math.max(this.until||0,(this.light.start+6.1)*1000);
            this.invalidate();return;
        }
        if(kind==="wave"){
            this.uniforms.wave.value=start;this.uniforms.angle.value=this.location(id).angle;
            this.uniforms.direction.value=direction===-1?-1:1;
            this.sweepStage(start*1000,performance.now());
        }else{
            const animation=kind==="flag"?4:kind==="throw"?3:kind==="scarf"?2:1;
            this.actions.set(id,{kind,start,animation,team:kind==="flag"?direction:null});
            const i=this.indices.get(id);
            const profile=this.people.get(id);
            if(i!==undefined&&profile){
                this.writeFarAction(i,id,profile);
                this.dirtyRange("animation",i);
                this.dirtyRange("scarfColor",i);
            }
        }
        this.until=Math.max(this.until||0,(start+(kind==="wave"?7:2))*1000);
        if(!this.frame && !this.closed && !document.hidden)this.frame=requestAnimationFrame(this.draw);
        return throwAccepted;
    }
    dirtyRange(name,index){
        const a=this.attributes[name],r=a.updateRange,offset=index*a.itemSize;
        const end=Math.max(offset+a.itemSize,r.count>0?r.offset+r.count:0);
        r.offset=r.count>0?Math.min(r.offset,offset):offset;
        r.count=end-r.offset;a.needsUpdate=true;
    }
    crowdAnchor(){
        if(this.mode==="fly")return this.camera.position;
        return this.seat!==null && ["seat","first","preview"].includes(this.mode)?this.point:null;
    }
    crowdDistance(id,anchor){
        const p=this.location(id),height=this.mode==="fly"?1:0;
        return (anchor.x-p.x)**2+(anchor.y-p.y-height)**2+(anchor.z-p.z)**2;
    }
    rebuildCrowd(cameraOnly=false) {
        const near=new Map(),flagSeats=new Set();
        const anchor=this.crowdAnchor();
        this.nearDistance=49;
        if(anchor){
            const closest=[];
            const actorLimit=this.lowDetail?6:14;
            const limit=this.hasTeams?Arena_nearbyFlagViewers:actorLimit;
            for(const id of this.people.keys()){
                if(id===this.seat)continue;
                const distance=this.crowdDistance(id,anchor),last=closest[limit-1];
                if(!this.hasTeams && distance>=49)continue;
                if(last && (distance>last.distance || distance===last.distance && id>last.id))continue;
                let at=closest.length;
                while(at && (distance<closest[at-1].distance || distance===closest[at-1].distance && id<closest[at-1].id))at--;
                closest.splice(at,0,{id,distance});
                if(closest.length>limit)closest.pop();
            }
            if(this.hasTeams)this.nearDistance=closest[limit-1]?.distance??Infinity;
            if(this.hasTeams)for(const {id} of closest)flagSeats.add(id);
            const eyeLevel=this.mode==="first" || this.mode==="preview";
            if(this.people.has(this.seat) && (this.mode==="seat" || this.mode==="preview" || (
                this.mode==="fly" && this.crowdDistance(this.seat,anchor)<49
            )))near.set(this.seat,eyeLevel?1:0);
            for(const {id,distance} of closest){
                if(distance>=49 || near.size>=actorLimit)break;
                // In eye-level views, immediate neighbours wave closer to their torso.
                near.set(id,eyeLevel?1-THREE.Math.smoothstep(distance,.85**2,1.55**2):0);
            }
        }
        const previousFlagSeats=this.flagSeats;
        this.flagSeats=flagSeats;
        if(cameraOnly && near.size===this.near.size && [...near.keys()].every(id=>this.near.has(id))){
            for(const id of new Set([...previousFlagSeats,...flagSeats])){
                const index=this.indices.get(id);
                if(index===undefined || this.actions.get(id)?.kind!=="flag" || previousFlagSeats.has(id)===flagSeats.has(id))continue;
                this.attributes.animation.setY(index,flagSeats.has(id)?5:4);
                this.dirtyRange("animation",index);
            }
            return;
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
    drawDistantFlags(seconds,wave){
        let used=0;
        for(const id of this.flagSeats){
            if(this.near.has(id))continue;
            const action=this.actions.get(id);
            if(action?.kind!=="flag")continue;
            const age=seconds-action.start;
            if(age<=0||age>=1.9)continue;
            const lift=THREE.Math.smoothstep(Math.min(age,1.9-age),0,.34);
            const texture=this.flagTexture?.(action.team);
            if(!texture)continue;
            let flag=this.distantFlags[used++];
            if(!flag){
                if(!this.distantFlagGeometry){
                    this.distantFlagGeometry=new THREE.PlaneGeometry(.88,.43);
                    this.distantFlagGeometry.arenaFigureShared=true;
                }
                flag=new THREE.Mesh(this.distantFlagGeometry,new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide}));
                this.distantFlags.push(flag);this.world.add(flag);
            }
            const p=this.location(id),eye=this.camera.position;
            flag.material.map=texture;
            flag.position.set(p.x,p.y+1.10+.76*lift+.38*wave(p.angle),p.z);
            flag.rotation.y=Math.atan2(eye.x-p.x,eye.z-p.z)+.17*Math.sin(age*10+id);
            flag.scale.set(.80+.20*lift,.75+.25*lift,1);
            flag.visible=true;
        }
        for(let i=used;i<this.distantFlags.length;i++)this.distantFlags[i].visible=false;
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
        } else if(this.mode==="fly"){
            cam.position.copy(this.flight);cam.rotation.set(this.pitch,this.yaw,0,"YXZ");
            this.face=(Math.round(Math.atan2(cam.position.x,cam.position.z)/(Math.PI/2))+4)%4;
        } else if(this.mode==="focus"){
            const w=Math.min(this.width*.96,(this.height-106)*16/9);
            const d=ArenaDisplay.width*this.height/(2*Math.max(100,w)*Math.tan(cam.fov*Math.PI/360));
            cam.position.fromArray(Arena_facePoint(this.face,0,ArenaDisplay.y,d));
            cam.lookAt(new THREE.Vector3(...Arena_facePoint(this.face,0,ArenaDisplay.y)));
        } else {
            const p=this.point, a=this.yaw, first=this.mode==="first"||this.mode==="preview";
            const suite=p.block.tier===3;
            const back=first ? 0 : suite ? 1.24 : 2.45;
            const side=first ? 0 : suite ? .19 : .68;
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
        if(this.mode==="fly" && (!this.flightAnchor || this.flightAnchor.distanceToSquared(cam.position)>16)){
            const previous=this.flightAnchor;this.flightAnchor=cam.position.clone();
            if(!previous || this.near.size || (cam.position.y<32 && Math.hypot(cam.position.x,cam.position.z)>16))this.flightDetailDirty=true;
        }
        this.updateDetail();
        cam.updateProjectionMatrix();cam.updateMatrixWorld();cam.matrixWorldInverse.getInverse(cam.matrixWorld);
        this.onCameraMove?.();
        this.uniforms.scale.value=this.height*this.ratio*.68/Math.tan(cam.fov*Math.PI/360);
        this.projectScreens();
    }
    bindVideo(video){
        if(this.video===video)return;
        this.video=video;this.videoSample=null;
    }
    projectScreens(){
        this.clip.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse);
        const {x,z}=this.camera.position;
        const edge=Math.max(Math.abs(x)/83,Math.hypot(x*.78,z)/77);
        const outside=this.mode==="fly" && edge>1;
        const daylight=this.mode==="fly"?THREE.Math.smoothstep(edge,.99,1.18):0;
        this.hall.grounds.visible=daylight>0;
        this.renderer.setClearColor(this.sky.copy(this.interiorSky).lerp(this.exteriorSky,daylight));
        this.showRoof=this.mode!=="overview" && !(this.mode==="fly" && !outside && this.camera.position.y>25);
        const matrix=!outside && this.projectPlane(this.face,ArenaDisplay,1280,720);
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
    sweepStage(at,now) {
        if(this.lowDetail || now-at>=900 || now-(this.stageSweepAt??-Infinity)<2000)return;
        this.stageSweepAt=at;
    }
    stageHit(id,hit,now) {
        if(this.lowDetail)return;
        if(hit-(this.lastStageHit??-Infinity)>350)this.stageBurst=false;
        this.lastStageHit=Math.max(hit,this.lastStageHit??-Infinity);
        for(const [seat,at] of this.stageHits)if(this.lastStageHit-at>350)this.stageHits.delete(seat);
        if(this.lastStageHit-hit>350)return;
        this.stageHits.set(id,Math.max(hit,this.stageHits.get(id)??-Infinity));
        if(this.stageHits.size>=3 && !this.stageBurst){
            this.stageBurst=true;
            this.sweepStage(this.lastStageHit,now);
        }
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
        // Keep a 60 Hz timeline across refresh rates. Carry fractional frames
        // forward so a 75/144 Hz display doesn't skip an extra refresh each time.
        const period=1000/60,deadline=this.nextFrameTime??now;
        if(now+.5<deadline){this.frame=requestAnimationFrame(this.draw);return;}
        this.nextFrameTime=deadline+(Math.floor((now+.5-deadline)/period)+1)*period;
        // Resizing clears WebGL's drawing buffer. Only resize in the frame that fills it.
        this.updateRenderQuality(now);
        if(this.sizeDirty){this.renderer.setSize(this.width,this.height,false);this.sizeDirty=false;}
        if(this.mode==="fly")this.advanceFlight(now);
        if(this.dirty||this.transition)this.cameraPosition();
        if(this.crowdDirty || this.flightDetailDirty)this.rebuildCrowd(!this.crowdDirty);
        this.flightDetailDirty=false;
        const seconds=now/1000;
        this.uniforms.now.value=seconds;
        const waveAge=seconds-this.uniforms.wave.value;
        const wave=angle=>Math.max(0,1-Math.abs(waveAge-(((angle-this.uniforms.angle.value)*this.uniforms.direction.value+2*Math.PI)%(2*Math.PI))/1.05-.3)/.3);
        if(this.mode!=="focus" && now >= (this.nextPlayerPose || 0)) {
            const far=this.camera.position.length()>65 || this.lowDetail;
            this.nextPlayerPose=now+(far?180:75);
            let built=false;
            for(const player of this.hall.players){
                const near=this.camera.position.distanceToSquared(player.rig.position)<(this.lowDetail?14:21)**2;
                if(near && !player.detail && !built){
                    player.detail=Arena_matchPlayer(player.rig,player.profile);built=true;
                }
                const detailed=near&&!!player.detail;
                player.distant.visible=!detailed;
                if(player.detail)player.detail.model.visible=detailed;
                if(!detailed){
                    player.distant.rotation.x=.005*Math.sin(seconds*1.4+player.phase);
                    continue;
                }
                const {face,hands}=player.detail,phase=player.phase;
                face.rotation.y=.066*Math.sin(seconds*.8+phase);
                face.rotation.x=-.13+.025*Math.sin(seconds*1.4+phase);
                hands[0].rotation.x=.052*Math.sin(seconds*7.2+phase);
                hands[1].rotation.y=.075*Math.sin(seconds*2.3+phase);
            }
        }
        for(const [id,rig] of this.near){
            const action=this.actions.get(id),age=seconds-(action?.start??-20);
            const p=this.location(id);
            const duration=action?.kind==="throw"?.72:1.9;
            const joinAge=seconds-(this.lightSeats.get(id)??-20);
            const kind=age>=0 && age<duration?action?.kind:null;
            rig.pose(kind,age,wave(p.angle),Math.sin(seconds*2.4+p.x*2.9+p.z*1.3),rig.closeSeat,
                joinAge>=0 && joinAge<1.8?Math.sin(Math.PI*joinAge/1.8):0,kind==="flag"?this.flagTexture?.(action.team):null);
        }
        if(this.flagSeats.size||this.distantFlags.length)this.drawDistantFlags(seconds,wave);
        const lightAge=seconds-(this.light?.start??-20);
        if(waveAge<7||lightAge<6||this.hasWave) {
            for(const [angle,strip] of this.hall.lights){
                const delay=((angle-(this.light?.angle??0)+Math.PI*2)%(Math.PI*2))*.80;
                const phase=lightAge-delay;
                const bright=lightAge<6 && phase>=0 && phase<1;
                strip.visible=bright||wave(angle)>.08;
                if(strip.visible)strip.material.color.setHex(bright?0x91fff2:0xffb064);
            }
            this.hasWave=waveAge<7||lightAge<6;
        }
        const roof=this.hall.roof, goal=this.showRoof?1:0;
        const step=Math.min(.25,Math.max(.04,(now-(this.last??now))/240));
        roof.material.opacity+=Math.sign(goal-roof.material.opacity)*Math.min(step,Math.abs(goal-roof.material.opacity));
        roof.visible=roof.material.opacity>.001;
        roof.material.transparent=roof.material.opacity<1;
        for(const panel of this.hall.feedback)panel.material.color.setHex(now<this.until?0xffbe85:0xffffff);
        const details=!this.lowDetail;
        this.throws?.update(now,this.stageHit,details);
        if(!details)this.stageSweepAt=-Infinity;
        const sweep=(now-(this.stageSweepAt??-Infinity))/900, sweeping=sweep>=0 && sweep<1;
        this.hall.stageLED.material.uniforms.sweep.value=sweeping?sweep:-1;
        this.renderer.render(this.world,this.camera);this.dirty=false;
        if(this.onFirstFrame){const ready=this.onFirstFrame;this.onFirstFrame=null;ready();}
        this.last=now;
        const movingCrowd=this.mode!=="focus" && !this.hall.grounds.visible && (this.ids.length>0 || this.near.size>0);
        this.wasAnimating=!!(movingCrowd||this.flyKeys.size||now<this.until||this.throws?.animating()||sweeping||this.transition||roof.material.opacity!==goal);
        if(!this.frame && this.wasAnimating)this.frame=requestAnimationFrame(this.draw);
        else if(!this.frame){
            // Focus view can sleep until a settled throw starts fading out.
            const idle=this.mode==="focus"?Infinity:this.lowDetail || !this.people.size?185:105;
            const delay=Math.min(idle,(this.throws?.impacts?.nextExpiry??Infinity)-now);
            if(Number.isFinite(delay))this.glowTimer=setTimeout(()=>{
                if(!this.closed&&!document.hidden&&!this.frame)this.frame=requestAnimationFrame(this.draw);
            },Math.max(0,delay));
        }
    }
    dispose() {
        this.closed=true;clearTimeout(this.glowTimer);cancelAnimationFrame(this.frame);this.events.abort();this.observe?.disconnect();
        this.throws?.dispose();
        if(this.world)Arena_disposeObject(this.world);
        this.teamBoardTexture?.dispose();
        this.distantFlagGeometry?.dispose();
        this.renderer?.dispose();this.renderer?.forceContextLoss?.();this.renderer?.domElement.remove();
    }
}
