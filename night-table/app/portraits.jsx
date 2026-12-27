// One upright half of the court print. The parent supplies the turn and frame.
const ink='#10192a', blue='#174995', red='#cc2131', gold='#f6b929'
const face='#fff3d8', light='#ffe78d', white='#fffdf3'

const pips={
  s:'M14 2C11 7 2 11 2 17C2 24 10 25 13 20Q13 25 9 28H19Q15 25 15 20C18 25 26 24 26 17C26 11 17 7 14 2Z',
  h:'M14 28C12 23 2 17 2 10C2 2 11 1 14 8C17 1 26 2 26 10C26 17 16 23 14 28Z',
  c:'M11 13C6 10 7 2 14 2S22 10 17 13C27 8 30 25 20 24Q17 24 15 20Q15 25 19 28H9Q13 25 13 20Q11 24 8 24C-2 25 1 8 11 13Z',
  d:'M14 2Q19 10 25 15Q19 20 14 28Q9 20 3 15Q9 10 14 2Z'
}

function King(){
  return <>
    <path fill={gold} d="M35 16H77C87 24 79 48 93 53Q90 62 78 60L83 68Q62 74 59 57L36 66L23 61Q32 55 30 41Q25 27 35 16Z"/>
    <path fill="none" strokeWidth="1.6" d="M34 28C28 39 40 52 28 59M39 31Q33 58 36 61M74 25C78 29 69 51 86 56M78 29Q78 48 86 52M70 38Q68 63 77 62"/>
    <path fill={face} d="M37 23L69 24L69 34C78 29 74 46 68 45L64 58L43 62L34 48L34 41L30 40L35 34Z"/>
    <path fill={ink} stroke="none" d="M35 30Q39 25 45 32L40 30ZM47 32Q56 24 64 30Q56 28 47 35ZM35 33L42 34Q36 40 35 33ZM49 35Q54 31 62 34L56 35Q54 40 49 35ZM44 32L43 41L47 43L39 42ZM68 37Q73 32 69 41ZM58 38L64 35L61 38ZM32 48L37 35L37 46Z"/>
    <path fill={gold} d="M34 44L43 47L55 44Q61 43 66 35L69 45C67 65 60 73 46 78L47 72Q33 66 32 56L28 57Z"/>
    <path fill={ink} stroke="none" d="M32 46Q39 39 44 44C55 40 58 54 65 44Q64 54 55 51L44 47Q34 52 29 49L24 45Q28 46 32 46ZM36 51Q43 48 51 52L43 54ZM40 54L43 63L46 54L50 56L43 68L37 57Z"/>
    <path fill="none" strokeWidth="1.6" d="M35 54Q35 62 44 68M56 54Q55 63 46 69M61 54Q59 65 50 70M41 45L34 47M48 45L54 48"/>
    <path fill={red} d="M32 14Q51 -8 81 10L77 23L33 22Z"/>
    <path fill={gold} d="M34 25L28 5L41 13L43 2L53 13L61 2L68 13L83 4L78 26Q54 21 34 25Z"/>
    <path fill={red} strokeWidth="1.6" d="M33 18Q51 14 80 19L79 23Q53 18 34 22ZM45 18L51 10L57 18L51 25Z"/>
    <path fill={light} stroke="none" d="M48 18L51 13L54 18L51 22ZM34 14L32 9L39 14ZM70 15L79 9L76 15Z"/>
  </>
}

function Queen(){
  return <>
    <path fill={gold} d="M36 21C24 37 38 42 26 55Q20 62 33 66Q44 66 45 55L67 57Q74 73 91 65L86 60Q101 54 88 44C79 36 89 16 66 13Z"/>
    <path fill="none" strokeWidth="1.6" d="M33 30Q36 49 29 56Q25 61 34 62M71 21C88 27 72 44 87 48C96 51 90 60 84 55M72 26C81 31 71 46 82 51Q88 54 83 56M69 36Q73 57 80 59Q84 62 88 61M70 49Q69 62 81 64"/>
    <path fill={face} d="M42 49Q47 57 39 65L58 81L76 62Q60 56 69 42Z"/>
    <path fill={ink} stroke="none" d="M44 55L64 46L45 65Z"/>
    <path fill={face} d="M35 23L59 18Q59 28 70 34Q74 28 75 34Q76 41 69 43C65 51 54 60 45 59Q33 55 34 37Z"/>
    <path stroke="none" fill={ink} d="M35 31Q39 26 45 32Q39 30 35 31ZM49 31Q57 24 64 31Q57 28 49 33ZM34 34L43 35Q37 40 34 34ZM49 35C55 34 58 32 64 33L59 35Q55 40 52 35ZM45 34L44 44L49 44L42 42ZM69 40L72 34L68 35ZM53 22Q37 33 35 26L34 22Z"/>
    <path fill={red} stroke="none" d="M40 48L44 46L46 47L49 46L54 47Q49 50 40 48ZM43 50H50Q47 54 43 50Z"/>
    <path fill={light} d="M70 40Q61 50 70 52Q78 50 70 40Z"/>
    <path fill={red} d="M34 22Q26 8 44 7Q62 -3 79 11L77 26Z"/>
    <path fill={gold} d="M34 24L28 6L40 13L51 2L61 12L79 5L75 25Q52 19 34 24Z"/>
    <path fill={blue} strokeWidth="1.4" d="M33 17L44 15L45 19L34 21ZM59 15L76 18L75 22L58 19Z"/>
    <path fill={red} d="M44 17L51 7L58 17L51 24ZM50 76L58 69L66 76L58 85Z"/>
    <path fill="none" stroke={light} strokeDasharray=".2 4" strokeWidth="3" d="M41 62Q52 83 69 62M36 20Q43 17 46 18M60 17L73 19"/>
  </>
}

