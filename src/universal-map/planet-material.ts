import * as T from "three";
import { observationBody, materialFor, bodyInfo, type SurfaceBody } from "./catalog";

// All patterns use planet-local coordinates. No longitude seam, screen-space
// swimming, or dependence on which cube face currently owns a terrain tile.
const geology = /* glsl */ `
float grain3(vec3 p) {
  p=fract(p*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yxz+33.33);
  return fract((p.x+p.y)*p.z);
}
float strata(vec3 p) {
  vec3 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  const vec3 x=vec3(1,0,0), y=vec3(0,1,0), z=vec3(0,0,1);
  return mix(mix(mix(grain3(i),grain3(i+x),f.x),
                 mix(grain3(i+y),grain3(i+y+x),f.x),f.y),
             mix(mix(grain3(i+z),grain3(i+z+x),f.x),
                 mix(grain3(i+z+y),grain3(i+z+x+y),f.x),f.y),f.z);
}
// Quantize on the dominant face of a unit cube. The same point on either
// side of a face boundary snaps to the same edge sample.
vec3 voxel(vec3 n,float steps){
  vec3 a=abs(n);
  return normalize(floor(n*(steps/max(a.x,max(a.y,a.z)))+.5));
}
float stepsOf(float v,float count){return floor(v*count+.5)/count;}
float basin(vec3 p, vec3 sun) {
  vec3 id=floor(p);
  float seed=grain3(id);
  vec3 d=fract(p)-.5+(vec3(seed,grain3(id+3.),grain3(id+9.))-.5)*.19;
  float r=length(d)/(.13+.23*seed);
  // Keep crater fields irregular even along a major cube axis.
  if(seed<.21) return 1.;
  float slope=dot(normalize(d+1e-5),sun);
  float floorShade=.66-.27*slope+.12*seed;
  float wall=mix(1.52,.32,smoothstep(-.42,.59,slope));
  float lip=mix(.64,1.74,smoothstep(-.38,.65,slope));
  float bowl=mix(floorShade,wall,smoothstep(.51,.74,r));
  return mix(mix(bowl,lip,smoothstep(.76,.88,r)),1.,smoothstep(.95,1.07,r));
}
float weather(vec3 n,float phase){
  float angle=phase+.23*sin(n.y*6.)+.16*strata(n*3.);
  n.xz=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*n.xz;
  vec3 p=n*vec3(4.,9.,4.);
  float a=strata(p+vec3(16.,1.,2.));
  float b=strata(p*2.42+a*1.5);
  return .56*a+.3*b+.14*strata(p*6.7+b);
}
`;

const bands = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uRingAxis;
float ringDensity(float r){
  float inside=smoothstep(1.15,1.20,r)*(1.-smoothstep(1.70,1.76,r));
  float lanes=1.-smoothstep(.009,.014,abs(r-1.49));
  float gap=1.-smoothstep(.018,.024,abs(r-1.56));
  float dust=.64+.16*sin(r*138.)+.11*sin(r*398.)+.08*sin(r*49.);
  return inside*dust*(1.-.96*gap)*(1.-.73*lanes);
}
`;

const shading = /* glsl */ `
uniform float uOrbit;
uniform float uPhase;
uniform float uSmall;
uniform int uWorld;
uniform vec3 uPalette;
uniform vec4 uTowns[4];
varying vec3 vBody;
varying vec3 vEye;

