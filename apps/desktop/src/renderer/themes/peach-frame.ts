// Two immutable reveal tracks are built once with the theme. Selecting a row
// only starts a CSS animation on its existing painted border. No DOM handoff.
function perimeterTrack(name:string, aspect:number){
  type Point=[number,number];
  const vertices:Point[]=[[.10,0],[1,0],[1,1],[0,1],[0,0],[.10,0]];
  const arc=[0];let distance=0;
  for(let i=1;i<vertices.length;i++){
    const [x,y]=vertices[i], [beforeX,beforeY]=vertices[i-1];
    distance+=Math.hypot((x-beforeX)*aspect,y-beforeY);arc.push(distance);
  }
  const digits=(v:number)=>Number(v.toFixed(3));
  const pt=(x:number,y:number)=>digits(x*100)+'% '+digits(y*100)+'%';
  // Sample a smooth change of speed around the *whole* outline, not an easing
  // curve per edge that brakes and accelerates again on every corner.
  const stops=new Set([...arc.map(x=>x/distance),...Array.from({length:21},(_,i)=>i/20)]);
  const frames=[...stops].sort((a,b)=>a-b).map(p=>{
    const traveled=p*distance;
    const fan=vertices.map(([x,y],i)=>{
      if(i===0||traveled>=arc[i])return pt(x,y);
      let edge=1;while(edge<arc.length-1&&arc[edge]<traveled)edge++;
      const f=(traveled-arc[edge-1])/(arc[edge]-arc[edge-1]);
      const [a,b]=vertices[edge-1],[c,d]=vertices[edge];return pt(a+(c-a)*f,b+(d-b)*f);
    });
    const time=p+.057*Math.sin(2*Math.PI*p);
    return digits(time*100)+'%{clip-path:polygon(50% 50%,'+fan.join(',')+');}';
  });
  return '@keyframes '+name+'{'+frames.join('')+'}';
}
export const frameTracks=perimeterTrack('peach-draw-frame',4.8)+perimeterTrack('peach-draw-small',1);
