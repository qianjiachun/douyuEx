// The four video faces use the same local horizontal axis in the model and DOM projection.
const ArenaDisplay = { width:21, height:11.8125, y:14.8, depth:10.62 };
function Arena_facePoint(face, x, y, offset = 0) {
    const a = face * Math.PI/2, d = ArenaDisplay.depth + offset;
    return [Math.cos(a)*x + Math.sin(a)*d, y, -Math.sin(a)*x + Math.cos(a)*d];
}

// Bake tinted faces into one indexed buffer per section, allowing frustum culling.
class ArenaSurfaces {
    constructor() { this.xyz=[]; this.rgb=[]; this.index=[]; this.tint=new THREE.Color(); }
    quad(a,b,c,d,color,shade=1) {
        const i=this.xyz.length/3, k=this.tint.setHex(color);
        for (const p of [a,b,c,d]) {
            this.xyz.push(p[0],p[1],p[2]);
            this.rgb.push(k.r*shade,k.g*shade,k.b*shade);
        }
        this.index.push(i,i+1,i+2,i,i+2,i+3);
    }
    box(x,y,z,w,h,d,tint,angle=0) {
        const cs=Math.cos(angle), sn=Math.sin(angle);
        const p=(i,j,k)=>[x+i*w*cs+k*d*sn,y+j*h,z-i*w*sn+k*d*cs];
        const ring=j=>[p(-.5,j,-.5),p(.5,j,-.5),p(.5,j,.5),p(-.5,j,.5)];
        const top=ring(.5), bottom=ring(-.5);
        this.quad(...top,tint);
        for(let i=0;i<4;i++) this.quad(bottom[i],bottom[(i+1)%4],top[(i+1)%4],top[i],tint,[.74,.62,.83,.69][i]);
    }
    beam(a,b,r,color) {
        const p=new THREE.Vector3(...a), q=new THREE.Vector3(...b);
        const axis=q.clone().sub(p).normalize();
        const u=new THREE.Vector3().crossVectors(axis,Math.abs(axis.y)>.96?new THREE.Vector3(1,0,0):new THREE.Vector3(0,1,0)).normalize().multiplyScalar(r);
        const v=new THREE.Vector3().crossVectors(axis,u);
        const ring=t=>[u,v,u.clone().negate(),v.clone().negate()].map(off=>t.clone().add(off).toArray());
        const l=ring(p), h=ring(q);
        for(let i=0;i<4;i++) this.quad(l[i],h[i],h[(i+1)%4],l[(i+1)%4],color,.7+i*.09);
    }
    append(surface) {
        const offset = this.xyz.length / 3;
        for (const value of surface.xyz) this.xyz.push(value);
        for (const value of surface.rgb) this.rgb.push(value);
        for (const index of surface.index) this.index.push(offset + index);
    }
    mesh(parent) {
        const geo=new THREE.BufferGeometry();
        geo.addAttribute("position",new THREE.BufferAttribute(new Float32Array(this.xyz),3));
        geo.addAttribute("color",new THREE.BufferAttribute(new Float32Array(this.rgb),3));
        geo.setIndex(new THREE.BufferAttribute(this.xyz.length/3>65535?new Uint32Array(this.index):new Uint16Array(this.index),1));
        geo.computeBoundingSphere();
        const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:THREE.VertexColors,side:THREE.DoubleSide}));
        parent.add(mesh);
        return mesh;
    }
}

