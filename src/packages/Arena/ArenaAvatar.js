function Arena_disposeObject(root) {
    root.traverse(obj=>{
        obj.skeleton?.boneTexture?.dispose();
        obj.geometry?.dispose();
        if (obj.material) { obj.material.map?.dispose(); obj.material.dispose(); }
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
function Arena_contour(rings,segments=24,hairline=null){
    const mesh=new THREE.Geometry(),lo=rings[0][0],hi=rings[rings.length-1][0];
    for(let row=0;row<rings.length;row++){
        const [y,rx,rz,z]=rings[row];
        for(let col=0;col<=segments;col++){
            const u=col/segments,a=2*Math.PI*(u-.25);
            const offset=hairline?hairline(row,a):0;
            mesh.vertices.push(new THREE.Vector3(rx*Math.sin(a),y+offset,z+rz*Math.cos(a)));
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

function Arena_clothing(upper,shirt,profile){
    const canvas=document.createElement("canvas");canvas.width=512;canvas.height=256;
    const ctx=canvas.getContext("2d"),base=new THREE.Color(shirt);
    const dark=base.clone().multiplyScalar(.66);
    const bright=base.r*.21+base.g*.72+base.b*.07>.62;
    const ink=bright?"#253448":"#f3eede";
    ctx.fillStyle="#"+base.getHexString();ctx.fillRect(0,0,512,256);
    for(const x of [0,256,512]){
        ctx.fillStyle="#"+dark.getHexString();ctx.beginPath();ctx.moveTo(x-30,0);
        ctx.quadraticCurveTo(x-8,123,x-15,256);ctx.lineTo(x+15,256);
        ctx.quadraticCurveTo(x+8,123,x+30,0);ctx.closePath();ctx.fill();
        ctx.fillStyle=ink;ctx.fillRect(x-2,34,4,215);
    }
    ctx.fillStyle="#0002";ctx.fillRect(0,240,512,2);ctx.fillRect(0,245,512,2);
    ctx.fillStyle=ink;ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.font="600 19px Arial, Microsoft YaHei, sans-serif";ctx.fillText(profile.name||"观众",384,65,115);
    ctx.font="bold 78px Arial";ctx.fillText("24",384,128,98);
    ctx.font="bold 16px Arial";ctx.fillText("24",153,82);
    const tex=new THREE.Texture(canvas);tex.needsUpdate=true;
    const shell=Arena_contour([[.745,.19,.135,0],[.76,.226,.153,0],[.85,.222,.153,0],
        [1.02,.239,.168,.004],[1.17,.278,.178,.002],[1.23,.283,.149,0],[1.28,.229,.116,-.006],[1.315,.10,.088,0]]);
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
        [-.458,.006,.008,.030],[-.447,.032,.019,.031],[-.416,.043,.026,.029],
        [-.389,.042,.027,.024],[-.373,.033,.029,.018],[-.341,.038,.038,.012],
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
            const vertex=geometry.vertices[row*(segments+1)+i];
            // A thumb pad on the inner edge of each palm gives the grip a direction.
            if(y<-.38 && y>-.43 && -sign*vertex.x>.02 && vertex.z>.022){
                vertex.x-=sign*.017; vertex.z+=.009;
            }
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
    mesh.position.set(sign*.26,1.23,0);
    return {mesh,arm,elbow};
}

// All close-up views use the same rig.
function Arena_actor(profile,seated) {
    const root=new THREE.Group(), skin=Arena_catalog().palette.skin[profile.skin], hair=Arena_catalog().palette.dye[profile.dye];
    const shirt=Arena_catalog().palette.jersey[profile.jersey], scarf=Arena_catalog().palette.scarf[profile.scarf], navy=0x233042;
    function batch(parent,build) {
        const target=new THREE.Geometry();
        function shape(form,x,y,z,w,h,d,tint,tilt=0) {
            const geo=form instanceof THREE.Geometry?form:form==="round"?new THREE.SphereGeometry(.5,14,10):
                form==="cone"?new THREE.CylinderGeometry(.37,.5,1,8):new THREE.BoxGeometry(1,1,1);
            const transform=new THREE.Object3D();
            transform.position.set(x,y,z); transform.scale.set(w,h,d); transform.rotation.z=tilt; transform.updateMatrix();
            for(const f of geo.faces) f.color.setHex(tint);
            target.merge(geo,transform.matrix); geo.dispose();
        }
        build(shape);
        const mesh=new THREE.Mesh(target,new THREE.MeshLambertMaterial({vertexColors:THREE.FaceColors}));
        parent.add(mesh); return mesh;
    }
    const upper=new THREE.Group(); root.add(upper);
    upper.position.y=seated?-.26:0;
    Arena_clothing(upper,shirt,profile);
    batch(upper,g=>{
        g("round",0,1.309,0,.235,.057,.206,navy);
        g("round",0,1.374,0,.175,.225,.183,skin);
        const head=Arena_contour([[1.405,.035,.06,.045],[1.424,.102,.099,.047],
            [1.475,.157,.143,.035],[1.555,.194,.17,.019],[1.63,.205,.19,.005],
            [1.723,.209,.198,-.008],[1.803,.192,.186,-.012],[1.858,.148,.14,-.016],[1.89,.012,.018,-.018]]);
        g(head,0,0,0,1,1,1,skin);
        for(const sign of [-1,1]) {
            g("round",sign*.199,1.609,-.006,.074,.111,.079,skin,sign*-.1);
            g("round",sign*.087,1.642,.174,.080,.039,.026,0xf0e3d4,sign*.06);
            g("round",sign*.085,1.642,.188,.032,.034,.015,0x433832);
            g("round",sign*.085-.005,1.649,.195,.010,.010,.004,0xfff3db);
            g("round",sign*.087,1.682,.171,.084,.015,.027,hair,sign*-.11);
        }
        g("round",0,1.612,.189,.041,.083,.057,skin);
        g("round",0,1.581,.207,.058,.04,.053,skin);
        g("round",0,1.521,.185,.074,.015,.016,0x9f6359);
        const fringe=(row,a)=>row>1?0:(.117*Math.cos(a)+.020*Math.sin(2*a+.6))*(row===0?1:.45);
        const crown=Arena_contour([[1.625,.213,.201,-.009],[1.747,.22,.21,-.015],
            [1.827,.205,.2,-.024],[1.885,.155,.15,-.03],[1.916,.055,.057,-.038],[1.921,.001,.001,-.038]],24,fringe);
        g(crown,0,0,0,1,1,1,hair);
        if(profile.hair===0)g("round",-.066,1.797,.132,.25,.093,.137,hair,-.22);
        if(profile.hair===1)for(const side of [-1,0,1])g("round",side*.136,1.61,-.138,.19,.42,.188,hair,side*.16);
        if(profile.hair===2)g("round",.013,1.914,-.166,.193,.20,.19,hair);
        if(profile.hair===3)for(let i=0;i<8;i++)g("round",.151*Math.cos(i*.785),1.826+(i%3)*.021,.15*Math.sin(i*.785)-.012,.161,.125,.158,hair);
        if(profile.hat===1) {
            g("round",0,1.834,-.009,.464,.226,.443,navy);g("round",0,1.806,.18,.353,.037,.239,shirt);
        }
        if(profile.hat===2) {
            g("round",0,1.843,-.009,.46,.268,.442,shirt);g("round",0,1.971,-.019,.092,.096,.09,0xf0ddbd);
        }
    });
    const legs=batch(root,g=>{
        for(const sign of [-1,1]) {
            if(seated) {
                g("round",sign*.141,.44,.135,.235,.215,.48,navy);
                g("round",sign*.149,.355,.31,.162,.19,.17,skin);
                g("cone",sign*.149,.245,.31,.145,.23,.15,skin);
            } else {
                g("cone",sign*.124,.653,0,.217,.277,.282,navy);
                g("round",sign*.124,.377,.006,.151,.398,.168,skin);
            }
            g("cone",sign*.132,.159,seated?.31:0,.156,.14,.171,0xebe6dd);
            const toe=seated?.35:.045;
            g("round",sign*.132,.05,toe,.199,.075,.318,0xd4cfc4);
            g("round",sign*.132,.085,toe,.195,.13,.31,navy);
        }
    });
    const arms=[-1,1].map(sign=>{
        const limb=Arena_arm(sign,shirt,skin);
        upper.add(limb.mesh);
        return limb;
    });
    const banner=batch(upper,g=>{
        g("box",0,1.64,.095,.94,.124,.055,scarf);
        for(const sign of [-1,1]) {
            g("box",sign*.355,1.64,.095,.048,.13,.064,0xfff4de);
            g("box",sign*.45,1.57,.095,.07,.14,.055,scarf);
        }
    });
    const stick=Arena_glowStick(profile);
    arms[1].elbow.add(stick);
    banner.visible=false;
    function pose(kind,age,wave=0,sway=0,closeSeat=0) {
        const t=Math.max(0,Math.min(1,age/1.9)), power=kind?Math.min(1,t*9,(1-t)*9):0;
        for(let i=0;i<2;i++){
            const sign=i?1:-1;
            const {arm,elbow}=arms[i],clap=kind==="clap",raised=kind==="scarf";
            arm.rotation.z=sign*(raised?2.78*power:clap?-.35*power:wave*2.4);
            arm.rotation.x=clap?-.78*power:raised?.18*power:-.16;
            elbow.rotation.x=clap?-1.16*power:raised?-.12:-.52;
            elbow.rotation.z=clap?-sign*(.95+.42*Math.cos(age*18))*power:0;
        }
        stick.visible=!kind;
        if(stick.visible){
            const hand=arms[1];
            const raised=1-closeSeat;
            hand.arm.rotation.z=(2.25+.26*sway+.27*wave)*raised+(.10+.07*sway)*closeSeat;
            hand.elbow.rotation.z=(.40+.23*sway)*raised+(-.25+.08*sway)*closeSeat;
            hand.elbow.rotation.x=-.40-1.80*closeSeat;
            stick.material.uniforms.closeSeat.value=closeSeat;
        }
        upper.position.y=(seated?-.26:0)+wave*.30;
        upper.rotation.x=seated?.055*(1-wave):0;
        legs.scale.y=1+wave*.25;
        banner.visible=kind==="scarf" && power>.85;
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
        this.angle=-.20;
        container.appendChild(this.renderer.domElement);
        this.observer=new ResizeObserver(()=>this.draw()); this.observer.observe(container);
        const canvas=this.renderer.domElement;
        canvas.onpointerdown=e=>{this.pointer=e.clientX; canvas.setPointerCapture(e.pointerId);};
        canvas.onpointermove=e=>{if(this.pointer==null)return;this.angle+=(e.clientX-this.pointer)*.014;this.pointer=e.clientX;this.draw();};
        canvas.onlostpointercapture=()=>{this.pointer=null;};
    }
    set(profile) {
        if(this.actor) Arena_disposeObject(this.actor.root);
        this.actor=Arena_actor(profile,false); this.scene.add(this.actor.root); this.draw();
    }
    cheer() { this.started=performance.now(); this.draw(); }
    draw() {
        cancelAnimationFrame(this.frame);
        const w=this.host.clientWidth,h=this.host.clientHeight;
        if(!w||!h||!this.actor)return;
        if(this.w!==w||this.h!==h) {
            this.renderer.setSize(w,h,false); this.camera.aspect=w/h;
            this.camera.updateProjectionMatrix(); this.w=w;this.h=h;
        }
        const age=(performance.now()-(this.started??-5000))/1000;
        this.actor.root.rotation.y=this.angle;
        this.actor.pose(age<1.9?"scarf":null,age);
        this.renderer.render(this.scene,this.camera);
        if(age<1.9)this.frame=requestAnimationFrame(()=>this.draw());
    }
    close() {
        cancelAnimationFrame(this.frame); this.observer.disconnect();
        Arena_disposeObject(this.scene);
        this.renderer.dispose?.();this.renderer.forceContextLoss?.();this.renderer.domElement.remove();
    }
}
