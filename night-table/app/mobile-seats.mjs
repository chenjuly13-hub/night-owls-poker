// Percentages of the oval, from the viewer clockwise. Anchor the wager
// separately so a chip flight never ends behind a hand or a nameplate.
const bottom = [50, 95, 50, 69]
const top = [50, 8, 50, 21]
const side = [11.7, 50, 14, 60.5]
const lower = [22, 77.5, 22, 65.7]
const upper = [22, 19.5, 13, 36]
const left = {
  3: [[23, 21, 26, 33]],
  4: [side],
  5: [[13, 64, 23, 76], [26, 16, 31, 29]],
  6: [[14, 68, 23, 80], [14, 32, 29, 21]],
  7: [lower, [12, 43, 14, 60.5], [29, 13, 32, 26]],
  8: [lower, side, upper]
}

export function mobileSeat(count, index, agentView=false) {
  const mirror = index > count / 2
  const slot = mirror ? count - index : index
  const anchor = !slot ? bottom : slot === count / 2 ? top : left[count][slot-1]
  const [x,y,betX,betY] = anchor
  const horizontal = value => (mirror ? 100-value : value)+'%'
  const wager = {'--bet-x':horizontal(betX), '--bet-y':betY+'%'}
  // Use the space freed by the spectator's absent hand for the lower wagers.
  if (agentView && anchor===lower) {
    wager['--bet-x']=horizontal(39.5)
    wager['--bet-y']='68%'
  }
  if (agentView && count===6 && slot===2) wager['--bet-x']=horizontal(31.5)
  if (agentView && (anchor===side || (count===7 && slot===2))) wager['--wide-bet-y']='59%'
  // Keep both upper bets outside the pot even when all eight players call.
  if (anchor === upper) {
    wager['--short-bet-x'] = horizontal(8)
    wager['--wide-bet-x'] = horizontal(20)
    wager['--wide-bet-y'] = '34%'
  }
  // On short landscape screens the space above these seats is used by hole cards.
  if (anchor === lower) {
    wager['--wide-bet-x'] = horizontal(26)
    wager['--wide-bet-y'] = '89%'
  }
  return {
    seat: {'--seat-x':horizontal(x), '--seat-y':y+'%'},
    wager
  }
}
