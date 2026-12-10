const ArenaThrowLife={solid:60000,stain:20000,chips:450,settle:1420,settleGrace:550};
const ArenaThrowFade={solid:760,stain:650,chip:140};
const ArenaThrowStep=1000/60;
const ArenaThrowContactSlop=.025;
const ArenaThrowSupportReach=.82;
const ArenaThrowStackLimit=3;
const ArenaThrowBatchSize=48;
const ArenaThrowPlacementAttempts=32;
const ArenaThrowPlacementWork=4096;
const ArenaThrowPhysicsBudget=2;
const ArenaThrowPhysicsReserve=.5;
const ArenaThrowProps={
    house:{roll:0,scale:1.25,inverseMass:.52,speed:6.5,bounce:3.1,support:.97,footing:.44,slope:.45},
    trophy:{roll:0,scale:1.34,inverseMass:.83,speed:8.2,bounce:4.5,support:.99,footing:.48,slope:.16},
    rose:{roll:Math.PI/2,scale:1.30,inverseMass:1.45,speed:9.4,bounce:2.6,support:.95,footing:.38,slope:.20}
};
const ArenaThrowSplats={
    tomato:{base:0xb73529,body:0xe44832,pieces:0xfa6448,radius:.91},
    egg:{base:0xcdbd85,body:0xf2e1ab,pieces:0xfff1d7,radius:.80},
    poop:{base:0x57301f,body:0x80462c,pieces:0xa3613c,radius:.74}
};

function Arena_throwFade(now,end,duration) {
    const t=Math.max(0,Math.min(1,(end-now)/duration));
    return t*t*(3-2*t);
}

function Arena_throwGround(x,z) {
    const {top,floor,halfDepth,rimScale,rimTop,walkoutX,walkouts}=ArenaDeck;
    const absX=Math.abs(x),absZ=Math.abs(z);
    if(absZ<=halfDepth && absX<=Arena_deckHalfWidth(z))return 0;
    if(absX<=walkoutX && walkouts.some(([start,end])=>z>=start && z<=end))return 0;
    if(absZ<=halfDepth*rimScale && absX<=Arena_deckHalfWidth(z/rimScale)*rimScale)return rimTop-top;
    return floor-top;
}

function Arena_throwSurface(base,x,z) {
    const offset=((x-base.x)**2+(z-base.z)**2)/(base.radius*base.radius);
    return base.y+base.supportHeight-base.height*base.prop.slope*offset;
}

// Pack small, flat-shaded templates once. Landing batches use one color per
// face and avoid rebuilding or uploading normals while the scene is running.
function Arena_throwTemplate(geometry,roll=0,normalize=true) {
    const position=new Float32Array(geometry.faces.length*9), color=new Float32Array(position.length);
    const cos=Math.cos(roll),sin=Math.sin(roll);
    let offset=0,bottom=Infinity,top=-Infinity,radius=0;
    for(const face of geometry.faces){
        const n=face.normal;
        const shade=.75+.25*Math.max(0,.34*(n.x*cos-n.y*sin)+.8*(n.x*sin+n.y*cos)+.49*n.z);
        for(const index of [face.a,face.b,face.c]){
            const v=geometry.vertices[index],x=v.x*cos-v.y*sin,y=v.x*sin+v.y*cos;
            position[offset]=x;color[offset++]=face.color.r*shade;
            position[offset]=y;color[offset++]=face.color.g*shade;
            position[offset]=v.z;color[offset++]=face.color.b*shade;
            bottom=Math.min(bottom,y);
            top=Math.max(top,y);
            radius=Math.max(radius,x*x+v.z*v.z);
        }
    }
    if(normalize)for(let i=1;i<position.length;i+=3)position[i]-=bottom;
    return {position,color,bottom,height:top-bottom,radius:Math.sqrt(radius)};
}