function Arena_sign(parent,text,w,h,x,y,z,angle,background="#172338",ink="#eeeeeb") {
    const canvas=document.createElement("canvas");
    canvas.width=512; canvas.height=128;
    const ctx=canvas.getContext("2d");
    ctx.fillStyle=background; ctx.fillRect(0,0,512,128);
    ctx.fillStyle=ink; ctx.font="bold 78px Arial, Microsoft YaHei, sans-serif";
    ctx.textAlign="center"; ctx.textBaseline="middle"; ctx.fillText(text,256,68,480);
    const texture=new THREE.Texture(canvas);
    texture.needsUpdate=true;
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:texture}));
    mesh.position.set(x,y,z); mesh.rotation.y=angle; parent.add(mesh);
    return mesh;
}
// One atlas and draw call for the sector numbers on the balcony fascia.
function Arena_balconySigns(world,catalog) {
    const canvas=document.createElement("canvas");
    canvas.width=1024;canvas.height=512;
    const ctx=canvas.getContext("2d"),geometry=new THREE.Geometry();
    ctx.textAlign="center";ctx.textBaseline="middle";ctx.font="bold 23px Arial";
    let index=0;
    for(const block of catalog.blocks){
        if(block.part==="内")continue;
        const col=index%8,row=Math.floor(index/8),x=col*128,y=row*32;
        ctx.fillStyle=["#a15c48","#47697c","#59647d","#925c36"][block.tier];ctx.fillRect(x,y,128,32);
        ctx.fillStyle="#ffffff";ctx.fillText(String(block.section),x+64,y+17);index++;
        const p=catalog.point(block,.5,-.025),a=Math.atan2(-p.x,-p.z),i=geometry.vertices.length;
        for(const [side,h] of [[-1.35,-.85],[1.35,-.85],[1.35,-.16],[-1.35,-.16]])
            geometry.vertices.push(new THREE.Vector3(p.x+side*Math.cos(a),p.y+h,p.z-side*Math.sin(a)));
        const uv=(dx,dy)=>new THREE.Vector2((x+dx)/1024,1-(y+dy)/512);
        geometry.faces.push(new THREE.Face3(i,i+1,i+2),new THREE.Face3(i,i+2,i+3));
        geometry.faceVertexUvs[0].push([uv(1,31),uv(127,31),uv(127,1)],[uv(1,31),uv(127,1),uv(1,1)]);
    }
    const map=new THREE.Texture(canvas);map.needsUpdate=true;
    world.add(new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide})));
}
// Build in desk-local coordinates. Both teams face their own monitors toward centre court.
function Arena_teamStations(world, stage, side) {
    const jersey = side < 0 ? 0x38b9ce : 0xfb744c;
    const skin = side < 0 ? 0xd5a07f : 0xe7b392;
    const head = new ArenaSurfaces(), arm = new ArenaSurfaces();
    head.box(0, .03, 0, .29, .33, .26, skin);
    head.box(-.015, .19, 0, .30, .11, .28, 0x3e3235);
    head.box(-.035, .25, 0, .09, .045, .32, 0x171f32);
    for (const z of [-.16,.16]) head.box(-.035, .07, z, .16, .17, .065, 0x233546);
    head.beam([.01,.06,.17],[.17,-.04,.13],.018,0x232c38);
    function limb(surface, rings, tint) {
        let previous;
        for (const [x,y,z,height,width] of rings) {
            const ring=[];
            for (let i=0;i<8;i++) {
                const a=i*Math.PI/4;
                ring.push([x,y+height*Math.cos(a),z+width*Math.sin(a)]);
            }
            if (previous) for (let i=0;i<8;i++) {
                const next=(i+1)%8;
                surface.quad(previous[i],ring[i],ring[next],previous[next],tint,.80+.16*Math.cos(i*Math.PI/4));
            }
            previous=ring;
        }
    }
    limb(arm,[
        [-.025,.005,0,.058,.059],[.055,0,0,.066,.064],[.14,-.009,0,.059,.062],
        [.255,-.022,0,.038,.042],[.315,-.027,0,.035,.057],[.38,-.048,.005,.021,.051],
        [.404,-.054,.004,.009,.026],[.409,-.055,.003,.001,.003]
    ],skin);
    const template = new THREE.Group();
    const headMesh = head.mesh(template), armMesh = arm.mesh(template);
    const rigs = [];
    for (let i = 0; i < 5; i++) {
        const z = (i-2)*2.1, baseX = side*9.88, forward = -side;
        const X = n => baseX + forward*n;
        const Z = n => z + forward*n;
        const box = (x,y,offset,w,h,d,color) => stage.box(X(x),y,Z(offset),w,h,d,color);
        const beam = (a,b,r,color) => stage.beam([X(a[0]),a[1],Z(a[2])],[X(b[0]),b[1],Z(b[2])],r,color);
        // Chair, seated legs, shoes and team jersey.
        box(-.03,1.15,0,.13,.42,.13,0x263449);
        box(-.02,1.38,0,.54,.12,.51,0x253342);
        box(-.27,1.78,0,.11,.84,.46,0x27394b);
        box(-.34,2.04,0,.045,.23,.35,jersey);
        box(.015,1.8,0,.36,.63,.48,jersey);
        box(.04,2.11,0,.28,.09,.33,0xece9dc);
        for (const hand of [-1,1]) {
            const offset = hand*.175;
            beam([.03,1.48,offset],[.42,1.44,offset],.12,0x293144);
            beam([.42,1.44,offset],[.38,1.05,offset],.091,0x30394a);
            box(.45,.99,offset,.30,.12,.16,0xe3e4df);
            limb(stage,[
                [X(-.025),2.01,Z(hand*.22),.091,.095],
                [X(.055),2.0,Z(hand*.235),.105,.095],
                [X(.16),1.91,Z(hand*.255),.079,.083],
                [X(.205),1.875,Z(hand*.269),.076,.079]
            ],jersey);
            limb(stage,[
                [X(.196),1.875,Z(hand*.269),.070,.068],
                [X(.236),1.84,Z(hand*.27),.061,.061]
            ],skin);
        }
        box(.88,1.765,0,.76,.09,1.68,0x394754);
        box(.93,1.35,0,.15,.77,.12,0x293443);
        box(1.08,1.94,0,.08,.28,.14,0x222a35);
        box(1.09,2.26,0,.093,.56,1.04,0x1c2938);
        box(1.037,2.26,0,.012,.46,.93,side < 0 ? 0x86c8cc : 0xd69c89);
        box(.64,1.824,-.10,.21,.025,.54,0x1c2938);
        box(.64,1.835,.31,.12,.046,.085,0x182535);
        const rig = new THREE.Group();
        rig.name = "stage-player-" + (side < 0 ? "blue-" : "orange-") + (i+1);
        rig.position.set(baseX,0,z);
        rig.rotation.y = forward > 0 ? 0 : Math.PI;
        const face = headMesh.clone(); face.position.set(.075,2.29,0);
        const hands = [-1,1].map(hand => {
            const mesh = armMesh.clone();
            mesh.position.set(.23,1.84,hand*.27);
            return mesh;
        });
        rig.add(face,...hands); world.add(rig);
        rigs.push({face,hands,phase:i*2.19 + side*.81});
    }
    return rigs;
}

