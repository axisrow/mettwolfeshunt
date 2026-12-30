import {smooth} from './math.ts'

// Coordinates in units of stick travel. The positive y axis points down.
// Pulling straight back from rest turns the wolf around, just like ↓.
export function stickInput(x:number,y:number,easy:boolean){
  const travel=Math.max(1,Math.hypot(x,y))
  x/=travel
  y/=travel
  const up=y<-.21,down=y>.39
  // A thumb naturally wanders a little when it holds a long straight run.
  // In easy mode the player can still steer deliberately to override pursuit.
  const dead=up&&easy?.39:.18
  const steer=down?0:Math.sign(x)*smooth(dead,.93,Math.abs(x))
  return {x,y,up,down,steer:steer||0}
}
