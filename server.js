import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import express from "express";
import fetch from "node-fetch";
import { MAP_NAMES } from "./datacode.js";
import { analyzeMatchData } from "./analysis.js";
import { createJsonRequester } from "./request-pool.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();

export function createApp({ apiKey = process.env.PUBG_API_KEY, fetchImpl = fetch } = {}) {
  const PUBG_API_KEY = apiKey;
  const app = express();
  // Match and telemetry requests are not subject to PUBG's API key rate limit.
  // Allow more concurrent downloads so a recent match history is analyzed faster.
  const requestJson = createJsonRequester(fetchImpl, { limit: 12 });
  const MAX_MATCH_CACHE_ENTRIES = 1000;
  const MAX_ANALYSIS_CACHE_ENTRIES = 3000;
  const matchCache = new Map();
  const telemetryRequests = new Map();
  const analysisCache = new Map();
  const ALLOWED_SHARDS = new Set(["steam", "kakao", "psn", "xbox", "stadia"]);

  app.use(express.static(path.join(__dirname, "public")));

  function cachePromise(cache, key, promise, maxEntries) {
    if (cache.size >= maxEntries && !cache.has(key)) {
      cache.delete(cache.keys().next().value);
    }

    cache.set(key, promise);
    promise.catch(() => {
      if (cache.get(key) === promise) cache.delete(key);
    });
    return promise;
  }

  function normalizeShard(value) {
    const shard = String(value || "steam").toLowerCase();
    return ALLOWED_SHARDS.has(shard) ? shard : "steam";
  }

  function matchShardForPlayerShard(shard) {
    return shard === "psn" || shard === "xbox" ? "console" : shard;
  }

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

  function formatMatchDate(dateValue) {
    if (!dateValue) return "날짜 없음";
    return new Date(dateValue).toLocaleDateString("ko-KR", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });
  }

  async function getMatchDateRange(shard, matchIds) {
    if (matchIds.length === 0) {
      return { oldestDate: null, newestDate: null, label: "날짜 없음" };
    }

    const outcomes = await mapWithConcurrency(matchIds, 12, async (id) => {
      const match = await fetchMatch(matchShardForPlayerShard(shard), id);
      const timestamp = Date.parse(match?.data?.attributes?.createdAt);
      if (!Number.isFinite(timestamp)) throw new Error("매치 시간 누락");
      return timestamp;
    });
    const dates = outcomes.filter((item) => item.status === "fulfilled").map((item) => item.value);
    if (dates.length === 0) return { label: "기간 확인 실패" };
    const newestDate = new Date(Math.max(...dates)).toISOString();
    const oldestDate = new Date(Math.min(...dates)).toISOString();

    return {
      oldestDate,
      newestDate,
      label: `${formatMatchDate(oldestDate)} - ${formatMatchDate(newestDate)}${dates.length < matchIds.length ? " (일부 매치 기준)" : ""}`,
    };
  }

  function findParticipantByPlayerId(matchData, playerId) {
    return matchData.included
      ?.filter((item) => item.type === "participant")
      .find((participant) => participant.attributes?.stats?.playerId === playerId);
  }

  function findRosterByParticipantId(matchData, participantId) {
    return matchData.included?.find(
      (item) =>
        item.type === "roster" &&
        item.relationships?.participants?.data?.some((participant) => participant.id === participantId)
    );
  }

  async function pubgFetch(url) {
    return requestJson(url, {
      headers: {
        Authorization: `Bearer ${PUBG_API_KEY}`,
        Accept: "application/vnd.api+json",
      },
    });
  }

  async function fetchPlayer(shard, playerName) {
    const encodedName = encodeURIComponent(playerName);
    try {
      const data = await pubgFetch(`https://api.pubg.com/shards/${shard}/players?filter[playerNames]=${encodedName}`);
      return data.data?.[0] || null;
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
  }

  async function fetchMatch(shard, matchId) {
    const cacheKey = `${shard}:${matchId}`;
    if (matchCache.has(cacheKey)) return matchCache.get(cacheKey);

    return cachePromise(
      matchCache,
      cacheKey,
      pubgFetch(`https://api.pubg.com/shards/${shard}/matches/${matchId}`),
      MAX_MATCH_CACHE_ENTRIES
    );
  }

  async function fetchTelemetry(telemetryURL) {
    if (telemetryRequests.has(telemetryURL)) return telemetryRequests.get(telemetryURL);

    const telemetryPromise = requestJson(telemetryURL);
    telemetryRequests.set(telemetryURL, telemetryPromise);
    try {
      return await telemetryPromise;
    } finally {
      if (telemetryRequests.get(telemetryURL) === telemetryPromise) telemetryRequests.delete(telemetryURL);
    }
  }

  async function mapWithConcurrency(items, limit, mapper) {
    const results = [];
    let nextIndex = 0;

    async function worker() {
      while (nextIndex < items.length) {
        const currentIndex = nextIndex;
        nextIndex += 1;

        try {
          results[currentIndex] = { status: "fulfilled", value: await mapper(items[currentIndex], currentIndex) };
        } catch (error) {
          console.error(error);
          results[currentIndex] = { status: "rejected", matchId: items[currentIndex] };
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return results;
  }

  async function analyzeMatch(shard, matchId, playerId, playerName, options = {}) {
    const includeNoTeamDamage = Boolean(options.includeNoTeamDamage);
    const cacheKey = `${shard}:${playerId}:${matchId}:${includeNoTeamDamage ? "replay" : "teamkill"}`;
    if (analysisCache.has(cacheKey)) return analysisCache.get(cacheKey);

    return cachePromise(
      analysisCache,
      cacheKey,
      analyzeMatchUncached(shard, matchId, playerId, playerName, { includeNoTeamDamage }),
      MAX_ANALYSIS_CACHE_ENTRIES
    );
  }

  async function analyzeMatchUncached(shard, matchId, playerId, playerName, options) {
    return analyzeMatchData(await fetchMatch(matchShardForPlayerShard(shard), matchId), matchId, playerId, playerName, fetchTelemetry, options);
  }

  app.get("/api/teamkills/:playerName", async (req, res) => {
    if (!PUBG_API_KEY) {
      return res.status(500).json({ error: "PUBG_API_KEY가 설정되지 않았습니다." });
    }

    const playerName = req.params.playerName.trim();
    const shard = normalizeShard(req.query.shard);
    if (!playerName) {
      return res.status(400).json({ error: "플레이어 닉네임을 입력해주세요." });
    }

    try {
      const player = await fetchPlayer(shard, playerName);
      if (!player) {
        return res.status(404).json({ error: "조회 중 오류가 발생했습니다. 닉네임과 서버를 다시 확인해주세요." });
      }

      const matchIds = player.relationships?.matches?.data?.map((match) => match.id) || [];
      const outcomes = await mapWithConcurrency(matchIds, 12, (matchId) => analyzeMatch(shard, matchId, player.id, player.attributes.name));
      const results = outcomes.filter((item) => item.status === "fulfilled").map((item) => item.value).filter(Boolean);
      const failedMatchIds = outcomes.filter((item) => item.status === "rejected").map((item) => item.matchId);

      res.json({
        playerName: player.attributes.name,
        shard,
        totalMatches: matchIds.length,
        scannedMatches: matchIds.length - failedMatchIds.length,
        failedMatches: failedMatchIds.length,
        failedMatchIds,
        teamKillMatches: results.length,
        matches: results,
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "조회 중 오류가 발생했습니다. API 제한 또는 일시적인 네트워크 문제일 수 있습니다." });
    }
  });

  app.get("/api/sniper-check", async (req, res) => {
    if (!PUBG_API_KEY) {
      return res.status(500).json({ error: "PUBG_API_KEY가 설정되지 않았습니다." });
    }

    const playerName = String(req.query.playerName || "").trim();
    const suspectName = String(req.query.suspectName || "").trim();
    const shard = normalizeShard(req.query.shard);

    if (!playerName || !suspectName) {
      return res.status(400).json({ error: "본인 닉네임과 저격 의심 닉네임을 모두 입력해주세요." });
    }

    try {
      const [player, suspect] = await Promise.all([
        fetchPlayer(shard, playerName),
        fetchPlayer(shard, suspectName),
      ]);

      if (!player) {
        return res.status(404).json({ error: "조회 중 오류가 발생했습니다. 닉네임과 서버를 다시 확인해주세요." });
      }

      if (!suspect) {
        return res.status(404).json({ error: "조회 중 오류가 발생했습니다. 닉네임과 서버를 다시 확인해주세요." });
      }

      const playerMatchIds = player.relationships?.matches?.data?.map((match) => match.id) || [];
      const suspectMatchIds = suspect.relationships?.matches?.data?.map((match) => match.id) || [];
      const suspectMatchIdSet = new Set(suspectMatchIds);
      const commonMatchIds = playerMatchIds.filter((matchId) => suspectMatchIdSet.has(matchId));
      const [playerMatchRange, suspectMatchRange] = await Promise.all([
        getMatchDateRange(shard, playerMatchIds).catch(() => ({ label: "기간 확인 실패" })),
        getMatchDateRange(shard, suspectMatchIds).catch(() => ({ label: "기간 확인 실패" })),
      ]);

      const commonOutcomes = await mapWithConcurrency(commonMatchIds, 12, async (matchId) => {
        const matchData = await fetchMatch(matchShardForPlayerShard(shard), matchId);
        if (!matchData?.data?.attributes || !Array.isArray(matchData?.included)) throw new Error("매치 데이터 누락");

        const playerParticipant = findParticipantByPlayerId(matchData, player.id);
        const suspectParticipant = findParticipantByPlayerId(matchData, suspect.id);
        if (!playerParticipant || !suspectParticipant) throw new Error("플레이어 데이터 누락");

        const playerRoster = findRosterByParticipantId(matchData, playerParticipant.id);
        const suspectRoster = findRosterByParticipantId(matchData, suspectParticipant.id);
        const participantsById = new Map(matchData.included
          .filter((item) => item.type === "participant")
          .map((participant) => [participant.id, participant]));
        const rosterPlayers = (playerRoster?.relationships?.participants?.data || [])
          .map((participantRef) => participantsById.get(participantRef.id))
          .filter(Boolean);
        const playerStats = playerParticipant.attributes?.stats || {};
        const teamSurvivalSeconds = Math.max(0, ...rosterPlayers.map((participant) => Number(participant.attributes?.stats?.timeSurvived) || 0));

        const attributes = matchData.data.attributes;
        return {
          matchId,
          playedAt: new Date(attributes.createdAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }),
          mapName: MAP_NAMES[attributes.mapName] || attributes.mapName || "알 수 없음",
          mapCode: attributes.mapName,
          matchType: modeText(attributes.matchType),
          gameMode: gameModeText(attributes.gameMode),
          teamRelation: playerRoster?.id && suspectRoster?.id
            ? (playerRoster.id === suspectRoster.id ? "같은 팀" : "다른 팀")
            : "팀 정보 없음",
          teamMembers: rosterPlayers.map((participant) => participant.attributes?.stats?.name).filter(Boolean),
          teamSurvivalSeconds: Math.floor(teamSurvivalSeconds),
          teamRank: Number(playerStats.winPlace) || null,
          kills: Number(playerStats.kills) || 0,
          damageDealt: Number(playerStats.damageDealt) || 0,
          dbnos: Number(playerStats.DBNOs) || 0,
        };
      });
      const commonMatches = commonOutcomes.filter((item) => item.status === "fulfilled").map((item) => item.value).filter(Boolean);
      const failedMatchIds = commonOutcomes.filter((item) => item.status === "rejected").map((item) => item.matchId);

      res.json({
        playerName: player.attributes.name,
        suspectName: suspect.attributes.name,
        shard,
        playerScannedMatches: playerMatchIds.length,
        suspectScannedMatches: suspectMatchIds.length,
        playerMatchRange,
        suspectMatchRange,
        commonMatchCount: commonMatches.length,
        commonCandidateMatches: commonMatchIds.length,
        analyzedCommonMatches: commonMatchIds.length - failedMatchIds.length,
        failedMatches: failedMatchIds.length,
        failedMatchIds,
        matches: commonMatches,
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "저격 의심 조회 중 오류가 발생했습니다. API 제한 또는 일시적인 네트워크 문제일 수 있습니다." });
    }
  });

  app.get("/api/replays/:matchId", async (req, res) => {
    if (!PUBG_API_KEY) {
      return res.status(500).json({ error: "PUBG_API_KEY가 설정되지 않았습니다." });
    }

    const matchId = String(req.params.matchId || "").trim();
    const playerName = String(req.query.playerName || "").trim();
    const shard = normalizeShard(req.query.shard);
    if (!matchId || !playerName) {
      return res.status(400).json({ error: "플레이어 닉네임과 매치 ID를 확인해주세요." });
    }

    try {
      const player = await fetchPlayer(shard, playerName);
      if (!player) {
        return res.status(404).json({ error: "조회 중 오류가 발생했습니다. 닉네임과 서버를 다시 확인해주세요." });
      }
      const analysis = await analyzeMatch(shard, matchId, player.id, player.attributes.name, { includeNoTeamDamage: true });
      if (!analysis) throw new Error("리플레이 데이터를 찾을 수 없습니다.");
      res.json({
        matchId,
        playerName: player.attributes.name,
        mapName: analysis.mapName,
        mapCode: analysis.mapCode,
        replay: analysis.replay,
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "2D 리플레이 데이터를 불러오지 못했습니다." });
    }
  });

  return app;
}

const app = createApp();
export default app;

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`Teamkill website is running at http://localhost:${PORT}`);
  });
}
