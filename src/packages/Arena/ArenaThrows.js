class ArenaThrows {
    constructor(world) {
        this.world=world;
        this.geometry=new Map();
        this.flights=[];
        this.arrivals=[];
        this.limit=96;
        this.flightBatches=new Map();
        // Draw every short trail in one batch, including a full offline crowd throw.
        const trails=new THREE.BufferGeometry(),colors=new Float32Array(this.limit*6);
        this.points=new THREE.BufferAttribute(new Float32Array(this.limit*6),3).setDynamic(true);
        for(let i=0;i<this.limit;i++)colors.set([.98,.84,.66],i*6+3);
        trails.addAttribute("position",this.points);
        trails.addAttribute("color",new THREE.BufferAttribute(colors,3));trails.setDrawRange(0,0);
        this.trails=new THREE.LineSegments(trails,new THREE.LineBasicMaterial({vertexColors:THREE.VertexColors,
            blending:THREE.AdditiveBlending,opacity:.75,transparent:true,depthWrite:false}));
        this.trails.frustumCulled=false;this.trails.visible=false;world.add(this.trails);
        this.tail=new THREE.Vector3();
        this.rotation=new THREE.Euler(0,0,0,"YXZ");
    }
    model(kind,resting=false) {
        const key=resting && kind!=="house"?kind+"-resting":kind;
        if(this.geometry.has(key))return this.geometry.get(key);
        const result=new THREE.Geometry();
        function part(shape,tint,x,y,z,sx,sy,sz,rotation=0){
            const obj=new THREE.Object3D();
            obj.position.set(x,y,z);obj.scale.set(sx,sy,sz);obj.rotation.y=rotation;obj.updateMatrix();
            for(const face of shape.faces)face.color.setHex(tint);
            result.merge(shape,obj.matrix);shape.dispose();
        }
        if(kind==="house"){
            part(new THREE.BoxGeometry(1,1,1),0xffdb8c,0,0,0,.83,.73,.79);
            part(new THREE.CylinderGeometry(0,.77,.55,4),0xdc523a,0,.63,0,1,1,1,Math.PI/4);
            part(new THREE.BoxGeometry(.22,.42,.06),0x744d36,0,-.16,.4,1,1,1);
            part(new THREE.BoxGeometry(.07,.24,.24),0x4f829e,.414,.04,.12,1,1,1);
        }else if(kind==="egg"){
            const egg=new THREE.SphereGeometry(1,12,10);
            for(const v of egg.vertices){const taper=1-.17*v.y;v.x*=taper;v.z*=taper;}
            egg.computeFaceNormals();egg.computeVertexNormals();
            part(egg,0xffefd1,0,0,0,.34,.47,.34);
        }else if(kind==="rose"){
            part(new THREE.CylinderGeometry(.035,.042,.9,resting?5:8),0x388142,0,-.14,0,1,1,1);
            for(const side of [-1,1]){
                const leaf=new THREE.SphereGeometry(1,resting?5:8,resting?3:5);
                leaf.scale(.18,.055,.085);leaf.rotateZ(side*.45);
                part(leaf,0x559e44,side*.14,-.12+side*.1,0,1,1,1);
            }
            part(new THREE.SphereGeometry(1,resting?7:12,resting?4:8),0xb81742,0,.34,0,.20,.24,.20);
            const petals=resting?5:7;
            for(let i=0;i<petals;i++){
                const angle=i*2*Math.PI/petals;
                part(new THREE.SphereGeometry(1,resting?6:10,resting?3:6),i%2?0xe22b51:0xf54762,
                    .17*Math.sin(angle),.34+.025*Math.cos(2*angle),.17*Math.cos(angle),.16,.19,.079,angle);
            }
        }else if(kind==="poop"){
            part(new THREE.SphereGeometry(1,14,8),0x86482f,0,-.21,0,.46,.22,.41);
            part(new THREE.SphereGeometry(1,14,8),0xa35b36,-.035,.01,0,.35,.21,.32);
            part(new THREE.SphereGeometry(1,12,8),0xb66a3d,.025,.19,0,.24,.17,.22);
            const tip=new THREE.CylinderGeometry(0,.18,.32,12);
            for(const v of tip.vertices)if(v.y>0)v.x-=.14;
            tip.computeFaceNormals();tip.computeVertexNormals();
            part(tip,0xb66a3d,.02,.38,0,1,1,1);
        }else if(kind==="trophy"){
            const profile=[[.07,-.15],[.18,-.10],[.28,.05],[.35,.32],[.35,.39],[.30,.39],[.25,.10],[.09,-.06]];
            part(new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),resting?12:20),0xffc343,0,0,0,1,1,1);
            for(const side of [-1,1]){
                part(new THREE.TorusGeometry(.19,.041,resting?4:7,resting?9:16),0xffdb67,side*.31,.16,0,.82,1,1);
            }
            part(new THREE.CylinderGeometry(.075,.10,.23,12),0xd89424,0,-.25,0,1,1,1);
            part(new THREE.CylinderGeometry(.14,.26,.10,14),0xffc343,0,-.40,0,1,1,1);
            part(new THREE.BoxGeometry(.56,.11,.43),0x463a38,0,-.49,0,1,1,1);
        }else{
            part(new THREE.SphereGeometry(1,12,9),0xff4935,0,0,0,.45,.37,.45);
            for(let i=0;i<3;i++)
                part(new THREE.SphereGeometry(1,6,4),0x529645,0,.34,0,.075,.045,.29,i*Math.PI/3);
        }
        result.computeBoundingBox();
        this.geometry.set(key,result);
        return result;
    }
    flightBatch(kind) {
        if(this.flightBatches.has(kind))return this.flightBatches.get(kind);
        const geometry=this.model(kind),shape=Arena_throwTemplate(geometry,0,false),vertices=shape.position.length/3;
        this.geometry.delete(kind);geometry.dispose();
        const lanes=Array.from({length:Math.ceil(this.limit/ArenaThrowBatchSize)},(_,index)=>({
            batch:new ArenaThrowBatch(this.world,"arena-throw-flight-"+kind+"-"+index,
                ArenaThrowBatchSize*vertices,{poseCount:ArenaThrowBatchSize,flight:true}),highWater:0,uploadThrough:0
        }));
        const group={lanes,shape,vertices,slots:new Array(this.limit),initialized:new Uint8Array(this.limit),
            free:Array.from({length:this.limit},(_,i)=>this.limit-i-1)};
        this.flightBatches.set(kind,group);
        return group;
    }
    occupyFlight(item,group) {
        const slot=group.free.pop();
        if(slot===undefined)return false;
        const laneIndex=Math.floor(slot/ArenaThrowBatchSize),pose=slot%ArenaThrowBatchSize;
        const lane=group.lanes[laneIndex],batch=lane.batch,start=pose*group.vertices,offset=start*3;
        if(!group.initialized[slot]){
            batch.position.array.set(group.shape.position,offset);
            batch.color.array.set(group.shape.color,offset);
            batch.poseIndex.array.fill(pose,start,start+group.vertices);
            group.initialized[slot]=1;
            lane.uploadThrough=Math.max(lane.uploadThrough,pose+1);
        }
        batch.poses[pose].set(0,0,0,0);
        group.slots[slot]=item;lane.highWater=Math.max(lane.highWater,pose+1);
        item.flightGroup=group;item.flightSlot=slot;item.flightLane=laneIndex;item.flightPose=pose;item.head=new THREE.Vector3();
        return true;
    }
    releaseFlight(item) {
        const group=item.flightGroup;
        if(!group)return;
        const slot=item.flightSlot;
        const laneIndex=item.flightLane,lane=group.lanes[laneIndex],pose=item.flightPose;
        group.slots[slot]=null;group.free.push(slot);
        lane.batch.poses[pose].w=0;
        item.flightGroup=null;item.flightSlot=item.flightLane=item.flightPose=-1;
        while(lane.highWater && !group.slots[laneIndex*ArenaThrowBatchSize+lane.highWater-1])lane.highWater--;
    }
    launch(id,seat,kind,age,eventTime) {
        const duration=1450+(id%11)*40;
        const release=180;
        const life=ArenaThrowSplats[kind]?ArenaThrowLife.stain:ArenaThrowLife.solid;
        if(age>=duration+release+life || this.flights.length>=this.limit)return false;
        const now=performance.now(),start=now-age+release,hit=start+duration;
        const random=Arena_eventRandom(id,eventTime);
        const yaw=random()*2*Math.PI;
        const clamp=(n,max)=>Math.max(-max,Math.min(n,max));
        this.impacts??=new ArenaThrowImpacts(this.world,solid=>this.model(solid,true));
        const flightGroup=this.flightBatch(kind),flightShape=flightGroup.shape;
        const prop=ArenaThrowProps[kind],shape=this.impacts.solidModels.get(kind);
        const scale=prop?.scale??1;
        // Spawn ahead of the seated viewer and land on the open stage floor.
        const sin=Math.sin(seat.angle),cos=Math.cos(seat.angle);
        const from=new THREE.Vector3(seat.x-sin*.45-cos*.28,seat.y+1.22,seat.z-cos*.45+sin*.28);
        const aimX=(random()*2-1)*ArenaDeck.throwX,aimZ=(random()*2-1)*ArenaDeck.throwZ;
        const to=new THREE.Vector3(clamp(aimX,ArenaDeck.throwX),
            ArenaDeck.top-(shape?.bottom??flightShape.bottom)*scale,
            clamp(aimZ,ArenaDeck.throwZ));
        const item={id,kind,from,to,start,hit,duration,expires:hit+life,yaw,cos:Math.cos(yaw),sin:Math.sin(yaw),
            prop,shape,scale,radius:shape?shape.radius*scale:0,height:shape?shape.height*scale:0};
        if(prop)item.supportHeight=item.height*prop.support;
        item.arc=5+Math.hypot(from.x-to.x,from.z-to.z)*.18;
        if(!this.occupyFlight(item,flightGroup))return false;
        this.flights.push(item);
        return true;
    }
    position(out,f,t){
        out.copy(f.from).lerp(f.to,t);
        out.y+=4*f.arc*t*(1-t);
    }
    update(now,onHit,details) {
        const impacts=this.impacts;
        if(!impacts)return;
        impacts.expire(now);
        impacts.placementWorkRemaining=ArenaThrowPlacementWork;
        const arrivals=this.arrivals;
        let indexedSupports=false;
        let vertices=0;
        for(let i=this.flights.length-1;i>=0;i--){
            const f=this.flights[i],t=(now-f.start)/f.duration;
            if(now<f.hit){
                if(t<0)continue;
                this.position(f.head,f,t);
                if(f.prop && f.hit-now<100){
                    const head=f.head;
                    const bottom=head.y+f.shape.bottom*f.scale;
                    if(bottom<impacts.contactCeiling){
                        if(!indexedSupports){
                            impacts.grid.rebuild(impacts.solids);
                            indexedSupports=true;
                        }
                        const evicted=impacts.solids.length===impacts.solidLimit?impacts.solids[0]:null;
                        const base=impacts.supportAt(head.x,head.z,evicted,impacts.grid.around(head.x,head.z));
                        if(base && bottom<=ArenaDeck.top+Arena_throwSurface(base,head.x,head.z)){
                            f.to.x=head.x;f.to.z=head.z;
                            f.expires-=f.hit-now;f.hit=now;
                        }
                    }
                }
                const settle=Math.max(0,(t-.78)/.22),angle=f.yaw+t*3.6;
                const visualScale=1+(f.scale-1)*settle,roll=t*2.1*(1-settle)+(f.prop?.roll??0)*settle;
                const lane=f.flightGroup.lanes[f.flightLane],slot=f.flightPose;
                const landedAngle=angle+(2*Math.PI+f.yaw-angle)*settle;
                lane.batch.poses[slot].set(f.head.x,f.head.y,f.head.z,visualScale);
                const pitch=t*5.8+(2*Math.PI-t*5.8)*settle;
                lane.batch.rotations[slot].setFromEuler(this.rotation.set(pitch,landedAngle,roll));
            }
            if(now>=f.hit){
                this.releaseFlight(f);
                this.flights.splice(i,1);
                arrivals.push(f);
                continue;
            }
            if(t<0)continue;
            this.position(this.tail,f,Math.max(0,t-.072));
            this.points.setXYZ(vertices++,this.tail.x,this.tail.y,this.tail.z);
            const head=f.head;
            this.points.setXYZ(vertices++,head.x,head.y,head.z);
        }
        for(const group of this.flightBatches.values())for(const lane of group.lanes){
            lane.batch.count=lane.highWater*group.vertices;
            if(lane.uploadThrough && lane.highWater){
                const count=lane.uploadThrough*group.vertices;
                for(const attr of lane.batch.attributes){
                    attr.updateRange.count=count*attr.itemSize;
                    attr.needsUpdate=true;
                }
                lane.uploadThrough=0;
            }
            lane.batch.publishPoses();
        }
        this.trails.visible=vertices>0;
        this.trails.geometry.setDrawRange(0,vertices);
        if(vertices){this.points.updateRange.count=vertices*3;this.points.needsUpdate=true;}
        if(arrivals.length){
            arrivals.sort((a,b)=>a.hit-b.hit||a.id-b.id);
            for(const f of arrivals){
                impacts.arrive(f,now,details);
                if(now-f.hit<=350)onHit(f.id,f.hit,now);
            }
            arrivals.length=0;
        }
        impacts.update(now);
    }
    animating() {
        return !!(this.flights.length||this.impacts?.animating());
    }
    clear() {
        for(const f of this.flights)this.releaseFlight(f);
        this.flights.length=0;
        this.trails.visible=false;
        this.trails.geometry.setDrawRange(0,0);
        for(const group of this.flightBatches.values()){
            group.slots.fill(null);
            group.free=Array.from({length:this.limit},(_,i)=>this.limit-i-1);
            for(const lane of group.lanes){lane.highWater=0;lane.batch.clear();}
        }
        this.impacts?.clear();
    }
    dispose() {
        this.clear();
        this.impacts?.dispose();
        for(const group of this.flightBatches.values())for(const lane of group.lanes)Arena_disposeObject(lane.batch.mesh);
        this.flightBatches.clear();
        for(const g of this.geometry.values())g.dispose();
        Arena_disposeObject(this.trails);
    }
}
