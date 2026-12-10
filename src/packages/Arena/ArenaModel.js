// The four video faces use the same local horizontal axis in the model and DOM projection.
const ArenaDisplay = { width:21, height:11.8125, y:14.8, depth:10.62 };
const ArenaDeck = {
    top:.675, floor:-.15, rimTop:.19, rimScale:1.026, halfWidth:13, halfDepth:9.5, cornerX:7, cornerZ:5,
    walkoutX:2.25, walkouts:[[-19,-9.5],[9.5,25]], boothInner:6.6, boothOuter:11.15, boothDepth:6.5,
    throwX:5.4, throwZ:7.2, slideX:17.5, slideZ:17.2, colors:[0x63e1ef,0xff9b62]
};
function Arena_eventRandom(id,eventTime,salt=0) {
    let state=(Math.imul(id+1,0x9e3779b1)^Math.trunc(eventTime??performance.now())^salt)>>>0;
    return ()=>{
        state=(state+0x6d2b79f5)>>>0;
        let value=state;
        value=Math.imul(value^(value>>>15),value|1);
        value^=value+Math.imul(value^(value>>>7),value|61);
        return ((value^(value>>>14))>>>0)/4294967296;
    };
}
function Arena_deckHalfWidth(z) {
    const {halfWidth,halfDepth,cornerX,cornerZ}=ArenaDeck;
    return halfWidth-Math.max(0,Math.abs(z)-cornerZ)*(halfWidth-cornerX)/(halfDepth-cornerZ);
}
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

function Arena_stageLED(world,outline) {
    const trim=new ArenaSurfaces(), travel=[];
    const length=2*(14+10+2*7.5);
    let distance=0;
    for(let i=0;i<outline.length;i++){
        const [x,z]=outline[i],[xx,zz]=outline[(i+1)%outline.length];
        const color=i===0||i===4?0x829bb6:ArenaDeck.colors[x+xx<0?0:1];
        trim.quad([x*1.002,.525,z*1.002],[xx*1.002,.525,zz*1.002],
            [xx*1.002,.585,zz*1.002],[x*1.002,.585,z*1.002],color);
        const end=distance+Math.hypot(xx-x,zz-z)/length;
        travel.push(distance,end,end,distance);
        distance=end;
    }
    const ring=trim.mesh(world);
    ring.name="arena-stage-led";
    ring.geometry.addAttribute("travel",new THREE.BufferAttribute(new Float32Array(travel),1));
    ring.material.dispose();
    ring.material=new THREE.ShaderMaterial({
        uniforms:{sweep:{value:-1}},vertexColors:THREE.VertexColors,side:THREE.DoubleSide,
        vertexShader:`
            attribute float travel;
            varying float perimeter;
            varying vec3 tint;
            void main(){
                perimeter=travel;
                tint=color;
                gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
            }
        `,
        fragmentShader:`
            uniform float sweep;
            varying float perimeter;
            varying vec3 tint;
            void main(){
                float gap=mod(sweep-perimeter+1.0,1.0);
                float pulse=sweep<0.0?0.0:(1.0-smoothstep(0.015,0.16,gap))*(1.0-smoothstep(0.85,1.0,sweep));
                gl_FragColor=vec4(mix(tint*0.52,mix(tint,vec3(1.0),0.64),pulse),1.0);
            }
        `
    });
    return ring;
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
        const suite=block.tier===3,front=suite?-.34/block.shape.depth:-.04;
        const p=catalog.point(block,.5,front),left=catalog.point(block,.48,front),right=catalog.point(block,.52,front);
        const a=Math.atan2(right.z-left.z,left.x-right.x),i=geometry.vertices.length;
        const half=suite?.55:1.35,bottom=suite?block.shape.base+3.35:p.y-.85,top=suite?bottom+.27:p.y-.16;
        for(const [side,h] of [[-half,bottom],[half,bottom],[half,top],[-half,top]])
            geometry.vertices.push(new THREE.Vector3(p.x+side*Math.cos(a),h,p.z-side*Math.sin(a)));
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
    const rigs = [];
    for (let i = 0; i < 5; i++) {
        const z = (i-2)*2.1, baseX = side*9.88, forward = -side;
        const X = n => baseX + forward*n;
        const Z = n => z + forward*n;
        const box = (x,y,offset,w,h,d,color) => stage.box(X(x),y,Z(offset),w,h,d,color);
        box(-.03,1.15,0,.13,.42,.13,0x263449);
        box(-.02,1.38,0,.54,.12,.51,0x253342);
        box(-.26,1.72,0,.11,.76,.46,0x27394b);
        box(-.32,2.02,0,.045,.16,.34,jersey);
        box(1.19,1.39,0,.09,.79,1.68,0x202c3a);
        box(1.245,1.64,0,.016,.035,1.59,jersey);
        box(.52,1.75,0,.035,.055,1.68,jersey);
        box(.88,1.765,0,.76,.09,1.68,0x394754);
        box(.93,1.35,0,.15,.77,.12,0x293443);
        box(1.08,1.94,0,.08,.28,.14,0x222a35);
        box(1.09,2.26,0,.093,.56,1.04,0x1c2938);
        box(1.037,2.26,0,.012,.46,.93,side < 0 ? 0x86c8cc : 0xd69c89);
        box(.619,1.820,-.15,.194,.028,.52,0x1b2430);
        for(let row=0;row<4;row++)for(let col=0;col<12;col++)
            box(.55+row*.042,1.84,-.38+col*.041,.031,.012,.033,0x68717b);
        box(.612,1.829,.245,.11,.044,.078,0x212735);
        const rig=new THREE.Group(),blue=side<0;
        rig.name="stage-player-"+(blue?"blue-":"orange-")+(i+1);
        rig.position.set(X(.025),.98,z);rig.rotation.y=forward*Math.PI/2;rig.scale.setScalar(1.065);
        world.add(rig);
        const profile=Arena_catalog().profile({skin:[0,2,1,7,3][(i+(blue?0:2))%5],gender:i===3?1:0,hair:[0,3,0,2,1][i],
            dye:[0,1,5,0,1][i],jersey:blue?1:7,shirtNumber:(blue?10:20)+i+1,name:(blue?"AZURE":"AMBER")+" "+(i+1)});
        const distant=Arena_matchSilhouette(rig,profile);
        rigs.push({rig,distant,profile,phase:i*2.19+side*.81});
    }
    return rigs;
}

