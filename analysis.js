import { MAP_NAMES, DAMAGE_CAUSE_NAMES } from "./datacode.js";

function modeText(matchType) {
  if (matchType === "custom") return "커스텀";
  if (matchType === "airoyale") return "캐주얼";
  if (matchType === "competitive") return "경쟁전";
  if (matchType === "official") return "일반전";
  if (matchType === "event" || matchType === "arcade") return "아케이드";
  if (matchType === "training") return "훈련모드";
  return "기타";
}

function gameModeText(gameMode) {
  if (!gameMode) return "알 수 없음";
  if (gameMode.includes("solo")) return "솔로";
  if (gameMode.includes("duo")) return "듀오";
  if (gameMode.includes("squad")) return "스쿼드";
  return gameMode;
}

function elapsedSecondsFromMatchStart(matchCreatedAt, eventTime) {
  const elapsedMs = new Date(eventTime) - new Date(matchCreatedAt);
  if (!Number.isFinite(elapsedMs)) return 0;
  return Math.max(0, Math.floor(elapsedMs / 1000));
}

export async function analyzeMatchData(matchData, matchId, playerId, playerName, fetchTelemetry) {
  if (!matchData?.data?.attributes || !Array.isArray(matchData.included)) throw new Error("매치 데이터 누락");

  const participants = matchData.included.filter((item) => item.type === "participant");
  const playerStats = participants.find((p) => p.attributes?.stats?.playerId === playerId);
  if (!playerStats) throw new Error("플레이어 데이터 누락");

  const roster = matchData.included.find(
    (item) => item.type === "roster" && item.relationships?.participants?.data?.some((p) => p.id === playerStats.id)
  );
  if (!roster) throw new Error("팀 데이터 누락");

  const teamPlayerIds = roster.relationships.participants.data.map((p) => p.id);
  const teamPlayers = participants.filter((p) => teamPlayerIds.includes(p.id));
  if (teamPlayers.length !== teamPlayerIds.length) throw new Error("팀원 데이터 누락");
  const teammateNames = teamPlayers
    .map((p) => p.attributes.stats.name)
    .filter((name) => name.toLowerCase() !== playerName.toLowerCase());
  const teammateNameSet = new Set(teammateNames.map((name) => name.toLowerCase()));
  const teamSurvivalTime = Math.max(...teamPlayers.map((p) => p.attributes.stats.timeSurvived || 0));
  const telemetryURL = matchData.included.find((asset) => asset.type === "asset")?.attributes?.URL;
  const matchCreatedAt = matchData.data.attributes.createdAt;
  if (!Number.isFinite(Date.parse(matchCreatedAt))) throw new Error("매치 시간 누락");
  const damageByWeapon = {};
  const teamDamageByWeapon = {};
  const teamDamageDetails = [];
  const firstTeamDamageAt = new Map();
  const teammateReturnDamageEvents = [];
  const selfDamageByWeapon = {};
  const playerNameLower = playerName.toLowerCase();

  if (!telemetryURL) throw new Error("Telemetry URL 누락");
  const telemetryData = await fetchTelemetry(telemetryURL);
  if (!Array.isArray(telemetryData) || telemetryData.length === 0) throw new Error("Telemetry 데이터 누락");
  for (const event of telemetryData) {
    if (event._T !== "LogPlayerTakeDamage") continue;

    const attackerName = event.attacker?.name;
    const attackerNameLower = attackerName?.toLowerCase();
    const victimName = event.victim?.name?.toLowerCase();
    const weapon = DAMAGE_CAUSE_NAMES[event.damageCauserName] || event.damageCauserName || "Unknown";
    const damage = event.damage;
    if (!Number.isFinite(damage) || damage < 0.05) continue;
    const timestamp = Date.parse(event._D);
    if (!Number.isFinite(timestamp)) throw new Error("피해 이벤트 시간 누락");

    if (attackerNameLower === playerNameLower) {
      damageByWeapon[weapon] = (damageByWeapon[weapon] || 0) + damage;

      if (teammateNameSet.has(victimName)) {
        const victimDisplayName = event.victim.name;
        firstTeamDamageAt.set(victimName, Math.min(firstTeamDamageAt.get(victimName) ?? Infinity, timestamp));
        teamDamageByWeapon[weapon] = (teamDamageByWeapon[weapon] || 0) + damage;
        teamDamageDetails.push({
          elapsedSeconds: elapsedSecondsFromMatchStart(matchCreatedAt, event._D),
          weapon,
          victimName: victimDisplayName,
          damage: Number(damage.toFixed(1)),
        });
      }

      if (victimName === playerNameLower) {
        selfDamageByWeapon[weapon] = (selfDamageByWeapon[weapon] || 0) + damage;
      }
    }

    if (victimName === playerNameLower && teammateNameSet.has(attackerNameLower)) {
      teammateReturnDamageEvents.push({
        attackerName,
        attackerNameLower,
        timestamp,
        elapsedSeconds: elapsedSecondsFromMatchStart(matchCreatedAt, event._D),
        weapon,
        damage,
      });
    }
  }

  const teammateReturnDamageDetails = [];
  for (const event of teammateReturnDamageEvents) {
    const firstDamage = firstTeamDamageAt.get(event.attackerNameLower);
    if (firstDamage === undefined || event.timestamp <= firstDamage) continue;

    teammateReturnDamageDetails.push({
      elapsedSeconds: event.elapsedSeconds,
      weapon: event.weapon,
      attackerName: event.attackerName,
      damage: Number(event.damage.toFixed(1)),
    });
  }

  const totalWeaponDamage = Object.values(damageByWeapon).reduce((sum, damage) => sum + damage, 0);
  const officialDamage = playerStats.attributes.stats.damageDealt || 0;
  const teamKillDamage = Object.values(teamDamageByWeapon).reduce((sum, damage) => sum + damage, 0);
  const selfDamage = Object.values(selfDamageByWeapon).reduce((sum, damage) => sum + damage, 0);
  const teammateReturnDamage = teammateReturnDamageDetails.reduce((sum, event) => sum + event.damage, 0);

  if (teamKillDamage < 0.05) return null;

  return {
    matchId,
    playerName,
    playedAt: new Date(matchCreatedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }),
    mapName: MAP_NAMES[matchData.data.attributes.mapName] || matchData.data.attributes.mapName || "알 수 없음",
    matchType: modeText(matchData.data.attributes.matchType),
    teamType: gameModeText(matchData.data.attributes.gameMode),
    teamMembers: teammateNames,
    teamSurvivalSeconds: Math.floor(teamSurvivalTime),
    rank: playerStats.attributes.stats.winPlace,
    kills: playerStats.attributes.stats.kills,
    assists: playerStats.attributes.stats.assists,
    dbnos: playerStats.attributes.stats.DBNOs,
    officialDamage: Number(officialDamage.toFixed(1)),
    totalWeaponDamage: Number(totalWeaponDamage.toFixed(1)),
    teamKillDamage: Number(teamKillDamage.toFixed(1)),
    selfDamage: Number(selfDamage.toFixed(1)),
    teammateReturnDamage: Number(teammateReturnDamage.toFixed(1)),
    damageDifference: Number((totalWeaponDamage - officialDamage - teamKillDamage - selfDamage).toFixed(1)),
    accountedDamage: Number((officialDamage + teamKillDamage + selfDamage).toFixed(1)),
    teamDamageByWeapon: Object.entries(teamDamageByWeapon)
      .map(([weapon, damage]) => ({ weapon, damage: Number(damage.toFixed(1)) }))
      .sort((a, b) => b.damage - a.damage),
    teamDamageDetails: teamDamageDetails.sort((a, b) => a.elapsedSeconds - b.elapsedSeconds),
    teammateReturnDamageDetails: teammateReturnDamageDetails.sort((a, b) => a.elapsedSeconds - b.elapsedSeconds),
    selfDamageByWeapon: Object.entries(selfDamageByWeapon)
      .map(([weapon, damage]) => ({ weapon, damage: Number(damage.toFixed(1)) }))
      .sort((a, b) => b.damage - a.damage),
    damageByWeapon: Object.entries(damageByWeapon)
      .map(([weapon, damage]) => ({ weapon, damage: Number(damage.toFixed(1)) }))
      .sort((a, b) => b.damage - a.damage),
  };
}

