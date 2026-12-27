export const TURN_SECONDS=18
export const WARNING_SECONDS=6

export function turnCue(seconds){
  if(seconds<=0||seconds>WARNING_SECONDS)return null
  return seconds<=3?'urgent':seconds===WARNING_SECONDS?'warning':'tick'
}
