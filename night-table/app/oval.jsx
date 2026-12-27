import {memo} from 'react'

// Horizontal (1200x560) and native portrait (680x980) stadium curves matching
// the other table skins without transforming horizontal strokes via CSS.
const arcWide='M300 23H900A277 257 0 0 1 900 537H300A277 257 0 0 1 300 23Z'
const markWide='M300 68H900A232 212 0 0 1 900 492H300A232 212 0 0 1 300 68Z'
const arcTall='M24 290A316 266 0 0 1 656 290V690A316 266 0 0 1 24 690Z'
const markTall='M72 290A268 218 0 0 1 608 290V690A268 218 0 0 1 72 690Z'

function RailDefs({p,arc,facetId}){
  return <defs>
    <linearGradient id={'b'+p}>
      {['#ae7543','#ffe2a1','#ac7335','#f2ca7d','#ffecb8','#b47d41','#ffe2a0','#9c632d','#edbe6d'].map((c,i)=>
        <stop key={i} offset={i/8} stopColor={c}/>)}
    </linearGradient>
    <linearGradient id={'l'+p} x2="0" y2="1">
      <stop stopColor="#49736b"/><stop offset=".08" stopColor="#1e4647"/>
      <stop offset=".45" stopColor="#12353c"/><stop offset=".9" stopColor="#0e262e"/>
      <stop offset="1" stopColor="#224044"/>
    </linearGradient>
    <radialGradient id={'z'+p} cx=".5" cy=".47" r=".55">
      <stop stopColor="#19957a"/>
      <stop offset=".46" stopColor="#0b7059"/>
      <stop offset=".85" stopColor="#025040"/>
      <stop offset="1" stopColor="#00322f"/>
    </radialGradient>
    <pattern id={'t'+p} patternUnits="userSpaceOnUse" width="6" height="6">
      <path d="M-1 2L2-1M-1 5L5-1M0 7L7 0M3 7L7 3" stroke="#ceffe3" strokeWidth=".8" opacity=".18"/>
      <path d="M-1 1L5 7M1-1L7 5" stroke="#021710" strokeWidth=".8" opacity=".24"/>
    </pattern>
    <path id={'r'+p} d={arc}/>
    <g id={facetId} fill={`url(#b${p})`}>
      <path d="M-18 0L0-7 18 0 0 7ZM-35 0L-26-2-21 0-26 2ZM35 0L26-2 21 0 26 2Z"/>
      <path fill="#26384b" d="M-11 0L0-4 11 0 0 4Z"/>
      <path d="M-6 0L0-2 6 0 0 2Z"/>
    </g>
    {p!=='T'&&<g id={'h'+p}>
      <use href={`#${facetId}`} transform="translate(365 23)"/>
      <use href={`#${facetId}`} transform="translate(835 23)"/>
      <use href={`#${facetId}`} transform="translate(600 23)"/>
    </g>}
  </defs>
}

function RailStrokes({p,marks}){
  const r=`#r${p}`
  return <>
    <use href={r} transform="translate(0 7)" fill="#061223" stroke="#061223" strokeWidth="38"/>
    <use href={r} transform="translate(0 3)" fill={`url(#z${p})`} stroke="#081824" strokeWidth="42"/>
    <use href={r} fill={`url(#t${p})`} opacity=".34"/>
    <g fill="none">
      <use href={r} stroke="#011c1e" strokeOpacity=".27" strokeWidth="60"/>
      <use href={r} stroke="#00111e" strokeOpacity=".45" strokeWidth="53"/>
      <use href={r} stroke="#6a421e" strokeWidth="47"/>
      <use href={r} stroke={`url(#b${p})`} strokeWidth="44"/>
      <use href={r} stroke="#ffe3a2" strokeWidth="41"/>
      <use href={r} stroke="#081521" strokeWidth="38"/>
      <use href={r} stroke="#65737a" strokeWidth="34"/>
      <use href={r} stroke={`url(#l${p})`} strokeWidth="32"/>
      <use href={r} stroke="#000e1d" strokeOpacity=".45" strokeWidth="19"/>
      <use href={r} stroke={`url(#l${p})`} strokeWidth="17"/>
      <use href={r} stroke={`url(#t${p})`} strokeOpacity=".42" strokeWidth="29"/>
      <use href={r} stroke="#dfbd82" strokeOpacity=".69" strokeWidth="1.2" strokeDasharray="4 4"/>
    </g>
    <g fill="none" stroke="#f0d095">
      <path d={marks} opacity=".44" strokeWidth="1.8"/>
      <path d={marks} opacity=".32" transform={p==='T'?'translate(6.8 6.86) scale(.98 .986)':'translate(7.2 6.72) scale(.988 .976)'} strokeWidth="1"/>
    </g>
  </>
}

export const Felt=memo(function Felt({lobby=false,skin='club',preview=false}){
  const vector=skin==='club'
  // The settings miniature can be mounted above a full-sized club table.
  const p=preview?'P':'W'
  return <span className={'oval'+(lobby?' lobbyOval':'')} data-skin={skin} aria-hidden="true">
    {vector&&<>
      <svg className="feltWide" viewBox="0 0 1200 560" preserveAspectRatio="none">
        <RailDefs p={p} arc={arcWide} facetId={'f'+p}/>
        <g className="rim">
          <RailStrokes p={p} marks={markWide}/>
          <use href={'#h'+p}/>
          <use href={'#h'+p} transform="rotate(180 600 280)"/>
        </g>
      </svg>
      {!preview&&<svg className="feltTall" viewBox="0 0 680 980" preserveAspectRatio="none">
        <RailDefs p="T" arc={arcTall} facetId="fT"/>
        <g className="rim">
          <RailStrokes p="T" marks={markTall}/>
          <use href="#fT" transform="translate(340 24)"/>
          <use href="#fT" transform="translate(340 956) rotate(180)"/>
          <use href="#fT" transform="translate(24 490) rotate(-90)"/>
          <use href="#fT" transform="translate(656 490) rotate(90)"/>
          <use href="#fT" transform="translate(117 102) rotate(-40.1)"/>
          <use href="#fT" transform="translate(563 102) rotate(40.1)"/>
          <use href="#fT" transform="translate(117 878) rotate(-139.9)"/>
          <use href="#fT" transform="translate(563 878) rotate(139.9)"/>
        </g>
      </svg>}
    </>}
    <i className="inlay"/>
  </span>
})