class ArenaThrowBatch {
    constructor(world,name,vertices,{poseCount=0,fadeDuration=0,flight=false}={}) {
        const geometry=new THREE.BufferGeometry();
        this.position=new THREE.BufferAttribute(new Float32Array(vertices*3),3).setDynamic(true);
        this.color=new THREE.BufferAttribute(new Float32Array(vertices*3),3).setDynamic(true);
        geometry.addAttribute("position",this.position);
        geometry.addAttribute("color",this.color);
        this.attributes=[this.position,this.color];
        let material;
        if(poseCount){
            this.poses=Array.from({length:poseCount},()=>new THREE.Vector4());
            const styles=Array.from({length:poseCount},()=>flight?new THREE.Quaternion():new THREE.Vector2(0,1));
            if(flight)this.rotations=styles;
            else this.tiltAndScale=styles;
            this.poseIndex=new THREE.BufferAttribute(new Float32Array(vertices),1).setDynamic(true);
            geometry.addAttribute("poseIndex",this.poseIndex);
            this.attributes.push(this.poseIndex);
            material=new THREE.ShaderMaterial({
                uniforms:{poses:{value:this.poses},styles:{value:styles}},
                vertexColors:THREE.VertexColors,
                vertexShader:`
                    uniform vec4 poses[${poseCount}];
                    uniform ${flight?"vec4":"vec2"} styles[${poseCount}];
                    attribute float poseIndex;
                    varying vec3 tint;
                    void main(){
                        tint=color;
                        int index=int(poseIndex);
                        vec4 pose=poses[index];
                        ${flight?`
                            vec4 rotation=styles[index];
                            vec3 v=position*pose.w;
                            vec3 p=v+2.0*cross(rotation.xyz,cross(rotation.xyz,v)+rotation.w*v);
                        `:`
                            float c=cos(pose.w),s=sin(pose.w);
                            vec3 p=vec3(c*position.x+s*position.z,position.y,c*position.z-s*position.x);
                            vec2 style=styles[index];
                            float lc=cos(style.x),ls=sin(style.x);
                            p.xy=vec2(lc*p.x-ls*p.y,ls*p.x+lc*p.y);
                            p*=style.y;
                        `}
                        p+=pose.xyz;
                        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);
                    }
                `,
                fragmentShader:"varying vec3 tint; void main(){gl_FragColor=vec4(tint,1.0);}"
            });
        }else if(fadeDuration){
            this.fadeEnd=new THREE.BufferAttribute(new Float32Array(vertices),1).setDynamic(true);
            this.time={value:0};
            geometry.addAttribute("fadeEnd",this.fadeEnd);
            this.attributes.push(this.fadeEnd);
            material=new THREE.ShaderMaterial({
                uniforms:{now:this.time,fadeDuration:{value:fadeDuration}},
                vertexColors:THREE.VertexColors,transparent:true,depthWrite:false,
                vertexShader:`
                    uniform float now;
                    uniform float fadeDuration;
                    attribute float fadeEnd;
                    varying vec3 tint;
                    varying float opacity;
                    void main(){
                        tint=color;
                        opacity=fadeEnd>0.0 ? smoothstep(0.0,fadeDuration,fadeEnd-now) : 1.0;
                        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
                    }
                `,
                fragmentShader:`
                    varying vec3 tint;
                    varying float opacity;
                    void main(){gl_FragColor=vec4(tint,opacity);}
                `
            });
        }else material=new THREE.MeshBasicMaterial({vertexColors:THREE.VertexColors});
        this.mesh=new THREE.Mesh(geometry,material);
        if(fadeDuration)this.mesh.renderOrder=-1;
        this.mesh.name=name;
        this.mesh.frustumCulled=false;
        world.add(this.mesh);
        this.clear();
    }
    append(shape,x,y,z,cos,sin,scale=1,poseIndex=0,fadeEnd=0) {
        const points=this.position.array;
        let offset=this.count*3;
        this.color.array.set(shape.color,offset);
        for(let i=0;i<shape.position.length;i+=3){
            const px=shape.position[i],pz=shape.position[i+2];
            points[offset++]=x+(px*cos+pz*sin)*scale;
            points[offset++]=y+shape.position[i+1]*scale;
            points[offset++]=z+(-px*sin+pz*cos)*scale;
        }
        const end=offset/3;
        this.poseIndex?.array.fill(poseIndex,this.count,end);
        this.fadeEnd?.array.fill(fadeEnd,this.count,end);
        this.count=end;
    }
    publish() {
        this.publishPoses();
        if(this.count)for(const attr of this.attributes){
            attr.updateRange.count=this.count*attr.itemSize;
            attr.needsUpdate=true;
        }
    }
    publishPoses() {
        this.mesh.visible=this.count>0;
        this.mesh.geometry.setDrawRange(0,this.count);
    }
    clear() {
        this.count=0;
        this.publish();
    }
}

