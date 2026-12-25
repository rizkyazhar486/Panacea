// Strict directed text contrast: unresolved backgrounds are not scored.
export const ratio=async locator=>locator.evaluate(e=>{
  const c=document.createElement('canvas');c.width=c.height=1;const cx=c.getContext('2d',{willReadFrequently:true})
  const rgba=v=>{cx.clearRect(0,0,1,1);cx.fillStyle=v;cx.fillRect(0,0,1,1);return [...cx.getImageData(0,0,1,1).data]}
  const over=(f,b)=>f.slice(0,3).map((v,i)=>v*f[3]/255+b[i]*(1-f[3]/255)).concat(255)
  // An opaque child can still be altered by an outer compositor. The only
  // supported filter is an explicit pointwise brightness/saturate chain on
  // the target itself, and only over its own opaque solid background.
  const ef=getComputedStyle(e).filter
  const pointwise=/^(?:(?:brightness|saturate)\(\d+(?:\.\d+)?\)(?: |$))+$/
  for(let n=e;n;n=n.parentElement){const s=getComputedStyle(n);if(Number(s.opacity)!==1||s.mixBlendMode!=='normal'||(n!==e&&s.filter!=='none'))return null}
  if(ef!=='none'&&(!pointwise.test(ef)||rgba(getComputedStyle(e).backgroundColor)[3]!==255))return null
  const fg=rgba(getComputedStyle(e).color);const layers=[];let base=null
  for(let n=e;n;n=n.parentElement){const s=getComputedStyle(n);if(s.backgroundImage!=='none'||Number(s.opacity)!==1)return null;const bg=rgba(s.backgroundColor);if(bg[3]===255){base=bg;break}if(bg[3])layers.push(bg)}
  if(!base)return null
  const bg=layers.reverse().reduce((b,f)=>over(f,b),base)
  const lum=v=>v.slice(0,3).map(x=>x/255).map(x=>x<=0.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0)
  const filterColor=v=>{
    if(ef==='none')return v
    // Render the actual browser filter on an opaque sRGB pixel, not an
    // assumed contrast adjustment. Unsupported chains remain unresolved.
    const src=document.createElement('canvas');src.width=src.height=1
    const sc=src.getContext('2d');sc.fillStyle='rgb('+v.slice(0,3).join(',')+')';sc.fillRect(0,0,1,1)
    cx.clearRect(0,0,1,1);cx.filter=ef
    if(cx.filter!==ef)return null
    cx.drawImage(src,0,0);const data=[...cx.getImageData(0,0,1,1).data];cx.filter='none';return data[3]===255?data:null
  }
  const renderedFg=filterColor(over(fg,bg)),renderedBg=filterColor(bg)
  if(!renderedFg||!renderedBg)return null
  const a=lum(renderedFg),b=lum(renderedBg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)
 })
