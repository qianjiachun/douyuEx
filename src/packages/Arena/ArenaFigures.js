// Each close-up uses the same sculpt and a small illustrated face wrapped on
// the curved cheeks. The four hair silhouettes are shared across seat changes.
const arenaCartoonMeshes=new Map();
function Arena_cartoonMesh(key,create){
    if(!arenaCartoonMeshes.has(key)){
        const geometry=create(),buffer=new THREE.BufferGeometry().fromGeometry(geometry);
        geometry.dispose();buffer.arenaFigureShared=true;arenaCartoonMeshes.set(key,buffer);
    }
    return arenaCartoonMeshes.get(key);
}

function Arena_facePaint(skin,dye,female,playing){
    const canvas=document.createElement("canvas");canvas.width=1024;canvas.height=512;
    const ctx=canvas.getContext("2d");ctx.scale(2,2);
    const tone=new THREE.Color(skin),tint=c=>"#"+c.getHexString();
    const pigment=(hex,mix)=>tint(tone.clone().lerp(new THREE.Color(hex),mix));
    ctx.fillStyle=tint(tone);ctx.fillRect(0,0,512,256);
    function oval(x,y,rx,ry,color){
        ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();
    }
    function line(color,width,draw){
        ctx.beginPath();draw();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap="round";ctx.stroke();
    }
    const brow=tint(new THREE.Color(dye).lerp(new THREE.Color(0x493744),.55));
    const cool=female?["#3a2946","#87547e","#e8b1a7"]:["#263544","#3f6879","#97c6bd"];
    for(const side of [-1,1]){
        ctx.save();ctx.translate(128+side*32,132);ctx.scale(side,1);
        const cheek=ctx.createRadialGradient(9,21,1,9,21,21);
        cheek.addColorStop(0,pigment(0xe88082,.28));cheek.addColorStop(1,tint(tone));
        oval(9,21,24,15,cheek);
        for(let i=0;i<3;i++)line(pigment(0xbb6267,.35),.8,()=>{ctx.moveTo(4+i*4,21);ctx.lineTo(3+i*4,24);});
        ctx.save();ctx.scale(1,playing?.75:female?1:.84);
        // The iris extends behind both eyelids. Only the almond-shaped opening reveals it.
        const eye=new Path2D();
        eye.moveTo(-20,3);eye.quadraticCurveTo(-11,-11,0,-12);eye.quadraticCurveTo(12,-15,20,-9);
        eye.quadraticCurveTo(15,7,4,11);eye.quadraticCurveTo(-7,13,-20,3);eye.closePath();
        ctx.fillStyle="#fff4e9";ctx.fill(eye);
        ctx.save();ctx.clip(eye);
        oval(-.4,-2,12.7,15.3,cool[0]);
        const iris=ctx.createLinearGradient(0,-11,0,12);
        iris.addColorStop(0,cool[0]);iris.addColorStop(.47,cool[1]);iris.addColorStop(1,cool[2]);
        oval(-.5,-1.8,10.9,13.8,iris);
        oval(-1.1,-3.4,4.6,8.0,"#272734");
        ctx.fillStyle="#45395524";ctx.fillRect(-23,-15,47,11);
        oval(-4.4*side,-6.9,3.5,2.65,"#fffbee");
        oval(4.8*side,6.5,2.0,1.0,"#f2e1d6");
        ctx.restore();
        ctx.fillStyle="#302933";ctx.beginPath();ctx.moveTo(-20,3);
        ctx.quadraticCurveTo(-12,-12,-1,-14);ctx.quadraticCurveTo(11,-18,20,-12);
        ctx.lineTo(female?25:23,-15);ctx.quadraticCurveTo(22,-9,17,-5);
        ctx.lineTo(19,-9);ctx.quadraticCurveTo(9,-14,-1,-10);ctx.quadraticCurveTo(-12,-8,-20,3);ctx.fill();
        line("#766070",1.15,()=>{ctx.moveTo(6,10);ctx.quadraticCurveTo(14,8,17,2);});
        line(pigment(0x945d60,.55),1.1,()=>{ctx.moveTo(-10,-15);ctx.quadraticCurveTo(2,-23,12,-19);});
        ctx.restore();
        // A tapered brow reads at seating distance without creating an outlined ring.
        const inner=playing?-19:female?-27:-23;
        ctx.fillStyle=brow;ctx.beginPath();ctx.moveTo(-15,inner);
        ctx.quadraticCurveTo(3,-34,18,-29);ctx.quadraticCurveTo(7,-30,-11,inner+3);ctx.closePath();ctx.fill();
        ctx.restore();
    }
    line(pigment(0x9d6569,.72),1.55,()=>{ctx.moveTo(127.4,158);ctx.lineTo(125,161);ctx.quadraticCurveTo(127,162,129.5,161);});
    const mouth=playing?2:female?6:4;
    line(pigment(0x814755,.88),1.9,()=>{ctx.moveTo(117,183);ctx.quadraticCurveTo(126,184+mouth,138,180);});
    line(pigment(0xe29593,.58),1.3,()=>{ctx.moveTo(124,189);ctx.quadraticCurveTo(129,190,133,187);});
    const texture=new THREE.Texture(canvas);texture.needsUpdate=true;return texture;
}

