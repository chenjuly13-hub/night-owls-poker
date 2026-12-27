// Net chips, after every side pot and uncalled-chip refund has settled.
// Use the big blind as the unit so a small game gets the same presentation.
export function victoryTier(net,bb){
  if(!Number.isFinite(net)||net<=0)return 0
  const blinds=net/(Number.isFinite(bb)&&bb>0?bb:20)
  return blinds>=60?4:blinds>=20?3:blinds>=5?2:1
}
