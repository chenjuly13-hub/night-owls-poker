import test from 'node:test'
import assert from 'node:assert/strict'
import {mobileSeat} from '../app/mobile-seats.mjs'

for (const watching of [false,true]) for (let count=watching?3:2; count<=8; count++) {
  test('Mobile seats and wagers mirror around the '+(watching?'spectator':'player')+' at a '+count+'-seat table',()=>{
    const positions = Array.from({length:count},(_,i)=>mobileSeat(count,i,watching))
    assert.equal(positions[0].seat['--seat-x'],'50%')
    const bottom = parseFloat(positions[0].seat['--seat-y'])
    for (const [field,prefix] of [['seat','--seat'],['wager','--bet'],['wager','--short-bet'],['wager','--wide-bet']]) {
      const points = positions.map(pos=>{
        const props=pos[field]
        const axis=k=>parseFloat(props[prefix+k]??props['--bet'+k])
        return [axis('-x'),axis('-y')]
      })
      assert.equal(new Set(points.map(String)).size,count)
      points.forEach(([x,y],i)=>{
        const [otherX,otherY]=points[(count-i)%count]
        assert.ok(x>0 && x<100 && y>0 && y<100)
        assert.ok(Math.abs(x+otherX-100)<1e-6)
        assert.equal(y,otherY)
        if (field==='seat' && i>0) assert.ok(y<bottom)
      })
    }
  })
}