// A shallow cheek plane carries the drawings around the eyes. The nose is
// sculpted into that plane so the same face works in profile and from above.
function Arena_animeFace(female){
    // The chin pad sits in front of the neck. The broader jaw hinge sits higher
    // and further back, so the lower face has a different outline in profile.
    const rings=[[.063,.001,.002,.103],[.064,.046,.022,.103],[.068,.076,.039,.100],
        [.080,female?.106:.113,.064,.086],[.095,female?.128:.134,.089,.066],
        [.113,female?.145:.151,.111,.048],[.132,female?.156:.162,.128,.035],
        [.153,female?.164:.169,.141,.026],[.174,.170,.150,.021],
        [.191,.174,.156,.017],[.206,.176,.161,.015],
        [.218,female?.174:.178,.164,.014],[.228,female?.179:.180,.168,.012],[.242,.185,.171,.010],
        [.255,.191,.174,.008],[.270,.195,.176,.006],
        [.29,.193,.180,.003],[.327,.191,.179,0],[.376,.185,.177,-.006],
        [.435,.162,.159,-.011],[.487,.106,.110,-.014],[.516,.014,.020,-.016]];
    const head=Arena_contour(rings,56);
    for(const p of head.vertices){
        const y=p.y;
        const lower=Math.max(0,1-(y-.063)/.17);
        p.y+=.060*lower+.017*lower*Math.max(0,1-p.z/.14);
        if(p.z<.06)continue;
        const nose=.023*Math.exp(-(((y-.224)/.021)**2))+.010*Math.exp(-(((y-.249)/.036)**2));
        p.z+=nose*Math.exp(-((p.x/.024)**2));
        p.z+=.012*Math.exp(-((p.x/.044)**2)-((y-.188)/.015)**2);
        p.z+=.009*Math.exp(-(((Math.abs(p.x)-.096)/.062)**2)-((y-.251)/.045)**2);
    }
    // Flare the nape into the skull behind the chin and tuck the base under the collar.
    const neck=Arena_contour([[.035,.082,.070,-.005],[.068,.071,.063,-.004],
        [.096,.061,.057,0],[.123,.062,.061,.004],[.150,.071,.073,.009],
        [.178,.082,.083,.012],[.211,.082,.078,.014]],32);
    // Sample an unpainted area of the face atlas for the same skin and lighting.
    for(const triangle of neck.faceVertexUvs[0])for(const uv of triangle)uv.set(.75,.08);
    head.merge(neck);neck.dispose();
    head.computeFaceNormals();head.computeVertexNormals();return head;
}