function Jack(){
  return <>
    <path fill={gold} d="M37 19Q80 7 83 34Q83 51 93 56L86 58Q86 67 75 66L71 61L65 64L55 51Z"/>
    <path fill="none" strokeWidth="1.6" d="M58 26Q78 24 78 40Q80 54 87 55M67 36Q76 45 75 52Q77 63 82 61M69 48Q68 61 74 62"/>
    <path fill={face} d="M39 26L69 24L69 40C80 34 75 49 68 49L69 57L74 61L54 76L40 68L47 57L36 56L35 48L34 46L35 43L28 42L38 33Z"/>
    <path fill={ink} stroke="none" d="M37 33Q47 26 53 33Q45 30 37 33ZM38 36Q45 33 51 37L46 37Q42 42 38 36ZM51 38L44 41L48 38ZM69 45L72 40L68 41ZM45 57L61 50L42 65ZM33 42L36 40L40 43Z"/>
    <path fill={red} stroke="none" d="M34 46L38 45L45 46Q39 51 34 46Z"/>
    <path fill={gold} d="M46 26C48 36 61 29 60 43L68 37L75 37L66 23Z"/>
    <path fill={red} d="M37 25Q24 26 30 14Q39 1 61 4Q89 5 86 28Q75 37 70 33Z"/>
    <path fill={blue} d="M30 26Q48 12 73 21L76 34Q54 23 30 26Z"/>
    <path fill="none" stroke={gold} strokeWidth="3" d="M37 24Q55 17 74 28M34 17Q41 9 53 8"/>
    <path fill={light} d="M66 24Q72 2 98 2L92 11L86 11L90 14L82 20L77 19L78 22Z"/>
    <path d="M70 21L91 6M71 45L75 50L71 54L67 50ZM59 23L65 15L72 24L65 31Z" fill={gold}/>
    <path fill={white} d="M36 60L55 70L71 56L82 67L62 79L56 74L46 79L30 67Z"/>
  </>
}

function Emblem({rank}){
  if(rank==='Q')return <>
    <path fill="none" d="M20 88L15 56"/>
    <path fill={blue} d="M18 76Q8 75 5 64Q18 65 18 76ZM18 80Q29 80 31 68Q20 69 18 80Z"/>
    <path fill={red} d="M6 44C0 37 9 32 13 36C18 28 26 34 24 40C32 41 31 51 24 52C28 60 18 64 14 57C7 63 0 55 6 50Q0 47 6 44Z"/>
    <path fill={gold} d="M10 43L14 42L17 38L19 43L24 46L19 49L16 55L13 50L8 48Z"/>
  </>
  if(rank==='K')return <>
    <path fill={white} d="M11 74L4 42L8 31L17 40L22 71Z"/>
    <path fill={blue} d="M8 34L16 43L20 70L15 70Z" strokeWidth="1.3"/>
    <path fill={gold} d="M15 91L11 75L4 78L2 70L9 71L24 67L28 63L31 71L21 73L24 91Z"/>
    <path fill={red} d="M11 74L15 68L22 71L18 77Z"/>
  </>
  return <>
    <path fill={gold} d="M19 91L7 46L13 43L25 89Z"/>
    <path fill={blue} d="M8 31Q13 41 25 37L28 51L17 59L5 52Z"/>
    <path fill={red} d="M12 39L23 42L20 53L14 51Z"/>
    <path stroke={gold} strokeWidth="3" fill="none" d="M7 53L28 46M14 55L28 51"/>
  </>
}

export function Portrait({rank,suit}){
  const crimson=suit==='h'||suit==='d'
  return <g stroke={ink} strokeWidth="2.15" strokeLinejoin="round" strokeLinecap="round">
    <path d={pips[suit]} stroke="none" fill={crimson?red:ink}/>
    <path fill={crimson?red:blue} d="M0 100V85L36 58L69 53L100 74V100Z"/>
    <path fill={crimson?blue:red} d="M19 71L33 58L74 100H46ZM41 100L78 57L95 70L68 100Z"/>
    <path fill={gold} d="M23 68L27 64L61 100H54ZM41 100L79 58L83 62L48 100ZM59 100L90 67L94 71L67 100Z"/>
    <path stroke="none" fill={light} d="M66 82L68 75L75 74L74 81ZM56 94L57 87L64 86L63 93ZM79 89L89 77L89 91L100 78V87L84 100H77L84 88ZM26 74L46 98L37 95L29 84ZM78 69L80 64L85 66L83 72Z"/>
    <path fill="none" stroke={white} strokeWidth="2" strokeDasharray=".1 4" d="M30 67L53 92M48 99L82 62M70 98L95 73"/>
    {rank==='J'?<Jack/>:rank==='K'?<King/>:<Queen/>}
    <Emblem rank={rank}/>
    <path fill={face} d="M11 91L10 82Q12 78 18 78L25 80L31 77L34 86L28 92L14 97Z"/>
    <path fill="none" strokeWidth="1.5" d="M11 84L20 82M12 89L21 86M14 93L23 90M22 83L28 87"/>
    <path fill={gold} d="M0 91L11 89L15 97L33 88L40 100H0Z"/>
    <path fill={ink} stroke="none" d="M2 94L9 92L6 99ZM20 100L32 92L35 100ZM92 100L100 92V100Z"/>
  </g>
}
