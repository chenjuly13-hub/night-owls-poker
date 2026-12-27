export const DEFAULT_SKIN='club'

export const SKINS=[
  {id:'club',name:'翡翠夜沙龙',note:'翡翠绒面 · 夜枭金印'},
  {id:'walnut',name:'胡桃木私房局',note:'胡桃木纹 · 黄铜镶钉'},
  {id:'harbour',name:'月夜港湾露台',note:'月下波光 · 银蓝星纹'},
  {id:'vip',name:'曜黑鎏金 VIP',note:'曜石暗纹 · 鎏金切面'}
]

const VALID=new Set(SKINS.map(s=>s.id))
export const normalizeSkin=id=>VALID.has(id)?id:DEFAULT_SKIN
