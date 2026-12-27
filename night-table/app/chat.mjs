// Chat IDs are ordered per room, independent of the hand or action counter.
export function arrivals(messages,me,after){
  let incoming=0,sent=false
  for(const m of messages){
    if(m.id<=after)continue
    if(m.from===me)sent=true
    else incoming++
  }
  return {incoming,sent}
}

export const quickFaces=['😏','😂','👍','🙄','🐔','🤡']
export const faces=[...quickFaces,'😀','👏','😮','🤔','🙈','😭','😅','🤝','😎','🔥',
  '🍀','🌹','🫡','🥳','🤯','🐈','❤️','😈','🤫','🥶','🫣','🦈','🍿','🎣']

export const phrases=[
  '这加注挺有底气，差点就把我唬住了。',
  '偷鸡小点声，隔壁桌都听见鸡叫了。',
  '过牌过得这么乖，网都撒好了吧？',
  '跟得这么紧，我打转向灯你也跟吗？',
  '这点筹码就想看牌？你还挺会砍价。',
  '翻牌前气势挺足，怎么转牌就没电了？',
  '河牌又救你一次，记得给它发锦旗。',
  '你这故事讲了三条街，结尾我得买票看。',
  '你管这叫试探？半副家当都推过来了。',
  '底池还没捂热，你就又来收租了？',
  '你这手慢打，连我都替你着急。',
  '算了，这点学费我交了，老师亮牌吧。',
  '打得漂亮！下回别拿我当教材了。',
  '大家好，先说好，赢了不许装网卡。'
]

export function address(text,name){
  if(!name)return text
  const chars=Array.from(name)
  const short=chars.length>14?chars.slice(0,11).join('')+'…'+chars.slice(-2).join(''):name
  return '@'+short+' '+text
}

// Find space beside the actual seat, including mirrored layouts and spectator mode.
// Score visible cards and controls above incidental overlap with chips or labels.
export function bubbleSlot(anchor,w,h,bounds,obstacles){
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
  const cx=(anchor.left+anchor.right)/2, cy=(anchor.top+anchor.bottom)/2
  const left=anchor.left-w-9,right=anchor.right+9,above=anchor.top-h-9,below=anchor.bottom+9
  const spots=[]
  function add(side,x,y,shift){
    const vertical=side==='above'||side==='below'
    if(vertical)y+=shift
    else x+=shift
    const l=clamp(x,6,bounds.width-w-6),t=clamp(y,6,bounds.height-h-6)
    if(vertical?y!==t:x!==l)return
    let cost=(Math.abs(l-x)+Math.abs(t-y)+Math.abs(shift))*.4
    for(const r of obstacles){
      const dx=Math.min(l+w+3,r.right)-Math.max(l-3,r.left)
      const dy=Math.min(t+h+3,r.bottom)-Math.max(t-3,r.top)
      if(dx>0&&dy>0)cost+=dx*dy*r.weight
    }
    spots.push({left:l,top:t,side,cost,tail:vertical?clamp(cx-l,12,w-12):clamp(cy-t,12,h-12)})
  }
  for(const distance of [9,28]){
    for(const offset of [0,.34,-.34]){
      add('right',right,cy-h/2+offset*h,distance-9)
      add('left',left,cy-h/2+offset*h,9-distance)
      add('below',cx-w/2+offset*w,below,distance-9)
      add('above',cx-w/2+offset*w,above,9-distance)
    }
  }
  return spots.sort((a,b)=>a.cost-b.cost)[0]
}
