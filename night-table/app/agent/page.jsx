import App from '../page'
import {BrokenAgentInvite} from '../broken-invite'

export const dynamic='force-dynamic'
export const metadata={title:'夜猫德州 · Agent 邀请',robots:{index:false,follow:false},referrer:'no-referrer'}

export default async function AgentInvite({searchParams}){
  const {room}=await searchParams
  if(typeof room!=='string'||!/^[A-Z2-9]{16}$/.test(room)){
    return <BrokenAgentInvite/>
  }
  return <App agentRoom={room}/>
}