// One bay extends from a pointed foot to a flared eave, narrows over
// the crown and opens again at the opposite eave of the main arena.
function Arena_buildEnvelope(world, roof) {
    let facade = new ArenaSurfaces();
    const bays = 10;
    const bayWidth = 2 / bays;
    const span = u => 78 * Math.sqrt(Math.max(.16, 1 - .72 * u * u));
    const eave = u => 23 - 2 * u * u;
    function roofPoint(u, t, lift = 0) {
        const arch = 1 - t * t;
        return [u * (80 + 9 * arch), eave(u) + (24 - 7 * u * u) * arch + lift, t * span(u)];
    }
    function footPoint(u, side, height, depth = 0) {
        return [u * (77 + 3 * height), eave(u) * height, side * (span(u) - 3.7 * (1 - height) + depth)];
    }
    for (let bay = 0; bay < bays; bay++) {
        const center = -1 + (bay + .5) * bayWidth;
        const left = center - bayWidth / 2, right = center + bayWidth / 2;
        for (let section = 0; section < 20; section++) {
            const a = section / 10 - 1, b = a + .1;
            // Darker inset roof panels border the double-curved aluminium.
            const rim = (t, edge) => roofPoint(center + edge * bayWidth * (.11 + .39 * t ** 4), t);
            const crest = t => roofPoint(center + .025 * (1 - t * t), t, 1.7 * (1 - t * t));
            const shade = .94 + .055 * (1 - a * a) - .045 * a;
            roof.quad(rim(a,-1),rim(b,-1),crest(b),crest(a),0xf0f1ef,shade);
            roof.quad(crest(a),crest(b),rim(b,1),rim(a,1),0xc9d3d8,shade);
            for (const edge of [-1,1]) {
                const end = edge < 0 ? left : right;
                roof.quad(rim(a,edge),rim(b,edge),roofPoint(end,b,-.32),roofPoint(end,a,-.32),0x8996a2,shade);
            }
            // The inner lining and triangular steel chords are visible from the seats.
            roof.quad(roofPoint(left,a,-.64),roofPoint(left,b,-.64),roofPoint(right,b,-.64),roofPoint(right,a,-.64),0x262c35,shade);
            const lower = t => roofPoint(center,t,-3.1);
            roof.beam(lower(a),lower(b),.23,0x5b6067);
            for(const chord of [-.019,.019]){
                roof.beam(roofPoint(center+chord,a,-.85),roofPoint(center+chord,b,-.85),.17,0x656a70);
                roof.beam(lower(section%2 ? b : a),roofPoint(center+chord,section%2 ? a : b,-.85),.105,0x73787c);
            }
            // Lateral restraints and maintenance lighting connect the main frames.
            if(section%3===1){
                roof.beam(roofPoint(left,a,-1.45),roofPoint(right,a,-1.45),.12,0x545b62);
                roof.beam(roofPoint(left,a,-1.45),roofPoint(right,b,-1.45),.072,0x454c54);
                const [x,y,z]=lower(a);
                roof.box(x,y-.28,z,1.18,.38,.58,0x242a30);
                roof.quad([x-.52,y-.48,z-.23],[x+.52,y-.48,z-.23],[x+.52,y-.48,z+.23],[x-.52,y-.48,z+.23],0xcbc9bb);
            }
        }
        for (const side of [-1,1]) {
            for (let row = 0; row < 6; row++) {
                const a = row / 6, b = (row + 1) / 6;
                const width = h => bayWidth * (.042 + .458 * h ** 1.85);
                const rim = (h, edge) => footPoint(center + edge * width(h),side,h);
                const fold = h => footPoint(center,side,h,1.5 * Math.sin(h * Math.PI));
                facade.quad(rim(a,-1),rim(b,-1),fold(b),fold(a),0xe2e6e6,.94 + .06 * a);
                facade.quad(fold(a),fold(b),rim(b,1),rim(a,1),0xb8c4ca,.93 + .07 * a);
                for (let panel = 0; panel < 4; panel++) {
                    const u = left + bayWidth * panel / 4, v = u + bayWidth / 4;
                    const pane = (u,h) => footPoint(u,side,h,-1.3);
                    const glass = row === 0 ? 0x435460 : row === 1 ? 0x344653 : 0x5a6d7a;
                    facade.quad(pane(u,a),pane(v,a),pane(v,b),pane(u,b),glass,.78 + .038 * row + .025 * (panel%2));
                    facade.beam(pane(u,a),pane(u,b),.082,0x80909a);
                    facade.beam(pane(u,b),pane(v,b),.065,0x81919a);
                }
            }
        }
    }
    // The glazed end walls follow the bowed perimeter of the roof.
    for (const end of [-1,1]) {
        for (let section = 0; section < 20; section++) {
            const a = section / 10 - 1, b = a + .1;
            const pane = (t,h) => {
                const [x,y,z] = roofPoint(end,t);
                return [x - end * (1 - h) * 3,y * h,z - 3.7 * t * (1 - h)];
            };
            for (let row = 0; row < 8; row++) {
                const h = row / 8, top = (row + 1) / 8;
                roof.quad(pane(a,h),pane(a,top),pane(b,top),pane(b,h),0x627684,.67 + .035 * row + .02 * (section%3));
                roof.beam(pane(a,h),pane(a,top),.08,0x84929a);
                roof.beam(pane(a,top),pane(b,top),.065,0x788a95);
            }
        }
    }
    facade.mesh(world);
    facade = new ArenaSurfaces();
    // The main hall sits on a paved island reached by bridges.
    const perimeter = (angle, radiusX, radiusZ, height) => {
        const x = Math.cos(angle), z = Math.sin(angle);
        return [radiusX * Math.sign(x) * Math.abs(x) ** .79,height,radiusZ * Math.sign(z) * Math.abs(z) ** .79];
    };
    for (let segment = 0; segment < 80; segment++) {
        const a = segment * Math.PI / 40, b = (segment + 1) * Math.PI / 40;
        function band(rx,rz,y,ox,oz,oy,tint) {
            facade.quad(perimeter(a,rx,rz,y),perimeter(b,rx,rz,y),perimeter(b,ox,oz,oy),perimeter(a,ox,oz,oy),tint);
        }
        band(0,0,-.6,99,85,-.6,0x66727b);
        band(99,85,-.6,102,88,-.74,0x929b9d);
        band(102,88,-.74,102.5,88.5,-2.5,0x53616a);
        band(102.5,88.5,-2.5,127,110,-2.5,0x486674);
        band(127,110,-2.5,127.4,110.4,-1.4,0x71818a);
        band(127.4,110.4,-1.4,133,116,-1.4,0x747f86);
        band(133,116,-1.4,410,370,-1.45,0x43544f);
        if(segment % 4 !== 0 && Math.abs(Math.cos(a)) > .16) {
            const [x,,z] = perimeter(a,138,120,0);
            const h = 2.3 + .7 * Math.sin(segment * 5);
            facade.beam([x,-1.4,z],[x,h*.61,z],.16,0x5d5147);
            const leaf = (i,r,y) => [x + r*Math.cos(i*Math.PI/3),y,z + r*Math.sin(i*Math.PI/3)];
            for(let i=0;i<6;i++){
                const tint = i<3 ? 0x41584f : 0x52685c;
                facade.quad(leaf(i,.65,h*.5),leaf(i+1,.65,h*.5),leaf(i+1,1.6,h),leaf(i,1.6,h),tint);
                facade.quad(leaf(i,1.6,h),leaf(i+1,1.6,h),leaf(i+1,.35,h+1.4),leaf(i,.35,h+1.4),tint,1.12);
            }
        }
    }
    for (const side of [-1,1]) {
        facade.box(0,-.95,side*102,10,.55,32,0x899298);
        for(const edge of [-1,1]) {
            facade.box(edge*5,-.15,side*102,.15,.16,32,0x9ca6aa);
            for(let post=-15; post<=15; post+=3)facade.box(edge*5,-.46,side*102+post,.09,.64,.09,0x687882);
        }
    }
    const grounds = facade.mesh(world);
    grounds.visible = false;
    return grounds;
}