vec3 paintWorld(vec3 albedo,float water,float shore,vec3 original){
  if(uOrbit<=0.) return original;
  vec3 n=normalize(vBody), eye=normalize(vEye);
  vec3 p=voxel(n,116.);
  vec3 sun=normalize(uSun);
  if(uWorld==21)sun=normalize(vec3(-1.,.31,.09));
  float incidence=dot(p,sun);
  float rim=1.-clamp(dot(n,eye),0.,1.);
  float grain=grain3(floor(p*182.));
  float macro=strata(p*5.2+7.);
  float fine=strata(p*24.+macro*2.);
  float relief=stepsOf(macro*.54+fine*.34+grain*.12,9.);

  vec3 emission=vec3(0.);
  vec3 base=albedo;
  vec3 air=vec3(.1,.50,1.);
  vec3 spec=vec3(0.);
  bool garden=uWorld==3;
  if(uWorld==0 || garden){
    vec3 deep=garden?vec3(.011,.076,.219):vec3(.013,.066,.17);
    vec3 shelf=garden?vec3(.015,.59,.53):vec3(.018,.38,.44);
    float bank=1.-smoothstep(.49,1.96,shore);
    float ripples=strata(p*vec3(22.,118.,22.)+uPhase*3.);
    vec3 sea=mix(deep,shelf,stepsOf(bank,6.))*(.64+.58*relief+.18*ripples);
    sea+=vec3(.04,.19,.18)*step(.82,ripples);
    if(garden){
      air=vec3(.13,.95,.8);
      sea+=vec3(.01,.17,.15)*smoothstep(.43,.82,macro);
      if(base.g>base.r && base.g>base.b)base*=vec3(.58,1.22,.82);
    }
    base*=.65+.65*relief+.08*step(.8,grain);
    base=mix(base,sea,water);
    float glint=pow(max(0.,dot(reflect(-sun,n),eye)),16.);
    spec=vec3(.89,.87,.65)*water*glint*(.09+.45*step(.67,ripples));
    spec+=water*vec3(.34,.54,.48)*(1.-smoothstep(.49,.62,shore))*step(.42,grain);
  } else if(uWorld==1){
    // Shallow mare, dark floors and opposite sunlit rims, with no atmosphere.
    float rock=clamp(albedo.r*.66+.38*(relief-.5)+.22*macro,0.,1.);
    base=mix(vec3(.081,.097,.152),vec3(.83,.80,.71),stepsOf(rock,12.));
    const mat3 turn=mat3(.8,.6,0.,-.36,.48,.8,.48,-.64,.6);
    vec3 q=turn*p;
    base*=basin(q*2.73+1.8,turn*sun)*basin(turn*q*6.51+5.2,turn*turn*sun);
    if(uSmall<.5)base*=basin(transpose(turn)*p*17.7+1.2,transpose(turn)*sun);
    base*=mix(.62,1.,smoothstep(.275,.39,macro));
    air=vec3(0.);
  } else if(uWorld==2){
    air=vec3(1.,.28,.085);
    float ridge=abs(strata(p*vec3(6.,12.,6.)+macro*2.)-.49);
    float dunes=strata(p*vec3(17.,95.,17.)+vec3(macro,fine,macro)*3.);
    float height=stepsOf(.48*relief+.35*macro+.17*dunes,9.);
    base=mix(vec3(.21,.027,.018),vec3(.99,.385,.125),height);
    base*=.77+.32*step(.12,ridge)+.16*step(.62,dunes);
    base+=vec3(.22,.11,.054)*step(.32,ridge);
    base=mix(base,vec3(.89,.43,.17),smoothstep(.23,.49,albedo.g)*.55);
    base*=mix(1.,basin(p*5.6+8.3,sun),.32);
    float fault=p.y+.18*sin(3.*p.x)+.25*macro-.18+.036*(fine-.5);
    float canyon=min(abs(fault),abs(fault+.14*max(0.,p.x+.48))+.013);
    float extent=1.-smoothstep(.24,.68,abs(p.x+.31));
    base*=1.-.64*stepsOf((1.-smoothstep(.008,.038,canyon))*extent,4.);
    base+=vec3(.21,.09,.027)*extent*step(.017,fault)*step(fault,.035);
    base=mix(base,vec3(.91,.78,.61),smoothstep(.928,.968,abs(p.y)+fine*.04));
  } else if(uWorld==5){
    air=vec3(0.);
    base=mix(vec3(.1,.058,.07),vec3(.91,.72,.49),relief);
    base*=basin(p*3.8+8.,sun)*basin(p*9.8+3.,sun)*basin(p*19.,sun);
  } else if(uWorld<=10 && uWorld>=6){
    // Warp parallel jets around an elliptical storm on the near hemisphere.
    vec2 offset=(p.xy-vec2(-.32,-.205))*vec2(.72,1.45);
    float eyeRadius=length(offset)+.013*(fine-.5)+step(p.z,0.);
    float wind=exp(-eyeRadius*7.);
    float lat=uWorld==9 ? p.x+.12*p.y : p.y;
    lat+=.054*(macro-.5)+.017*(fine-.5);
    if(uWorld==7 || uWorld==10)lat+=wind*(offset.x*1.5-offset.y);
    float jets=strata(vec3(p.x*2.,lat*31.,p.z*2.));
    float bands=stepsOf(.42+.21*sin(lat*29.)+.31*(jets-.5)+.12*sin(lat*111.)+.12*fine,10.);
    if(uWorld==6){
      air=vec3(1.,.48,.08);
      float haze=weather(p,uPhase)+.19*sin(19.*lat+9.*macro+1.6*fine);
      base=mix(vec3(.48,.105,.01),vec3(1.,.89,.48),stepsOf(haze,8.));
    } else if(uWorld==7){
      air=vec3(1.,.64,.41);
      base=mix(vec3(.28,.053,.015),vec3(1.,.91,.72),bands);
      float swirl=eyeRadius+.035*(fine-.5)+.32*offset.x*offset.y;
      base=mix(base,vec3(.96,.73,.48),.76*(1.-smoothstep(.13,.18,swirl)));
      base=mix(base,vec3(.72,.143,.04)*(.58+.93*fine+.22*sin(swirl*89.+offset.y*32.)),1.-smoothstep(.092,.132,swirl));
    } else if(uWorld==8){
      air=vec3(.96,.68,.32);
      base=mix(vec3(.44,.22,.089),vec3(1.,.87,.56),bands*.74+.18);
      base*=1.-.46*smoothstep(.61,.95,abs(lat));
    } else if(uWorld==9){
      air=vec3(.15,.95,.94);
      base=mix(vec3(.032,.43,.57),vec3(.57,1.,.99),.24*bands+.69*smoothstep(-.6,.84,-lat));
    } else {
      base=mix(vec3(.008,.03,.37),vec3(.061,.44,1.),bands);
      base+=vec3(.48,.64,.88)*step(.84,jets);
      base*=1.-.69*step(eyeRadius,.1);
    }
  } else if(uWorld>=24){
    air=uPalette;
    float field=strata(p*4.+float(uWorld)*3.7);
    float layer=field+.13*(fine-.5)+.04*grain;
    float edge=1.-smoothstep(.006,.044,abs(layer-.49));
    float wave=stepsOf(.5+.5*sin(layer*47.),7.);
    float coast=1.-smoothstep(.48,.72,shore);
    if(uWorld<30){
      // Facets, exposed strata and mineral inclusions.
      float cut=stepsOf(.56*field+.44*macro,6.);
      if(uWorld==24){
        vec3 facet=abs(fract(p*7.+field)-.5);
        base=mix(vec3(.021,.038,.21),uPalette,cut)*(.53+.83*step(facet.x,facet.y));
        base+=vec3(.68,.92,1.)*step(.46,facet.z)*step(.48,cut);
      } else if(uWorld==25){
        base=mix(vec3(.64,.16,.11),uPalette,smoothstep(.31,.51,cut));
        base=mix(base,vec3(.96,.95,.86),step(.54,layer));
        base*=.83+.19*wave;
      } else if(uWorld==26){
        air=vec3(0.);
        base=vec3(.094,.046,.153)*cut;
        base+=uPalette*edge*1.3+vec3(.53,.47,.68)*step(.715,layer);
      } else if(uWorld==27){
        base=(.55+.43*cos(6.28*(vec3(.05,.39,.68)+stepsOf(layer,26.)*2.6)))*(.44+.49*wave);
      } else if(uWorld==28){
        air=vec3(0.);
        base=vec3(.23,.16,.14)*cut+uPalette*(edge+.39*step(.69,layer));
        spec=vec3(1.,.88,.33)*edge*pow(max(0.,dot(p,normalize(eye+sun))),17.);
      } else {
        base=mix(vec3(.11,.034,.18),uPalette,wave*cut);
        base=mix(base,vec3(.18,.82,.89),smoothstep(.62,.72,layer));
        base*=basin(p*4.+1.5,sun);
      }
    } else if(uWorld<36){
      vec3 sea=vec3(.006,.085,.19)*(.4+relief);
      base=mix(vec3(.014,.074,.042),uPalette,stepsOf(.35*field+.65*relief,7.));
      if(uWorld==30){
        base*=.34;
        emission=water*uPalette*(.69*coast+.4*edge);
      } else if(uWorld==31){
        base=mix(vec3(.087,.23,.135),uPalette,step(.42,layer));
        base+=vec3(.23,.39,.35)*step(.61,fine);
        sea=vec3(.087,.41,.48);
      } else if(uWorld==32){
        sea=mix(vec3(.003,.07,.127),vec3(.084,.56,.24),step(.52,strata(p*vec3(38.,5.,18.)+field*2.)));
        base*=1.5;
      } else if(uWorld==33){
        base=mix(vec3(.15,.014,.33),uPalette,wave);
        emission=vec3(.82,.41,.13)*step(.8,fine)*(1.-water);
      } else if(uWorld==34){
        base=mix(vec3(.35,.025,.008),vec3(.99,.68,.046),stepsOf(layer,6.));
        base*=.61+.61*relief;
      } else {
        base=mix(vec3(1.,.23,.17),vec3(1.,.84,.58),step(.46,field));
        sea=mix(vec3(.018,.19,.41),uPalette,coast*.8+relief*.31);
      }
      base=mix(base,sea,water);
    } else if(uWorld<42){
      // Cylindrical rotation keeps the storm continuous across cube faces.
      vec3 axis=normalize(vec3(-.43,uWorld==37?.96:.24,1.));
      float radius=length(p-axis);
      float spin=5.8*exp(-radius*1.83)+.14*field;
      vec3 q=p*cos(spin)+cross(axis,p)*sin(spin)+axis*dot(axis,p)*(1.-cos(spin));
      float storm=weather(q,uPhase)+.16*sin(36.*q.y+macro*4.)+.11*(fine-.5);
      float flow=stepsOf(storm,10.);
      base=mix(vec3(.016,.032,.16),uPalette,flow);
      if(uWorld==36 || uWorld==37){
        base+=vec3(.53,.61,.72)*smoothstep(.56,.83,storm);
        base*=.22+.78*smoothstep(.065,.11,radius);
        if(uWorld==37)base=mix(base,vec3(.22,.66,.79),smoothstep(.84,1.6,radius));
      } else if(uWorld==38){
        base=vec3(.22,.012,.044)*flow;
        emission=vec3(1.,.14,.015)*smoothstep(.48,.67,storm)+vec3(.69,.63,.07)*step(.79,storm);
      } else if(uWorld==39){
        base=mix(vec3(.022,.22,.21),uPalette,stepsOf(.5+.5*sin(q.y*49.+field*2.),6.));
      } else if(uWorld==40){
        base=mix(vec3(.37,.21,.54),vec3(1.,.87,.78),flow);
        base+=vec3(.01,.43,.36)*step(.68,field);
      } else {
        base*=.43;
        emission=vec3(.37,.68,1.)*edge*step(.55,storm);
      }
    } else if(uWorld==42){
      base=mix(vec3(.023,.019,.032),uPalette,stepsOf(layer,5.));
      emission=vec3(.96,.21,.031)*step(.81,layer);
    } else if(uWorld==43){
      base=mix(vec3(.45,.67,.77),vec3(.99,.95,.84),relief);
      base=mix(base,vec3(.018,.083,.37)+vec3(.07,.53,.52)*coast,water);
    } else if(uWorld==44){
      air=vec3(0.);
      float d=distance(p,normalize(vec3(-.48,.22,1.)))+.05*(fine-.5);
      base=uPalette*(.31+.77*relief)*basin(p*8.,sun);
      base*=.38+.62*step(.36,d)+.54*step(.35,d)*step(d,.41);
    } else if(uWorld==45){
      base=mix(vec3(.37,.071,.005),uPalette,stepsOf(layer,7.));
      base=mix(base,vec3(.92,.91,.54),step(.71,fine));
      base*=1.-.76*edge;
    } else if(uWorld==46){
      base=vec3(.071,.14,.38)*relief;
      float arc=abs(abs(p.y)-.69+.11*macro+.047*fine);
      emission=mix(uPalette,vec3(.39,.11,.98),smoothstep(.01,.14,arc))*exp(-17.*arc)*(.39+.76*fine);
    } else {
      base=mix(vec3(.31,.039,.026),vec3(.95,.39,.127),relief)*(.81+.23*wave);
      base*=.23+.77*smoothstep(.018,.055,abs(p.y-.39*p.x+.27*(field-.5)));
    }
  } else if(uWorld>=11){
    float ridge=abs(macro+.21*(fine-.5)-.5);
    float crest=1.-smoothstep(.006,.035,ridge);
    float dune=stepsOf(.5+.5*sin(p.y*83.+macro*19.+fine*1.6),6.);
    vec3 sea=vec3(.014,.15,.32);
    if(uWorld==11 || uWorld==12 || uWorld==15){
      bool jungle=uWorld==15;
      air=vec3(.1,.84,.71);
      base=mix(jungle?vec3(.006,.059,.04):vec3(.044,.22,.03),jungle?vec3(.24,.61,.07):vec3(.87,.89,.24),relief);
      sea=mix(vec3(.005,.04,.22),vec3(.019,.39,.62),relief);
      if(uWorld==12)sea*=vec3(.58,.65,1.43);
      sea+=vec3(.05,.52,.33)*(1.-smoothstep(.49,.68,shore));
    } else if(uWorld==13){
      air=vec3(.97,.65,.43);
      base=mix(vec3(.19,.072,.04),vec3(.78,.51,.27),relief);
      base=mix(base,vec3(.94,.89,.8),step(ridge,.037+.067*fine));
      base*=.57+.58*step(.5,macro);
    } else if(uWorld==14){
      air=vec3(.57,.81,.94);
      base=mix(vec3(.15,.22,.16),vec3(.64,.41,.16),relief);
      base=mix(base,vec3(.8,.91,.96),step(.76,abs(p.y)+.66*relief));
      sea=vec3(.055,.23,.28);
    } else if(uWorld==16 || uWorld==23){
      bool rogue=uWorld==23;
      air=rogue?vec3(0.):vec3(.23,.66,.96);
      base=mix(vec3(.095,.29,.54),vec3(.91,1.,1.),relief)*(1.-.74*crest);
      if(rogue)emission=vec3(.041,.018,.17)*relief+vec3(.12,.43,.92)*crest*step(.44,fine);
    } else if(uWorld==17){
      air=vec3(.99,.36,.019);
      base=mix(vec3(.34,.074,.027),vec3(1.,.54,.069),relief);
      sea=vec3(.032,.041,.092);
    } else if(uWorld==18){
      air=vec3(.98,.57,.21);
      base=mix(vec3(.44,.11,.034),vec3(.99,.71,.22),.6*relief+.4*dune);
    } else if(uWorld==19){
      air=vec3(.89,.12,.023);
      base=vec3(.28,.159,.14)*relief;
      emission=vec3(1.,.083,.002)*crest+vec3(.5,.57,.07)*step(.89,crest)*step(.4,fine);
    } else if(uWorld==20){
      air=vec3(.54,.86,.023);
      base=mix(vec3(.084,.031,.14),vec3(.46,.25,.37),relief);
      sea=vec3(.57,.87,.014)*(.42+.89*relief);
      emission=sea*water*.18;
    } else if(uWorld==21){
      float heat=dot(p,normalize(vec3(-1.,.31,.09)))+.18*(fine-.5);
      air=vec3(.36,.49,.8);
      base=mix(vec3(.52,.77,.98),vec3(.94,.197,.027),smoothstep(-.14,.18,heat))*(.59+.72*relief);
      sea=mix(vec3(.24,.58,.89),vec3(.17,.039,.029),smoothstep(-.15,.1,heat));
      emission=vec3(.68,.075,.012)*crest*step(.15,heat);
    } else {
      air=vec3(.79,.21,.38);
      base=mix(vec3(.12,.034,.071),vec3(.74,.45,.55),stepsOf(macro+.14*fine,5.));
      base*=.71+.31*step(.4,dune);
    }
    base=mix(base,sea,water);
  } else {
    air=vec3(1.,.64,.27);
    float layer=stepsOf(strata(p*vec3(4.,25.,4.)+macro*1.5),8.);
    base=mix(vec3(.29,.105,.046),vec3(1.,.68,.33),.56*relief+.44*layer);
    base=mix(base,vec3(.92,.69,.46),.65*smoothstep(.29,.46,albedo.g));
    base*=.7+.46*layer;
    base*=mix(1.,basin(p*5.4+1.3,sun),.4);
  }
  if(uWorld==4 || uWorld==8){
    float denom=dot(sun,uRingAxis);
    if(abs(denom)>.01){
      float d=-dot(n,uRingAxis)/denom;
      if(d>0.)base*=1.-.72*ringDensity(length(n+sun*d));
    }
  }
  // Light bands are wider in the midtones and dissolve into a cool night side.
  float day=smoothstep(-.13,.16,incidence+(grain-.5)*.034);
  float shade=stepsOf(sqrt(max(0.,incidence)),8.);
  vec3 night=vec3(.004,.008,.025)+base*vec3(.047,.079,.155);
  vec3 lit=base*(.31+.99*shade)*vec3(1.07,1.01,.95)+spec;
  if(uWorld==0 || garden || uWorld==11 || uWorld==12 || uWorld==15){
    float phase=uPhase+(garden?1.72:.61)+(uWorld>=11 ? float(uWorld)*.74 : 0.);
    float mass=weather(p,phase);
    float cloud=smoothstep(.585,.63,mass);
    float clearSky=garden?1.:1.-.78*smoothstep(.85,.98,p.z);
    cloud*=clearSky;
    float shadow=uSmall>.5 ? cloud : smoothstep(.58,.65,weather(normalize(p+.038*sun),phase))*clearSky;
    vec3 cloudHue=mix(vec3(.48,.62,.76),vec3(1.02,1.01,.95),step(.685,mass));
    lit*=1.-shadow*.37;
    lit=mix(lit,cloudHue*(.37+.72*shade),cloud*.91);
    night+=vec3(.029,.042,.077)*cloud;
    for(int i=0;i<4;i++){
      vec4 city=uTowns[i];
      float dist=distance(n,city.xyz);
      float lights=(1.-smoothstep(.003,.029,dist))*city.w;
      night+=vec3(1.,.53,.13)*lights*(.11+step(.64,grain3(floor(n*480.))));
    }
  }
  vec3 result=(uWorld==23 ? night : mix(night,lit,day))+emission;
  result+=air*(.13+.62*day)*pow(rim,2.6);
  result+=air*vec3(.22,.17,.14)*(1.-smoothstep(0.,.16,abs(incidence)));
  return mix(original,result,uOrbit);
}
`;

const types = { terra: 0, moon: 1, mars: 2, tide_garden: 3, stone_ring: 4 };
const ringAxis = new T.Vector3(0.34, 0.89, 0.33).normalize();
const keyLight = new T.Vector3(-0.78, 0.48, 0.42).normalize();

export class PlanetFinish {
  readonly towns = Array.from({ length: 4 }, () => new T.Vector4(0, 0, 0, 0));
  private readonly sun = keyLight.clone();
  private readonly uniforms = {
    uSun: { value: this.sun },
    uRingAxis: { value: ringAxis },
    uOrbit: { value: 1 },
    uPhase: { value: 0 },
    uSmall: { value: 0 },
    uWorld: { value: 0 },
    uPalette: { value: new T.Color() },
    uTowns: { value: this.towns },
  };
  constructor(readonly id: SurfaceBody) {
    this.uniforms.uPalette.value.setHex(bodyInfo(id).color);
    this.uniforms.uWorld.value = observationBody(id) ? materialFor(id).kind : types[id];
  }

  update(zoom: number, tick: number, time: number, position: T.Vector3) {
    this.uniforms.uOrbit.value = observationBody(this.id)
      ? 1
      : this.id === "terra"
        ? T.MathUtils.smoothstep(zoom, 1.02, 1.85)
        : T.MathUtils.smoothstep(zoom, 0.45, 1.15);
    this.uniforms.uSmall.value = zoom > 2.72 ? 1 : 0;
    // Weather follows simulation time, including pause and save restoration.
    this.uniforms.uPhase.value = tick * 0.00046;
    this.sun.copy(keyLight);
    if (time === 1) this.sun.set(-0.97, 0.2, 0.08).normalize();
    if (time === 2) this.sun.set(-0.68, 0.3, -0.72).normalize();
    if (position.lengthSq() > 0) this.sun.copy(position).negate().normalize();
  }

  // Interpolate in the same rotating local frame as V1's nested camera.
  approach(center: T.Vector3, rotation: T.Quaternion, progress: number) {
    const direction = center
      .clone()
      .negate()
      .normalize()
      .applyQuaternion(rotation.clone().invert());
    this.sun
      .lerp(direction, T.MathUtils.smoothstep(progress, 0.16, 1))
      .normalize();
  }

  apply(material: T.MeshLambertMaterial, tiled: boolean) {
    const prepare = material.onBeforeCompile;
    material.customProgramCacheKey = () =>
      tiled ? "pixel-globe-tile" : "pixel-globe-orbit";
    material.onBeforeCompile = (shader, renderer) => {
      prepare.call(material, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      // Coarse orbital meshes carry the Rust biome's water class. Detailed
      // tiles use the survey shader's continuous shore distance instead.
      const coast = tiled ? "shore" : "vCoast";
      const shoreInput = tiled
        ? ""
        : "attribute float aCoast; varying float vCoast;";
      shader.vertexShader =
        shoreInput +
        "varying vec3 vBody; varying vec3 vEye;\n" +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          `#include <project_vertex>
        vBody=position;
        ${tiled ? "" : "vCoast=.01*aCoast;"}
        vEye=(cameraPosition-(modelMatrix*vec4(position,1.)).xyz)*mat3(modelMatrix);`,
        );
      if (!tiled)
        shader.fragmentShader =
          "varying float vCoast;\n" + shader.fragmentShader;
      shader.fragmentShader =
        geology +
        bands +
        shading +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `outgoingLight=paintWorld(diffuseColor.rgb,smoothstep(.44,.49,${coast}),${coast},outgoingLight);
        #include <opaque_fragment>`,
        );
    };
  }

  decorations(root: T.Group, radius: number, center: T.Vector3) {
    if (bodyInfo(this.id).atmosphere) {
      const tint = observationBody(this.id)
        ? bodyInfo(this.id).color
        : {
            terra: 0x55bcff,
            moon: 0,
            mars: 0xff7638,
            tide_garden: 0x5affea,
            stone_ring: 0xffbf6a,
          }[this.id];
      const halo = new T.Mesh(
        new T.SphereGeometry(radius * 1.085, 64, 40),
        new T.ShaderMaterial({
          uniforms: { ...this.uniforms, uTint: { value: new T.Color(tint) } },
          vertexShader: `varying vec3 eye,radial;
            void main(){
              radial=normal;
              eye=(cameraPosition-(modelMatrix*vec4(position,1.)).xyz)*mat3(modelMatrix);
              gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
            }`,
          fragmentShader: `varying vec3 eye,radial;uniform vec3 uSun,uTint;uniform float uOrbit;
            void main(){
              vec3 v=normalize(eye), n=normalize(radial);
              float side=abs(dot(n,v));
              float scatter=smoothstep(-.55,.75,dot(normalize(n-v*dot(n,v)),uSun));
              float light=smoothstep(.02,.45,side);
              gl_FragColor=vec4(uTint,uOrbit*light*light*(.15+.69*scatter));
              #include <colorspace_fragment>
            }`,
          transparent: true,
          side: T.BackSide,
          depthWrite: false,
          blending: T.AdditiveBlending,
        }),
      );
      halo.position.copy(center);
      root.add(halo);
    }
    if (this.id !== "stone_ring" && this.id !== "saturn") return;
    const ring = new T.Mesh(
      new T.RingGeometry(1.15, 1.76, 192),
      new T.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: `varying vec3 q;void main(){q=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:
          bands +
          `
      varying vec3 q;
      void main(){
        float r=length(q);
        vec3 right=normalize(cross(uRingAxis,vec3(0.,0.,1.)));
        vec3 p=q.x*right+q.y*cross(uRingAxis,right);
        float shade=smoothstep(.94,1.04,length(p+uSun*max(0.,-dot(p,uSun))));
        vec3 dust=mix(vec3(.47,.21,.093),vec3(1.,.86,.59),smoothstep(1.18,1.52,r));
        if(r>1.57)dust=mix(vec3(.56,.49,.47),vec3(.98,.65,.32),smoothstep(1.6,1.7,r));
        gl_FragColor=vec4(dust*mix(.12,1.,shade),ringDensity(r));
        #include <colorspace_fragment>
      }`,
        transparent: true,
        side: T.DoubleSide,
        depthWrite: false,
        forceSinglePass: true,
      }),
    );
    ring.scale.setScalar(radius);
    ring.position.copy(center);
    const right = new T.Vector3()
      .crossVectors(ringAxis, new T.Vector3(0, 0, 1))
      .normalize();
    ring.quaternion.setFromRotationMatrix(
      new T.Matrix4().makeBasis(
        right,
        new T.Vector3().crossVectors(ringAxis, right),
        ringAxis,
      ),
    );
    ring.renderOrder = 2;
    root.add(ring);
  }
}
