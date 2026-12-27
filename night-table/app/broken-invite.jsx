export function BrokenAgentInvite({home='/'}) {
  return <div className="shell"><main className="lobby"><section className="panel">
    <h2>邀请链接不完整</h2><p>请让房主在好友房中点击「邀请 Agent」，复制带房间号的完整链接。</p>
    <a className="agentLink" href={home}>返回游戏首页</a>
  </section></main></div>
}
