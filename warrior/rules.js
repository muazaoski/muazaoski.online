export const countries = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'.split(' ')
export const practiceName = 'Hank'
export const movePreviewMs = 1000
export const revealMs = movePreviewMs + 1500
export const moves = ['Slash', 'Guard', 'Heavy']
export const stats = ['STR', 'VIT', 'DEX', 'DEF']
export const xpNeeded = level => 100 + 25 * (level - 1)
export const health = player => 100 + 2 * player.stats.VIT
export const initialStats = () => ({ STR: 0, VIT: 0, DEX: 0, DEF: 0 })

// Rows are the attacker's move, columns the defender's. Index 3 means idle.
const damage = [[10, 0, 24, 18], [18, 0, 0, 18], [0, 30, 15, 18], [0, 0, 0, 0]]
export function resolve(players, hp, choices, misses, round, random = Math.random) {
  const hits = players.map(({stats}, i) => {
    const base = damage[choices[i]][choices[1-i]]
    const crit = base > 0 && random() < (5 + stats.DEX) / 100
    const amount = Math.round(base * (1 + stats.STR / 100) *
      (1 - 0.0075 * players[1-i].stats.DEF) * (crit ? 1.25 : 1))
    return { amount, crit }
  })
  const remaining = hp.map((h,i) => Math.max(0, h - hits[1-i].amount))
  const idle = misses.map((n,i) => choices[i] === 3 ? n + 1 : 0)
  let result = null
  if (idle.every(n => n >= 2)) result = 'void'
  else if (idle.some(n => n >= 2)) result = { winner: idle[0] >= 2 ? 1 : 0, forfeit: true }
  else if (round >= 10 || remaining.includes(0)) {
    const diff = remaining[0] * health(players[1]) - remaining[1] * health(players[0])
    result = { winner: diff === 0 ? -1 : diff > 0 ? 0 : 1 }
  }
  return { hp: remaining, misses: idle, hits, result }
}

export function reward(player, xp, delta, outcome) {
  player[outcome]++
  player.rating += delta
  player.xp += xp
  while (player.level < 30 && player.xp >= xpNeeded(player.level)) {
    player.xp -= xpNeeded(player.level++)
  }
  if (player.level === 30) player.xp = 0
}