// A rear cross-aisle separates the top row from the circular foyer.
// Leave actual openings in the bowl wall and recess the doors behind them.
function Arena_upperConcourse(structure,pos,slices,top){
    const wall=1.30,back=1.48,head=top+2.55,parapet=top+4.4;
    const length=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
    const width=length(pos(0,wall,top),pos(1,wall,top));
    const end=Math.min(.44,.055+2.45/Math.max(1,width)),start=.055;
    const face=(a,b,low,high,out,tint)=>structure.quad(pos(a,out,low),pos(b,out,low),pos(b,out,high),pos(a,out,high),tint);
    for(let panel=0;panel<slices;panel++){
        const a=panel/slices,b=(panel+1)/slices;
        structure.quad(pos(a,1,top),pos(b,1,top),pos(b,wall,top),pos(a,wall,top),0x535256);
        face(a,b,head,parapet,wall,0x303139);
        if(a<start)face(a,Math.min(b,start),top,head,wall,0x35363c);
        if(b>end)face(Math.max(a,end),b,top,head,wall,0x35363c);
        face(a,b,parapet-.20,parapet,wall-.015,0x55535a);
        structure.beam(pos(a,wall-.01,head+.12),pos(b,wall-.01,head+.12),.045,0x66676a);
    }
    for(const edge of [start,end]){
        structure.quad(pos(edge,wall,top),pos(edge,back,top),pos(edge,back,head),pos(edge,wall,head),0x22242c);
    }
    structure.quad(pos(start,wall,head),pos(end,wall,head),pos(end,back,head),pos(start,back,head),0x22242c);
    structure.quad(pos(start,wall,top),pos(end,wall,top),pos(end,back,top),pos(start,back,top),0x515053);
    face(start,end,top,head,back,0x242a32);
    const mid=(start+end)/2;
    face(mid-.22*(end-start),mid+.22*(end-start),head+.18,head+.39,wall-.022,0x9ebbb0);
}