// Cell width covers the largest pair of prop radii, so contacts only need adjacent cells.
class ArenaThrowGrid {
    constructor(cellSize) {
        this.cellSize=cellSize;
        this.columns=Math.ceil(2*ArenaDeck.slideX/cellSize);
        this.rows=Math.ceil(2*ArenaDeck.slideZ/cellSize);
        this.cells=Array.from({length:this.rows*this.columns},()=>[]);
        this.nearby=[];
    }
    rebuild(items) {
        for(const cell of this.cells)cell.length=0;
        for(let i=0;i<items.length;i++){
            const item=items[i];
            const col=Math.floor((item.x+ArenaDeck.slideX)/this.cellSize);
            const row=Math.floor((item.z+ArenaDeck.slideZ)/this.cellSize);
            this.cells[row*this.columns+col].push(i);
        }
    }
    around(x,z) {
        const col=Math.floor((x+ArenaDeck.slideX)/this.cellSize);
        const row=Math.floor((z+ArenaDeck.slideZ)/this.cellSize);
        const nearby=this.nearby;
        nearby.length=0;
        for(let j=Math.max(0,row-1);j<=Math.min(this.rows-1,row+1);j++){
            for(let i=Math.max(0,col-1);i<=Math.min(this.columns-1,col+1);i++){
                for(const index of this.cells[j*this.columns+i])nearby.push(index);
            }
        }
        return nearby;
    }
}

function Arena_stainModel(kind,style) {
    const shape=new THREE.Geometry();
    function puddle(x,z,y,radius,depth,tint,phase){
        const center=shape.vertices.length, count=14;
        shape.vertices.push(new THREE.Vector3(x,y+depth,z));
        for(let i=0;i<count;i++){
            const a=i*2*Math.PI/count, r=radius*(.83+.14*Math.sin(i*11.5+phase)+.07*Math.cos(i*3.5));
            shape.vertices.push(new THREE.Vector3(x+Math.cos(a)*r,y,z+Math.sin(a)*r*.83));
        }
        for(let i=0;i<count;i++){
            const face=new THREE.Face3(center,center+1+(i+1)%count,center+1+i);
            face.color.setHex(tint);shape.faces.push(face);
        }
    }
    puddle(0,0,0,style.radius,.019,style.base,2);
    puddle(-.09,.04,.014,style.radius*.76,kind==="poop"?.103:.030,style.body,1);
    for(let i=0;i<5;i++){
        const a=i*2.4, r=style.radius*(.69+i*.12);
        puddle(Math.cos(a)*r,Math.sin(a)*r,0,.10+i*.026,kind==="poop"?.066:.032,style.pieces,i);
    }
    if(kind==="egg"){
        puddle(.06,0,.037,.255,.090,0xffbd38,5);
        puddle(.02,-.035,.105,.12,.028,0xffd660,5);
        puddle(-.35,.19,.012,.19,.085,0xfff1d7,3);
    }
    shape.computeFaceNormals();
    const template=Arena_throwTemplate(shape);
    shape.dispose();
    return template;
}