function Arena_animeSkin(texture){
    const mat=new THREE.ShaderMaterial({
        uniforms:{art:{value:texture}},
        vertexShader:`varying vec2 inkUV;varying vec3 n;
            void main(){inkUV=uv;n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`uniform sampler2D art;varying vec2 inkUV;varying vec3 n;
            void main(){
                vec3 normal=normalize(n),base=texture2D(art,inkUV).rgb;
                float light=dot(normal,vec3(-.43,.56,.70));
                float lit=smoothstep(-.14,.18,light);
                vec3 shade=mix(vec3(.79,.74,.82),vec3(1.0,.986,.985),lit);
                float edge=1.-smoothstep(.0,.17,normal.z);
                gl_FragColor=vec4(base*shade*(1.-.14*edge),1.);
            }`
    });
    mat.map=texture;return mat;
}
function Arena_cartoonHair(style){
    const geometry=new THREE.Geometry(),colors=[];
    const curl=style===3,bob=style===1;
    function patch(cols,rows,sample){
        for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
            const {point,shade}=sample(i/cols,j/rows);geometry.vertices.push(point);
            colors.push(new THREE.Color(shade*.99,shade,Math.min(1,shade*1.045)));
            if(i&&j){
                const d=geometry.vertices.length-1,b=d-cols-1,a=b-1,c=d-1;
                geometry.faces.push(new THREE.Face3(a,d,b),new THREE.Face3(a,c,d));
            }
        }
    }
    function strandPoint(a,phi,lift,drop=0){
        const radius=curl?.014:0;
        return new THREE.Vector3((.232+radius+lift+.018*drop)*Math.sin(phi)*Math.sin(a),
            .310+(.240+radius+lift)*Math.cos(phi)-.122*drop,
            -.012+(.222+radius+lift)*Math.sin(phi)*Math.cos(a)-.014*drop);
    }
    patch(56,16,(u,t)=>{
        const a=(u*2-1)*Math.PI,front=Math.cos(a),back=Math.max(0,-front);
        const end=1.68-.76*Math.max(0,front)+.81*back;
        const phi=.009+t*end,angle=a+.36*(1-t);
        const drop=bob?Math.min(1,Math.max(0,(.75-front)*1.5))*t**2:0;
        return {point:strandPoint(angle,phi,.002*Math.cos(12*a+2*t),drop),shade:.83+.09*Math.cos(9*a-2*t)+.055*(1-t)};
    });
    // Each fringe has a ridge, a graphic band of light and an independently placed tip.
    const fronts=style===2?
        [[-.43,-1.18,.39,1.90],[-.24,-.50,.34,1.40],[.16,.61,.41,1.17],[.31,1.25,.39,2.00]]:
        [[-.43,-1.25,.40,2.12],[-.32,-.77,.45,1.65],[-.15,-.43,.44,1.52],[.10,-.03,.34,1.62],[.26,.49,.45,1.37],[.42,1.09,.39,1.90]];
    function lock(root,tip,width,end,side=false){
        patch(6,12,(u,t)=>{
            const mid=root+(tip-root)*(t*t*(3-2*t));
            const span=width*(.05+.95*Math.sin(Math.PI*(.23+.77*t))**.70);
            const arch=Math.sin(Math.PI*t),ridge=1-Math.abs(2*u-1);
            const a=mid+(u*2-1)*span;
            const phi=.38+t*(end-.38);
            const lift=.012+arch*(.008+.011*ridge);
            const drop=side&&bob?.99*t*t:0;
            const highlight=t>.26+.11*u&&t<.41+.058*u;
            return {point:strandPoint(a,phi,lift,drop),shade:(u>.48?.92:.79)+(highlight?.11:0)+.037*ridge};
        });
    }
    for(const [root,tip,w,end] of fronts)lock(root,tip,w,end+(curl?.12:0));
    for(const s of [-1,1]){
        lock(s*.94,s*1.42,.35,style===2?1.97:2.18,true);
        lock(s*1.32,s*1.78,.40,2.30,true);
    }
    for(const f of geometry.faces)f.vertexColors=[colors[f.a],colors[f.b],colors[f.c]];
    geometry.computeFaceNormals();geometry.computeVertexNormals();return geometry;
}


function Arena_cartoonHand(skin,sign,playing=false){
    const hand=new THREE.Group();
    Arena_figureBatch(hand,g=>{
        g("round",0,-.037,.002,.084,.104,.055,skin,sign*-.08);
        g("round",-sign*.034,-.046,.021,.035,.062,.032,skin,sign*-.42);
        for(let i=0;i<4;i++){
            const spread=playing?.023:.019;
            const length=[.049,.060,.055,.042][i];
            g("round",sign*(i-1.5)*spread,-.073-length*.20,.009+i*.001,.024,length,.027,skin,sign*(i-1.5)*.055,playing?-.1:-.22);
        }
    });
    return hand;
}


// Merge small clothing and accessory details so each batch has one draw call.
function Arena_figureBatch(parent,build){
    const geometry=new THREE.Geometry(),transform=new THREE.Object3D();
    const add=(form,x,y,z,w,h,d,tint,roll=0,pitch=0,yaw=0)=>{
        const part=form instanceof THREE.Geometry?form:form==="round"?new THREE.SphereGeometry(.5,16,12):
            form==="distant"?new THREE.SphereGeometry(.5,10,6):new THREE.BoxGeometry(1,1,1);
        transform.position.set(x,y,z);transform.scale.set(w,h,d);transform.rotation.set(pitch,yaw,roll);transform.updateMatrix();
        for(const f of part.faces)f.color.setHex(tint);
        geometry.merge(part,transform.matrix);part.dispose();
    };
    build(add);
    const buffer=new THREE.BufferGeometry().fromGeometry(geometry);geometry.dispose();
    const mesh=new THREE.Mesh(buffer,new THREE.MeshLambertMaterial({vertexColors:THREE.FaceColors}));parent.add(mesh);return mesh;
}

function Arena_portrait(upper,profile,headset){
    const palette=Arena_catalog().palette,skin=palette.skin[profile.skin],hair=palette.dye[profile.dye],female=profile.gender===1;
    const pivot=new THREE.Group();upper.add(pivot);pivot.position.set(0,1.230,.012);
    const head=new THREE.Group();pivot.add(head);head.scale.set(female?.97:1,1,1);
    const face=Arena_cartoonMesh(female?"soft-face":"wide-face",()=>Arena_animeFace(female));
    const material=Arena_animeSkin(Arena_facePaint(skin,hair,female,headset));
    head.add(new THREE.Mesh(face,material));
    const cap=new THREE.Mesh(Arena_cartoonMesh("hair"+profile.hair,()=>Arena_cartoonHair(profile.hair)),new THREE.MeshLambertMaterial({color:hair,vertexColors:THREE.VertexColors,side:THREE.DoubleSide}));
    cap.scale.set(.90,.96,1);cap.position.y=.012;head.add(cap);
    const shirt=palette.jersey[profile.jersey],navy=0x283447,inner=new THREE.Color(skin).lerp(new THREE.Color(0xc27e73),.5).getHex();
    Arena_figureBatch(head,g=>{
        for(const s of [-1,1]){
            g("round",s*.189,.242,-.006,.055,.088,.058,skin,s*-.19);
            g("round",s*.202,.243,.007,.024,.042,.027,inner);
        }
        if(profile.hair===2){
            g("round",.017,.428,-.194,.135,.125,.13,shirt);
            g(Arena_contour([[-.30,.012,.013,.04],[-.27,.040,.04,.029],[-.15,.078,.068,.004],[-.04,.094,.085,-.012],[.033,.075,.072,0],[.06,.02,.024,.025]],24),.031,.435,-.245,1,1,1,hair,-.27,.29);
        }
        if(profile.hair===3)for(let i=0;i<7;i++){
            const a=i*Math.PI*2/7;
            g("round",.160*Math.sin(a),.475+.023*Math.sin(i*1.9),-.016+.158*Math.cos(a),.164,.148,.155,hair);
        }
        if(profile.glasses){
            const dark=profile.glasses===2,metal=dark?0x243143:0x926748;
            for(const s of [-1,1]){
                g(new THREE.TorusGeometry(.5,dark?.053:.033,6,36),s*.084,.275,.174,.137,.105,.14,metal,s*.04,0,s*.24);
                if(dark)g("round",s*.084,.275,.173,.133,.103,.020,0x354658,0,0,s*.24);
                const temple=new THREE.CatmullRomCurve3([new THREE.Vector3(s*.146,.279,.157),new THREE.Vector3(s*.181,.283,.113),new THREE.Vector3(s*.205,.279,.048),new THREE.Vector3(s*.207,.263,-.018)]);
                g(new THREE.TubeGeometry(temple,8,.0055,6,false),0,0,0,1,1,1,metal);
            }
            g("round",0,.283,.191,.047,.012,.012,metal);
        }
        if(profile.hat===1){
            g("round",0,.442,-.017,.495,.239,.469,navy);
            g("round",0,.409,.170,.393,.032,.231,shirt,0,.065);
            g("round",0,.463,.204,.041,.052,.012,0xf0e6d1);
        }else if(profile.hat===2){
            g("round",0,.461,-.019,.491,.258,.455,shirt);
            g(Arena_contour([[-.034,.228,.208,0],[-.027,.246,.221,0],[.023,.246,.220,0],[.036,.231,.21,0]],36),0,.421,-.018,1,1,1,navy);
            g("round",-.015,.582,-.02,.098,.098,.098,shirt);
        }
        if(headset){
            g(new THREE.TorusGeometry(.223,.019,8,32,Math.PI),0,.295,-.009,1.01,1.15,1.25,navy);
            for(const s of [-1,1]){
                g("round",s*.214,.262,-.011,.078,.150,.122,0x202938);
                g("round",s*.244,.265,-.01,.047,.132,.105,0x415166);
                g("round",s*.266,.268,-.010,.013,.065,.052,shirt);
            }
            const mic=new THREE.CatmullRomCurve3([new THREE.Vector3(.241,.245,.026),new THREE.Vector3(.211,.202,.096),new THREE.Vector3(.150,.177,.157),new THREE.Vector3(.103,.176,.18)]);
            g(new THREE.TubeGeometry(mic,10,.006,7,false),0,0,0,1,1,1,navy);
            g("round",.096,.176,.181,.040,.019,.019,0x222c39);
        }
    });
    return pivot;
}


// Cross sections follow the centreline of a bent knee or elbow.
function Arena_tailoredLimb(sections,segments=16){
    const geo=new THREE.Geometry();
    for(let j=0;j<sections.length;j++){
        const [x,y,z,w,h]=sections[j],prev=sections[Math.max(0,j-1)],next=sections[Math.min(sections.length-1,j+1)];
        const dy=next[1]-prev[1],dz=next[2]-prev[2],len=Math.hypot(dy,dz)||1;
        for(let i=0;i<segments;i++){
            const a=i*2*Math.PI/segments,k=h*Math.sin(a);
            geo.vertices.push(new THREE.Vector3(x+w*Math.cos(a),y+k*dz/len,z-k*dy/len));
            if(j){
                const b=j*segments+i,c=j*segments+(i+1)%segments;
                geo.faces.push(new THREE.Face3(b-segments,c-segments,c),new THREE.Face3(b-segments,c,b));
            }
        }
    }
    geo.computeFaceNormals();geo.computeVertexNormals();return geo;
}

function Arena_matchSilhouette(parent,profile){
    const palette=Arena_catalog().palette,shirt=palette.jersey[profile.jersey],skin=palette.skin[profile.skin];
    return Arena_figureBatch(parent,g=>{
        g(Arena_contour([[.48,.19,.13,0],[.63,.21,.14,.012],[.88,.236,.145,.06],[.96,.237,.129,.083],[1.05,.094,.083,.087]],12),0,0,0,1,1,1,shirt);
        g("distant",0,1.051,.108,.155,.147,.145,skin,0,.13);
        g("distant",0,1.25,.159,.410,.427,.355,skin,0,.13);
        g("distant",0,1.353,.137,.443,.291,.391,palette.dye[profile.dye]);
        g("distant",0,1.23,.325,.049,.046,.049,skin);
        for(const s of [-1,1]){
            g("distant",s*.206,1.26,.130,.072,.143,.123,0x29374a);
            g(Arena_tailoredLimb([[s*.203,.965,.089,.072,.079],[s*.227,.886,.126,.068,.068],[s*.23,.815,.162,.051,.055]],8),0,0,0,1,1,1,shirt);
            g(Arena_tailoredLimb([[s*.23,.818,.164,.054,.055],[s*.229,.783,.201,.051,.050],[s*.221,.797,.356,.041,.038],[s*.22,.797,.48,.029,.026]],8),0,0,0,1,1,1,skin);
            g(Arena_tailoredLimb([[s*.101,.49,-.04,.112,.11],[s*.123,.43,.27,.09,.084],[s*.142,.365,.315,.08,.08],[s*.146,.117,.29,.052,.055]],8),0,0,0,1,1,1,0x303c4c);
        }
    });
}

function Arena_matchPlayer(parent,profile){
    const palette=Arena_catalog().palette,shirt=palette.jersey[profile.jersey],skin=palette.skin[profile.skin];
    const model=new THREE.Group(),upper=new THREE.Group();model.add(upper);parent.add(model);
    upper.position.y=-.26;upper.rotation.x=.15;
    Arena_trousers(model,true);Arena_clothing(upper,shirt,profile);
    const face=Arena_portrait(upper,profile,true);
    const hands=[];
    Arena_figureBatch(upper,g=>{
        for(const s of [-1,1]){
            const x=s*.225;
            g(Arena_tailoredLimb([[x*.83,1.235,.004,.046,.051],[x,1.211,.006,.083,.083],
                [x*1.08,1.15,.021,.081,.077],[x*1.10,1.108,.044,.071,.067]],14),0,0,0,1,1,1,shirt);
            g(Arena_tailoredLimb([[x*1.10,1.12,.039,.057,.059],[x*1.12,1.063,.062,.054,.055],
                [x*1.12,1.028,.096,.05,.054],[x*1.11,1.027,.132,.054,.053],
                [x,1.088,.23,.05,.045],[x,1.159,.335,.030,.030]],14),0,0,0,1,1,1,skin);
            const wrist=new THREE.Group();upper.add(wrist);wrist.position.set(x,1.159,.331);
            const hand=Arena_cartoonHand(skin,s,true);
            hand.rotation.set(-1.45,0,s*.1);
            wrist.add(hand);hands.push(wrist);
        }
    });
    return {model,face,hands};
}

function Arena_trousers(root,seated){
    return Arena_figureBatch(root,g=>{
        g("round",0,seated?.478:.74,-.026,.432,.181,.248,0x2a3445);
        for(const s of [-1,1]){
            const leg=seated?[
                [s*.097,.515,-.087,.113,.098],[s*.099,.497,-.029,.121,.108],
                [s*.112,.477,.072,.111,.103],[s*.128,.450,.206,.094,.090],[s*.144,.427,.304,.083,.079],
                [s*.145,.394,.332,.079,.076],[s*.144,.323,.326,.070,.073],[s*.147,.267,.308,.071,.067],
                [s*.147,.179,.294,.054,.053],[s*.147,.120,.290,.049,.051],[s*.147,.111,.288,.047,.049]
            ]:[[s*.102,.779,0,.110,.12],[s*.114,.666,0,.107,.11],[s*.124,.416,.016,.078,.076],
                [s*.13,.306,.007,.072,.07],[s*.14,.112,0,.048,.05]];
            g(Arena_tailoredLimb(leg),0,0,0,1,1,1,0x2a3445);
            const x=s*.147,z=seated?.295:0;
            const shoe=Arena_contour([[.021,.060,.122,.033],[.029,.072,.142,.040],[.044,.075,.147,.044],[.052,.073,.143,.043]],20);
            g(shoe,x,0,z,1,1,1,0xd7d5c9);
            g(Arena_contour([[.046,.072,.141,.042],[.066,.072,.134,.037],[.084,.068,.121,.029],
                [.105,.063,.091,.007],[.132,.055,.071,-.010],[.145,.05,.054,-.012]],20),x,0,z,1,1,1,0x333f52);
            for(let i=0;i<3;i++)g("round",x,.114+i*.007,z+.080-i*.016,.080,.009,.011,0xcac8c2,s*.12);
            g("round",x+s*.064,.071,z+.028,.014,.022,.119,0x65818d,0,.21);
        }
    });
}
