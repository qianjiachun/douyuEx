function Arena_disposeObject(root) {
    root.traverse(obj=>{
        obj.skeleton?.boneTexture?.dispose();
        if(!obj.geometry?.arenaFigureShared)obj.geometry?.dispose();
        if (obj.material) {
            const map=obj.material.map;
            if(!map?.arenaShared)map?.dispose();
            obj.material.dispose();
        }
    });
    root.parent?.remove(root);
}
function Arena_lighting(scene) {
    scene.add(new THREE.HemisphereLight(0xe3efff,0x73788c,.78));
    const key=new THREE.DirectionalLight(0xffe2cc,.76);
    key.position.set(-3,6,4); scene.add(key);
}

// Rings describe the silhouette from bottom to top. U runs around the body
// so printed names, numbers and seams follow the fabric all the way around.
function Arena_contour(rings,segments=24){
    const mesh=new THREE.Geometry(),lo=rings[0][0],hi=rings[rings.length-1][0];
    for(let row=0;row<rings.length;row++){
        const [y,rx,rz,z]=rings[row];
        for(let col=0;col<=segments;col++){
            const u=col/segments,a=2*Math.PI*(u-.25);
            mesh.vertices.push(new THREE.Vector3(rx*Math.sin(a),y,z+rz*Math.cos(a)));
            if(!row||!col)continue;
            const d=mesh.vertices.length-1,c=d-1,b=d-segments-1,l=b-1;
            mesh.faces.push(new THREE.Face3(l,b,d),new THREE.Face3(l,d,c));
            const v=(y-lo)/(hi-lo),v0=(rings[row-1][0]-lo)/(hi-lo);
            const uv=(x,h)=>new THREE.Vector2(x/segments,h);
            mesh.faceVertexUvs[0].push([uv(col-1,v0),uv(col,v0),uv(col,v)],
                [uv(col-1,v0),uv(col,v),uv(col-1,v)]);
        }
    }
    mesh.computeFaceNormals();mesh.computeVertexNormals();
    return mesh;
}

function Arena_randomShirtNumber(){return 1+Math.floor(Math.random()*99);}

