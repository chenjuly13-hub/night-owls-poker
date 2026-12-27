import { mobileSeat } from './mobile-seats.mjs'

// Coordinates are fractions of the rail. Each anchor is independent so that
// deals, bets and reactions all point to the correct object at any table size.
const hero = [50,99,50,85,37,77,0]
const lower = [13,85,21,74,28,68,30]
const side = [1.3,50,10.8,50,17.7,50,90]
const upper = [12,14.6,20.4,26.3,27.4,29.5,-30]
const cornerHigh = [15,13,23,25,29,29,-30]
const cornerLow = [15,86,23,74,29,68,30]
const inner = [23,7.4,27,23,34.4,26,-17]
// The top player's cards and bet flank the pot. Keep all seats mirrored.
const middle = [50,-1,62.6,17.6,37.4,18,12]
const plans = {
  1:[hero], 2:[hero,middle], 3:[hero,upper],
  4:[hero,side,middle], 5:[hero,lower,inner],
  6:[hero,lower,upper,middle], 7:[hero,cornerLow,side,cornerHigh],
  8:[hero,cornerLow,side,cornerHigh,middle]
}
export function places(count,index,watch){
  const {seat,wager}=mobileSeat(count,index,watch)
  const mirror=index>count/2
  const [x,y,h,k,b,t,angle]=plans[count][mirror?count-index:index]
  const at=n=>(mirror?100-n:n)+'%'
  return {
    edge:!index?'hero':index===count/2?'top':mirror?'right':'left',
    seat:{...seat,'--sx':at(x),'--sy':y+'%','--hx':at(h),'--hy':k+'%','--yaw':(mirror?-angle:angle)+'deg'},
    wager:{...wager,'--bx':at(watch&&index>0&&index!==count/2?b+3:b),'--by':t+'%'}
  }
}
