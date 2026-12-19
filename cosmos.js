// One analytic eclipse, rendered at display resolution. Only the noise field is sampled.
function makeEclipse(T,scene,load){
 const field=load('assets/turbulence.webp');field.colorSpace=T.NoColorSpace;field.wrapS=field.wrapT=T.RepeatWrapping;
 const uniforms={clock:{value:0},burst:{value:0},zoom:{value:1},tex:{value:field},ratio:{value:1},small:{value:0},shift:{value:new T.Vector2()}};
 const material=new T.ShaderMaterial({uniforms,depthWrite:false,depthTest:false,
 vertexShader:'varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,1.,1.);}',
 fragmentShader:`
 varying vec2 uv0;uniform sampler2D tex;uniform float ratio,small,clock,burst,zoom;uniform vec2 shift;
 void main(){
 vec2 center=mix(vec2(.696,.53),vec2(.5,.717),small);
 vec2 p=(uv0-center)*vec2(ratio,1.)-shift;
 float radius=mix(min(.17,ratio*.145),min(.149,ratio*.213),small);
 vec2 h=p/(radius*zoom);
 float d=length(h);
 vec2 q=mat2(.94,-.34,.34,.94)*h;
 vec2 uv=.12*q*(1.-.74/max(d*d,.7))+vec2(.46,.61);
 vec3 a=texture2D(tex,uv).rgb;
 vec3 b=texture2D(tex,uv*1.67+.1*a.xy).rgb;
 float gas=.52*a.r+.26*b.g+.22*a.b;
 float cloud=pow(gas,2.)+.18;
 float band=exp(-.61*abs(q.y+.35*(gas-.45)));
 float disc=length(q*vec2(1.,5.4));
 float ring=abs(d-1.);
 vec3 col=vec3(.038,.021,.078);
 col+=vec3(.94,.012,.044)*band*cloud*1.85;
 col+=vec3(.94,.02,.055)*exp(-abs(q.y)*.83-abs(q.x)*.1)*.65;
 col+=vec3(.79,.12,.02)*exp(-.86*d);
 col+=vec3(.52,.12,.015)*exp(-abs(disc-1.57)*3.)*(.25+gas);
 col=mix(vec3(.047,.001,.006),col,smoothstep(.82,1.02,d));
 col+=vec3(1.,.17,.04)*(.62*exp(-ring*8.)+.5*exp(-ring*3.2));
 col+=vec3(1.,.87,.36)*exp(-ring*28.)+vec3(.98,.97,.79)*exp(-ring*79.);
 // Project a rotating, differentially sheared disk through a radial lens.
 float bend=1.-.92/max(d*d,.95);
 vec2 plane=vec2(q.x,q.y*5.6)*bend;
 float r=length(plane);
 float phase=clock*.76/(.45+r)+r*.8;
 vec2 flow=mat2(cos(phase),sin(phase),-sin(phase),cos(phase))*plane;
 float plasma=texture2D(tex,.19*flow+.5).r;
 float filaments=.55+.32*sin(35.*r+plasma*12.)+.13*sin(79.*r+plasma*21.);
 float energy=exp(-abs(r-1.7)*1.14)*smoothstep(.99,1.15,d);
 col+=vec3(1.,.54,.19)*energy*(.22+filaments*plasma*2.4)*clamp(1.+q.x*.23,.35,1.7);
 col+=vec3(1.,.37,.15)*exp(-abs(d-1.1)*24.)*plasma;
 col=mix(col,col.bgr,burst);
 col*=1.-.23*smoothstep(2.7,5.,d);
 gl_FragColor=vec4(col,1.);
 }`});
 const sky=new T.Mesh(new T.PlaneGeometry(2,2),material);sky.frustumCulled=false;sky.renderOrder=-100;scene.add(sky);
 return function(p,cam,x,y){
 uniforms.clock.value=reduced.matches?0:performance.now()/1000;
 uniforms.burst.value=Math.min(1,Math.max(0,(novaEnd-performance.now())/1200));
 uniforms.zoom.value=1.+p*p*12.;
 sky.visible=p<=.45;uniforms.ratio.value=cam.aspect;
 uniforms.small.value=portrait?1:0;
 uniforms.shift.value.set(x*.014,y*.014);
 }
}