class ArenaThrowImpacts {
    constructor(world,solidModel) {
        this.solids=[];this.stains=[];this.chips=[];
        this.retiringSolids=[];this.retiringStains=[];
        this.stackRoots=[];
        this.solidLimit=300;this.stainLimit=96;this.chipLimit=96;
        this.stainSlots=new Uint8Array(2*this.stainLimit);
        this.solidModels=new Map(Object.entries(ArenaThrowProps).map(([kind,prop])=>
            [kind,Arena_throwTemplate(solidModel(kind),prop.roll)]));
        const largestRadius=Math.max(...[...this.solidModels].map(([kind,shape])=>shape.radius*ArenaThrowProps[kind].scale));
        this.grid=new ArenaThrowGrid(2*largestRadius);
        const tallestSupport=Math.max(...[...this.solidModels].map(([kind,shape])=>{
            const {scale,support}=ArenaThrowProps[kind];
            return shape.height*scale*support;
        }));
        this.contactCeiling=ArenaDeck.top+tallestSupport*ArenaThrowStackLimit+.5;
        this.stainModels=new Map();
        this.chipModels=new Map();
        for(const [kind,style] of Object.entries(ArenaThrowSplats)){
            this.stainModels.set(kind,Arena_stainModel(kind,style));
            const chip=new THREE.TetrahedronGeometry(.19);
            chip.scale(1,kind==="egg"?.35:.74,.68);
            for(const face of chip.faces)face.color.setHex(style.pieces);
            this.chipModels.set(kind,Arena_throwTemplate(chip));
            chip.dispose();
        }
        const maxVertices=models=>Math.max(...[...models.values()].map(shape=>shape.position.length/3));
        this.world=world;
        this.verticesPerSolid=maxVertices(this.solidModels);
        this.solidBatches=[];
        while(this.solidBatches.length*ArenaThrowBatchSize<this.solidLimit)this.addSolidBatch();
        this.stainBatch=new ArenaThrowBatch(world,"arena-throw-stains",this.stainSlots.length*maxVertices(this.stainModels),
            {fadeDuration:ArenaThrowFade.stain});
        this.chipBatch=new ArenaThrowBatch(world,"arena-throw-fragments",this.chipLimit*maxVertices(this.chipModels));
        this.nextExpiry=Infinity;
        this.settleUntil=0;
        this.placementWorkRemaining=0;
    }
    addSolidBatch() {
        // Keep the per-prop transform uniforms within the WebGL 1 minimum limit.
        const batch=new ArenaThrowBatch(this.world,"arena-landed-throws-"+this.solidBatches.length,
            ArenaThrowBatchSize*this.verticesPerSolid,{poseCount:ArenaThrowBatchSize});
        const group={batch,items:[],dirty:false,fading:0};
        this.solidBatches.push(group);
        return group;
    }
    bound(item) {
        const maxX=ArenaDeck.slideX-item.radius, maxZ=ArenaDeck.slideZ-item.radius;
        if(Math.abs(item.x)>maxX){
            const side=Math.sign(item.x);
            item.x=side*maxX;
            if(item.vx*side>0)item.vx*=-.32;
        }
        if(Math.abs(item.z)>maxZ){
            const side=Math.sign(item.z);
            item.z=side*maxZ;
            if(item.vz*side>0)item.vz*=-.32;
        }
    }
    inBooth(item,x,z) {
        const absX=Math.abs(x),radius=item.radius;
        return Math.abs(z)<ArenaDeck.boothDepth+radius &&
            absX+radius>ArenaDeck.boothInner && absX-radius<ArenaDeck.boothOuter;
    }
    blocked(item,x,z) {
        return Arena_throwGround(x,z)>item.y+.035 || (item.y<1 && this.inBooth(item,x,z));
    }
    constrain(item,previousX,previousZ) {
        this.bound(item);
        if(!this.blocked(item,item.x,item.z))return;
        if(!this.blocked(item,previousX,item.z)){
            item.x=previousX;item.vx*=-.42;
        }else if(!this.blocked(item,item.x,previousZ)){
            item.z=previousZ;item.vz*=-.42;
        }else{
            item.x=previousX;item.z=previousZ;
            item.vx*=-.42;item.vz*=-.42;
        }
    }
    fits(item,x,z,evicted) {
        if(Math.abs(x)+item.radius>ArenaDeck.slideX || Math.abs(z)+item.radius>ArenaDeck.slideZ)return false;
        if(this.inBooth(item,x,z))return false;
        if(this.placementWorkRemaining<=0)return false;
        for(const index of this.grid.around(x,z)){
            this.placementWorkRemaining--;
            const other=this.solids[index];
            if(other===item || other===evicted || other.base)continue;
            const distance=item.radius+other.radius-ArenaThrowContactSlop;
            const dx=x-other.x,dz=z-other.z;
            if(dx*dx+dz*dz<distance*distance)return false;
        }
        return true;
    }
    findOpenFloor(item,evicted) {
        if(this.placementWorkRemaining<=0)return false;
        this.grid.rebuild(this.solids);
        if(this.fits(item,item.x,item.z,evicted))return true;
        for(let attempt=0;attempt<ArenaThrowPlacementAttempts && this.placementWorkRemaining>0;attempt++){
            const radius=.8*Math.sqrt(attempt+1),angle=item.yaw+attempt*2.399963;
            const x=item.x+Math.cos(angle)*radius,z=item.z+Math.sin(angle)*radius;
            if(!this.fits(item,x,z,evicted))continue;
            item.x=x;item.z=z;
            return true;
        }
        return false;
    }
    supportAt(x,z,evicted,candidates=this.solids) {
        let support=null,nearest=Infinity,highest=-Infinity;
        for(const candidate of candidates){
            const base=typeof candidate==="number"?this.solids[candidate]:candidate;
            if(base===evicted)continue;
            if(base.upper && base.upper!==evicted)continue;
            const distance=(x-base.x)**2+(z-base.z)**2;
            if(distance>(base.radius*ArenaThrowSupportReach)**2)continue;
            const height=Arena_throwSurface(base,x,z);
            if(height<highest || (height===highest && distance>=nearest))continue;
            let lower=base;
            while(lower && lower!==evicted)lower=lower.base;
            if(lower)continue;
            support=base;nearest=distance;highest=height;
        }
        return support;
    }
    stepStack(base) {
        let moving=false;
        while(base.upper){
            const item=base.upper;
            const dx=item.x-base.x,dz=item.z-base.z;
            const radius=base.radius,offset=Math.hypot(dx,dz)/radius;
            if(offset>ArenaThrowSupportReach){
                this.detach(item);
                item.leanSpeed+=(-dx+dz*.42)*3;
            }else{
                // Contact supports the weight. Friction transfers motion over time.
                const overhang=Math.max(0,offset-base.prop.footing);
                const grip=overhang>0?.085:.25;
                const slide=overhang*.8/radius;
                item.vx+=(base.vx-item.vx)*grip+dx*slide;
                item.vz+=(base.vz-item.vz)*grip+dz*slide;
                const y=Arena_throwSurface(base,item.x,item.z);
                item.moving ||= Math.abs(item.y-y)>.001 || Math.abs(item.vx)+Math.abs(item.vz)>.045;
                item.y=y;
                item.vy=base.vy;
            }
            moving ||= item.moving;
            base=item;
        }
        return moving;
    }
    detach(item) {
        item.base.upper=null;
        item.base=null;
        item.moving=true;
    }
    wake(now) {
        if(!this.settleUntil)this.slideTime=now-ArenaThrowStep;
        this.settleUntil=Math.max(this.settleUntil,now+ArenaThrowLife.settle);
    }
    retireSolid(item,now,start=now) {
        if(item.base)this.detach(item);
        if(item.upper){
            this.detach(item.upper);
            this.wake(now);
        }
        const end=start+ArenaThrowFade.solid;
        if(end<=now){
            this.removeSolidGeometry(item);
            return;
        }
        // Leave the last rendered pose in its batch while freeing the physics slot.
        if(this.retiringSolids.length===this.solidLimit)this.removeSolidGeometry(this.retiringSolids.shift());
        item.fadeEnd=end;
        item.renderGroup.fading++;
        this.retiringSolids.push(item);
    }
    removeSolidGeometry(item) {
        const group=item.renderGroup;
        group.items.splice(group.items.indexOf(item),1);
        if(item.fadeEnd)group.fading--;
        group.dirty=true;
    }
    retireStain(item,now,start=now) {
        const end=start+ArenaThrowFade.stain;
        if(end<=now){
            this.stainSlots[item.slot]=0;
        }else{
            if(this.retiringStains.length===this.stainLimit)this.stainSlots[this.retiringStains.shift().slot]=0;
            item.fadeEnd=end;
            this.retiringStains.push(item);
        }
        this.stainsDirty=true;
    }
    stepSolids(deadline) {
        const {solids,stackRoots}=this;
        let moving=false;
        for(const item of solids){
            const base=item.base;
            if(!base && item.upper)stackRoots.push(item);
            const tilt=base?((base.x-item.x)+(item.z-base.z)*.42)*.32:0;
            item.lean+=item.leanSpeed/60;
            item.leanSpeed=(item.leanSpeed+(tilt-item.lean)*.6)*.83;
            const previousX=item.x,previousZ=item.z;
            const speed=Math.abs(item.vx)+Math.abs(item.vz)+Math.abs(item.spin);
            item.moving=base?speed>.045:speed>.11 || item.vy!==0 || item.y>Arena_throwGround(previousX,previousZ);
            if(!item.moving)continue;
            moving=true;
            item.x+=item.vx/60;
            item.z+=item.vz/60;
            item.yaw+=item.spin/60;
            this.constrain(item,previousX,previousZ);
            item.spin*=.92;
            if(base)continue;
            const floor=Arena_throwGround(item.x,item.z);
            const drag=item.y>floor+.04?.979:.941;
            item.vx*=drag;item.vz*=drag;
            if(item.y>floor || item.vy!==0){
                item.y+=item.vy/60;
                item.vy-=25/60;
                if(item.y<=floor){
                    item.y=floor;
                    item.vy=item.vy<-2.2?-item.vy*.33:0;
                }
            }
        }
        for(const root of stackRoots)moving=this.stepStack(root)||moving;
        stackRoots.length=0;
        if(!moving)return true;
        if(performance.now()>=deadline)return false;
        // Two short passes let a hit travel into neighbouring props. Sleeping pairs
        // are skipped, and the grid tracks positions before each pass.
        let checked=0;
        for(let pass=0;pass<2;pass++){
            this.grid.rebuild(solids);
            for(let i=0;i<solids.length;i++){
                const a=solids[i];
                if(!a.moving)continue;
                for(const j of this.grid.around(a.x,a.z)){
                    if((checked++&7)===0 && performance.now()>=deadline)return false;
                    const b=solids[j];
                    if(i===j || (j<i && b.moving))continue;
                    this.collide(a,b);
                }
            }
        }
        return true;
    }
    collide(a,b) {
        if(a.base===b || b.base===a)return;
        if(a.y>b.y+b.height || b.y>a.y+a.height)return;
        const dx=b.x-a.x,dz=b.z-a.z,reach=a.radius+b.radius;
        const squared=dx*dx+dz*dz;
        if(squared>=reach*reach)return;
        const distance=Math.sqrt(squared);
        const nx=distance>.0001?dx/distance:-Math.cos(b.yaw);
        const nz=distance>.0001?dz/distance:-Math.sin(b.yaw);
        const invA=a.prop.inverseMass,invB=b.prop.inverseMass;
        const relativeX=b.vx-a.vx,relativeZ=b.vz-a.vz;
        const closing=relativeX*nx+relativeZ*nz;
        if(closing<0){
            const impulse=-1.54*closing/(invA+invB);
            a.vx-=nx*impulse*invA;a.vz-=nz*impulse*invA;
            b.vx+=nx*impulse*invB;b.vz+=nz*impulse*invB;
            const spin=Math.max(-4,Math.min(4,(relativeX*nz-relativeZ*nx)*.65));
            a.spin-=spin*invA;b.spin+=spin*invB;
            const kick=Math.min(4.8,-closing*.54),lean=nx*.96+nz*.69;
            if(closing<-1.5){
                a.leanSpeed-=kick*lean*invA;b.leanSpeed+=kick*lean*invB;
                if(a.y<Arena_throwGround(a.x,a.z)+.09)a.vy=Math.max(a.vy,kick*invA);
                if(b.y<Arena_throwGround(b.x,b.z)+.09)b.vy=Math.max(b.vy,kick*invB);
            }
        }
        a.moving=b.moving=true;
        if(reach-distance>ArenaThrowContactSlop){
            const correction=Math.min(.32,(reach-distance-ArenaThrowContactSlop)*.80)/(invA+invB);
            const ax=a.x,az=a.z,bx=b.x,bz=b.z;
            a.x-=nx*correction*invA;a.z-=nz*correction*invA;
            b.x+=nx*correction*invB;b.z+=nz*correction*invB;
            this.constrain(a,ax,az);this.constrain(b,bx,bz);
        }
    }
    stopSolids() {
        for(const item of this.solids){
            // Settle missed motion when the browser has not rendered for a while.
            if(!item.base){
                const {x,y,z}=item;
                item.y=Arena_throwGround(item.x,item.z);
                for(let upper=item.upper;upper;upper=upper.upper){
                    upper.x+=item.x-x;
                    upper.y+=item.y-y;
                    upper.z+=item.z-z;
                    this.bound(upper);
                }
            }
            item.vx=item.vz=item.spin=0;
            item.vy=item.leanSpeed=0;
            item.moving=false;
        }
        this.settleUntil=0;
    }
    arrive(item,now,details) {
        if(item.expires<=now)return;
        if(item.prop){
            let evicted=this.solids.length===this.solidLimit?this.solids[0]:null;
            if(evicted && evicted.hit>item.hit)return;
            item.x=item.to.x;item.z=item.to.z;
            item.vx=item.vy=item.vz=item.spin=item.lean=item.leanSpeed=0;
            const animated=now-item.hit<240;
            const contact=this.supportAt(item.x,item.z,evicted);
            let depth=0;
            for(let lower=contact;lower;lower=lower.base)depth++;
            const balanced=contact &&
                (item.x-contact.x)**2+(item.z-contact.z)**2<=(contact.radius*contact.prop.footing)**2;
            const stacked=contact && depth<ArenaThrowStackLimit && (animated || balanced);
            if(stacked){
                item.base=contact;contact.upper=item;
                item.y=Arena_throwSurface(contact,item.x,item.z);
            }else{
                if(!animated && !this.findOpenFloor(item,evicted)){
                    evicted??=this.solids[0]??null;
                    if(evicted && evicted.hit>item.hit)return;
                    if(evicted){item.x=evicted.x;item.z=evicted.z;}
                }
                item.y=animated && contact?Arena_throwSurface(contact,item.x,item.z):Arena_throwGround(item.x,item.z);
            }
            if(animated){
                const dx=item.to.x-item.from.x,dz=item.to.z-item.from.z;
                const speed=item.prop.speed/(Math.hypot(dx,dz)||1);
                const push=stacked?.35:1;
                item.vx=dx*speed*push;
                item.vz=dz*speed*push;
                item.spin=2.6*Math.sin(item.yaw);
                item.leanSpeed=3.6*Math.cos(item.yaw);
                if(!stacked){
                    item.vy=contact?1.8:item.prop.bounce;
                    // A grazing landing at the ends can continue off the deck.
                    if(Math.abs(item.z)>8.25)item.vz=Math.sign(item.z)*(3.3+Math.abs(item.vz)*.56);
                }
                this.wake(now);
            }
            if(evicted){
                const index=this.solids.indexOf(evicted);
                if(index!==-1)this.solids.splice(index,1);
                this.retireSolid(evicted,now);
            }
            // The age-sorted list can change without repacking the other render batches.
            const group=this.solidBatches.find(group=>group.items.length<ArenaThrowBatchSize)??this.addSolidBatch();
            item.renderGroup=group;
            group.items.push(item);
            group.dirty=true;
            this.solids.push(item);
            this.solids.sort((a,b)=>a.hit-b.hit);
        }else{
            if(this.stains.length===this.stainLimit){
                if(this.stains[0].hit>item.hit)return;
                this.retireStain(this.stains.shift(),now);
            }
            item.slot=this.stainSlots.indexOf(0);
            this.stainSlots[item.slot]=1;
            this.stains.push(item);
            this.stains.sort((a,b)=>a.hit-b.hit);
            this.stainsDirty=true;
            if(details && now-item.hit<ArenaThrowLife.chips)this.scatter(item);
        }
        this.nextExpiry=Math.min(this.nextExpiry,item.expires);
    }
    scatter(item) {
        const shape=this.chipModels.get(item.kind);
        for(let i=0;i<6 && this.chips.length<this.chipLimit;i++){
            const a=item.yaw+i*Math.PI/3, speed=(item.kind==="poop"?.61:1)*(.57+i*.085);
            this.chips.push({item,shape,dx:Math.cos(a)*speed,dz:Math.sin(a)*speed,
                height:.25+i*.052,angle:a});
        }
    }
    expire(now) {
        for(let i=this.retiringSolids.length-1;i>=0;i--){
            if(this.retiringSolids[i].fadeEnd>now)continue;
            this.removeSolidGeometry(this.retiringSolids[i]);
            this.retiringSolids.splice(i,1);
        }
        for(let i=this.retiringStains.length-1;i>=0;i--){
            if(this.retiringStains[i].fadeEnd>now)continue;
            this.stainSlots[this.retiringStains[i].slot]=0;
            this.retiringStains.splice(i,1);
            this.stainsDirty=true;
        }
        if(now<this.nextExpiry)return;
        while(this.solids[0]?.expires<=now){
            const item=this.solids.shift();
            this.retireSolid(item,now,item.expires);
        }
        while(this.stains[0]?.expires<=now){
            const item=this.stains.shift();
            this.retireStain(item,now,item.expires);
        }
        this.nextExpiry=Math.min(this.solids[0]?.expires??Infinity,this.stains[0]?.expires??Infinity);
    }
    update(now) {
        const settling=this.settleUntil>0;
        if(settling){
            if(now-this.slideTime>240){
                this.stopSolids();
            }else{
                // Cap catch-up work after a slow frame.
                const steps=Math.min(4,Math.floor((now-this.slideTime+.001)/ArenaThrowStep));
                const deadline=performance.now()+ArenaThrowPhysicsBudget-ArenaThrowPhysicsReserve;
                for(let i=0;i<steps;i++){
                    if(performance.now()>=deadline || !this.stepSolids(deadline))break;
                }
                this.slideTime=Math.max(this.slideTime+steps*ArenaThrowStep,now-4*ArenaThrowStep);
                if(now>=this.settleUntil){
                    const falling=this.solids.some(item=>!item.base &&
                        (item.vy!==0 || item.y>Arena_throwGround(item.x,item.z)+ArenaThrowContactSlop));
                    // Crowded props can keep bumping each other near a ledge.
                    if(!falling || now>=this.settleUntil+ArenaThrowLife.settleGrace)this.stopSolids();
                }
            }
        }
        for(const group of this.solidBatches){
            const {batch,items,dirty}=group;
            if(!dirty && !settling && !group.fading)continue;
            if(dirty)batch.count=0;
            for(let index=0;index<items.length;index++){
                const item=items[index];
                if(dirty)batch.append(item.shape,0,0,0,1,0,item.scale,index);
                batch.poses[index].set(item.x,ArenaDeck.top+item.y,item.z,item.yaw);
                const scale=item.fadeEnd?Arena_throwFade(now,item.fadeEnd,ArenaThrowFade.solid):1;
                batch.tiltAndScale[index].set(Math.max(-.36,Math.min(.36,item.lean)),scale);
            }
            if(dirty){
                batch.publish();
                group.dirty=false;
            }
        }
        const stains=this.stainBatch;
        stains.time.value=now;
        if(this.stainsDirty){
            stains.count=0;
            for(const item of this.retiringStains.concat(this.stains))stains.append(this.stainModels.get(item.kind),item.to.x,
                ArenaDeck.top+.013+item.slot*.00047,item.to.z,item.cos,item.sin,1,0,item.fadeEnd);
            stains.publish();
            this.stainsDirty=false;
        }
        const batch=this.chipBatch;
        if(!batch.count && !this.chips.length)return;
        batch.count=0;
        let live=0;
        for(const chip of this.chips){
            const t=(now-chip.item.hit)/ArenaThrowLife.chips;
            if(t>=1)continue;
            this.chips[live++]=chip;
            const {x,z}=chip.item.to, angle=chip.angle+t*8;
            const scale=Arena_throwFade(now,chip.item.hit+ArenaThrowLife.chips,ArenaThrowFade.chip);
            batch.append(chip.shape,x+chip.dx*t,ArenaDeck.top+.02+4*chip.height*t*(1-t),
                z+chip.dz*t,Math.cos(angle),Math.sin(angle),scale);
        }
        this.chips.length=live;
        batch.publish();
    }
    animating() {
        return !!(this.chips.length||this.retiringSolids.length||this.retiringStains.length||this.settleUntil);
    }
    clear() {
        this.solids.length=this.stains.length=this.chips.length=0;
        this.retiringSolids.length=this.retiringStains.length=0;
        this.stainSlots.fill(0);
        for(const group of this.solidBatches){
            group.items.length=0;
            group.dirty=false;
            group.fading=0;
            group.batch.clear();
        }
        this.stainBatch.clear();this.chipBatch.clear();
        this.nextExpiry=Infinity;this.settleUntil=0;
        this.stainsDirty=false;
    }
    dispose() {
        for(const {batch} of this.solidBatches)Arena_disposeObject(batch.mesh);
        Arena_disposeObject(this.stainBatch.mesh);
        Arena_disposeObject(this.chipBatch.mesh);
    }
}
