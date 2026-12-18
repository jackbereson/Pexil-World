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
 if(lamp>.5) outgoingLight=mix(outgoingLight,lamp>1.5?vec3(1.,.04,.015):vec3(1.,.62,.17),.55+.45*evening);
 #include <opaque_fragment>`,
        );
  };
  const ground = new T.Mesh(
    new T.PlaneGeometry(16000, 16000),
    new T.MeshLambertMaterial({ color: 0xb26a4c }),
  );
  // Procedural desert beyond the buildable plots. The outer highway is a rounded rectangle.
  ground.material.onBeforeCompile = (s) => {
    s.vertexShader =
      "varying vec2 desert;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n desert=vec2(position.x,-position.y);",
      );
    s.fragmentShader =
      `varying vec2 desert;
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
 if(abs(d)<9.){
  diffuseColor.rgb=abs(d)>7.?vec3(.53,.31,.18):vec3(.078,.066,.102);
  float t=atan(max(q.y,0.),max(.001,q.x))*103.+min(q.y,0.)-min(q.x,0.);
  if(abs(d)<.75 && mod(t,12.)<6.)diffuseColor.rgb=vec3(.96,.61,.27);
 }
 if(((p.x>${size * 25 + 45}.||p.x< -${size * 25 - 52}.)&&mod(p.y-38.,100.)<12.&&p.y> -${size * 25 - 130}.&&p.y<${size * 25 + 40}.&&d<0.)||
    ((p.y>${size * 25 + 45}.||p.y< -${size * 25 - 52}.)&&mod(p.x-38.,100.)<12.&&p.x> -${size * 25 - 130}.&&p.x<${size * 25 + 40}.&&d<0.))
    diffuseColor.rgb=vec3(.078,.066,.102);
 `,
      );
  };
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  return { material, sky, sun, evening };
}