function Arena_clothing(upper,shirt,profile){
    const canvas=document.createElement("canvas");canvas.width=512;canvas.height=256;
    const ctx=canvas.getContext("2d"),base=new THREE.Color(shirt);
    const dark=base.clone().multiplyScalar(.66);
    const bright=base.r*.21+base.g*.72+base.b*.07>.62;
    const ink=bright?"#253448":"#f3eede";
    ctx.fillStyle="#"+base.getHexString();ctx.fillRect(0,0,512,256);
    const weave=ctx.createLinearGradient(0,0,0,256);
    weave.addColorStop(0,"#09152c48");weave.addColorStop(.34,"#f7f5df0b");weave.addColorStop(.75,"#15223d13");weave.addColorStop(1,"#101b3248");
    ctx.fillStyle=weave;ctx.fillRect(0,0,512,256);
    for(let x=0;x<512;x+=7)for(let y=24;y<235;y+=8){
        ctx.fillStyle="rgba(255,255,255,"+(.016+.038*(1+Math.sin(x*.042+y*.067))/2)+")";
        ctx.fillRect(x+(y%16?2:0),y,3,1);
    }
    for(const x of [128,384]){
        ctx.fillStyle="#192437";ctx.beginPath();ctx.moveTo(x-128,0);ctx.lineTo(x+128,0);ctx.lineTo(x+128,46);
        ctx.lineTo(x+77,29);ctx.lineTo(x+51,13);ctx.lineTo(x+23,25);ctx.lineTo(x-23,25);ctx.lineTo(x-51,13);ctx.lineTo(x-77,29);ctx.lineTo(x-128,46);ctx.closePath();ctx.fill();
    }
    for(const x of [0,256,512]){
        ctx.fillStyle="#"+dark.getHexString();ctx.beginPath();ctx.moveTo(x-30,0);
        ctx.quadraticCurveTo(x-8,123,x-15,256);ctx.lineTo(x+15,256);
        ctx.quadraticCurveTo(x+8,123,x+30,0);ctx.closePath();ctx.fill();
        ctx.fillStyle=ink;ctx.fillRect(x-2,34,4,215);
    }
    ctx.strokeStyle=ink;ctx.lineWidth=3;
    for(const x of [128,384])for(const sign of [-1,1]){
        ctx.beginPath();ctx.moveTo(x+sign*30,0);ctx.lineTo(x+sign*67,18);ctx.lineTo(x+sign*98,20);ctx.stroke();
    }
    ctx.fillStyle="#0002";ctx.fillRect(0,240,512,2);ctx.fillRect(0,245,512,2);
    ctx.fillStyle=ink;ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.font="600 19px Arial, Microsoft YaHei, sans-serif";ctx.fillText(profile.name||"观众",384,65,115);
    const number=String(profile.shirtNumber);
    ctx.font="bold 78px Arial";ctx.fillText(number,384,128,98);
    ctx.font="bold 20px Arial";ctx.fillText(number,153,82);
    ctx.font="bold 22px Arial";ctx.fillText("SHANGHAI",128,116,108);
    ctx.font="600 9px Arial";ctx.fillText("M A J O R",128,134,52);
    ctx.beginPath();ctx.moveTo(92,71);ctx.lineTo(104,74);ctx.lineTo(104,81);ctx.lineTo(98,87);ctx.lineTo(92,81);ctx.closePath();ctx.fill();
    const tex=new THREE.Texture(canvas);tex.needsUpdate=true;
    const fitted=profile.gender===1;
    const shell=Arena_contour([[.704,.185,.134,.002],[.722,.211,.147,.008],[.759,.216,.157,.008],
        [.80,.209,.144,.009],[.84,.215,.151,.012],[.95,fitted?.179:.202,.139,.006],
        [1.07,fitted?.193:.218,.143,.008],[1.146,fitted?.224:.248,.15,.01],[1.205,.254,.137,.002],
        [1.242,.239,.126,-.004],[1.275,.196,.103,-.005],[1.305,.092,.078,.001],
        [1.305,.044,.036,.006]]);
    upper.add(new THREE.Mesh(shell,new THREE.MeshLambertMaterial({map:tex})));
}

// The scarf index is already shared by every client, including legacy profiles.
const ArenaGlowColors = [0xff5277,0x37ffcf,0xffce45,0x57b1ff,0xc7f4ff,0xb48eff,
    0xff4289,0xff914b,0xffbb64,0xe5ff5c,0xb0f650,0x54f59b,0x43ffa9,0x69ffcf,
    0x43edff,0x4bb8ff,0x759aff,0x88dbff,0xb881ff,0xe0a2ff,0xff63d5,0xff9dcf,0xffad89,0x99a3ff];

// One camera-facing quad covers the luminous tube and its soft edge.
function Arena_glowStick(profile) {
    const material=new THREE.ShaderMaterial({
        uniforms:{tint:{value:new THREE.Color(ArenaGlowColors[profile.scarf])},closeSeat:{value:0}},
        transparent:true,depthWrite:false,side:THREE.DoubleSide,
        vertexShader:`
            uniform float closeSeat; varying vec2 offset; varying float span;
            void main(){
                vec4 base=modelViewMatrix*vec4(0.,0.,0.,1.);
                vec4 tip=modelViewMatrix*vec4(0.,mix(-.34,-.23,closeSeat),0.,1.);
                vec2 axis=tip.xy-base.xy; span=length(axis);
                vec2 dir=span>.0001?axis/span:vec2(0.,1.);
                offset=vec2((uv.x-.5)*.19,mix(-.095,span+.095,uv.y));
                vec4 point=mix(base,tip,uv.y);
                point.xy=base.xy+dir*offset.y+vec2(-dir.y,dir.x)*offset.x;
                gl_Position=projectionMatrix*point;
            }`,
        fragmentShader:`
            uniform vec3 tint; uniform float closeSeat; varying vec2 offset; varying float span;
            void main(){
                float d=length(vec2(offset.x,offset.y-clamp(offset.y,0.,span)));
                float radius=d/mix(1.,.56,closeSeat);
                float halo=1.-smoothstep(.014,.094,radius);
                float core=1.-smoothstep(.012,.025,radius);
                gl_FragColor=vec4(mix(tint,vec3(1.),core*mix(.67,.40,closeSeat)),max(core,mix(.54,.28,closeSeat)*halo*halo));
            }`
    });
    const stick=new THREE.Mesh(new THREE.PlaneGeometry(1,1),material);
    stick.position.set(0,-.22,.02);
    return stick;
}

