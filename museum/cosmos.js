// Eclipse and orbital paths behind the open portico. All coordinates are in solar radii.
function makeEclipse(T,scene,load){
 const noise=load('assets/turbulence.webp');noise.colorSpace=T.NoColorSpace;noise.wrapS=noise.wrapT=T.RepeatWrapping;
 const uniforms={noise:{value:noise},land:{value:load('museum/palace/dusk.webp')},mark:{value:load('assets/mark.svg')},clock:{value:0},burst:{value:0},zoom:{value:1},ratio:{value:1},small:{value:0},shift:{value:new T.Vector2()}};
 const mat=new T.ShaderMaterial({uniforms,depthWrite:false,depthTest:false,
 vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}',
 fragmentShader:`
 varying vec2 v;
 uniform sampler2D noise,land,mark;
 uniform float ratio,small,clock,zoom,burst;
 uniform vec2 shift;
 vec2 rotate2(vec2 p,float a){return mat2(cos(a),sin(a),-sin(a),cos(a))*p;}
 vec3 orbit(vec2 p,float tilt,float w,float h,float t){
   vec2 q=rotate2(p,tilt);
   float edge=length(q/vec2(w,h))-1.;
   float line=1.-smoothstep(0.,max(fwidth(edge)*1.3,.002),abs(edge));
   vec2 u=q-vec2(cos(t)*w,sin(t)*h);
   float d=length(u);
   return vec3(1.,.64,.23)*(.58*line+exp(-d*21.)+.72*(1.-smoothstep(.032,.042,d)))+vec3(1.,.87,.68)*exp(-length(u+vec2(.014,-.012))*92.);
 }
 void main(){
   vec2 center=mix(vec2(.679,.36),vec2(.5,.65),small);
   vec2 offset=(v-center)*vec2(ratio,1.)-shift;
   float radius=mix(min(.128,ratio*.091),min(.079,ratio*.152),small);
   vec2 p=offset/(radius*zoom);
   float r=length(p);
   vec2 uv=vec2(.51+offset.x*mix(.655/ratio,.84,small),.576+offset.y*mix(.965,1.65,small));
   uv-=normalize(p+.00001)*.019/max(r,1.);
   vec3 col=pow(texture2D(land,uv).rgb,vec3(.455));
   vec2 f=rotate2(p,clock*.047+1.4/max(1.,r));
   vec3 dust=texture2D(noise,.26*f+.11).rgb;
   float gas=texture2D(noise,.69*f+vec2(.05*clock,.0)+dust.xy*.1).g;
   float fire=.18+.67*dust.r+.4*gas;
   float edge=abs(r-1.);
   col+=vec3(1.,.16,.025)*fire*(1.05*exp(-edge*3.9)+.34*exp(-edge*.94));
   col+=vec3(1.,.25,.035)*exp(-edge*(13.-7.*gas))*fire;
   col+=.27*orbit(p,.22,2.13,.77,clock*.084+2.6)+.27*orbit(p,-.24,2.65,.78,clock*.054+.63)+.27*orbit(p,.49,1.71,.93,-clock*.09+4.);
   col=mix(vec3(.041,.008,.006)+vec3(.22,.019,.003)*pow(min(r,1.),6.),col,smoothstep(.988,1.006,r));
   col+=vec3(1.,.29,.045)*exp(-edge*29.)+vec3(1.,.89,.49)*exp(-edge*112.);
   col=mix(col,col.bgr,burst);
   col=mix(col,vec3(.019,.014,.023),smoothstep(2.02,2.38,r));
   vec2 m=p*vec2(1.09,1.967)+.5;
   float logo=texture2D(mark,m).a*step(max(abs(m.x-.5),abs(m.y-.5)),.5);
   gl_FragColor=vec4(mix(col,vec3(1.,.98,.93),logo),1.);
 }`});
 const sky=new T.Mesh(new T.PlaneGeometry(2,2),mat);sky.frustumCulled=false;sky.renderOrder=-100;scene.add(sky);
 return (p,cam,x,y)=>{
   sky.visible=p<=.45;
   uniforms.clock.value=reduced.matches?0:performance.now()/1000;
   uniforms.burst.value=Math.min(1,Math.max(0,(novaEnd-performance.now())/1200));
   uniforms.zoom.value=1+p*p*11;
   uniforms.ratio.value=cam.aspect;uniforms.small.value=portrait?1:0;
   uniforms.shift.value.set(x*.02,y*.02)
 }
}
