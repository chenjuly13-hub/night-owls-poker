function aggregate(hands,counts){
  const bySeat=new Map()
  for(const hand of hands)for(const {id,name,avatar,net} of hand.players){
    let row=bySeat.get(id)
    if(!row){
      row={id,name:name||'玩家',avatar:avatar??0,net:0}
      if(counts)Object.assign(row,{played:0,wins:0})
      bySeat.set(id,row)
    }
    row.net+=net
    if(counts){
      row.played++
      if(net>0)row.wins++
    }
  }
  return [...bySeat.values()]
}

export function standings(hands){
  return aggregate(hands,false)
}

// The journal may contain a newly settled hand before the public reveal
// finishes, or only the most recent page while older results are loading.
export function tableScores(hands,lastHand,count){
  const byHand=new Map()
  for(const h of hands){
    if(h.hand>lastHand-count&&h.hand<=lastHand)byHand.set(h.hand,h)
  }
  if(byHand.size<count)return {loaded:byHand.size,rows:[]}
  const rows=aggregate(byHand.values(),true).sort((a,b)=>b.net-a.net)
  for(const [index,row] of rows.entries()){
    const prev=rows[index-1]
    row.rank=prev?.net===row.net?prev.rank:index+1
  }
  return {loaded:byHand.size,rows}
}