// One continuous surface blends across the elbow. The sleeve seam is a colour
// boundary on the same mesh, so raising an arm cannot open a gap in the skin.
function Arena_arm(sign, shirt, skin) {
    const segments=12;
    const rings=[
        [-.379,.033,.027,.016],[-.365,.034,.029,.015],[-.341,.038,.038,.012],
        [-.301,.049,.048,.006],[-.265,.052,.052,.002],[-.234,.051,.049,-.003],
        [-.209,.056,.054,-.001],[-.166,.062,.059,0],[-.143,.064,.062,0],
        [-.142,.074,.071,0],[-.128,.076,.074,0],[-.111,.079,.077,0],
        [-.055,.089,.089,0],[-.012,.084,.085,0],[.022,.061,.062,0],[.041,.012,.014,0]
    ];
    const geometry=Arena_contour(rings,segments);
    const cuff=new THREE.Color(shirt).multiplyScalar(.73);
    for(let row=0;row<rings.length;row++){
        const y=rings[row][0];
        const t=THREE.Math.clamp((-.20-y)/.074,0,1), weight=t*t*(3-2*t);
        for(let i=0;i<=segments;i++){
            geometry.skinIndices.push(new THREE.Vector4(0,1,0,0));
            geometry.skinWeights.push(new THREE.Vector4(1-weight,weight,0,0));
        }
        if(!row)continue;
        const tint=y<=-.143?skin:y<=-.128?cuff.getHex():shirt;
        const start=(row-1)*segments*2;
        for(let i=start;i<start+segments*2;i++)geometry.faces[i].color.setHex(tint);
    }
    geometry.computeFaceNormals();geometry.computeVertexNormals();
    const buffer=new THREE.BufferGeometry().fromGeometry(geometry);
    // Every pose stays within arm's reach of the shoulder.
    buffer.boundingSphere=new THREE.Sphere(new THREE.Vector3(),.52);
    geometry.dispose();
    const material=new THREE.MeshLambertMaterial({vertexColors:THREE.FaceColors,skinning:true});
    const mesh=new THREE.SkinnedMesh(buffer,material);
    const arm=new THREE.Bone(),elbow=new THREE.Bone();
    elbow.position.y=-.235;arm.add(elbow);mesh.add(arm);
    mesh.bind(new THREE.Skeleton([arm,elbow]));
    mesh.frustumCulled=true;
    mesh.position.set(sign*.224,1.213,0);
    const hand=Arena_cartoonHand(skin,sign);
    hand.position.set(0,-.135,.017);
    elbow.add(hand);
    return {mesh,arm,elbow};
}