function* Arena_buildHall(world,room) {
    const catalog=Arena_catalog(), shell=new THREE.Group(), roof=new ArenaSurfaces(), stage=new ArenaSurfaces();
    world.add(shell);
    const lights=[], banks=new Map(), structure=new ArenaSurfaces();
    const pickGroup=new THREE.Group();
    pickGroup.visible=false;
    world.add(pickGroup);
    const chairColors=[0x334d66,0x3b5a70,0x3d4963,0x684649];
    const tierNeon=[0x36dbed,0xa68bff,0xec74ba,0xffbb72];
    for (const block of catalog.blocks) {
        const bat=new ArenaSurfaces(), shape=block.shape;
        const pos=(across,out,y)=>{const p=catalog.point(block,across,out);return [p.x,y,p.z];};
        const slices=block.side%2?4:1;
        for(let row=0;row<shape.rows;row++) {
            const lo=row/shape.rows, hi=(row+1)/shape.rows, y=shape.base+(row+.5)*shape.rise;
            for(let n=0;n<slices;n++) {
                const a=n/slices,b=(n+1)/slices;
                bat.quad(pos(a,lo,y),pos(b,lo,y),pos(b,hi,y),pos(a,hi,y),0x202c3c);
                bat.quad(pos(a,lo,y-shape.rise),pos(b,lo,y-shape.rise),pos(b,lo,y),pos(a,lo,y),0x192332);
                if(row===0) {
                    bat.quad(pos(a,lo,y-2),pos(b,lo,y-2),pos(b,lo,y-.1),pos(a,lo,y-.1),0x364357);
                    // Put the diffuser in front of the fascia, keeping the bright core clear at shallow angles.
                    const ribbon=(low,high,strength)=>bat.quad(pos(a,-.012,y+low),pos(b,-.012,y+low),
                        pos(b,-.012,y+high),pos(a,-.012,y+high),tierNeon[block.tier],strength);
                    ribbon(-.55,-.41,.27);ribbon(-.41,-.28,1);ribbon(-.28,-.18,.39);
                    bat.beam(pos(a,lo,y+.72),pos(b,lo,y+.72),.055,0xafb5bd);
                    bat.beam(pos(a,lo,y),pos(a,lo,y+.72),.045,0x9daaba);
                }
            }
            // Bright stair nosings make each radial aisle visible from the upper tiers.
            bat.quad(pos(.002,lo,y+.012),pos(.034,lo,y+.012),pos(.034,lo+.014,y+.012),pos(.002,lo+.014,y+.012),0x7cbadb);
        }
        structure.append(bat);
        const surface=bat.mesh(pickGroup);
        surface.userData.section=block;
        const color=block.tier===3?0xa66b50:chairColors[(block.tier===0?Math.floor(block.section/4):block.tier)%4];
        const key=block.tier*8+block.side;
        if (!banks.has(key)) banks.set(key,{mid:new ArenaSurfaces(),far:new ArenaSurfaces(),parts:[]});
        const bank=banks.get(key);
        for(let start=0;start<block.columns;start+=8){
            const end=Math.min(start+8,block.columns),mid=bank.mid,far=bank.far,points=[];
            const first=mid.index.length;
            for(let row=0;row<shape.rows;row++){
                const out=(row+.5)/shape.rows;
                const vertex=(col,h)=>pos(.035+.93*col/block.columns,out,shape.base+row*shape.rise+h);
                far.quad(vertex(start,.4),vertex(end,.4),vertex(end,.83),vertex(start,.83),color);
                for(let col=start;col<end;col++){
                    const p=catalog.seat(block.first+row*block.columns+col);points.push(p);
                    const sn=Math.sin(p.angle),cs=Math.cos(p.angle);
                    const shell=(x,y,z)=>[p.x+x*cs+z*sn,p.y+y,p.z-x*sn+z*cs];
                    mid.quad(shell(-.28,.38,-.21),shell(.28,.38,-.21),shell(.28,.40,.20),shell(-.28,.40,.20),color);
                    mid.quad(shell(-.28,.39,.14),shell(.28,.39,.14),shell(.27,.78,.23),shell(-.27,.78,.23),color);
                    mid.quad(shell(-.27,.78,.23),shell(.27,.78,.23),shell(.27,.78,.32),shell(-.27,.78,.32),color,.80);
                    mid.quad(shell(-.27,.78,.32),shell(.27,.78,.32),shell(.28,.39,.24),shell(-.28,.39,.24),color,.68);
                }
            }
            const bounds=new THREE.Box3();
            const point=new THREE.Vector3();
            for (const p of points) bounds.expandByPoint(point.set(p.x,p.y+.5,p.z));
            const sphere=bounds.getBoundingSphere(new THREE.Sphere());
            sphere.radius+=.7;
            bank.parts.push({first,count:mid.index.length-first,sphere,makeFine(){
                const chairs=new ArenaSurfaces();
                for(const p of points){
                    const sn=Math.sin(p.angle),cs=Math.cos(p.angle);
                    const part=(side,up,depth,w,h,d,angle,tint)=>chairs.box(p.x+side*cs+depth*sn,p.y+up,p.z-side*sn+depth*cs,w,h,d,tint,p.angle+angle);
                    part(0,.34,0,.56,.13,.46,0,color);
                    part(0,.58,.23,.36,.42,.10,0,color);
                    for(const side of [-1,1]){
                        part(side*.224,.565,.20,.14,.39,.10,side*.35,color);
                        part(side*.18,.15,.08,.053,.3,.075,0,0x414952);
                    }
                }
                return chairs.mesh(world);
            }});
            yield;
        }
        if(block.tier===3){
            const suiteColor=0x80674f,top=shape.base+2.9;
            for(const side of [0,1]){
                structure.quad(pos(side,0,shape.base),pos(side,1,shape.base),pos(side,1,top),pos(side,0,top),suiteColor);
            }
            structure.quad(pos(0,1,shape.base),pos(1,1,shape.base),pos(1,1,top),pos(0,1,top),0x4c392e);
            structure.quad(pos(0,0,top),pos(1,0,top),pos(1,1,top),pos(0,1,top),0x594637);
            structure.quad(pos(0,0,top-.12),pos(1,0,top-.12),pos(1,0,top),pos(0,0,top),0xffc587);
        }
        // Enclose the concourses behind each tier and mark their portals.
        const top=shape.base+shape.rows*shape.rise;
        for(let n=0;n<slices;n++){
            const a=n/slices,b=(n+1)/slices;
            structure.quad(pos(a,1,top),pos(b,1,top),pos(b,1,.05),pos(a,1,.05),block.tier===2?0x45515e:0x2c3542);
            structure.quad(pos(a,1.01,top),pos(b,1.01,top),pos(b,1.14,top),pos(a,1.14,top),0x687381);
        }
        if(block.tier===1){
            const mouth=catalog.point(block,.07,-.12), a=Math.atan2(mouth.x,mouth.z);
            structure.box(mouth.x,shape.base-.85,mouth.z,1.25,1.75,.7,0x121d2a,a);
        }
        const led=new ArenaSurfaces();
        for(let n=0;n<slices;n++) {
            const a=n/slices,b=(n+1)/slices,y=shape.base;
            led.quad(pos(a,-.008,y-.2),pos(b,-.008,y-.2),pos(b,-.008,y),pos(a,-.008,y),0xffb064);
        }
        const strip=led.mesh(world);
        const centre=catalog.point(block,.5,.5);
        strip.visible=false; lights.push([Math.atan2(centre.x,centre.z),strip]);
        yield;
    }
    for(const side of [-1,1]){
        for(let i=-5;i<=5;i++){
            const x=i*11, z=side*60;
            structure.beam([x,1,z],[x+1.7,12,z-side*1.2],.45,0xc1c9ce);
            if(i%2===0){
                const tint=i%4===0?0xaa503d:0x496d89;
                structure.quad([x-1,28,z],[x+1,28,z],[x+1,24,z],[x-1,24.4,z],tint);
                structure.beam([x-1.15,28,z],[x+1.15,28,z],.07,0xb8a692);
            }
        }
    }
    const seatBanks=[];
    for (const bank of banks.values()) {
        const medium=bank.mid.mesh(world), ribbon=bank.far.mesh(world);
        const detail=new THREE.Group();
        detail.visible=false;
        world.add(detail);
        // When a close chair replaces part of a bank, draw its neighbours
        // from the same GPU buffers using their original index ranges.
        for (const part of bank.parts) {
            const range=new THREE.BufferGeometry();
            range.addAttribute("position",medium.geometry.attributes.position);
            range.addAttribute("color",medium.geometry.attributes.color);
            range.setIndex(medium.geometry.index);
            range.setDrawRange(part.first,part.count);
            range.boundingSphere=part.sphere;
            part.medium=new THREE.Mesh(range,medium.material);
            part.medium.matrixAutoUpdate=false;
            detail.add(part.medium);
        }
        seatBanks.push({medium,ribbon,detail,parts:bank.parts,bounds:medium.geometry.boundingSphere});
        yield;
    }
    structure.mesh(world);
    yield;
    Arena_balconySigns(world,catalog);
    stage.box(0,-.65,0,129,1,99,0x101824);
    stage.box(0,.22,0,25,.9,19,0x67534b);
    stage.box(0,.4,17,4.5,.65,16,0x845b47);
    stage.box(0,.42,-14,4.5,.69,10,0x845b47);
    const players=[];
    for(const sign of [-1,1]) {
        stage.box(sign*9,.79,0,4.1,.24,13,0x69717b);
        stage.box(sign*11.08,.84,0,.13,.13,13,sign<0?0x5bd0db:0xf28d60);
        stage.box(sign*2.17,.76,17,.10,.065,16,0x4ff5ec);
        stage.box(sign*2.17,.78,-14,.10,.065,10,0xc48cff);
        players.push(...Arena_teamStations(world,stage,sign));
        yield;
    }
    const display=ArenaDisplay,feedback=[];
    for(let f=0;f<4;f++) {
        const at=(x,y,offset)=>Arena_facePoint(f,x,y,offset);
        const bottom=display.y-display.height/2, top=bottom+display.height;
        const half=display.width/2;
        stage.quad(at(-half,bottom,0),at(half,bottom,0),at(half,top,0),at(-half,top,0),0x172337);
        stage.beam(at(-half-.32,bottom-.2,0),at(half+.32,bottom-.2,0),.18,0xf47744);
        stage.beam(at(-half-.32,top+.25,0),at(half+.32,top+.25,0),.24,0x718092);
        for(let k=-9;k<10;k+=3) {
            stage.beam(at(k,top+.4,0),at(k+1.5,top+.4,-2),.09,0x788493);
            stage.beam(at(k+1.5,top+.4,-2),at(k+3,top+.4,0),.09,0x788493);
        }
        // Corner lighting towers and their diagonal lattice.
        for(const d of [-.30,.30]) stage.beam(at(half+.45+d,.5,.35),at(half+.45+d,top+.65,.35),.13,0x4e5868);
        for(let h=1;h<top;h+=2) stage.beam(at(half+.15,h,.35),at(half+.75,h+1.9,.35),.075,0x818998);
        const p=at(0,display.y,.035);
        Arena_sign(world,"SHANGHAI   /   MAJOR",18.9,3.3,...p,f*Math.PI/2,"#152032","#ff9f65");
        const led=at(0,bottom-.65,.04);
        feedback.push(Arena_sign(world,"上海  /  "+(room||"MAJOR"),17,.85,...led,f*Math.PI/2,"#4b3029","#f7be8d"));
    }
    stage.mesh(world);
    yield;
    // Faceted sail ribs spring from behind the upper bowl. The roof is lifted in the cutaway view.
    for(let bay=0;bay<13;bay++) {
        const x=-67+bay*11.1;
        const arc=(a,offset,rise)=>[x+offset+Math.cos(a)*2.4,8+Math.cos(a)*(33+rise),Math.sin(a)*61];
        for(let i=0;i<26;i++) {
            const a=(i/26-.5)*Math.PI,b=((i+1)/26-.5)*Math.PI;
            roof.quad(arc(a,-.45,0),arc(b,-.45,0),arc(b,1.45,2.5),arc(a,1.45,2.5),0x36445a);
            roof.quad(arc(a,1.45,2.5),arc(b,1.45,2.5),arc(b,2.2,1),arc(a,2.2,1),0x313e51);
            if(bay<12) roof.quad(arc(a,2.2,1),arc(b,2.2,1),arc(b,10.6,.1),arc(a,10.6,.1),i%4?0x141f2d:0x253141);
        }
        for(const z of [-22,22]) roof.box(x,36,z,3.1,.15,.52,0x84735a);
    }
    const rooftop=roof.mesh(shell);
    rooftop.material.transparent=true;
    return {roof:rooftop,lights,seatBanks,pickTargets:pickGroup.children,feedback,players};
}