// One repeating cutout preserves individual chair backs when a whole row
// is drawn as a strip in the distant seating banks.
function Arena_seatBackTexture(){
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=64;
    const ctx=canvas.getContext("2d"),paint=ctx.createLinearGradient(0,6,0,62);
    paint.addColorStop(0,"#f4f2f0");paint.addColorStop(.42,"#d7d3d2");paint.addColorStop(1,"#918e92");
    ctx.fillStyle=paint;ctx.beginPath();ctx.moveTo(8,56);
    ctx.quadraticCurveTo(5,38,7,12);ctx.quadraticCurveTo(8,5,17,4);
    ctx.quadraticCurveTo(32,2,47,4);ctx.quadraticCurveTo(56,5,57,12);
    ctx.quadraticCurveTo(59,38,56,56);ctx.quadraticCurveTo(33,63,8,56);ctx.fill();
    const map=new THREE.Texture(canvas);map.wrapS=THREE.RepeatWrapping;map.needsUpdate=true;
    return map;
}

// Two open rows face the bowl. The counter and lounge sit on a raised
// landing underneath the upper deck. Depths below are in scene metres.
function Arena_suiteFinishes(){
    // Bake the reading lights and material grain once for the entire ring.
    const canvas=document.createElement("canvas");canvas.width=1024;canvas.height=512;
    const ctx=canvas.getContext("2d");
    function surface(index,stops,paint){
        ctx.save();ctx.translate(index%2*512,Math.floor(index/2)*256);
        ctx.beginPath();ctx.rect(0,0,512,256);ctx.clip();
        const gradient=ctx.createLinearGradient(0,0,0,256);
        stops.forEach(([at,color])=>gradient.addColorStop(at,color));
        ctx.fillStyle=gradient;ctx.fillRect(0,0,512,256);
        paint();ctx.restore();
    }
    function glow(x,y,w,h,center,edge){
        ctx.save();ctx.translate(x,y);ctx.scale(w,h);
        const light=ctx.createRadialGradient(0,0,0,0,0,1);light.addColorStop(0,center);light.addColorStop(1,edge);
        ctx.fillStyle=light;ctx.fillRect(-1,-1,2,2);ctx.restore();
    }
    surface(0,[[0,"#29272a"],[.54,"#444248"],[1,"#313137"]],()=>{
        ctx.fillStyle="#beb4a510";
        for(let y=1;y<256;y+=3)ctx.fillRect(y%2,y,512,1);
        for(const x of [185,256,328,399])glow(x,170,26,12,"#0c0d12c0","#0c0d1200");
        glow(258,45,49,26,"#0c0d1280","#0c0d1200");
    });
    surface(1,[[0,"#534036"],[.12,"#805f49"],[.62,"#684e40"],[1,"#322c2d"]],()=>{
        for(let x=0;x<512;x+=2){ctx.fillStyle="rgba(26,15,10,"+(.024+.026*Math.cos(x*1.7))+")";ctx.fillRect(x,0,1,256);}
        for(let x=0;x<512;x+=43){ctx.fillStyle="#302825";ctx.fillRect(x,0,1.3,256);ctx.fillStyle="#b3936e66";ctx.fillRect(x+1.4,0,1,256);}
        for(const x of [84,265,425])glow(x,78,61,105,"#ffce8648","#ffd89800");
    });
    surface(2,[[0,"#252327"],[.55,"#50453e"],[1,"#342f32"]],()=>{
        for(const x of [88,256,424]){
            glow(x,123,54,39,"#ffce8529","#ffce8500");
            ctx.fillStyle="#302923";ctx.fillRect(x-7,120,14,6);
            ctx.fillStyle="#fde7ba";ctx.fillRect(x-4,121,8,3);
        }
    });
    surface(3,[[0,"#61564c"],[.07,"#ad9580"],[.7,"#95816e"],[1,"#6c5e57"]],()=>{
        for(const x of [80,431])glow(x,130,79,125,"#ffe3a993","#ffe3a900");
    });
    const geometry=new ArenaSurfaces(),uv=[];
    return {
        quad(index,points,from=0,to=1){
            geometry.quad(...points,0xffffff);
            const x=index%2*512,y=Math.floor(index/2)*256;
            for(const [u,v] of [[from,1],[to,1],[to,0],[from,0]])uv.push((x+1+u*510)/1024,1-(y+1+v*254)/512);
        },
        mount(world){
            const mesh=geometry.mesh(world),map=new THREE.Texture(canvas);
            mesh.geometry.addAttribute("uv",new THREE.BufferAttribute(new Float32Array(uv),2));
            map.needsUpdate=true;mesh.material.map=map;
        }
    };
}