// All close-up views use the same rig.
function Arena_actor(profile,seated) {
    const root=new THREE.Group(),upper=new THREE.Group();
    const palette=Arena_catalog().palette,skin=palette.skin[profile.skin],shirt=palette.jersey[profile.jersey],scarf=palette.scarf[profile.scarf];
    root.add(upper);upper.scale.x=profile.gender===1?.94:1;
    upper.position.y=seated?-.26:0;
    Arena_clothing(upper,shirt,profile);
    Arena_portrait(upper,profile,false);
    const legs=Arena_trousers(root,seated);
    const arms=[-1,1].map(sign=>{
        const limb=Arena_arm(sign,shirt,skin);
        upper.add(limb.mesh);
        return limb;
    });
    const banner=Arena_figureBatch(upper,g=>{
        g("box",0,.032,0,.94,.12,.028,scarf);
        for(const sign of [-1,1]) {
            g("box",sign*.355,.032,0,.048,.121,.031,0xfff4de);
            g("box",sign*.45,-.046,0,.07,.15,.028,scarf);
        }
    });
    const stick=Arena_glowStick(profile);
    arms[1].elbow.add(stick);
    banner.visible=false;
    const grip=new THREE.Vector3(),otherGrip=new THREE.Vector3();
    let flag;
    function palm(target,{arm,elbow,mesh}){
        return target.set(0,-.18,.025).applyQuaternion(elbow.quaternion).add(elbow.position)
            .applyQuaternion(arm.quaternion).multiply(mesh.scale).add(mesh.position);
    }
    function pose(kind,age,wave=0,sway=0,closeSeat=0,cheering=0,flagTexture=null) {
        const t=Math.max(0,Math.min(1,age/1.9)), power=kind?Math.min(1,t*9,(1-t)*9):0;
        const lift=THREE.Math.smoothstep(Math.min(age,1.9-age),0,.34);
        const open=.5+.5*Math.cos(age*Math.PI*4);
        for(let i=0;i<2;i++){
            const sign=i?1:-1;
            const {arm,elbow}=arms[i],clap=kind==="clap",raised=kind==="scarf"||kind==="flag";
            arm.rotation.z=sign*(raised?.31*lift:clap?(-.34+.99*open)*power:wave*2.4);
            arm.rotation.x=raised?-.48-2.30*lift:clap?-.16-1.03*power:seated?-.31:-.16;
            arms[i].mesh.scale.y=raised?1+(kind==="flag"?.78:.50)*lift:1;
            elbow.rotation.x=raised?-.58+.31*lift:clap?-.52-.36*power:-.54;
            elbow.rotation.z=clap?sign*(-.96+1.24*open)*power:0;
        }
        if(kind==="throw"){
            const wind=THREE.Math.smoothstep(age,0,.12)*(1-THREE.Math.smoothstep(age,.12,.22));
            const swing=THREE.Math.smoothstep(age,.10,.21)*(1-THREE.Math.smoothstep(age,.24,.72));
            const right=arms[1];
            right.arm.rotation.set(-.16-2.1*wind-1.55*swing,0,.28+.61*wind);
            right.elbow.rotation.set(-.52-1.35*wind+.35*swing,0,0);
        }
        stick.visible=!kind;
        if(stick.visible){
            const hand=arms[1];
            const raised=1-closeSeat;
            hand.arm.rotation.z=(2.25+.26*sway+.27*wave+.56*cheering)*raised+(.08+.05*sway+.12*cheering)*closeSeat;
            hand.elbow.rotation.z=(.40+.23*sway)*raised+(-.25+.08*sway)*closeSeat;
            hand.elbow.rotation.x=-.40-1.80*closeSeat;
            stick.material.uniforms.closeSeat.value=closeSeat;
        }
        upper.position.y=(seated?-.26:0)+wave*.30;
        upper.rotation.x=seated?.055*(1-wave):0;
        legs.scale.y=1+wave*.25;
        banner.visible=kind==="scarf" && lift>.015;
        if(banner.visible){
            // Follow the palm through both joints, in the torso's coordinate system.
            palm(grip,arms[1]);
            banner.position.set(0,grip.y,grip.z+.017);
            banner.scale.x=grip.x/.41;
        }
        if(kind==="flag" && flagTexture && lift>.015){
            if(!flag){
                const geometry=new THREE.PlaneBufferGeometry(.9,.43,12,4);
                geometry.translate(0,.215,0);
                flag=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({map:flagTexture,side:THREE.DoubleSide}));
                upper.add(flag);
            }
            flag.visible=true;flag.material.map=flagTexture;
            palm(grip,arms[1]);palm(otherGrip,arms[0]);
            flag.position.copy(grip).lerp(otherGrip,.5);flag.position.z+=.03;
            flag.scale.x=(grip.x-otherGrip.x)/.9;
            const cloth=flag.geometry.attributes.position;
            for(let i=0;i<cloth.count;i++){
                const x=cloth.getX(i),y=cloth.getY(i);
                cloth.setZ(i,.12*(y/.43)*Math.sin(x*10-age*11));
            }
            cloth.needsUpdate=true;
        }else if(flag)flag.visible=false;
    }
    pose(null,0);
    return {root,pose};
}
class ArenaDressingRoom {
    constructor(container) {
        this.host=container;
        this.renderer=new THREE.WebGLRenderer({alpha:true,antialias:true});
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
        this.scene=new THREE.Scene(); Arena_lighting(this.scene);
        this.camera=new THREE.PerspectiveCamera(29,1,.1,12);
        this.camera.position.set(0,1.22,4.65); this.camera.lookAt(new THREE.Vector3(0,1,0));
        this.angle=-.26;
        this.chair=new THREE.Group();this.scene.add(this.chair);
        const chair=new ArenaSurfaces();
        chair.box(0,.36,.01,.58,.12,.53,0x324858);
        chair.box(0,.74,-.256,.56,.75,.085,0x3d5364);
        chair.box(0,.80,-.302,.39,.06,.018,0x58b7b0);
        for(const x of [-.22,.22])for(const z of [-.19,.19])chair.box(x,.17,z,.05,.34,.05,0x263644);
        chair.mesh(this.chair);
        container.appendChild(this.renderer.domElement);
        this.observer=new ResizeObserver(()=>this.draw()); this.observer.observe(container);
        const canvas=this.renderer.domElement;
        canvas.onpointerdown=e=>{this.pointer=e.clientX; canvas.setPointerCapture(e.pointerId);};
        canvas.onpointermove=e=>{if(this.pointer==null)return;this.angle+=(e.clientX-this.pointer)*.014;this.pointer=e.clientX;this.draw();};
        canvas.onlostpointercapture=()=>{this.pointer=null;};
    }
    set(profile) {
        if(this.actor) Arena_disposeObject(this.actor.root);
        this.actor=Arena_actor(profile,true); this.scene.add(this.actor.root); this.draw();
    }
    frameLook(key){
        this.framing=key;
        this.angle=key==="name"?Math.PI+.16:-.26;
        this.draw();
    }
    cheer(texture) {this.flagTexture=texture;this.started=performance.now();this.draw();}
    draw() {
        cancelAnimationFrame(this.frame);
        const w=this.host.clientWidth,h=this.host.clientHeight;
        if(!w||!h||!this.actor)return;
        if(this.w!==w||this.h!==h) {
            this.renderer.setSize(w,h,false); this.camera.aspect=w/h;
            this.camera.updateProjectionMatrix(); this.w=w;this.h=h;
        }
        const age=(performance.now()-(this.started??-5000))/1000;
        const face=["hair","dye","hat","glasses","skin","gender"].includes(this.framing);
        const framed=face||this.framing==="jersey"||this.framing==="name";
        const raisingFlag=age<1.9 && this.flagTexture;
        const distance=raisingFlag?5.30:face?1.42:framed?2.30:3.62;
        const height=raisingFlag?1.06:face?1.30:framed?1.02:.77;
        this.camera.position.set(0,height+.10,distance);this.camera.lookAt(new THREE.Vector3(0,height,0));
        this.chair.rotation.y=this.angle;this.actor.root.rotation.y=this.angle;
        this.actor.pose(age<1.9?(raisingFlag?"flag":"scarf"):null,age,0,0,0,0,this.flagTexture);
        this.renderer.render(this.scene,this.camera);
        if(age<1.9)this.frame=requestAnimationFrame(()=>this.draw());
    }
    close() {
        cancelAnimationFrame(this.frame); this.observer.disconnect();
        Arena_disposeObject(this.scene);
        this.renderer.dispose?.();this.renderer.forceContextLoss?.();this.renderer.domElement.remove();
    }
}
