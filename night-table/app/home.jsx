import {Bot,KeyRound,Pencil,UsersRound} from 'lucide-react'
import {Avatar,Card} from './art'
import {Felt} from './oval'
import {ChipBank} from './chips'

const royal=['Ts','Js','Qs','Ks','As']

export function Home({profile,open,skin='club'}){
  return <main className="home">
    <button className="identify" onClick={()=>open('profile')} title="编辑资料">
      <Avatar n={profile.avatar}/><b>{profile.name}</b><Pencil size={16}/>
    </button>
    <div className="clubScene">
      <Felt lobby skin={skin}/>
      <div className="clubTitle">
        <ChipBank compact/>
        <h1>夜猫德州</h1>
        <ChipBank compact/>
      </div>
      <div className="subtitle">TEXAS HOLD’EM</div>
      <div className="flop" aria-hidden="true">
        {royal.map((face,i)=><span key={face} className="sleeve" style={{'--index':i}}><Card face={face}/></span>)}
      </div>
      <div className="limitsLine">无限注德州扑克</div>
      <div className="menu">
        <button className="big join" onClick={()=>open('join')}><KeyRound/>加入房间</button>
        <button className="big local" onClick={()=>open('local')}><Bot/>本地 AI 对战</button>
        <button className="big create" onClick={()=>open('online')}><UsersRound/>创建好友房</button>
      </div>
      <div className="foot">2 – 8 人同桌　·　仅限虚拟筹码娱乐</div>
    </div>
  </main>
}
