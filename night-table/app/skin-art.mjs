// Original vector prints. Each theme has one back shared by every card and deal
// animation. The illustrations are static, with no game state or external URLs.
function image(width,height,art,stretch=false){
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"${stretch?' preserveAspectRatio="none"':''}>${art}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}
const repeat=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('')
const mirrored=art=>art+`<g transform="translate(100) scale(-1 1)">${art}</g>`

// Marks share a 100-unit square, so the felt, the deck and the selector match.
const owl=`
  <path d="M50 2 58 16 50 24 42 16Z M50 61 58 52 50 73 42 52Z"/>
  ${mirrored(`<path fill-rule="evenodd" d="M50 36Q32 22 5 16L15 37Q8 72 44 83L50 97V79Q29 73 23 56Q35 64 48 50L50 47ZM43 45Q34 31 21 32Q26 55 43 45Z"/>
  <circle cx="33" cy="41" r="4.4"/>`)}`
const leaf=`
  <path d="M50 1Q24 25 50 55Q76 25 50 1M42 82H58L50 98ZM24 75Q50 66 76 75Q50 79 24 75"/>
  ${mirrored(`<path d="M3 21Q37 24 46 62Q31 34 14 31Q33 44 38 57Q6 57 3 21ZM3 53Q18 53 41 65Q16 73 3 53Z"/>`)}`
const moon=`
  <path d="M60 3A34 34 0 1 0 82 58A36 36 0 0 1 60 3M74 12L78 24 90 28 78 32 74 45 70 32 57 28 70 24Z"/>
  <path fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" d="M6 75C26 62 32 89 51 76S78 85 94 72M24 88Q35 96 48 89T76 88"/>`
const jewel=`
  <path d="M2 39 21 18H34L24 39ZM29 39 41 18H59L71 39ZM76 39 66 18H79L98 39ZM3 44H24L44 88ZM30 44H70L50 94ZM76 44H97L56 88Z"/>
  <path d="M47 11 50 0 53 11ZM25 13 17 3 31 13ZM75 13 83 3 69 13Z"/>`

function seal(mark,foil){
  return image(208,100,`
    <g color="${foil}" fill="currentColor">
      <g transform="translate(54)">
        <g fill="none" stroke="currentColor">
          <circle cx="50" cy="50" r="44" stroke-width="1.7"/>
          <circle cx="50" cy="50" r="49" stroke-width="2.4" stroke-dasharray="1 5.4"/>
        </g>
        <g transform="translate(15 15) scale(.7)">${mark}</g>
      </g>
      <path d="M0 50 32 48 39 50 32 52ZM37 50 44 46 51 50 44 54ZM208 50 176 48 169 50 176 52ZM171 50 164 46 157 50 164 54Z"/>
    </g>`)
}

function back(mark,light,dark,foil){
  return image(100,140,`
    <defs>
      <radialGradient id="ink" r=".72"><stop stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></radialGradient>
      <pattern id="print" width="16" height="16" patternUnits="userSpaceOnUse" x="2" y="6">
        <path d="M0 8 8 0 16 8 8 16Z" stroke="${foil}" stroke-width="1.4" fill="none"/>
        <path d="M8 5 10 8 8 11 6 8Z" fill="${foil}"/>
      </pattern>
      <g id="end" fill="${foil}">
        ${mirrored(`<path d="M11 43V11H36L25 15H15V30ZM16 17H27L17 27Z M18 44Q20 26 39 22L35 27Q24 30 18 44"/>`)}
        <path d="M35 17 50 10 65 17 50 23Z M47 19H53L50 29Z"/>
        <path d="M10 70 15 61 19 70 15 79Z"/>
      </g>
    </defs>
    <rect width="100" height="140" fill="#fff9ec"/>
    <rect x="4" y="4" width="92" height="132" rx="6" fill="url(#ink)"/>
    <rect x="9" y="9" width="82" height="122" rx="3" fill="url(#print)" fill-opacity=".36" stroke="${foil}" stroke-width="1.8"/>
    <use href="#end"/><use href="#end" transform="rotate(180 50 70)"/>
    <path d="M50 29 86 70 50 111 14 70Z" fill="${dark}" stroke="${foil}" stroke-width="2.3"/>
    <circle cx="50" cy="70" r="29" fill="${light}" stroke="${foil}" stroke-width="1.6"/>
    <g color="#fff3cf" fill="currentColor" transform="translate(25 45) scale(.5)">${mark}</g>`)
}

const peacock=image(64,48,`
  <g fill="none" stroke="#62ddbd" stroke-opacity=".09">
    ${repeat(3,i=>`<g transform="translate(${i===0?32:i===1?0:64} ${i?48:24})">
      <path d="M-32 0Q-29-16 0-24Q29-16 32 0 M-26-4Q-23-12 0-20Q23-12 26-4 M-16-8 0 0 16-8 M0 0V-20 M-8-16 0 0 8-16"/>
      <path d="M0-5 4 0 0 5-4 0Z" fill="#6dd6ba" fill-opacity=".09"/>
    </g>`)}
  </g>`)
const wood=image(184,340,`
  <path d="M1 0V340M93 0V340" stroke="#080404" stroke-opacity=".6" stroke-width="2"/>
  <path d="M3 0V340M95 0V340" stroke="#ffca84" stroke-opacity=".11"/>
  ${repeat(2,i=>`<g transform="translate(${i*92} ${i?340:0}) scale(1 ${i?-1:1})" fill="none">
    ${repeat(21,n=>{
      const x=6+n*4, d=(n<10?-1:1)*(4+12*Math.sin(n/20*Math.PI))
      return `<path stroke="${n%3?'#f6bd77':'#150804'}" stroke-opacity="${n%4?'.056':'.12'}" d="M${x} 0c0 60 ${d} 72 ${d} 146s${-d} 80 ${-d} 194"/>`
    })}
    ${repeat(5,n=>`<ellipse cx="44" cy="148" rx="${3+n*3}" ry="${16+n*16}" stroke="#fbbb73" stroke-opacity=".07"/>`)}
  </g>`)}`)
const lattice=image(64,96,`
  <path d="M0 0 64 96M64 0 0 96M0 4 61.3 96M64 4 2.7 96" fill="none" stroke="#e7b777" stroke-opacity=".105"/>
  <path d="M32 38 39 48 32 58 25 48Z" fill="#19191c" stroke="#b08a56" stroke-opacity=".25"/>
  <path d="M32 43 35 48 32 53 29 48Z" fill="#e6ba7f" fill-opacity=".31"/>`)

// Stretch the mountains and the reflections separately. The crescent keeps
// its aspect ratio and can move clear of the clock or a top seat.
const crescent=image(140,140,`
  <defs><radialGradient id="halo"><stop stop-color="#ffdfac" stop-opacity=".53"/><stop offset="1" stop-color="#ffbb9e" stop-opacity="0"/></radialGradient></defs>
  <circle fill="url(#halo)" cx="70" cy="70" r="70"/>
  <path d="M73 37A35 35 0 1 0 102 88A36 36 0 0 1 73 37" fill="#ffe9c1"/>`)
const stars=image(1200,210,`
  <defs><linearGradient id="dusk" x2="0" y2="1"><stop stop-color="#081b38"/><stop offset=".7" stop-color="#294877"/><stop offset="1" stop-color="#5c6e92"/></linearGradient></defs>
  <rect width="1200" height="210" fill="url(#dusk)"/>
  <path stroke="#d4ecff" stroke-linecap="round" opacity=".54" d="${repeat(138,i=>`M${i*137%1199} ${(i*81+i*i)%173}h.4`)}"/>
  <path fill="#1b3558" d="M0 138 42 147 65 145 116 162 167 167 210 186H940L1144 141 1200 148V210H0Z"/>
  <path fill="#0a2039" d="M0 163 22 160 74 183 92 181 134 194 174 195 272 208H945L1094 175 1115 177 1170 155 1200 162V210H0Z"/>
  <path d="M0 198H1200" stroke="#0b1e35" stroke-width="18" stroke-dasharray="7 1 4 8 5 3 12 2 9 1 3 15 8 6"/>
  <path d="M0 205H1200" stroke="#091a2f" stroke-width="12"/>`,true)
const water=image(768,310,`
  <defs><linearGradient id="sea" x2="0" y2="1"><stop stop-color="#091a2f"/><stop offset=".05" stop-color="#1b3e61"/><stop offset="1" stop-color="#0d233c" stop-opacity="0"/></linearGradient></defs>
  <rect width="768" height="310" fill="url(#sea)"/>
  ${repeat(3,k=>`<path stroke="#8dccfd" opacity=".12" stroke-width="${k*.36+.45}" d="${repeat(76,i=>{
    const n=i+76*k
    return `M${(n*53+n*n)%781-12} ${(n*117+n*n*17)%271+11}h${3+n%23}`
  })}"/>`)}
  ${repeat(28,i=>{
    const x=(2+i*221+i*i*17)%768
    return `<path transform="translate(${x} 0) scale(1 ${.5+(i%4)*.2})" stroke="${i%3?'#ffe3a5':'#b7e6ff'}" stroke-linecap="round" d="M0 4h1" stroke-width="2" opacity=".9"/>
    <path d="M${x} 10h2m-4 4h3m-3 5h4m-6 6h7m-6 7h4" stroke="#ffda95" opacity="${i%4?'.21':'.48'}" stroke-width=".9"/>`
  })}`,true)

const brass=image(80,28,`
  <defs><linearGradient id="brass" x2="0" y2="1"><stop stop-color="#fff2bc"/><stop offset=".52" stop-color="#c58a43"/><stop offset="1" stop-color="#694021"/></linearGradient></defs>
  <g fill="url(#brass)" stroke="#331e10" stroke-width="2">
    <circle cx="40" cy="14" r="11"/><circle cx="15" cy="14" r="4"/><circle cx="65" cy="14" r="4"/>
  </g><circle cx="38" cy="11" r="3" fill="#fff3bc"/>`)
const star=image(80,28,`
  <path fill="#badcf6" d="M0 14 24 12 30 14 24 16ZM80 14 56 12 50 14 56 16ZM40 0 44 10 54 14 44 18 40 28 36 18 26 14 36 10Z"/>
  <path fill="#3577a1" d="M40 8 44 14 40 20 36 14Z"/>`)
const facet=image(80,28,`
  <path d="M0 14 26 12 40 2 54 12 80 14 54 16 40 26 26 16Z" fill="#ffce71"/>
  <path d="M23 14 40 5 57 14 40 23Z" fill="#805019"/>
  <path d="M29 14 40 7 51 14 40 20Z" fill="#ffeabe"/><path d="M29 14H51L40 20Z" fill="#d9953d"/>`)

function tablePrint(mark,metal,light,dark,foil){
  return {'--fitting':metal,'--night-back':back(mark,light,dark,foil),'--seal':seal(mark,foil)}
}
export const previewArt={
  club:tablePrint(owl,'none','#137c70','#002f35','#ffe3a1'),
  walnut:tablePrint(leaf,brass,'#973c29','#3d1015','#ffdb91'),
  harbour:tablePrint(moon,star,'#295caa','#081c53','#cdeeff'),
  vip:tablePrint(jewel,facet,'#29262b','#06080d','#ffc662')
}
export const skinArt={
  club:{...previewArt.club,'--wall':peacock},
  walnut:{...previewArt.walnut,'--wall':wood},
  harbour:{...previewArt.harbour,'--wall':water,'--night-sky':stars,'--crescent':crescent},
  vip:{...previewArt.vip,'--wall':lattice}
}