function Arena_buildSuite(structure,glass,finishes,block,pos){
    const {base,depth}=block.shape, floor=.60,ceiling=3.48,rear=5.9;
    const at=(u,d,h)=>pos(u,d/depth,base+h);
    function slab(a,b,front,back,lo,hi,color){
        const ring=h=>[at(a,front,h),at(b,front,h),at(b,back,h),at(a,back,h)];
        const top=ring(hi),bottom=ring(lo);
        structure.quad(...top,color);
        structure.quad(...bottom,color,.78);
        for(let i=0;i<4;i++){const j=(i+1)%4;structure.quad(bottom[i],bottom[j],top[j],top[i],color,[.86,.73,.65,.80][i]);}
    }
    // Segment the deck and canopy so corner rooms follow the curved fascia.
    for(let panel=0;panel<4;panel++){
        const a=panel/4,b=(panel+1)/4;
        slab(a,b,depth,rear,floor-.14,floor,0x77695e);
        slab(a,b,rear,rear+.14,floor,ceiling,0x56453b);
        slab(a,b,-.25,rear,ceiling,ceiling+.16,0x63594f);
        slab(a,b,-.28,-.16,ceiling-.14,ceiling+.16,0x42444a);
        slab(a,b,2.24,2.31,ceiling-.018,ceiling,0xf4dbad);
        glass.quad(at(a+.002,-.13,.15),at(b-.002,-.13,.15),at(b-.002,-.13,.83),at(a+.002,-.13,.83),0xafcbd1);
        structure.beam(at(a,-.13,.85),at(b,-.13,.85),.028,0xa6b1b4);
        structure.beam(at(a,-.13,.13),at(a,-.13,.84),.024,0x829193);
        const face=(front,back,height)=>[at(a,front,height),at(b,front,height),at(b,back,height),at(a,back,height)];
        finishes.quad(0,face(depth,rear,floor+.004),a,b);
        finishes.quad(2,face(-.25,rear,ceiling-.004),a,b);
        finishes.quad(1,[at(a,rear-.01,floor),at(b,rear-.01,floor),at(b,rear-.01,ceiling),at(a,rear-.01,ceiling)],a,b);
    }
    for(const edge of [0,.981]){
        slab(edge,edge+.019,depth,rear,floor,ceiling,0x665951);
        slab(edge,edge+.019,-.16,depth,0,.79,0x9a8b7d);
        slab(edge,edge+.019,-.16,depth,.79,.84,0x695547);
    }
    // Warm panels, inset entry door and a separate refreshment cabinet.
    slab(.07,.25,rear-.065,rear,floor,2.87,0x4e453e);
    slab(.078,.242,rear-.076,rear-.064,floor+.025,2.80,0x76604d);
    slab(.214,.222,rear-.11,rear-.07,1.49,1.67,0xb3b4aa);
    slab(.67,.95,5.16,5.83,floor,1.41,0x675143);
    slab(.66,.96,5.12,5.84,1.41,1.48,0xc7bca7);
    for(const u of [.68,.77,.86]){
        slab(u,u+.081,5.14,5.16,floor+.075,1.36,0x846b54);
        slab(u+.033,u+.053,5.125,5.14,1.27,1.29,0xc1af98);
    }
    // The low counter runs parallel to the open front. Leave a circulation aisle.
    slab(.28,.88,2.32,2.83,1.56,1.64,0xc6b59b);
    finishes.quad(3,[at(.28,2.32,1.644),at(.88,2.32,1.644),at(.88,2.83,1.644),at(.28,2.83,1.644)]);
    for(const u of [.31,.84])slab(u,u+.018,2.38,2.77,floor,1.56,0x5d5045);
    structure.beam(at(.32,2.79,.86),at(.85,2.79,.86),.02,0xa99376);
    for(const u of [.37,.79]){
        slab(u-.012,u+.012,2.46,2.62,1.645,1.68,0x79654c);
        slab(u-.011,u+.011,2.47,2.61,1.68,1.86,0xffedbc);
    }
    for(const u of [.36,.50,.64,.78]){
        slab(u-.032,u+.032,3.17,3.48,floor,floor+.04,0x43434a);
        structure.beam(at(u,3.33,floor),at(u,3.33,1.24),.045,0x9a9790);
        slab(u-.027,u+.027,3.12,3.53,1.24,1.34,0x725d51);
        slab(u-.027,u+.027,3.49,3.54,1.33,1.55,0x816d60);
    }
    slab(.38,.58,5.19,5.66,floor+.08,.91,0x443b38);
    for(const u of [.38,.48]){
        slab(u,u+.098,5.15,5.64,.91,1.05,0x8d7666);
        slab(u,u+.098,5.63,5.78,.96,1.44,0x977f6c);
    }
    for(const u of [.365,.578])slab(u,u+.017,5.16,5.75,.79,1.23,0x715b50);
    slab(.41,.56,4.35,4.78,.97,1.05,0xb09a80);
    slab(.473,.497,4.49,4.64,floor,.97,0x49484a);
    // A small diffused table lamp is visible from the opposite stand.
    slab(.832,.852,5.40,5.57,1.48,1.60,0x615346);
    slab(.824,.86,5.34,5.64,1.60,1.84,0xffdead);
}

