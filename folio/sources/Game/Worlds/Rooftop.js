import { World } from './World.js'
export default class Rooftop extends World { constructor(w,i){ super(w,i,[0,0,1400],{spawn:[-20,0,0],fog:{a:'#000',b:'#000',near:20,far:60}}) } async build(){ this.addGround(50,50) } }
