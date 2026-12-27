import {memo,useMemo,useRef,useState,useLayoutEffect} from 'react'
import {ChipArt} from './chip-art'
import {playTableSound} from './table-audio.mjs'
import {soundDelay} from '../game/motion.mjs'
import {money} from '../game/wagers.mjs'

export const ChipStack=memo(function ChipStack({n}){
  const size=n>=1000?5:n>=300?4:n>=80?3:n>=20?2:1
  const face=n>=1000?'amber':n>=300?'violet':n>=80?'cherry':n>=20?'blue':'green'
  return <span className={'stack '+face} aria-hidden="true">
    <svg viewBox="-50 0 100 82" focusable="false">
      <ChipArt size={size} bottom={37+(size-1)*4}/>
    </svg>
  </span>
})

const denominations=['cherry','blue','amber','violet','black']
const heights=[7,15,9,13,6]
export const ChipBank=memo(function ChipBank({amount,compact=false}){
  const count=compact?3:5
  const scale=compact?1:Math.min(1.16,.42+Math.log10(1+amount)*.16)
  return <span className={'chipBank'+(compact?' compact':'')} aria-hidden="true">
    {denominations.slice(0,count).map((tone,j)=>{
      const size=Math.max(1,Math.round(heights[j]*scale))
      return <span key={tone} className={'stack '+tone}>
        <svg viewBox="-50 0 100 200" focusable="false"><ChipArt size={size} bottom={159}/></svg>
      </span>
    })}
  </span>
})

export function Wager({amount,id,i,style}){
  return <div className={'pad place'+i} style={style} data-point={'w'+id}>
    {amount>0&&<span className="pile" key={amount} aria-label={'本轮已下 '+amount}><ChipStack n={amount}/>{money(amount)}</span>}
  </div>
}

export function useMotion({plan,sound}){
  const [step,set]=useState(null)
  // Paint the initial positions before the flight layer measures its anchors.
  const frames=useMemo(()=>plan&&!plan.settle&&typeof document!=='undefined'&&
    !document.hidden&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches?plan.frames:null,[plan])
  const enabled=useRef(sound)
  useLayoutEffect(()=>{enabled.current=sound},[sound])
  useLayoutEffect(()=>{
    if(!plan || document.hidden)return
    const timers=[]
    if(frames)for(const [i,frame] of frames.entries()){
      // A collect and the previous bet can end on the same tick. Paint once.
      if(frame.time>0&&frame.time!==frames[i+1]?.time)timers.push(setTimeout(()=>set({frames,frame}),frame.time))
    }
    for(const cue of plan.cues){
      const delay=soundDelay(cue,plan)
      if(delay===null)continue
      const play=()=>{if(enabled.current)playTableSound(cue.kind,cue.amount,plan.bb,cue.word,cue.id,cue.avatar)}
      if(delay<=0)play()
      else timers.push(setTimeout(play,delay))
    }
    if(frames)timers.push(setTimeout(()=>set({frames,frame:null}),plan.duration))
    return ()=>timers.forEach(clearTimeout)
  },[plan,frames])
  if(!frames)return null
  return step?.frames===frames?step.frame:frames.findLast(frame=>frame.time===0)
}

export const Flights=memo(function Flights({plan}){
  const layer=useRef(null)
  const [finished,finish]=useState(null)
  useLayoutEffect(()=>{
    if(!plan?.flights.length||!layer.current||document.hidden||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const overlay=layer.current, base=overlay.getBoundingClientRect()
    const needed=new Set()
    for(const {src,dst,kind} of plan.flights){
      needed.add(src);needed.add(dst)
      if(kind==='deal')needed.add('h'+dst.slice(1))
      if(kind==='fold')needed.add('h'+src.slice(1))
    }
    const pos={}
    for(const el of overlay.parentElement.querySelectorAll('[data-point]')){
      if(!needed.has(el.dataset.point))continue
      const b=el.getBoundingClientRect()
      pos[el.dataset.point]={x:b.x+b.width/2-base.x,y:b.y+b.height/2-base.y}
    }
    const animations=[]
    const {scale,elapsed}=plan
    for(const [index,el] of Array.from(overlay.children).entries()){
      const {src,dst,kind,time,duration}=plan.flights[index]
      const anchor=key=>(kind==='deal'||kind==='fold')&&key.startsWith('s')?pos['h'+key.slice(1)]||pos[key]:pos[key]
      const a=anchor(src),b=anchor(dst)
      if(!a||!b||!el.animate)continue
      const card=kind==='deal'||kind==='fold',pop=kind==='award'
      const arc=card?12:Math.min(29,Math.hypot(a.x-b.x,a.y-b.y)*.12)
      const move=(f,lift,spin,k)=>'translate('+(a.x+(b.x-a.x)*f)+'px,'+(a.y+(b.y-a.y)*f-lift)+'px) rotate('+spin+'deg) scale('+k+')'
      animations.push(el.animate([
        {transform:move(0,0,card?-20:0,.74),opacity:0},
        {offset:.11,transform:move(.1,arc*.36,0,1),opacity:1},
        {offset:.55,transform:move(.64,arc,card?12:-4,pop?1.4:1.14),opacity:1},
        {offset:.9,transform:move(.99,2,card?24:0,1),opacity:1},
        {transform:move(1,0,card?35:0,.82),opacity:0}
      ],{duration:duration*scale,delay:time*scale-elapsed,easing:'ease-in-out'}))
    }
    // Release the animation layers, especially when waiting on a long turn.
    let cancelled=false
    Promise.allSettled(animations.map(a=>a.finished)).then(()=>{if(!cancelled)finish(plan)})
    return ()=>{cancelled=true;animations.forEach(a=>a.cancel())}
  },[plan])
  if(!plan?.flights.length||finished===plan)return null
  return <div className="flights" ref={layer} aria-hidden="true">{plan?.flights.map((f,i)=>
    <div key={i} className={'flying '+f.kind}>
      {f.amount?<span className="flightPile"><ChipStack n={f.amount}/>
        {f.kind!=='collect'&&<b>{f.kind==='refund'?'退回 ':f.kind==='award'?'+':''}{money(f.amount)}</b>}
      </span>:<span className="movingCards"/>}
    </div>)}</div>
})
