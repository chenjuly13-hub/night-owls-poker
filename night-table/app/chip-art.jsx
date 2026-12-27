import {memo} from 'react'

// The inlaid face, colored edge and thin bevel remain aligned as the stack grows.
// Keep one copy of each cut edge and chip cap per page. SVG use inherits
// the denomination colours, including when a stack moves into the pot.
export const ChipSymbols=memo(function ChipSymbols(){
  const id='owl-chip'
  return <svg width="0" height="0" aria-hidden="true" style={{position:'absolute',pointerEvents:'none'}}>
      <defs>
        <linearGradient id={id+'-edge'}>
          <stop stopColor="#060e1b" stopOpacity=".65"/>
          <stop offset=".2" stopColor="#070d18" stopOpacity=".05"/>
          <stop offset=".36" stopColor="#fff3d5" stopOpacity=".15"/>
          <stop offset=".65" stopColor="#170f19" stopOpacity=".12"/>
          <stop offset="1" stopColor="#0f0c20" stopOpacity=".67"/>
        </linearGradient>
        <linearGradient id={id+'-glaze'} x2="35%" y2="100%">
          <stop stopColor="white" stopOpacity=".54"/>
          <stop offset=".56" stopColor="#fff8d6" stopOpacity="0"/>
          <stop offset="1" stopColor="#291516" stopOpacity=".17"/>
        </linearGradient>
      {[0,1].map(i=>
        <g key={i} id={id+'-'+i}>
          <path d="M-49 -1V8.5a49 23.5 0 0 0 98 0V-1Z" fill="var(--tone)"/>
          <path d={i===0
            ?'M-49 0v8.5l1 4V4ZM-40 13.5v8.5q5 3.5 11 5.5V19q-6-2-11-5.5ZM-8 23v8.5h16V23ZM29 19v8.5q6-2 11-5.5v-8.5Q35 17 29 19ZM48 4v8.5l1-4V0Z'
            :'M-46 8v8.5q3 3 8 6V14q-5-3-8-6ZM-23 20.6v8.5l15 2.4V23ZM14 22.5V31l14-3V19.5ZM42 12.5V21l5-6V6.5Z'}
            fill="#fff7de"/>
          <path d="M-49 -1V8.5a49 23.5 0 0 0 98 0V-1" fill={'url(#'+id+'-edge)'} stroke="var(--rim)" strokeWidth="1.8"/>
        </g>
      )}
      <g id={id+'-cap'} transform="scale(1 .56)">
        <circle r="49" fill="var(--tone)" stroke="var(--rim)" strokeWidth="2"/>
        <circle r="43" fill="none" stroke="#fff8de" strokeWidth="12" strokeDasharray="13.2 20.57" strokeDashoffset="6.6"/>
        <circle r="47.5" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="2.5"/>
        <circle r="34" fill="var(--rim)"/>
        <circle r="31" fill="var(--tone)" stroke="#fff3d3" strokeWidth="2"/>
        <circle r="23" fill="#fff5d6" stroke="var(--rim)" strokeWidth="2"/>
        <path d="M0-18C-3-12-16-6-16 2c0 8 8 11 13 5l-4 8H7L3 7c5 6 13 3 13-5C16-6 3-12 0-18Z" fill="var(--rim)"/>
        <circle r="49" fill={'url(#'+id+'-glaze)'}/>
      </g>
      </defs>
  </svg>
})

export function ChipArt({size,bottom=0}){
  return <>
    <ellipse cy={bottom+13} rx="49" ry="26" fill="#000e16" opacity=".55"/>
    {Array.from({length:size},(_,i)=>
      <use key={i} href={'#owl-chip-'+((size-1-i)%2)} y={bottom-i*8.5}/>
    )}
    <use href="#owl-chip-cap" y={bottom-(size-1)*8.5}/>
  </>
}
