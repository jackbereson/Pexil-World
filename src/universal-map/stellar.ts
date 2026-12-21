import * as T from "three";

// Local radiance pass. The core occludes background light while the halo
// fades to transparent before the edge of the camera-facing quad.
export function stellar(
  kind: number,
  tint: T.Color,
  phase: { value: number },
  time: { value: number },
) {
  const tilt = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: {
      kind: { value: kind },
      tone: { value: tint },
      phase,
      time,
      tilt,
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
 varying vec2 v;
 void main(){
   v=position.xy;
   vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
   center.xy+=v*length(modelViewMatrix[0].xyz);
   gl_Position=projectionMatrix*center;
 }`,
    fragmentShader: `
 varying vec2 v;
 uniform float time,phase,tilt;
 uniform int kind;
 uniform vec3 tone;
 float hash(vec2 p){
   vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
   q+=dot(q,q.yzx+33.33);
   return fract((q.x+q.y)*q.z);
 }
 float noise(vec2 p){
   vec2 i=floor(p),f=fract(p);
   f=f*f*(3.-2.*f);
   return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
 }
 float gas(vec2 p){
   return .54*noise(p)+.26*noise(p*2.13)+.14*noise(p*5.1)+.06*noise(p*12.);
 }
 mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
 float line(float x,float w){return exp(-abs(x)/w);}
 void main(){
  vec2 p=floor(v*145.+.5)/145.;
  float r=max(.002,length(p));
  if(r>=1.)discard;
  float a=atan(p.y,p.x);
  float t=time;
  float haze=gas(p*6.+.13*t);
  float alpha=1.;
  vec3 col=vec3(0.);
  if(kind<0){
    float m=gas(p*13.+vec2(.28*t,haze*3.));
    col=mix(vec3(1.,.23,.012),vec3(1.,.92,.37),m);
    col+=.28*step(.59,m)+.18*pow(r/.49,4.);
    if(r>.5){
      alpha=.82*exp(-max(0.,r-.49-.1*haze)*9.)*(.45+.68*gas(p/r*19.+t*.3));
      col=vec3(1.,.49,.038);
    }
  }else if(kind<3){
    float age=smoothstep(.05,.98,phase);
    float flash=line(phase-.15,.075);
    float radius=.12+.58*age;
    vec2 q=turn(t*.037)*p/(.13+radius);
    if(kind==1){q=turn(.48)*q;q*=vec2(.86,1.55);q.y+=.22*sin(q.x*5.);}
    if(kind==2)q*=.98+.18*sin(6.*a+.2*t);
    float dust=gas(q*5.+gas(q*9.)*1.9);
    float dist=length(q)+.52*(dust-.5);
    float filaments=gas(q/max(.1,length(q))*17.+q*3.);
    float shock=line(dist-.84,kind==2?.035:.048+.085*dust);
    float waves=line(dist-.65,.026);
    float ray=pow(max(0.,filaments),5.)*5.;
    vec3 outer=kind==2?vec3(.99,.19,.045):vec3(.21,.41,1.);
    col=mix(outer,tone,smoothstep(.14,.84,dist))*(shock*2.4+waves+.87*ray)*(.46+dust);
    col+=outer*max(0.,dust-.33)*1.6;
    col+=vec3(1.,.89,.72)*((kind==2?.009:.058)+.22*flash)/r;
    col+=tone*(line(p.x,.004)+line(p.y,.005))*(.34+flash);
    alpha=1.-smoothstep(.84,1.37,dist);
    if(kind==2)col+=vec3(.13,.7,.96)*line(dust-.54,.035)*shock;
  }else if(kind<6){
    vec2 q=turn(.5+tilt+(kind==4?.55*sin(t*1.6):0.))*p;
    float core=kind==3?.245:.17;
    float glow=exp(-abs(r-core)*7.);
    col=tone*(glow+.034/r);
    if(r<core)col=mix(tone,vec3(1.),.6+.37*noise(p*41.+t));
    for(int i=0;i<5;i++){
      vec2 w=turn(float(i)*.21+.16*sin(t+float(i)))*q;
      float d=length(vec2(w.x,w.y*(kind==5?.43:.25)));
      float curve=.23+float(i)*.025+.024*sin(9.*a+t*2.+float(i));
      float arc=line(d-curve,.005);
      col+=tone*arc*(kind==5?1.5:.32)*smoothstep(core-.02,core,r);
    }
    if(kind==4){
      float beam=line(q.x,.012+.072*abs(q.y));
      col+=vec3(.37,.83,1.)*beam*2.5;
    }
    if(kind==5)col+=vec3(.39,.11,.79)*glow*gas(p*10.-t)*2.;
    alpha=smoothstep(.02,.21,max(col.r,max(col.g,col.b)));
  }else{
    vec2 q=turn(-.28+tilt)*p;
    float hole=kind==6?.365:.264;
    float k=hole/r;
    vec2 warped=p*(1.-.82*k*k);
    float sky=gas(turn(t*.063)*warped*5.+.03*t);
    float star=step(.993,hash(floor(warped*110.)));
    col=vec3(.024,.033,.075)+tone*(sky*sky*.42+star*.8);
    float bright=line(r-hole,.011);
    if(kind!=6){
      float h=.15+.52*abs(sin(tilt*2.));
      float R=length(vec2(q.x,q.y/h));
      float arc=length(vec2(q.x,q.y*(q.y>0.?1.1:1.54)));
      float farSide=line(arc-hole*1.29,.046)*smoothstep(.08,.27,abs(q.y));
      float disk=(1.-smoothstep(.41,.98,R))*smoothstep(.17,.34,R);
      float streak=gas(vec2(R*36.,sin(atan(q.y/h,q.x)-t*1.5)*3.+R*11.));
      col+=tone*(disk*(.32+streak*2.5)+farSide*2.65)*(1.-.65*q.x);
      col+=vec3(1.,.79,.46)*(disk*pow(streak,4.)*5.+bright*.76);
      if(kind==8)col+=tone*line(q.x,.017+.033*abs(q.y))*1.8*smoothstep(.3,.52,r);
    }
    col+=tone*(bright*1.35+.18*line(r-hole,.13));
    if(r<hole)col=vec3(.001,.002,.006);
    if(kind!=6 && abs(q.y)<.11){
      float front=abs(q.y+.033-.38*q.x*q.x);
      col+=tone*line(front,.013)*(.73+noise(q*50.-t))*(1.-smoothstep(.29,.48,abs(q.x)));
    }
    alpha=1.-smoothstep(.66,1.,r);
  }
  gl_FragColor=vec4(floor(max(col,vec3(0.))*35.)/35.,alpha*(1.-smoothstep(.87,.99,r)));
  #include <colorspace_fragment>
 }`,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    tilt.value =
      Math.atan2(camera.position.x, camera.position.z) * 0.48 +
      (camera.position.y / camera.position.length()) * 0.43;
  };
  return mesh;
}
