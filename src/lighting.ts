import * as T from "three";
export function environment(scene: T.Scene, size: number) {
  const sun = new T.DirectionalLight(),
    sky = new T.AmbientLight();
  scene.add(sun, sky, sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -450,
    right: 450,
    top: 450,
    bottom: -450,
    near: 2,
    far: 1800,
  });
  sun.shadow.normalBias = 0.55;
  sun.shadow.bias = -0.00015;
  const material = new T.MeshLambertMaterial({
    vertexColors: true,
    shadowSide: T.DoubleSide,
  });
  const evening = { value: 0 };
  material.onBeforeCompile = (s) => {
    s.uniforms.evening = evening;
    s.vertexShader =
      "varying vec3 location3d;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n location3d=(modelMatrix*vec4(position,1.)).xyz;",
      );
    s.fragmentShader =
      "varying vec3 location3d;uniform float evening;\n" +
      s.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
 #include <color_fragment>
 float lamp=diffuseColor.r>3.5?2.:diffuseColor.r>1.9?1.:0.;
 diffuseColor.r -= lamp>1.5?4.:lamp>.5?2.:0.;
 `,
        )
        .replace(
          "#include <opaque_fragment>",
          `
 vec3 illum=outgoingLight/max(diffuseColor.rgb,vec3(.001));
 float l=max(.001,max(illum.r,max(illum.g,illum.b)));
 float stepL=.13+.24*clamp(floor((l-.01)/.24),0.,5.);
 outgoingLight*=mix(1.,stepL/l,.78);
 vec2 d=mod(location3d.xz-36.+50.,100.)-50.;
 outgoingLight+=vec3(.64,.25,.045)*evening*pow(max(0.,1.-length(d)/15.),2.)*max(0.,1.-location3d.y/16.);
 vec3 windowLight=vec3(1.,.62,.17);
 if(evening>0.){
   vec2 p=location3d.xz;
   float height=location3d.y;
   float power=evening*evening;
   float district=fract(dot(floor(p/50.),vec2(.37,.63))+.19);
   vec3 neon=district<.47?vec3(.005,.55,1.):district<.8?vec3(1.,.012,.28):vec3(.38,.045,1.);
   outgoingLight*=mix(vec3(1.),vec3(.54,.63,1.13),power);
   windowLight=mix(windowLight,district>.8?windowLight:neon+.09,power);
   vec2 local=mod(p,50.);
   vec2 road=abs(mod(p+6.,100.)-50.);
   float edge=min(road.x,road.y);
   if(height<2.1){
     float spill=max(0.,1.-abs(edge-6.)/11.);
     float streak=.6+.4*fract(dot(floor(p),vec2(.73,.17)));
     float stripe=abs(edge-5.5)<.42 && max(road.x,road.y)>11. ? .48 : 0.;
     if(distance(p,vec2(44.))<22.){
       neon=vec3(.01,.72,1.);
       stripe=abs(distance(p,vec2(44.))-10.)<.6?.85:0.;
       spill=max(0.,1.-distance(p,vec2(44.))/21.);
     }
     outgoingLight+=power*neon*(stripe+spill*spill*streak*.22);
   }else if(height>3. && max(local.x,local.y)<34. && diffuseColor.b>.085){
     float trim=min(abs(local.x-32.),abs(local.y-28.));
     if(trim<.05 && mod(height-2.,7.)>5.) outgoingLight+=power*neon*.64;
   }
 }
 if(lamp>.5) outgoingLight=mix(outgoingLight,lamp>1.5?vec3(1.,.04,.015):windowLight,.55+.45*evening);
 #include <opaque_fragment>`,
        );
  };
  const ground = new T.Mesh(
    new T.PlaneGeometry(16000, 16000),
    new T.MeshLambertMaterial({ color: 0xb26a4c }),
  );
  // Procedural desert beyond the buildable plots. The outer highway is a rounded rectangle.
  const undeveloped = { value: 0 };
  ground.material.onBeforeCompile = (s) => {
    s.uniforms.undeveloped = undeveloped;
    s.vertexShader =
      "varying vec2 desert;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n desert=vec2(position.x,-position.y);",
      );
    s.fragmentShader =
      `uniform float undeveloped;
 varying vec2 desert;
 float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711,.005837))));}
 float terrain(vec2 p){
  vec2 f=smoothstep(vec2(0.),vec2(1.),fract(p));
  vec2 i=floor(p);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
 }
 ` +
      s.fragmentShader.replace(
        "#include <color_fragment>",
        `
 #include <color_fragment>
 vec2 p=floor(desert);
 vec2 q=abs(p-50.)-${(size * 25 - 62).toFixed(1)};
 float d=length(max(q,0.))+min(max(q.x,q.y),0.)-103.;
 float v=terrain(p*.018)+.21*terrain(p*.1);
 float dust=hash(floor(p/vec2(3.,1.)));
 diffuseColor.rgb*=.84+floor(v*5.)*.06+(dust>.975?.28:dust<.024?-.2:0.);
 if(v>.89 && abs(d)>12.)diffuseColor.rgb*=vec3(.64,.51,.53)+.15*floor((v-.89)*14.);
 if(undeveloped<.5 && abs(d)<13.){
  diffuseColor.rgb=abs(d)>11.?vec3(.53,.31,.18):vec3(.078,.066,.102);
  float t=atan(max(q.y,0.),max(.001,q.x))*103.+min(q.y,0.)-min(q.x,0.);
  if(abs(d)<.85)diffuseColor.rgb=vec3(.96,.61,.27);
  if(abs(abs(d)-8.)<.65 && mod(t,12.)<6.)diffuseColor.rgb=vec3(.85,.88,.95);
  if(abs(d)>12. && mod(t,20.)<4.)diffuseColor.rgb=vec3(.12,1.,1.);
 }
 if(undeveloped<.5 && (((p.x>${size * 25 + 45}.||p.x< -${size * 25 - 52}.)&&mod(p.y-38.,100.)<12.&&p.y> -${size * 25 - 130}.&&p.y<${size * 25 + 40}.&&d<0.)||
    ((p.y>${size * 25 + 45}.||p.y< -${size * 25 - 52}.)&&mod(p.x-38.,100.)<12.&&p.x> -${size * 25 - 130}.&&p.x<${size * 25 + 40}.&&d<0.)))
    diffuseColor.rgb=vec3(.078,.066,.102);
 `,
      );
  };
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  return { material, sky, sun, evening, undeveloped };
}