function* Arena_buildHall(world,room) {
    const catalog=Arena_catalog(), shell=new THREE.Group(), roof=new ArenaSurfaces(), stage=new ArenaSurfaces();
    world.add(shell);
    const lights=[], banks=new Map(), structure=new ArenaSurfaces(),suiteGlass=new ArenaSurfaces(),suiteFinishes=Arena_suiteFinishes();
    const pickGroup=new THREE.Group();
    pickGroup.visible=false;
    world.add(pickGroup);
    const chairColors=[0x85464c,0x74414a,0x613a45,0x644854];
    const tierNeon=[0x575c65,0x59606a,0x575960,0x6a696b];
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
                    if(block.tier===0 && y>2)
                        bat.quad(pos(a,lo,-.12),pos(b,lo,-.12),pos(b,lo,y-2),pos(a,lo,y-2),0x21232a);
                    // Put the diffuser in front of the fascia, keeping the bright core clear at shallow angles.
                    const ribbon=(low,high,strength)=>bat.quad(pos(a,-.012,y+low),pos(b,-.012,y+low),
                        pos(b,-.012,y+high),pos(a,-.012,y+high),tierNeon[block.tier],strength);
                    ribbon(-.55,-.41,.27);ribbon(-.41,-.28,1);ribbon(-.28,-.18,.39);
                    if(block.tier!==3){
                        bat.beam(pos(a,lo,y+.72),pos(b,lo,y+.72),.055,0xafb5bd);
                        bat.beam(pos(a,lo,y),pos(a,lo,y+.72),.045,0x9daaba);
                    }
                }
            }
            // Bright stair nosings make each radial aisle visible from the upper tiers.
            bat.quad(pos(.002,lo,y+.015),pos(.034,lo,y+.015),pos(.034,hi,y+.015),pos(.002,hi,y+.015),0x625d60);
            bat.quad(pos(.002,lo,y+.025),pos(.034,lo,y+.025),pos(.034,lo+.012,y+.025),pos(.002,lo+.012,y+.025),0xa39b87);
        }
        structure.append(bat);
        const surface=bat.mesh(pickGroup);
        surface.userData.section=block;
        const color=chairColors[block.tier];
        const key=block.tier*8+block.side;
        if (!banks.has(key)) banks.set(key,{mid:new ArenaSurfaces(),far:new ArenaSurfaces(),farUV:[],parts:[]});
        const bank=banks.get(key);
        for(let start=0;start<block.columns;start+=8){
            const end=Math.min(start+8,block.columns),mid=bank.mid,far=bank.far,points=[];
            const first=mid.index.length;
            for(let row=0;row<shape.rows;row++){
                const out=(row+.5)/shape.rows;
                const vertex=(col,h)=>pos(.035+.93*col/block.columns,out,shape.base+row*shape.rise+h);
                far.quad(vertex(start,.4),vertex(end,.4),vertex(end,.83),vertex(start,.83),color);
                bank.farUV.push(0,0,end-start,0,end-start,1,0,1);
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
                    if(block.tier===3){
                        part(0,.36,0,.61,.15,.49,0,color);
                        part(0,.64,.24,.60,.47,.12,0,color);
                        part(0,.15,.05,.18,.30,.22,0,0x414249);
                        for(const side of [-1,1]){
                            part(side*.326,.45,.035,.048,.23,.07,0,0x46434a);
                            part(side*.326,.57,.015,.08,.06,.36,0,0x453a3c);
                        }
                        continue;
                    }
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
        if(block.tier===3)Arena_buildSuite(structure,suiteGlass,suiteFinishes,block,pos);
        // Enclose the concourses behind each tier and mark their portals.
        const top=shape.base+shape.rows*shape.rise;
        if(block.tier===2)Arena_upperConcourse(structure,pos,slices,top);
        for(let n=0;n<slices;n++){
            const a=n/slices,b=(n+1)/slices;
            structure.quad(pos(a,1,top),pos(b,1,top),pos(b,1,.05),pos(a,1,.05),block.tier===2?0x45515e:0x2c3542);
            if(block.tier<2)structure.quad(pos(a,1.01,top),pos(b,1.01,top),pos(b,1.14,top),pos(a,1.14,top),0x687381);
            if(block.tier===1||block.tier===2){
                const soffit=shape.base-1.55;
                structure.quad(pos(a,.19,soffit-.25),pos(b,.19,soffit-.25),pos(b,0,soffit),pos(a,0,soffit),0x252731);
            }
        }
        if(block.tier===1){
            const mouth=catalog.point(block,.07,-.12), a=Math.atan2(mouth.x,mouth.z);
            structure.box(mouth.x,shape.base-.85,mouth.z,1.25,1.75,.7,0x121d2a,a);
        }
        const led=new ArenaSurfaces();
        for(let n=0;n<slices;n++) {
            const a=n/slices,b=(n+1)/slices,y=shape.base;
            led.quad(pos(a,-.022,y-.53),pos(b,-.022,y-.53),pos(b,-.022,y-.12),pos(a,-.022,y-.12),0xffffff);
        }
        const strip=led.mesh(world);
        const centre=catalog.point(block,.5,.5);
        strip.visible=false; lights.push([Math.atan2(centre.x,centre.z),strip,block]);
        yield;
    }
    const seatBanks=[];
    const seatBack=Arena_seatBackTexture();
    for (const bank of banks.values()) {
        const medium=bank.mid.mesh(world), ribbon=bank.far.mesh(world);
        ribbon.geometry.addAttribute("uv",new THREE.BufferAttribute(new Float32Array(bank.farUV),2));
        ribbon.material.map=seatBack;ribbon.material.alphaTest=.40;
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
    structure.mesh(world).name="arena-seating-structure";
    const guard=suiteGlass.mesh(world);
    guard.material.transparent=true;guard.material.opacity=.14;guard.material.depthWrite=false;
    suiteFinishes.mount(world);
    yield;
    Arena_balconySigns(world,catalog);
    stage.box(0,ArenaDeck.floor-.5,0,129,1,99,0x161920);
    // The finals floor has clipped corners, two opposing booths and axial walkouts.
    const {cornerX,cornerZ,halfWidth,halfDepth,rimScale,rimTop,walkoutX,walkouts}=ArenaDeck;
    const outline=[[-cornerX,-halfDepth],[cornerX,-halfDepth],[halfWidth,-cornerZ],[halfWidth,cornerZ],
        [cornerX,halfDepth],[-cornerX,halfDepth],[-halfWidth,cornerZ],[-halfWidth,-cornerZ]];
    const stageLED=Arena_stageLED(world,outline);
    for(let i=0;i<outline.length;i++){
        const [x,z]=outline[i],[xx,zz]=outline[(i+1)%outline.length];
        const side=(scale,y,upperScale,upperY,tint)=>stage.quad([x*scale,y,z*scale],[xx*scale,y,zz*scale],
            [xx*upperScale,upperY,zz*upperScale],[x*upperScale,upperY,z*upperScale],tint);
        side(rimScale,ArenaDeck.floor,rimScale,rimTop,0x252d39);
        side(rimScale,rimTop,.984,.29,0x3b4859);
        side(.984,.29,.984,.43,0x121923);
        side(.984,.43,1,.53,0x43546a);
        side(1,.53,1,ArenaDeck.top,0x273446);
        stage.quad([0,.666,0],[x,.666,z],[xx,.666,zz],[0,.666,0],0x252e3b);
    }
    const rows=[-9.5,-7.25,-5,-2.5,0,2.5,5,7.25,9.5], y=ArenaDeck.top;
    for(let row=0;row<rows.length-1;row++){
        const z=rows[row]+.018,zz=rows[row+1]-.018;
        const clamp=(x,z)=>Math.max(.035-Arena_deckHalfWidth(z),Math.min(x,Arena_deckHalfWidth(z)-.035));
        for(let col=-5;col<5;col++){
            const x=col*2.6+.018,xx=x+2.564;
            if(x>=Math.max(Arena_deckHalfWidth(z),Arena_deckHalfWidth(zz))||
                xx<=-Math.max(Arena_deckHalfWidth(z),Arena_deckHalfWidth(zz)))continue;
            stage.quad([clamp(x,z),y,z],[clamp(xx,z),y,z],[clamp(xx,zz),y,zz],[clamp(x,zz),y,zz],
                (row+col)%2===0?0x48525f:0x434d59,1-.12*Math.min(1,Math.abs(col+.5)/4));
        }
    }
    for(const [start,end] of walkouts)stage.box(0,.335,(start+end)/2,2*walkoutX,.67,end-start,0x343f4e);
    const floorMark=Arena_sign(world,"SHANGHAI  /  MAJOR",7,1.5,0,.685,0,0,"#454f5b","#95a4b4");
    floorMark.rotation.x=-Math.PI/2;
    const players=[];
    for(const sign of [-1,1]){
        const edge=ArenaDeck.colors[sign<0?0:1];
        stage.box(sign*ArenaDeck.boothInner,.681,0,.065,.012,2*ArenaDeck.boothDepth,edge);
        stage.box(sign*8.85,.68,6.52,4.5,.02,.07,edge);
        stage.box(sign*8.85,.68,-6.52,4.5,.02,.07,edge);
        stage.box(sign*9,.79,0,4.1,.24,13,0x263341);
        stage.box(sign*11.08,.84,0,.13,.13,13,edge);
        const front=sign*8.37, lip=sign*8.25;
        stage.quad([front,.92,-5.95],[front,.92,5.95],[lip,1.56,5.43],[lip,1.56,-5.43],0x364659);
        stage.quad([lip,1.56,-5.43],[lip,1.56,5.43],[sign*8.50,1.66,5.12],[sign*8.50,1.66,-5.12],0x566578);
        for(let n=-2;n<=2;n++)stage.box(sign*8.28,1.36,n*2.1,.27,.07,1.84,edge);
        for(const end of [-1,1]){
            stage.quad([front,.92,end*5.95],[sign*10.8,.92,end*6.42],
                [sign*10.8,1.37,end*6.04],[lip,1.56,end*5.43],0x415165);
            stage.beam([lip,1.55,end*5.43],[sign*10.8,1.38,end*6.04],.035,edge);
        }
        for(const [start,end] of walkouts){
            const z=(start+end)/2,span=end-start;
            stage.box(sign*1.93,.676,z,.09,.018,span,0x88b2cb);
            stage.box(sign*2.12,.675,z,.028,.018,span,0x526982);
        }
        players.push(...Arena_teamStations(world,stage,sign));
        yield;
    }
    const display=ArenaDisplay,feedback=[];
    for(let f=0;f<4;f++) {
        const at=(x,y,offset)=>Arena_facePoint(f,x,y,offset);
        const bottom=display.y-display.height/2, top=bottom+display.height;
        const half=display.width/2;
        stage.quad(at(-half,bottom,0),at(half,bottom,0),at(half,top,0),at(-half,top,0),0x172337);
        // Place the forward-facing trim outside the video projection.
        stage.quad(at(-half-.04,top+.06,.12),at(half+.04,top+.06,.12),
            at(half-.72,top+.94,.28),at(-half+.72,top+.94,.28),0x35475d);
        stage.quad(at(-half-.04,bottom-.07,.12),at(half+.04,bottom-.07,.12),
            at(half-.45,bottom-.34,.19),at(-half+.45,bottom-.34,.19),0x394b62);
        for(const sign of [-1,1]){
            const color=ArenaDeck.colors[sign<0?0:1];
            stage.quad(at(sign*(half+.06),bottom-.12,.13),at(sign*(half+.55),bottom+.48,.20),
                at(sign*(half+.67),top-.59,.26),at(sign*(half+.06),top+.08,.13),0x2b3a4d);
            stage.beam(at(sign*(half+.12),top+.15,.28),at(sign*(half-.57),top+.80,.31),.07,color);
            stage.beam(at(sign*(half+.52),bottom+.58,.25),at(sign*(half+.60),bottom+2.1,.29),.062,color);
            for(let n=0;n<6;n++){
                const u=sign*(.45+n*1.48);
                stage.quad(at(u,top+.28,.32),at(u+sign*1.17,top+.28,.32),
                    at(u+sign*1.33,top+.57,.32),at(u+sign*.16,top+.57,.32),color,.64+n*.06);
            }
        }
        stage.beam(at(-half-.32,bottom-.2,0),at(half+.32,bottom-.2,0),.18,0x373b47);
        stage.beam(at(-half-.32,top+.25,0),at(half+.32,top+.25,0),.24,0x718092);
        for(let k=-9;k<10;k+=3) {
            stage.beam(at(k,top+.4,0),at(k+1.5,top+.4,-2),.09,0x788493);
            stage.beam(at(k+1.5,top+.4,-2),at(k+3,top+.4,0),.09,0x788493);
        }
        // Corner lighting towers and their diagonal lattice.
        for(const d of [-.30,.30]) stage.beam(at(half+.45+d,.5,.35),at(half+.45+d,top+.65,.35),.13,0x4e5868);
        for(let h=1;h<top;h+=2) stage.beam(at(half+.15,h,.35),at(half+.75,h+1.9,.35),.075,0x818998);
        // A suspended box truss carries the show lights above the four screens.
        for(const offset of [1.8,2.5]){
            for(const h of [29.7,30.45])stage.beam(at(-12.7,h,offset),at(12.7,h,offset),.10,0x545861);
        }
        for(let u=-12;u<12;u+=2){
            stage.beam(at(u,29.7,2.5),at(u+2,30.45,2.5),.065,0x73767a);
            stage.beam(at(u,29.7,1.8),at(u,29.7,2.5),.08,0x64686c);
            if(u%4===0){
                const [x,y,z]=at(u,29.32,2.15);
                stage.box(x,y,z,.44,.54,.45,0x191d25);
                stage.quad(at(u-.12,29.09,2.39),at(u+.12,29.09,2.39),at(u+.12,29.24,2.39),at(u-.12,29.24,2.39),0x95a8ba);
            }
        }
        for(const sign of [-1,1]){
            const u=sign*(half-.8);
            stage.beam(at(u,top+.6,-.9),at(u,29.7,1.8),.055,0x63707a);
            stage.beam(at(u,30.45,2.5),at(u,44.4,2.5),.043,0x464b52);
            for(let n=0;n<4;n++){
                const [x,y,z]=at(sign*(half+1.05),top-.8-n*.45,-.55+n*.07);
                stage.box(x,y,z,.58,.40,.43,0x202a32,f*Math.PI/2);
            }
        }
        const p=at(0,display.y,.035);
        Arena_sign(world,"SHANGHAI   /   MAJOR",18.9,3.3,...p,f*Math.PI/2,"#152032","#ff9f65");
        const led=at(0,bottom-.65,.04);
        feedback.push(Arena_sign(world,"上海  /  "+(room||"MAJOR"),17,.75,...led,f*Math.PI/2,"#242a34","#d0d4db"));
    }
    stage.mesh(world);
    yield;
    const grounds=Arena_buildEnvelope(world,roof);
    const rooftop=roof.mesh(shell);
    rooftop.material.transparent=true;
    return {roof:rooftop,grounds,lights,seatBanks,pickTargets:pickGroup.children,feedback,players,stageLED};
}
