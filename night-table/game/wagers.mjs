const chips = new Intl.NumberFormat('en-US')
export const money = n => chips.format(n)
const sizes = [['半池', 1 / 2], ['2/3 池', 2 / 3], ['满池', 1]]

// All amounts are raise-to totals for this street, not incremental chip costs.
export function wagerOptions(s) {
  const g = s?.game
  const a = s?.legal
  if (!g || !a?.canRaise || g.street === 'done') return []
  const {min, max, call} = a
  if (min > max || max <= g.price) return []

  const afterCall = g.pot + call
  // Keep each slot at its true size. Only the explicit all-in can commit max.
  const options = sizes.map(([label, factor]) => {
    const amount = g.price + Math.round(afterCall * factor)
    if (amount < min) return {label, amount, reason:'低于下限'}
    if (amount === max) return {label, amount, reason:'等同全下'}
    if (amount > max) return {label, amount, reason:'筹码不足'}
    return {label, amount}
  })
  options.push({label:'全下', amount:max})
  return options
}
