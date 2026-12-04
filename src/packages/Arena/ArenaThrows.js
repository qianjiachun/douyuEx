class ArenaThrows {
    constructor(world) {
        this.world=world;
        this.geometry=new Map();
        this.material=new THREE.MeshLambertMaterial({vertexColors:THREE.FaceColors,shading:THREE.FlatShading});
        this.flights=[];
        this.limit=96;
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
    }
    model(kind) {
        if(this.geometry.has(kind))return this.geometry.get(kind);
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
            part(new THREE.CylinderGeometry(.035,.042,.9,8),0x388142,0,-.14,0,1,1,1);
            for(const side of [-1,1]){
                const leaf=new THREE.SphereGeometry(1,8,5);
                leaf.scale(.18,.055,.085);leaf.rotateZ(side*.45);
                part(leaf,0x559e44,side*.14,-.12+side*.1,0,1,1,1);
            }
            part(new THREE.SphereGeometry(1,12,8),0xb81742,0,.34,0,.20,.24,.20);
            for(let i=0;i<7;i++){
                const angle=i*2*Math.PI/7;
                part(new THREE.SphereGeometry(1,10,6),i%2?0xe22b51:0xf54762,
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
            part(new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),20),0xffc343,0,0,0,1,1,1);
            for(const side of [-1,1]){
                part(new THREE.TorusGeometry(.19,.041,7,16),0xffdb67,side*.31,.16,0,.82,1,1);
            }
            part(new THREE.CylinderGeometry(.075,.10,.23,12),0xd89424,0,-.25,0,1,1,1);
            part(new THREE.CylinderGeometry(.14,.26,.10,14),0xffc343,0,-.40,0,1,1,1);
            part(new THREE.BoxGeometry(.56,.11,.43),0x463a38,0,-.49,0,1,1,1);
        }else{
            part(new THREE.SphereGeometry(1,12,9),0xff4935,0,0,0,.45,.37,.45);
            for(let i=0;i<3;i++)
                part(new THREE.SphereGeometry(1,6,4),0x529645,0,.34,0,.075,.045,.29,i*Math.PI/3);
        }
        this.geometry.set(kind,result);
        return result;
    }
    launch(id,seat,kind,age) {
        const duration=1450+(id%11)*40;
        const release=180;
        if(age>=duration+release || this.flights.length>=this.limit)return;
        const mesh=new THREE.Mesh(this.model(kind),this.material);
        const phase=id*2.399963, reach=3.8+(id%9)*.44;
        // Spawn ahead of the seated viewer and land on the open stage floor.
        const sin=Math.sin(seat.angle),cos=Math.cos(seat.angle);
        const from=new THREE.Vector3(seat.x-sin*.45-cos*.28,seat.y+1.22,seat.z-cos*.45+sin*.28);
        const to=new THREE.Vector3(Math.cos(phase)*reach,.80,Math.sin(phase)*reach);
        mesh.position.copy(from);mesh.visible=false;
        this.world.add(mesh);
        this.flights.push({mesh,from,to,start:performance.now()-age+release,duration,arc:5+Math.hypot(from.x-to.x,from.z-to.z)*.18,phase});
    }
    position(out,f,t){
        out.copy(f.from).lerp(f.to,t);
        out.y+=4*f.arc*t*(1-t);
    }
    update(now) {
        let vertices=0;
        for(let i=this.flights.length-1;i>=0;i--){
            const f=this.flights[i],t=(now-f.start)/f.duration;
            if(t>=1){this.world.remove(f.mesh);this.flights.splice(i,1);continue;}
            f.mesh.visible=t>=0;
            if(t<0)continue;
            this.position(f.mesh.position,f,t);
            this.position(this.tail,f,Math.max(0,t-.072));
            this.points.setXYZ(vertices++,this.tail.x,this.tail.y,this.tail.z);
            const head=f.mesh.position;
            this.points.setXYZ(vertices++,head.x,head.y,head.z);
            f.mesh.rotation.set(t*5.8,f.phase+t*3.6,t*2.1);
        }
        this.trails.visible=vertices>0;
        this.trails.geometry.setDrawRange(0,vertices);
        if(vertices){this.points.updateRange.count=vertices*3;this.points.needsUpdate=true;}
    }
    clear() {
        for(const f of this.flights)this.world.remove(f.mesh);
        this.flights.length=0;
        this.trails.visible=false;
    }
    dispose() {
        this.clear();
        for(const g of this.geometry.values())g.dispose();
        Arena_disposeObject(this.trails);
        this.material.dispose();
    }
}
