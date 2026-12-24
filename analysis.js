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

const REPLAY_MAP_SIZE_CM = {
  Baltic_Main: 816000,
  Erangel_Main: 816000,
  Desert_Main: 816000,
  Savage_Main: 408000,
  DihorOtok_Main: 816000,
  Riviera_Main: 816000,
  Summerland_Main: 204000,
  Tiger_Main: 816000,
  Kiki_Main: 816000,
  Neon_Main: 816000,
  Heaven_Main: 102000,
};

function getValidLocation(character, mapSizeCm) {
  const x = character?.location?.x;
  const y = character?.location?.y;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !mapSizeCm) return null;
  if (x < 0 || y < 0 || x > mapSizeCm || y > mapSizeCm) return null;
  const z = character.location.z;
  return { x, y, ...(Number.isFinite(z) ? { z } : {}) };
}

export async function analyzeMatchData(matchData, matchId, playerId, playerName, fetchTelemetry, { includeNoTeamDamage = false } = {}) {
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
  const teamIdByParticipantId = new Map();
  const rosters = matchData.included.filter((item) => item.type === "roster");
  rosters.forEach((matchRoster, rosterIndex) => {
    const rawRosterTeamId = matchRoster.attributes?.stats?.teamId;
    const rosterTeamId = rawRosterTeamId !== null && rawRosterTeamId !== undefined && Number.isFinite(Number(rawRosterTeamId))
      ? Number(rawRosterTeamId)
      : rosterIndex + 1;
    for (const participantRef of matchRoster.relationships?.participants?.data || []) {
      teamIdByParticipantId.set(participantRef.id, rosterTeamId);
    }
  });
  const replayMapSizeCm = REPLAY_MAP_SIZE_CM[matchData.data.attributes.mapName] || null;
  const friendlyPlayerIds = new Set(teamPlayers.map((participant) => participant.attributes.stats.playerId));
  const orderedReplayParticipants = [...participants].sort((a, b) => {
    const aFriendly = friendlyPlayerIds.has(a.attributes?.stats?.playerId);
    const bFriendly = friendlyPlayerIds.has(b.attributes?.stats?.playerId);
    if (aFriendly !== bFriendly) return aFriendly ? -1 : 1;
    const aSearchPlayer = a.attributes?.stats?.playerId === playerId;
    const bSearchPlayer = b.attributes?.stats?.playerId === playerId;
    if (aSearchPlayer !== bSearchPlayer) return aSearchPlayer ? -1 : 1;
    const aTeam = Number(teamIdByParticipantId.get(a.id));
    const bTeam = Number(teamIdByParticipantId.get(b.id));
    if (aTeam !== bTeam) return aTeam - bTeam;
    return String(a.attributes?.stats?.name || "").localeCompare(String(b.attributes?.stats?.name || ""));
  });
  let friendlySlot = 0;
  const replayPlayers = replayMapSizeCm
    ? orderedReplayParticipants.map((participant, index) => {
        const isFriendly = friendlyPlayerIds.has(participant.attributes.stats.playerId);
        const rawTeamId = teamIdByParticipantId.get(participant.id);
        if (isFriendly) friendlySlot += 1;
        return {
          markerId: index + 1,
          slot: isFriendly ? friendlySlot : null,
          teamId: rawTeamId !== null && rawTeamId !== undefined && Number.isFinite(Number(rawTeamId)) ? Number(rawTeamId) : null,
          isFriendly,
          isSearchPlayer: participant.attributes.stats.playerId === playerId,
          playerId: participant.attributes.stats.playerId,
          name: participant.attributes.stats.name,
          positions: [],
          healthEvents: [],
          boostEvents: [],
          lifeEvents: [],
          phaseEvents: [],
        };
      })
    : [];
  const replayPlayersById = new Map(replayPlayers.map((player) => [player.playerId, player]));
  const replayPlayersByName = new Map(replayPlayers.map((player) => [player.name.toLowerCase(), player]));
  const replayEvents = [];
  const replayKillEvents = [];
  const replayPhases = [];
  const replayZones = [];
  const replaySupplyEvents = [];
  let replayZonePhaseOptions = [];
  const replayPlayerForCharacter = (character) => {
    const byId = character?.accountId ? replayPlayersById.get(character.accountId) : null;
    return byId || replayPlayersByName.get(character?.name?.toLowerCase()) || null;
  };
  const elapsedSecondsAt = (event) => {
    const eventTimestamp = Date.parse(event?._D);
    const matchTimestamp = Date.parse(matchData.data.attributes.createdAt);
    return Number.isFinite(eventTimestamp) && Number.isFinite(matchTimestamp)
      ? Math.max(0, (eventTimestamp - matchTimestamp) / 1000)
      : null;
  };
  const telemetryElapsedSecondsAt = (event) => {
    const elapsedTime = event?.elapsedTime ?? event?.gameState?.elapsedTime;
    return elapsedTime !== null && elapsedTime !== undefined && elapsedTime !== "" && Number.isFinite(Number(elapsedTime))
      ? Math.max(0, Number(elapsedTime))
      : elapsedSecondsAt(event);
  };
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
  const damageCauseByAttackId = new Map();
  const teamIdByPlayerName = new Map();
  for (const participant of participants) {
    const name = participant.attributes?.stats?.name;
    const teamId = teamIdByParticipantId.get(participant.id);
    if (name && teamId !== undefined) teamIdByPlayerName.set(name, teamId);
  }
  for (const event of telemetryData) {
    const cause = String(event.damageCauserName || "").trim();
    if (event._T === "LogPlayerTakeDamage" && event.attackId !== undefined && event.attackId !== null && cause && !/^(none|unknown)$/i.test(cause)) {
      damageCauseByAttackId.set(String(event.attackId), cause);
    }
  }
  const usableDamageCause = (...values) => values.find((value) => {
    const cause = String(value || "").trim();
    return cause && !/^(none|unknown)$/i.test(cause);
  }) || "Unknown";
  for (const event of telemetryData) {
    if (replayMapSizeCm && ["LogCarePackageSpawn", "LogCarePackageLand", "LogPlayerUseFlareGun"].includes(event._T)) {
      const elapsedSeconds = elapsedSecondsAt(event);
      const packageData = event.itemPackage || {};
      const location = event._T === "LogPlayerUseFlareGun"
        ? getValidLocation(event.attacker, replayMapSizeCm)
        : getValidLocation({ location: packageData.location }, replayMapSizeCm);
      if (elapsedSeconds !== null && location) {
        replaySupplyEvents.push({
          type: event._T === "LogPlayerUseFlareGun" ? "flare" : event._T === "LogCarePackageSpawn" ? "spawn" : "land",
          elapsedSeconds,
          location,
          packageId: String(packageData.itemPackageId || ""),
          packageUniqueId: packageData.itemPackageUniqueId ?? packageData.uniqueId ?? null,
          playerName: event._T === "LogPlayerUseFlareGun" ? String(event.attacker?.name || "") : "",
        });
      }
      continue;
    }
    if (replayMapSizeCm && event._T === "LogMatchStart") {
      try {
        const rawOptions = event.blueZoneCustomOptions;
        const parsedOptions = Array.isArray(rawOptions) ? rawOptions : JSON.parse(rawOptions || "[]");
        if (Array.isArray(parsedOptions)) replayZonePhaseOptions = parsedOptions;
      } catch {
        replayZonePhaseOptions = [];
      }
      continue;
    }

    if (replayMapSizeCm && event._T === "LogGameStatePeriodic") {
      const elapsedSeconds = telemetryElapsedSecondsAt(event);
      const gameState = event.gameState || {};
      if (elapsedSeconds !== null) {
        const safetyCenter = getValidLocation({ location: gameState.safetyZonePosition }, replayMapSizeCm);
        const warningCenter = getValidLocation({ location: gameState.poisonGasWarningPosition }, replayMapSizeCm);
        const redZoneCenter = getValidLocation({ location: gameState.redZonePosition }, replayMapSizeCm);
        replayZones.push({
          elapsedSeconds,
          safety: safetyCenter && Number.isFinite(gameState.safetyZoneRadius)
            ? { ...safetyCenter, radius: gameState.safetyZoneRadius }
            : null,
          warning: warningCenter && Number.isFinite(gameState.poisonGasWarningRadius)
            ? { ...warningCenter, radius: gameState.poisonGasWarningRadius }
            : null,
          redZone: redZoneCenter && Number.isFinite(gameState.redZoneRadius)
            ? { ...redZoneCenter, radius: gameState.redZoneRadius }
            : null,
        });
      }
      continue;
    }

    if (replayMapSizeCm && event._T === "LogPhaseChange") {
      const elapsedSeconds = telemetryElapsedSecondsAt(event);
      if (elapsedSeconds !== null && Number.isFinite(Number(event.phase))) {
        replayPhases.push({ phase: Number(event.phase), elapsedSeconds });
      }
      continue;
    }

    if (replayMapSizeCm && event._T === "LogItemUse") {
      const replayPlayer = replayPlayerForCharacter(event.character);
      const itemId = String(event.item?.itemId || "");
      const amount = /EnergyDrink/i.test(itemId) ? 40 : /PainKiller/i.test(itemId) ? 60 : /AdrenalineSyringe/i.test(itemId) ? 100 : 0;
      const elapsedSeconds = elapsedSecondsAt(event);
      if (replayPlayer && amount && elapsedSeconds !== null) replayPlayer.boostEvents.push({ elapsedSeconds, amount });
      continue;
    }

    if (replayMapSizeCm && event._T === "LogPlayerPosition") {
      const replayPlayer = replayPlayerForCharacter(event.character);
      const location = getValidLocation(event.character, replayMapSizeCm);
      const elapsedSeconds = telemetryElapsedSecondsAt(event);
      if (replayPlayer && replayPlayer.teamId === null && Number.isFinite(Number(event.character?.teamId))) {
        replayPlayer.teamId = Number(event.character.teamId);
      }
      if (replayPlayer && location && elapsedSeconds !== null) {
        const previousPosition = replayPlayer.positions.at(-1);
        const sampleInterval = replayPlayer.isFriendly ? 0.5 : 0.75;
          const vehicleId = event.vehicle?.vehicleType || event.vehicle?.vehicleId || null;
        const movementChanged = previousPosition && String(previousPosition.vehicleId || "") !== String(vehicleId || "");
        if (!previousPosition || movementChanged || elapsedSeconds - previousPosition.elapsedSeconds >= sampleInterval) {
          replayPlayer.positions.push({
            elapsedSeconds,
            ...location,
            vehicleId,
            vehicleName: vehicleId || null,
          });
        }
      }
      if (replayPlayer && elapsedSeconds !== null && event.character?.health !== null && event.character?.health !== undefined && Number.isFinite(Number(event.character.health))) {
        replayPlayer.healthEvents.push({ elapsedSeconds, health: Math.max(0, Math.min(100, Number(event.character.health))) });
      }
      continue;
    }

    if (replayMapSizeCm && event._T === "LogPlayerCreate") {
      const replayPlayer = replayPlayerForCharacter(event.character);
      const elapsedSeconds = elapsedSecondsAt(event);
      if (replayPlayer?.isFriendly && elapsedSeconds !== null && getValidLocation(event.character, replayMapSizeCm)) {
        replayPhases.push({ type: "lobby", elapsedSeconds });
      }
      continue;
    }

    if (replayMapSizeCm && event._T === "LogParachuteLanding") {
      const replayPlayer = replayPlayerForCharacter(event.character);
      const elapsedSeconds = elapsedSecondsAt(event);
      if (replayPlayer && elapsedSeconds !== null) replayPlayer.phaseEvents.push({ type: "landed", elapsedSeconds });
      continue;
    }

    if (replayMapSizeCm && event._T === "LogVehicleLeave") {
      const replayPlayer = replayPlayerForCharacter(event.character);
      const vehicleId = String(event.vehicle?.vehicleType || event.vehicle?.vehicleId || "");
      const elapsedSeconds = elapsedSecondsAt(event);
      if (replayPlayer && elapsedSeconds !== null && /BP_Aircraft|Aircraft|Plane/i.test(vehicleId)) {
        replayPlayer.phaseEvents.push({ type: "plane-exit", elapsedSeconds });
        const location = getValidLocation(event.character, replayMapSizeCm);
        if (location) replayPlayer.positions.push({ elapsedSeconds, ...location, vehicleId: null, vehicleName: null });
      }
      continue;
    }

    if (replayMapSizeCm && (event._T === "LogPlayerKill" || event._T === "LogPlayerKillV2")) {
      const replayPlayer = replayPlayerForCharacter(event.victim);
      const elapsedSeconds = elapsedSecondsAt(event);
      if (elapsedSeconds !== null) {
        const attackerCharacter = event.finisher || event.killer || event.dBNOMaker;
        const replayAttacker = replayPlayerForCharacter(event.finisher)
          || replayPlayerForCharacter(event.killer)
          || replayPlayerForCharacter(event.dBNOMaker);
        const weaponCode = usableDamageCause(
          event.finishDamageInfo?.damageCauserName,
          event.killerDamageInfo?.damageCauserName,
          event.dBNODamageInfo?.damageCauserName,
          event.damageCauserName,
          damageCauseByAttackId.get(String(event.attackId))
        );
        replayKillEvents.push({
          type: "kill",
          elapsedSeconds,
          attackerName: attackerCharacter?.name || "자기장",
          victimName: event.victim?.name || "알 수 없음",
          attackerMarkerId: replayAttacker?.markerId ?? null,
          victimMarkerId: replayPlayer?.markerId ?? null,
          isTeamkill: Boolean(replayAttacker && replayPlayer && replayAttacker.markerId !== replayPlayer.markerId
            && replayAttacker.teamId !== null && replayAttacker.teamId === replayPlayer.teamId)
            || Boolean(attackerCharacter?.name && attackerCharacter.name !== event.victim?.name
              && teamIdByPlayerName.has(attackerCharacter.name)
              && teamIdByPlayerName.get(attackerCharacter.name) === teamIdByPlayerName.get(event.victim?.name)),
          weaponCode,
          weapon: DAMAGE_CAUSE_NAMES[weaponCode] || weaponCode || "알 수 없음",
        });
      }
      if (replayPlayer && elapsedSeconds !== null) {
        const location = getValidLocation(event.victim, replayMapSizeCm);
        replayPlayer.healthEvents.push({ elapsedSeconds, health: 0 });
        replayPlayer.lifeEvents.push({
          type: "death",
          elapsedSeconds,
          ...(location || {}),
        });
      }
      continue;
    }

    if (replayMapSizeCm && event._T === "LogPlayerMakeGroggy") {
      const replayPlayer = replayPlayerForCharacter(event.victim);
      const elapsedSeconds = elapsedSecondsAt(event);
      const replayAttacker = replayPlayerForCharacter(event.attacker);
      const weaponCode = usableDamageCause(event.damageCauserName, damageCauseByAttackId.get(String(event.attackId)));
      if (elapsedSeconds !== null) replayKillEvents.push({
        type: "down",
        elapsedSeconds,
        attackerName: event.attacker?.name || "알 수 없음",
        victimName: event.victim?.name || "알 수 없음",
        attackerMarkerId: replayAttacker?.markerId ?? null,
        victimMarkerId: replayPlayer?.markerId ?? null,
        isTeamkill: Boolean(replayAttacker && replayPlayer && replayAttacker.markerId !== replayPlayer.markerId
          && replayAttacker.teamId !== null && replayAttacker.teamId === replayPlayer.teamId)
          || Boolean(event.attacker?.name && event.attacker.name !== event.victim?.name
            && teamIdByPlayerName.has(event.attacker.name)
            && teamIdByPlayerName.get(event.attacker.name) === teamIdByPlayerName.get(event.victim?.name)),
        weaponCode,
        weapon: DAMAGE_CAUSE_NAMES[weaponCode] || weaponCode || "알 수 없음",
      });
      if (replayPlayer && elapsedSeconds !== null) {
        replayPlayer.healthEvents.push({ elapsedSeconds, health: 0 });
        replayPlayer.lifeEvents.push({ type: "downed", elapsedSeconds });
      }
      continue;
    }

    if (replayMapSizeCm && event._T === "LogPlayerRevive") {
      const replayPlayer = replayPlayerForCharacter(event.victim);
      const elapsedSeconds = elapsedSecondsAt(event);
      if (replayPlayer && elapsedSeconds !== null) {
        replayPlayer.healthEvents.push({ elapsedSeconds, health: 20 });
        replayPlayer.lifeEvents.push({ type: "revived", elapsedSeconds });
      }
      continue;
    }

    if (replayMapSizeCm && event._T === "LogPlayerRedeploy") {
      const replayPlayer = replayPlayerForCharacter(event.character);
      const elapsedSeconds = elapsedSecondsAt(event);
      if (replayPlayer && elapsedSeconds !== null) {
        const location = getValidLocation(event.character, replayMapSizeCm);
        replayPlayer.lifeEvents.push({
          type: "redeploy",
          elapsedSeconds,
          ...(location || {}),
        });
      }
      continue;
    }

    if (replayMapSizeCm && event._T === "LogPlayerRedeployBRStart") {
      const elapsedSeconds = elapsedSecondsAt(event);
      if (elapsedSeconds !== null) {
        for (const character of event.characters || []) {
          const replayPlayer = replayPlayerForCharacter(character);
          if (!replayPlayer) continue;
          const location = getValidLocation(character, replayMapSizeCm);
          replayPlayer.lifeEvents.push({
            type: "redeploy",
            elapsedSeconds,
            ...(location || {}),
          });
        }
      }
      continue;
    }

    if (event._T !== "LogPlayerTakeDamage") continue;

    const attackerName = event.attacker?.name;
    const attackerNameLower = attackerName?.toLowerCase();
    const victimName = event.victim?.name?.toLowerCase();
    const weapon = DAMAGE_CAUSE_NAMES[event.damageCauserName] || event.damageCauserName || "Unknown";
    const damage = event.damage;
    if (!Number.isFinite(damage) || damage < 0.05) continue;
    const timestamp = Date.parse(event._D);
    if (!Number.isFinite(timestamp)) throw new Error("피해 이벤트 시간 누락");

    if (replayMapSizeCm) {
      const replayAttacker = replayPlayerForCharacter(event.attacker);
      const replayVictim = replayPlayerForCharacter(event.victim);
      const attackerLocation = getValidLocation(event.attacker, replayMapSizeCm);
      const victimLocation = getValidLocation(event.victim, replayMapSizeCm);
      if (replayAttacker && attackerLocation) {
        const type = !replayVictim ? "enemy"
          : replayAttacker.markerId === replayVictim.markerId ? "self"
            : replayAttacker.isFriendly && replayVictim.isFriendly ? "friendly"
              : replayAttacker.isFriendly ? "enemy"
                : replayVictim.isFriendly ? "friendly" : "other";
        replayEvents.push({
          type,
          elapsedSeconds: (timestamp - Date.parse(matchCreatedAt)) / 1000,
          attackerMarkerId: replayAttacker.markerId,
          victimMarkerId: replayVictim?.markerId ?? null,
          attackerSlot: replayAttacker.slot,
          victimSlot: replayVictim?.slot ?? null,
          attackerLocation,
          victimLocation,
          damage: Number(damage.toFixed(1)),
        });
      }
      if (replayVictim && event.victim?.health !== null && event.victim?.health !== undefined && Number.isFinite(Number(event.victim.health))) {
        replayVictim.healthEvents.push({ elapsedSeconds: (timestamp - Date.parse(matchCreatedAt)) / 1000, health: Math.max(0, Math.min(100, Number(event.victim.health))) });
      }
    }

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

  for (const replayPlayer of replayPlayers) {
    replayPlayer.positions.sort((a, b) => a.elapsedSeconds - b.elapsedSeconds);
    replayPlayer.healthEvents.sort((a, b) => a.elapsedSeconds - b.elapsedSeconds);
    replayPlayer.boostEvents.sort((a, b) => a.elapsedSeconds - b.elapsedSeconds);
    replayPlayer.lifeEvents.sort((a, b) => a.elapsedSeconds - b.elapsedSeconds);
    replayPlayer.phaseEvents.sort((a, b) => a.elapsedSeconds - b.elapsedSeconds);
    delete replayPlayer.playerId;
  }
  replayEvents.sort((a, b) => a.elapsedSeconds - b.elapsedSeconds);
  replayKillEvents.sort((a, b) => a.elapsedSeconds - b.elapsedSeconds);
  replayPhases.sort((a, b) => a.elapsedSeconds - b.elapsedSeconds);
  replayZones.sort((a, b) => a.elapsedSeconds - b.elapsedSeconds);
  replaySupplyEvents.sort((a, b) => a.elapsedSeconds - b.elapsedSeconds);
  const firstPositionTime = Math.min(...replayPlayers.flatMap((player) => player.positions.map((position) => position.elapsedSeconds)), Infinity);
  const aircraftTypes = ["BP_Aircraft_C", "BP_Aircraft", "Aircraft", "Plane"];
  const friendlyReplayPlayers = replayPlayers.filter((player) => player.isFriendly);
  const aircraftPositions = replayPlayers.flatMap((player) => player.positions
    .filter((position) => aircraftTypes.some((aircraftType) => String(position.vehicleId || "").includes(aircraftType)))
    .map((position) => ({ ...position, playerMarkerId: player.markerId })));
  const planeExitCandidates = friendlyReplayPlayers.flatMap((player) => {
    const lastAircraftIndex = player.positions.reduce((lastIndex, position, index) =>
      aircraftTypes.some((aircraftType) => String(position.vehicleId || "").includes(aircraftType)) ? index : lastIndex, -1);
    return lastAircraftIndex >= 0 && player.positions[lastAircraftIndex + 1]
      ? [player.positions[lastAircraftIndex + 1].elapsedSeconds]
      : [];
  });
  const planeExitTime = planeExitCandidates.length ? Math.min(...planeExitCandidates) : null;
  const planeTime = aircraftPositions.length ? Math.min(...aircraftPositions.map((position) => position.elapsedSeconds)) : null;
  const lobbyTime = replayPhases.find((phase) => phase.type === "lobby")?.elapsedSeconds ?? (Number.isFinite(firstPositionTime) ? firstPositionTime : 0);
  const latestLandingTime = Math.max(...friendlyReplayPlayers.flatMap((player) => player.phaseEvents.map((phase) => phase.elapsedSeconds)), 0);

  if (teamKillDamage < 0.05 && !includeNoTeamDamage) return null;

  return {
    matchId,
    playerName,
    playedAt: new Date(matchCreatedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }),
    mapName: MAP_NAMES[matchData.data.attributes.mapName] || matchData.data.attributes.mapName || "알 수 없음",
    mapCode: matchData.data.attributes.mapName,
    replay: replayMapSizeCm
      ? {
          mapCode: matchData.data.attributes.mapName,
          mapSizeCm: replayMapSizeCm,
          durationSeconds: Math.max(
            Number(matchData.data.attributes.duration) || 0,
            ...replayPlayers.flatMap((player) => [
              player.positions.at(-1)?.elapsedSeconds || 0,
              player.lifeEvents.at(-1)?.elapsedSeconds || 0,
            ]),
            replayEvents.at(-1)?.elapsedSeconds || 0
          ),
          players: replayPlayers,
          events: replayEvents,
          killEvents: replayKillEvents,
          zones: replayZones,
          supplyEvents: replaySupplyEvents,
          zonePhaseOptions: replayZonePhaseOptions,
          phases: {
            lobby: lobbyTime,
            plane: planeTime,
            planeExit: planeExitTime,
            landing: latestLandingTime || null,
            changes: replayPhases,
          },
          aircraftPositions: aircraftPositions.map(({ playerMarkerId, ...position }) => ({ ...position, playerMarkerId })),
        }
      : null,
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
    teammateDamageReceived: Number(teammateReturnDamageEvents.reduce((sum, event) => sum + event.damage, 0).toFixed(1)),
    teammateDamageAttackers: [...new Set(teammateReturnDamageEvents.map((event) => event.attackerName))],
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

