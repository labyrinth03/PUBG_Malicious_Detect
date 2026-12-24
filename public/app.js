const form = document.querySelector("#searchForm");
const input = document.querySelector("#playerName");
const sniperForm = document.querySelector("#sniperForm");
const myPlayerInput = document.querySelector("#myPlayerName");
const suspectPlayerInput = document.querySelector("#suspectPlayerName");
const resultSearchForm = document.querySelector("#resultSearchForm");
const resultPlayerInput = document.querySelector("#resultPlayerName");
const sniperResultForm = document.querySelector("#sniperResultForm");
const resultMyPlayerInput = document.querySelector("#resultMyPlayerName");
const resultSuspectPlayerInput = document.querySelector("#resultSuspectPlayerName");
const sniperStatusBox = document.querySelector("#sniperStatus");
const resultStatusBox = document.querySelector("#resultStatus");
const sniperResultStatusBox = document.querySelector("#sniperResultStatus");
const sniperResultsBox = document.querySelector("#sniperResults");
const homeView = document.querySelector("#homeView");
const sniperView = document.querySelector("#sniperView");
const sniperPanel = document.querySelector(".sniper-panel");
const statusBox = document.querySelector("#status");
const introBox = document.querySelector("#intro");
const resultsView = document.querySelector("#resultsView");
const summaryBox = document.querySelector("#summary");
const resultsBox = document.querySelector("#results");
const paginationBox = document.querySelector("#pagination");
const submitButton = form.querySelector("button");
const resultSubmitButton = resultSearchForm.querySelector("button");
const sniperSubmitButton = sniperForm.querySelector("button");
const sniperResultSubmitButton = sniperResultForm.querySelector("button");
const searchTabs = [...document.querySelectorAll("[data-search-tab]")];
const pageSize = 10;
const replayStates = new Map();
const replayRosterObservers = new WeakMap();
const replayMapFiles = {
  Baltic_Main: "Erangel",
  Erangel_Main: "Erangel",
  Desert_Main: "Miramar",
  Savage_Main: "Sanhok",
  DihorOtok_Main: "Vikendi",
  Riviera_Main: "Vikendi",
  Summerland_Main: "Karakin",
  Tiger_Main: "Taego",
  Kiki_Main: "Deston",
  Neon_Main: "Rondo",
  Heaven_Main: "Haven",
};
let currentMatches = [];
let currentSniperPlayerName = "";
let currentSniperShard = "steam";
let currentPage = 1;
let currentFailedMatches = 0;
let currentTotalMatches = 0;
const expandedMatchIds = new Set();
let currentSearchMode = "damage";

function setSearchMode(mode) {
  const isSniper = mode === "sniper";
  currentSearchMode = isSniper ? "sniper" : "damage";
  const damagePanel = document.querySelector("#damage-search");
  damagePanel.hidden = isSniper;
  sniperPanel.hidden = !isSniper;
  for (const tab of searchTabs) {
    const selected = tab.dataset.searchTab === mode;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
}

for (const tab of searchTabs) {
  tab.addEventListener("click", () => setSearchMode(tab.dataset.searchTab));
  tab.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const nextMode = tab.dataset.searchTab === "damage" ? "sniper" : "damage";
    setSearchMode(nextMode);
    searchTabs.find((candidate) => candidate.dataset.searchTab === nextMode)?.focus();
  });
}
setSearchMode("damage");

function setStatus(message, type = "info") {
  statusBox.hidden = false;
  statusBox.className = `status ${type === "error" ? "error" : ""}`;
  statusBox.textContent = message;
}

function clearStatus() {
  statusBox.hidden = true;
  statusBox.textContent = "";
  statusBox.className = "status";
}

function setResultStatus(message, type = "info") {
  resultStatusBox.hidden = false;
  resultStatusBox.className = `status ${type === "error" ? "error" : ""}`;
  resultStatusBox.textContent = message;
}

function clearResultStatus() {
  resultStatusBox.hidden = true;
  resultStatusBox.textContent = "";
  resultStatusBox.className = "status";
}

function setSniperStatus(message, type = "info") {
  sniperStatusBox.hidden = false;
  sniperStatusBox.className = `status ${type === "error" ? "error" : ""}`;
  sniperStatusBox.textContent = message;
}

function clearSniperStatus() {
  sniperStatusBox.hidden = true;
  sniperStatusBox.textContent = "";
  sniperStatusBox.className = "status";
}

function setSniperResultStatus(message, type = "info") {
  sniperResultStatusBox.hidden = false;
  sniperResultStatusBox.className = `status ${type === "error" ? "error" : ""}`;
  sniperResultStatusBox.textContent = message;
}

function clearSniperResultStatus() {
  sniperResultStatusBox.hidden = true;
  sniperResultStatusBox.textContent = "";
  sniperResultStatusBox.className = "status";
}


function formatSurvival(seconds) {
  const minutes = Math.floor(seconds / 60);
  const restSeconds = seconds % 60;
  return `${minutes}분 ${restSeconds}초`;
}

function formatElapsed(seconds) {
  const minutes = Math.floor(seconds / 60);
  const restSeconds = seconds % 60;
  return `${minutes}분 ${restSeconds}초`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function renderMatchReplay(match) {
  if (match.mapCode === "Chimera_Main" || match.replay?.mapCode === "Chimera_Main") {
    return `<section class="match-replay replay-unavailable"><h3 class="match-title">2D 매치 리플레이</h3><p>파라모는 매치마다 지형 배치가 달라 현재 리플레이 지도에서 제외했습니다.</p></section>`;
  }

  const mapFile = replayMapFiles[match.replay?.mapCode];
  if (!mapFile || !match.replay) {
    return `<section class="match-replay replay-unavailable"><h3 class="match-title">2D 매치 리플레이</h3><p>이 매치는 현재 2D 리플레이 지도를 지원하지 않습니다.</p></section>`;
  }

  const replay = match.replay;
  const duration = Math.max(0, Math.ceil(replay.durationSeconds || 0));
  const currentReplayState = replayStates.get(match.matchId);
  const replaySpeed = currentReplayState?.speed || 1;
  const markers = replay.players.map((player) => `
    <span class="replay-player-marker replay-enemy-marker" data-player-marker="${player.markerId}" style="--team-color:${getEnemyTeamColor(player.teamId)}" aria-label="${player.teamId ?? "알 수 없는"}팀 ${escapeHtml(player.name)}">
      <span>${player.teamId ?? "?"}</span>
      <svg class="replay-downed-icon" viewBox="0 0 24 16" aria-hidden="true"><path d="M1 8h5l2-5 3 10 3-7 2 3h7"/></svg>
      <i class="replay-movement-indicator" aria-hidden="true">
        <svg class="movement-plane" viewBox="0 0 20 16"><path d="m1 9 7-2 2-6 2-.5.3 6.1 6.7 1.2v1.5l-6.8.4-.9 5.1-1.5.2-.8-4.8-6.1.4z"/></svg>
        <svg class="movement-car" viewBox="0 0 20 14"><path d="M3 5.2 4.5 2h11l1.5 3.2 2 1.2v5.1h-2.1a2 2 0 0 1-3.8 0H7a2 2 0 0 1-3.8 0H1V6.4l2-1.2ZM5.3 4.5h9.4l-.8-1.3H6.1l-.8 1.3Z"/><circle cx="5.1" cy="10" r="1"/><circle cx="14.9" cy="10" r="1"/></svg>
        <svg class="movement-parachute" viewBox="0 0 20 20"><path d="M2 9a8 6 0 0 1 16 0H2Z"/><path d="m3 9 6 7m8-7-6 7m-1-7v7" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>
        <svg class="movement-glider" viewBox="0 0 20 16"><path d="M1 7 8 5l2-4 2 4 7 2-7 1-2 6-2-6zM9 8h2"/></svg>
        <svg class="movement-motorcycle" viewBox="0 0 20 16"><circle cx="4" cy="12" r="2.5"/><circle cx="16" cy="12" r="2.5"/><path d="m4 12 3-5h4l3 5m-5-5 2-3h3l2 3M7 7l-2-2H3M10 4h2"/></svg>
        <svg class="movement-boat" viewBox="0 0 20 16"><path d="M2 9h16l-3 5H5zM9 2h2v7H9zM11 3l5 5h-5zM2 15q2-2 4 0t4 0 4 0 4 0"/></svg>
        <svg class="movement-armored" viewBox="0 0 20 16"><path d="M2 6h14l2 3v3H2zM5 4h8l2 2H4zM3 13h14M5 13v2m3-2v2m3-2v2m3-2v2M10 6V3h2v3"/></svg>
        <svg class="movement-truck" viewBox="0 0 20 16"><path d="M1 3h11v9H1zM12 6h4l3 3v3h-7zM4 12a2 2 0 1 0 0 .1Zm11 0a2 2 0 1 0 0 .1Z"/></svg>
        <svg class="movement-train" viewBox="0 0 20 16"><path d="M4 1h12a2 2 0 0 1 2 2v9H2V3a2 2 0 0 1 2-2ZM5 3v4h4V3zm6 0v4h4V3zM5 12l-2 3m12-3 2 3M2 9h16"/></svg>
        <svg class="movement-quad" viewBox="0 0 20 16"><circle cx="4" cy="12" r="2"/><circle cx="16" cy="12" r="2"/><path d="M2 9h4l2-3h4l2 3h4v2h-5l-2-2H9l-2 3H4M7 5h5"/></svg>
        <svg class="movement-snowmobile" viewBox="0 0 20 16"><path d="M3 12h13l2 2H4zM5 10l2-5h4l4 5M7 5h4M13 9h3M3 15h14"/></svg>
        <svg class="movement-sportscar" viewBox="0 0 20 16"><circle cx="5" cy="12" r="2"/><circle cx="15" cy="12" r="2"/><path d="M1 10h2l3-4 4-2h4l4 4 2 1v3h-1a2 2 0 0 0-4 0H7a2 2 0 0 0-4 0H1zM7 6l-2 3h10l-2-3z"/></svg>
        <svg class="movement-suv" viewBox="0 0 20 16"><circle cx="5" cy="12" r="2"/><circle cx="15" cy="12" r="2"/><path d="M1 8h2l2-4h9l3 4 2 1v4h-2a2 2 0 0 0-4 0H7a2 2 0 0 0-4 0H1zM6 6h7l2 2H5z"/></svg>
        <svg class="movement-buggy" viewBox="0 0 20 16"><circle cx="4" cy="12" r="2"/><circle cx="16" cy="12" r="2"/><path d="M2 9h16M5 9l2-5h6l3 5M7 4l-2-2m8 2 2-2M8 9v2m4-2v2"/></svg>
        <svg class="movement-bicycle" viewBox="0 0 20 16"><circle cx="4" cy="12" r="3"/><circle cx="16" cy="12" r="3"/><path d="m4 12 4-6 4 6H4l3-4h5l4 4m-7-6H7m4 0h2"/></svg>
        <svg class="movement-tuk" viewBox="0 0 20 16"><circle cx="5" cy="12" r="2"/><circle cx="15" cy="12" r="2"/><path d="M2 7h13l3 3v3h-1a2 2 0 0 0-4 0H7a2 2 0 0 0-4 0H2zM5 7V4h7v3M13 4h2v3"/></svg>
      </i>
      <small class="replay-player-name">${escapeHtml(player.name)}</small>
    </span>
  `).join("");
  const rosterTeams = [];
  const rosterTeamById = new Map();
  for (const player of replay.players) {
    const teamKey = player.teamId === null || player.teamId === undefined ? `unknown-${player.markerId}` : String(player.teamId);
    let team = rosterTeamById.get(teamKey);
    if (!team) {
      team = { id: player.teamId, members: [], isFriendly: player.isFriendly };
      rosterTeamById.set(teamKey, team);
      rosterTeams.push(team);
    }
    team.members.push(player);
  }
  const roster = rosterTeams.map((team) => {
    const teamColor = getEnemyTeamColor(team.id);
    return `
      <section class="replay-team-card" style="--roster-team-color:${teamColor}" data-team-players="${team.members.map((player) => player.markerId).join(",")}" aria-label="${team.id ?? "알 수 없는"}팀">
        <div class="replay-team-badge">${team.id ?? "?"}</div>
        <div class="replay-team-members">
          ${team.members.map((player) => `
            <button class="replay-roster-player" type="button" data-player-roster="${player.markerId}" aria-label="${team.id ?? "알 수 없는"}팀 ${escapeHtml(player.name)} 포커싱">
              <span class="replay-roster-identity">${escapeHtml(player.name)}</span>
              <span class="replay-boost-track" title="부스트 추정치: 아이템 사용 기록을 바탕으로 계산합니다" aria-label="부스트 추정치"><i data-player-boost></i></span>
              <span class="replay-health-track" aria-hidden="true"><i data-player-health></i></span>
            </button>
          `).join("")}
        </div>
      </section>
    `;
  }).join("");

  return `
    <section class="match-replay" data-replay-id="${escapeHtml(match.matchId)}">
      <div class="replay-heading">
        <div><h3 class="match-title">2D 매치 리플레이</h3><p>팀원 위치와 공격 이벤트를 시간대별로 확인합니다. 확대 후 지도를 끌어 이동할 수 있습니다.</p></div>
        <span class="replay-map-name">${escapeHtml(match.mapName)}</span>
      </div>
      <div class="replay-layout">
        <div class="replay-player-roster" aria-label="매치 플레이어 목록">${roster}</div>
        <div class="replay-map" role="group" tabindex="0" aria-label="${escapeHtml(match.mapName)} 플레이어 위치 지도. 좌클릭하면 휠 확대 모드가 활성화됩니다.">
        <div class="replay-map-content">
          <img src="/maps/community-review/${mapFile}.webp" alt="${escapeHtml(match.mapName)} 2D 지도" loading="lazy" draggable="false" />
        </div>
        <div class="replay-zones" aria-hidden="true">
          <div class="replay-blue-overlay" data-replay-blue-overlay></div>
          <div class="replay-zone replay-zone-warning" data-replay-zone="warning"></div>
          <div class="replay-zone replay-zone-safety" data-replay-zone="safety"></div>
          <div class="replay-zone replay-zone-red" data-replay-zone="red"></div>
        </div>
        <svg class="replay-shot-lines" data-replay-shot-lines viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"></svg>
        <div class="replay-supplies" data-replay-supplies aria-label="보급과 플레어 표시"></div>
        <div class="replay-markers">${markers}</div>
        <div class="replay-phase-badge" data-replay-phase-label>자기장 정보 없음</div>
        <div class="replay-status-badge" data-replay-state-label hidden></div>
        <div class="replay-alive-badge" data-replay-alive>생존 0</div>
        <div class="replay-killfeed" data-replay-killfeed aria-label="킬 로그"></div>
        <div class="replay-zoom-controls" aria-label="지도 확대 축소">
          <button type="button" data-replay-zoom="in" aria-label="지도 확대">+</button>
          <button type="button" data-replay-zoom="out" aria-label="지도 축소">−</button>
          <button type="button" data-replay-zoom="reset">초기화</button>
          <label class="replay-speed-control">배속
            <select data-replay-speed aria-label="리플레이 배속">
              ${[0.25, 0.5, 1, 2, 4, 8].map((speed) => `<option value="${speed}" ${speed === replaySpeed ? "selected" : ""}>${speed}배</option>`).join("")}
            </select>
          </label>
        </div>
        <div class="replay-controls">
          <button class="replay-record" type="button" data-replay-record aria-label="리플레이 녹화 시작"><i></i></button>
          <button class="replay-play" type="button" data-replay-play aria-label="리플레이 재생">
            <svg class="replay-play-icon replay-icon-play" viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 3.2a1 1 0 0 1 1.5-.86l9.3 6.8a1.05 1.05 0 0 1 0 1.72L7 17.66a1 1 0 0 1-1.5-.86z"/></svg>
            <svg class="replay-play-icon replay-icon-pause" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 3h4.5v14H4zm7.5 0H16v14h-4.5z"/></svg>
          </button>
          <span class="replay-time" data-replay-current>0분 0초</span>
          <input class="replay-seek" type="range" min="0" max="${duration}" step="0.2" value="0" data-replay-seek aria-label="리플레이 시간" />
          <span class="replay-time">${formatElapsed(duration)}</span>
        </div>
        ${replay.players.every((player) => player.positions.length === 0) ? '<div class="replay-no-positions">이 매치의 팀원 위치 기록을 찾을 수 없습니다.</div>' : ""}
        </div>
      </div>
    </section>
  `;
}

const enemyTeamPalette = (() => {
  // Spread neighbouring team IDs around the full hue wheel.
  const colors = Array.from({ length: 50 }, (_, index) => {
    const hue = (index * 137.508 + 15) % 360;
    const lightness = [49, 61, 42, 70][Math.floor(index / 12) % 4];
    return `hsl(${hue.toFixed(1)} 52% ${lightness}%)`;
  });
  return colors;
})();

function getEnemyTeamColor(teamId) {
  const numericTeamId = Number(teamId);
  const teamIndex = Number.isFinite(numericTeamId) && numericTeamId > 0
    ? Math.floor(numericTeamId - 1) % enemyTeamPalette.length
    : 0;
  return enemyTeamPalette[teamIndex];
}

function formatZoneDuration(seconds) {
  const totalSeconds = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;
}

function inferZoneTiming(zones, changes, phase, startedAt, time) {
  const nextPhase = changes.find((change) => Number.isFinite(change.phase) && change.elapsedSeconds > startedAt);
  const phaseEnd = nextPhase?.elapsedSeconds ?? Infinity;
  const samples = zones.filter((sample) => sample.elapsedSeconds >= startedAt && sample.elapsedSeconds < phaseEnd && sample.safety);
  const moving = (a, b) => Math.abs(a.radius - b.radius) > 1 || Math.hypot(a.x - b.x, a.y - b.y) > 1;
  let firstMove = -1;
  let lastMove = -1;
  for (let i = 1; i < samples.length; i += 1) {
    if (moving(samples[i - 1].safety, samples[i].safety)) {
      if (firstMove < 0) firstMove = i;
      lastMove = i;
    }
  }
  if (firstMove < 0) return null;
  const shrinkStart = samples[firstMove - 1].elapsedSeconds;
  const shrinkEnd = samples[lastMove].elapsedSeconds;
  if (time < shrinkStart) return `페이즈 ${phase} | 대기 약 ${formatZoneDuration(shrinkStart - time)}`;
  if (time <= shrinkEnd) return `페이즈 ${phase} | 축소 약 ${formatZoneDuration(shrinkEnd - time)}`;
  return null;
}

function interpolateZone(samples, time, key) {
  if (!samples?.length) return null;
  let before = null;
  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index];
    if (sample.elapsedSeconds > time) {
      const from = before?.[key];
      const to = sample[key];
      if (!from || !to || !before) return from || null;
      const span = sample.elapsedSeconds - before.elapsedSeconds;
      if (span <= 0) return to;
      const ratio = Math.max(0, Math.min(1, (time - before.elapsedSeconds) / span));
      return {
        x: from.x + (to.x - from.x) * ratio,
        y: from.y + (to.y - from.y) * ratio,
        radius: from.radius + (to.radius - from.radius) * ratio,
      };
    }
    before = sample;
  }
  return before?.[key] || null;
}

function interpolateReplayPosition(positions, time) {
  if (!positions?.length) return null;
  let before = positions[0];
  for (let index = 1; index < positions.length; index += 1) {
    const after = positions[index];
    if (after.elapsedSeconds >= time) {
      if (time <= before.elapsedSeconds) return before;
      const span = after.elapsedSeconds - before.elapsedSeconds;
      if (span <= 0) return after;
      if (replayMovementKind(before.vehicleId) !== replayMovementKind(after.vehicleId)) {
        return time < after.elapsedSeconds ? before : after;
      }
      const ratio = Math.min(1, Math.max(0, (time - before.elapsedSeconds) / span));
      return {
        x: before.x + (after.x - before.x) * ratio,
        y: before.y + (after.y - before.y) * ratio,
        z: Number.isFinite(before.z) && Number.isFinite(after.z) ? before.z + (after.z - before.z) * ratio : (before.z ?? after.z),
        vehicleId: ratio < 0.5 ? before.vehicleId : after.vehicleId,
        vehicleName: ratio < 0.5 ? before.vehicleName : after.vehicleName,
      };
    }
    before = after;
  }
  return before;
}

function replayAircraftPosition(replay, time) {
  const positions = replay.aircraftPositions || [];
  if (!positions.length) return null;
  // Telemetry may record the same plane position for several teammates at nearly
  // the same instant. Keep a single chronological flight path for all riders.
  const ordered = [...positions].sort((a, b) => a.elapsedSeconds - b.elapsedSeconds);
  const samples = [];
  for (const position of ordered) {
    const previous = samples.at(-1);
    if (previous && Math.abs(previous.elapsedSeconds - position.elapsedSeconds) < 0.35) {
      previous.x = (previous.x + position.x) / 2;
      previous.y = (previous.y + position.y) / 2;
      previous.z = Number.isFinite(previous.z) && Number.isFinite(position.z) ? (previous.z + position.z) / 2 : previous.z ?? position.z;
    } else samples.push({ ...position });
  }
  return interpolateReplayPosition(samples, time);
}

function replayPlayerPlaneExitTime(player, replay = null) {
  const aircraftTypes = ["BP_Aircraft_C", "BP_Aircraft", "Aircraft", "Plane"];
  const vehicleLeaveTime = (player.phaseEvents || []).find((event) => event.type === "plane-exit")?.elapsedSeconds;
  if (Number.isFinite(vehicleLeaveTime)) return vehicleLeaveTime;
  const positions = player.positions || [];
  let lastAircraftIndex = -1;
  positions.forEach((position, index) => {
    if (aircraftTypes.some((aircraftType) => String(position.vehicleId || "").includes(aircraftType))) lastAircraftIndex = index;
  });
  if (lastAircraftIndex >= 0 && positions[lastAircraftIndex + 1]) return positions[lastAircraftIndex + 1].elapsedSeconds;
  const aircraftPathEnd = Math.max(...(replay?.aircraftPositions || []).map((position) => Number(position.elapsedSeconds)).filter(Number.isFinite), -Infinity);
  return Number.isFinite(aircraftPathEnd) ? aircraftPathEnd : null;
}

function replayPlayerHasFreshPositionAfterPlaneExit(player, time, planeExitTime) {
  if (!Number.isFinite(planeExitTime) || time < planeExitTime) return true;
  const positions = player.positions || [];
  const latestPosition = [...positions].reverse().find((position) => position.elapsedSeconds <= time);
  if (!latestPosition || latestPosition.elapsedSeconds < planeExitTime) return false;
  if (replayMovementKind(latestPosition.vehicleId) === "aircraft") return false;
  // Interpolate across recorded samples even when telemetry has gaps longer
  // than eight seconds. Only expire a position after the final sample.
  if (positions.some((position) => position.elapsedSeconds > time && replayMovementKind(position.vehicleId) !== "aircraft")) return true;
  return time - latestPosition.elapsedSeconds <= 8;
}

function replayLifeState(player, time) {
  let latest = null;
  for (const lifeEvent of player.lifeEvents || []) {
    if (lifeEvent.elapsedSeconds > time) break;
    latest = lifeEvent;
  }
  return latest;
}

function replayPlayerHealth(player, time) {
  let health = 100;
  for (const sample of player.healthEvents || []) {
    if (sample.elapsedSeconds > time) break;
    health = sample.health;
  }
  return Math.max(0, Math.min(100, Number(health) || 0));
}

function replayPlayerBoost(player, time) {
  if (!Array.isArray(player.boostEvents)) return null;
  const lifeState = replayLifeState(player, time);
  if (lifeState?.type === "downed" || lifeState?.type === "death") return 0;
  let resetTime = -Infinity;
  for (const event of player.lifeEvents || []) {
    if (event.elapsedSeconds > time) break;
    if (event.type === "downed" || event.type === "death") resetTime = event.elapsedSeconds;
  }
  let boost = 0;
  let previousTime = 0;
  for (const event of player.boostEvents) {
    if (event.elapsedSeconds > time) break;
    if (event.elapsedSeconds <= resetTime) continue;
    boost = Math.max(0, boost - Math.max(0, event.elapsedSeconds - previousTime) / 3);
    boost = Math.min(100, boost + event.amount);
    previousTime = event.elapsedSeconds;
  }
  return Math.max(0, boost - Math.max(0, time - previousTime) / 3);
}

function replaySupplyMarkers(replay, time) {
  if (!replay._supplyTimeline) {
    const markers = [];
    const pending = [];
    for (const event of replay.supplyEvents || []) {
      if (event.type === "flare") {
        const zoneSample = [...(replay.zones || [])].reverse().find((sample) => sample.elapsedSeconds <= event.elapsedSeconds && event.elapsedSeconds - sample.elapsedSeconds <= 30 && sample.warning && sample.warning.radius > 0);
        const zone = zoneSample?.warning;
        const predicted = zone ? (Math.hypot(event.location.x - zone.x, event.location.y - zone.y) <= zone.radius ? "crate" : "brdm") : null;
        markers.push({ type: "flare", start: event.elapsedSeconds, location: event.location, name: event.playerName, predicted });
      } else if (event.type === "spawn") {
        const marker = { type: /brdm/i.test(event.packageId) ? "brdm" : "crate", start: event.elapsedSeconds, location: event.location, packageId: event.packageId, uniqueId: event.packageUniqueId };
        markers.push(marker);
        pending.push(marker);
      } else if (event.type === "land") {
        let best = null;
        let bestDistance = Infinity;
        for (const candidate of pending) {
          const age = event.elapsedSeconds - candidate.start;
          if (age < 0 || age > 180) continue;
          if (candidate.uniqueId != null && event.packageUniqueId != null && candidate.uniqueId !== event.packageUniqueId) continue;
          if (candidate.packageId && event.packageId && candidate.packageId !== event.packageId) continue;
          const distance = Math.hypot(candidate.location.x - event.location.x, candidate.location.y - event.location.y);
          if (distance < 25000 && distance < bestDistance) { best = candidate; bestDistance = distance; }
        }
        if (best) {
          best.landedAt = event.elapsedSeconds;
          best.landedLocation = event.location;
          pending.splice(pending.indexOf(best), 1);
        } else {
          markers.push({ type: /brdm/i.test(event.packageId) ? "brdm" : "crate", start: event.elapsedSeconds, landedAt: event.elapsedSeconds, location: event.location, landedLocation: event.location });
        }
      }
    }
    replay._supplyTimeline = markers;
  }
  return replay._supplyTimeline.filter((marker) => time >= marker.start && (marker.type !== "flare" || time < marker.start + 60) && (marker.type !== "brdm" || marker.landedAt == null || time < marker.landedAt)).map((marker) => {
    if (marker.landedAt == null || !marker.landedLocation || time >= marker.landedAt) return { ...marker, location: marker.landedLocation && time >= marker.landedAt ? marker.landedLocation : marker.location, airborne: marker.type !== "flare" && marker.landedAt == null };
    const ratio = Math.max(0, Math.min(1, (time - marker.start) / (marker.landedAt - marker.start)));
    return { ...marker, location: { x: marker.location.x + (marker.landedLocation.x - marker.location.x) * ratio, y: marker.location.y + (marker.landedLocation.y - marker.location.y) * ratio }, airborne: true };
  });
}

function setReplayPlaybackButton(button, playing) {
  if (!button) return;
  button.classList.toggle("is-playing", playing);
  button.setAttribute("aria-label", playing ? "리플레이 일시정지" : "리플레이 재생");
}

function downloadReplayRecording(blob, matchId) {
  if (!blob?.size) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `pubg-sus-replay-${String(matchId).slice(-8)}.webm`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function startReplayRecording(root, match, button) {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
    alert("이 브라우저에서는 리플레이 녹화를 지원하지 않습니다.");
    return;
  }
  let stream;
  button.disabled = true;
  try {
    const map = root.querySelector(".replay-map");
    const image = map.querySelector(".replay-map-content img");
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1080;
    const ctx = canvas.getContext("2d");
    stream = canvas.captureStream(30);
    const render = () => {
      if (!button.classList.contains("is-recording")) return;
      const size = map.clientWidth || 1;
      const scale = 1080 / size;
      const state = replayStates.get(match.matchId) || {};
      const zoom = state.zoom || 1;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(image, size / 2 + (state.panX || 0) - size * zoom / 2, size / 2 + (state.panY || 0) - size * zoom / 2, size * zoom, size * zoom);
      const pos = (el) => [parseFloat(el.style.left) * size / 100, parseFloat(el.style.top) * size / 100];
      const safety = map.querySelector('[data-replay-zone="safety"]');
      if (safety && !safety.hidden) {
        const [x, y] = pos(safety); ctx.fillStyle = 'rgba(20,90,235,.6)'; ctx.beginPath(); ctx.rect(0, 0, size, size); ctx.arc(x, y, parseFloat(safety.style.width) / 2, 0, Math.PI * 2, true); ctx.fill('evenodd');
      }
      for (const type of ['warning', 'red']) {
        const zone = map.querySelector(`[data-replay-zone="${type}"]`);
        if (!zone || zone.hidden) continue;
        const [x, y] = pos(zone); ctx.beginPath(); ctx.arc(x, y, parseFloat(zone.style.width) / 2, 0, Math.PI * 2);
        if (type === 'warning') { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); } else { ctx.fillStyle = 'rgba(255,35,35,.5)'; ctx.fill(); }
      }
      for (const line of map.querySelectorAll('.replay-shot-line')) {
        ctx.beginPath(); ctx.moveTo(Number(line.getAttribute('x1')) * size / 100, Number(line.getAttribute('y1')) * size / 100); ctx.lineTo(Number(line.getAttribute('x2')) * size / 100, Number(line.getAttribute('y2')) * size / 100); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
      }
      for (const marker of map.querySelectorAll('.replay-supply-marker')) {
        const [x, y] = pos(marker);
        ctx.fillStyle = '#18232d'; ctx.fillRect(x - 13, y - 13, 26, 26);
        ctx.strokeStyle = '#fff'; ctx.strokeRect(x - 13, y - 13, 26, 26);
        ctx.fillStyle = marker.classList.contains('is-flare') ? '#ff5959' : marker.classList.contains('is-brdm') ? '#7ce5a7' : '#f7c744';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 10px sans-serif';
        ctx.fillText(marker.classList.contains('is-flare') ? 'F' : marker.classList.contains('is-brdm') ? 'B' : '▣', x, y);
        if (marker.classList.contains('is-airborne')) { ctx.beginPath(); ctx.arc(x, y - 13, 8, Math.PI, 0); ctx.stroke(); }
      }
      for (const marker of map.querySelectorAll('[data-player-marker]')) {
        if (marker.hidden) continue;
        const [x, y] = pos(marker); ctx.beginPath(); ctx.arc(x, y, 10, 0, 2 * Math.PI); ctx.fillStyle = getComputedStyle(marker).backgroundColor; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = '#111'; ctx.font = 'bold 8px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(marker.classList.contains('is-downed') ? '♥' : marker.firstElementChild.textContent, x, y);
        const name = marker.querySelector('.replay-player-name')?.textContent || ''; ctx.font = 'bold 9px sans-serif'; const width = ctx.measureText(name).width + 8; ctx.fillStyle = '#111d'; ctx.fillRect(x - width / 2, y + 12, width, 13); ctx.fillStyle = '#fff'; ctx.fillText(name, x, y + 18);
      }
      ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = 'bold 12px sans-serif';
      for (const [selector, x, y] of [['[data-replay-phase-label]', 10, 10], ['[data-replay-alive]', size - 70, 10], ['[data-replay-state-label]', size / 2 - 30, 10]]) { const label = map.querySelector(selector); if (!label || label.hidden) continue; ctx.fillStyle = '#111d'; ctx.fillRect(x, y, ctx.measureText(label.textContent).width + 12, 20); ctx.fillStyle = '#fff'; ctx.fillText(label.textContent, x + 6, y + 4); }
      let feedY = 40;
      for (const item of map.querySelectorAll('.replay-killfeed-item')) {
        const names = item.querySelectorAll('.replay-killfeed-name');
        const text = `${item.querySelector('.replay-killfeed-status')?.textContent || ''} ${names[0]?.textContent || ''}  ${item.querySelector('.replay-killfeed-icon')?.dataset.weapon || ''}  ${names[1]?.textContent || ''}`;
        ctx.fillStyle = item.classList.contains('is-teamkill') ? '#651922' : '#111d'; ctx.fillRect(10, feedY, ctx.measureText(text).width + 12, 20); ctx.fillStyle = '#fff'; ctx.fillText(text, 16, feedY + 4); feedY += 23;
      }
      requestAnimationFrame(render);
    };
    const type = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((item) => MediaRecorder.isTypeSupported(item));
    if (!type) throw new Error("WebM 녹화를 지원하지 않습니다.");
    const recorder = new MediaRecorder(stream, { mimeType: type });
    const chunks = [];
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.onstop = () => {
      downloadReplayRecording(new Blob(chunks, { type: recorder.mimeType }), match.matchId);
      stream.getTracks().forEach((item) => item.stop());
      button.classList.remove("is-recording");
      button.setAttribute("aria-label", "리플레이 녹화 시작");
      button._recorder = null;
    };
    recorder.start(250);
    button.classList.add("is-recording");
    render();
    button.setAttribute("aria-label", "녹화 정지 및 다운로드");
    button._recorder = recorder;
  } catch (error) {
    stream?.getTracks().forEach((track) => track.stop());
    alert("녹화를 시작하지 못했습니다. 지도가 완전히 로드된 뒤 다시 시도해 주세요.");
  } finally {
    button.disabled = false;
  }
}

function updateReplay(root, match, state) {
  const replay = match.replay;
  const time = state.time;
  const replayMap = root.querySelector(".replay-map");
  const playerRoster = root.querySelector(".replay-player-roster");
  if (replayMap && playerRoster) {
    const syncRosterHeight = () => {
      const mapHeight = replayMap.getBoundingClientRect().height;
      if (mapHeight > 0) {
        playerRoster.style.height = `${mapHeight}px`;
        playerRoster.style.maxHeight = `${mapHeight}px`;
      }
    };
    syncRosterHeight();
    if (!replayRosterObservers.has(root) && typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(syncRosterHeight);
      observer.observe(replayMap);
      replayRosterObservers.set(root, observer);
    }
  }
  const seek = root.querySelector("[data-replay-seek]");
  const current = root.querySelector("[data-replay-current]");
  if (!seek || !current) return;
  seek.value = String(time);
  current.textContent = formatElapsed(Math.floor(time));
  const aliveBadge = root.querySelector("[data-replay-alive]");
  if (aliveBadge) aliveBadge.textContent = `생존 ${replay.players.filter((player) => replayLifeState(player, time)?.type !== "death").length}`;
  for (const player of replay.players) {
    const rosterRow = root.querySelector(`[data-player-roster="${player.markerId}"]`);
    if (!rosterRow) continue;
    const lifeState = replayLifeState(player, time);
    const health = rosterRow.querySelector("[data-player-health]");
    if (health) health.style.width = `${lifeState?.type === "downed" || lifeState?.type === "death" ? 100 : replayPlayerHealth(player, time)}%`;
    const boost = rosterRow.querySelector("[data-player-boost]");
    const boostValue = replayPlayerBoost(player, time);
    if (boost) boost.style.width = `${lifeState?.type === "death" ? 0 : boostValue ?? 0}%`;
    const boostTrack = boost?.parentElement;
    if (boostTrack) {
      const label = boostValue === null ? "부스트 기록을 사용할 수 없습니다" : `부스트 추정치 약 ${Math.round(boostValue)}%`;
      boostTrack.title = label;
      boostTrack.setAttribute("aria-label", label);
    }
    rosterRow.classList.toggle("is-downed", lifeState?.type === "downed");
    rosterRow.classList.toggle("is-dead", lifeState?.type === "death");
  }
  if (playerRoster) {
    const playerById = new Map(replay.players.map((player) => [String(player.markerId), player]));
    for (const card of playerRoster.querySelectorAll("[data-team-players]")) {
      const players = card.dataset.teamPlayers.split(",").map((id) => playerById.get(id)).filter(Boolean);
      const eliminated = players.length > 0 && players.every((player) => replayLifeState(player, time)?.type === "death");
      card.style.order = eliminated ? "1" : "0";
      card.classList.toggle("is-eliminated", eliminated);
    }
  }
  root.style.setProperty("--replay-zoom", String(state.zoom || 1));
  root.style.setProperty("--replay-pan-x", `${state.panX || 0}px`);
  root.style.setProperty("--replay-pan-y", `${state.panY || 0}px`);
  const speedSelect = root.querySelector("[data-replay-speed]");
  if (speedSelect && speedSelect.value !== String(state.speed || 1)) speedSelect.value = String(state.speed || 1);
  const map = root.querySelector(".replay-map");
  const mapWidth = map.clientWidth || 1;
  const mapHeight = map.clientHeight || 1;
  const zoom = state.zoom || 1;
  const followedPlayer = replay.players.find((player) => player.markerId === state.followPlayerMarker);
  const followedExitTime = followedPlayer && replayPlayerPlaneExitTime(followedPlayer, replay);
  const followedLocation = followedPlayer && Number.isFinite(followedExitTime) && time < followedExitTime
    ? replayAircraftPosition(replay, time) || interpolateReplayPosition(followedPlayer.positions, time)
    : followedPlayer && replayPlayerHasFreshPositionAfterPlaneExit(followedPlayer, time, followedExitTime)
      ? interpolateReplayPosition(followedPlayer.positions, time)
      : null;
  if (followedLocation && !state.drag) {
    const maxPanX = mapWidth * (zoom - 1) / 2;
    const maxPanY = mapHeight * (zoom - 1) / 2;
    state.panX = Math.max(-maxPanX, Math.min(maxPanX, (50 - followedLocation.x / replay.mapSizeCm * 100) * zoom / 100 * mapWidth));
    state.panY = Math.max(-maxPanY, Math.min(maxPanY, (50 - followedLocation.y / replay.mapSizeCm * 100) * zoom / 100 * mapHeight));
  }
  root.style.setProperty("--replay-pan-x", `${state.panX || 0}px`);
  root.style.setProperty("--replay-pan-y", `${state.panY || 0}px`);
  const mapXPercent = (x) => 50 + (x / replay.mapSizeCm * 100 - 50) * zoom + (state.panX || 0) / mapWidth * 100;
  const mapYPercent = (y) => 50 + (y / replay.mapSizeCm * 100 - 50) * zoom + (state.panY || 0) / mapHeight * 100;
  const supplyLayer = root.querySelector("[data-replay-supplies]");
  if (supplyLayer) {
    const icons = {
      flare: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h11l3 3-2 3h-3l-2 7H6l1-7H3zM16 5l2-3 1 3 3 1-3 1-1 3-2-3-3-1z"/></svg>',
      crate: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h18v13H3zM2 4h20v4H2z"/><path d="M8 8v12m8-12v12M3 13h18" fill="none" stroke="#19212a" stroke-width="1.5"/></svg>',
      brdm: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h15l3 4v5h-2a2 2 0 0 1-4 0H9a2 2 0 0 1-4 0H3zM6 6h9l3 3H5zM11 6V4h2v2z"/></svg>',
    };
    supplyLayer.innerHTML = replaySupplyMarkers(replay, time).map((marker) => {
      const predicted = marker.predicted === "crate" ? " · 보급상자 호출 예상" : marker.predicted === "brdm" ? " · BRDM 호출 예상" : " · 호출 종류 확인 불가";
      const description = marker.type === "flare" ? `플레어건 사용${marker.name ? `: ${marker.name}` : ""}${predicted} (호출 성공 여부 미확인)` : marker.type === "brdm" ? "BRDM 낙하" : marker.airborne ? "보급상자 낙하 중" : "보급상자 착지";
      const predictionLabel = marker.type === "flare" && marker.predicted ? (marker.predicted === "crate" ? "보급 예상" : "BRDM 예상") : "";
      return `<span class="replay-supply-marker is-${marker.type}${marker.airborne ? " is-airborne" : ""}" style="left:${mapXPercent(marker.location.x)}%;top:${mapYPercent(marker.location.y)}%" title="${escapeHtml(description)}" aria-label="${escapeHtml(description)}">${icons[marker.type]}${predictionLabel ? `<small>${predictionLabel}</small>` : ""}</span>`;
    }).join("");
  }
  let zoneSample = null;
  for (const sample of replay.zones || []) {
    if (sample.elapsedSeconds > time) break;
    zoneSample = sample;
  }
  const currentSafety = interpolateZone(replay.zones, time, "safety");
  const blueOverlay = root.querySelector("[data-replay-blue-overlay]");
  if (blueOverlay && currentSafety) {
    const radius = Math.max(0, currentSafety.radius * 2 / replay.mapSizeCm * mapWidth * zoom / 2);
    blueOverlay.hidden = false;
    blueOverlay.style.setProperty("--zone-x", `${mapXPercent(currentSafety.x)}%`);
    blueOverlay.style.setProperty("--zone-y", `${mapYPercent(currentSafety.y)}%`);
    blueOverlay.style.setProperty("--zone-radius", `${radius}px`);
  } else if (blueOverlay) {
    blueOverlay.hidden = true;
  }
  for (const type of ["warning", "safety", "red"]) {
    const circle = root.querySelector(`[data-replay-zone="${type}"]`);
    // The warning ring represents the next phase and should snap to each new phase.
    // The safety zone follows the interpolated position used by the blue overlay.
    const zone = type === "warning"
      ? zoneSample?.warning
      : type === "red" ? zoneSample?.redZone : currentSafety;
    if (!circle || !zone) {
      if (circle) circle.hidden = true;
      continue;
    }
    circle.hidden = false;
    circle.style.left = `${mapXPercent(zone.x)}%`;
    circle.style.top = `${mapYPercent(zone.y)}%`;
    const diameter = Math.max(0, zone.radius * 2 / replay.mapSizeCm * mapWidth * zoom);
    circle.style.width = `${diameter}px`;
    circle.style.height = `${diameter}px`;
  }
  const phaseLabel = root.querySelector("[data-replay-phase-label]");
  if (phaseLabel) {
    let currentPhase = null;
    let phaseStartedAt = 0;
    for (const change of replay.phases?.changes || []) {
      if (change.elapsedSeconds > time) break;
      if (!Number.isFinite(change.phase)) continue;
      currentPhase = change.phase;
      phaseStartedAt = change.elapsedSeconds;
    }
    // PUBG custom options use zero-based phaseNum; LogPhaseChange starts at phase 1.
    const phaseIndex = Math.max(0, Number(currentPhase) - 1);
    const phaseOptionsList = replay.zonePhaseOptions || [];
    const phaseOptions = phaseOptionsList.find((option) => Number(option.phaseNum ?? option.phase) === Number(currentPhase) - 1)
      || phaseOptionsList.find((option) => Number(option.phaseNum ?? option.phase) === Number(currentPhase))
      || phaseOptionsList[phaseIndex]
      // Some telemetry versions omit the last phase number or use a one-based index.
      // Keep late-game phase timing available from the final configured zone entry.
      || (phaseIndex >= phaseOptionsList.length ? phaseOptionsList.at(-1) : null);
    if (currentPhase !== null && phaseOptions) {
      const elapsedInPhase = Math.max(0, time - phaseStartedAt);
      const warningDuration = Math.max(0, Number(phaseOptions.warningDuration ?? phaseOptions.startDelay) || 0);
      const releaseDuration = Math.max(0, Number(phaseOptions.releaseDuration) || 0);
      phaseLabel.textContent = elapsedInPhase < warningDuration
        ? `페이즈 ${currentPhase} | 대기 ${formatZoneDuration(warningDuration - elapsedInPhase)}`
        : `페이즈 ${currentPhase} | 축소 ${formatZoneDuration(Math.max(0, releaseDuration - (elapsedInPhase - warningDuration)))}`;
    } else phaseLabel.textContent = currentPhase !== null
      ? inferZoneTiming(replay.zones || [], replay.phases?.changes || [], currentPhase, phaseStartedAt, time) || `페이즈 ${currentPhase} | 시간 정보 없음`
      : zoneSample ? "자기장 위치" : "자기장 정보 없음";
  }
  const stateLabel = root.querySelector("[data-replay-state-label]");
  if (stateLabel) {
    const phases = replay.phases || {};
    const landedAt = Number.isFinite(phases.landing) ? phases.landing : null;
    let currentState = "";
    if (Number.isFinite(phases.planeExit) && time >= phases.planeExit && (landedAt === null || time < landedAt)) {
      currentState = "낙하";
    } else if (Number.isFinite(phases.plane) && time >= phases.plane && (!Number.isFinite(phases.planeExit) || time < phases.planeExit)) {
      currentState = "비행기 탑승";
    } else if (!Number.isFinite(phases.plane) || time < phases.plane) {
      currentState = "대기실";
    }
    stateLabel.textContent = currentState;
    stateLabel.hidden = !currentState;
  }

  const killfeed = root.querySelector("[data-replay-killfeed]");
  if (killfeed) {
    const visibleKillEvents = (replay.killEvents || []).filter((event) => event.elapsedSeconds <= time).slice(-5).reverse();
    const signature = visibleKillEvents.map((event) => `${event.type}:${event.elapsedSeconds}:${event.weaponCode}:${event.attackerName}:${event.victimName}`).join("|");
    if (killfeed.dataset.signature !== signature) {
      killfeed.dataset.signature = signature;
      killfeed.innerHTML = visibleKillEvents.map((event) => `
        <div class="replay-killfeed-item ${event.type === "down" ? "is-down" : "is-kill"} ${event.isTeamkill ? "is-teamkill" : ""}" data-replay-kill-event data-replay-time="${event.elapsedSeconds}" data-attacker-marker="${event.attackerMarkerId ?? ""}" role="button" tabindex="0" aria-label="${event.isTeamkill ? "팀킬, " : ""}${event.attackerName}의 ${event.type === "down" ? "기절" : "처치"} 로그">
          <span class="replay-killfeed-status">${event.isTeamkill ? "팀킬" : event.type === "down" ? "기절" : "처치"}</span>
          <span class="replay-killfeed-name">${escapeHtml(event.attackerName)}</span>
          ${renderReplayWeaponIcon(event)}
          <span class="replay-killfeed-name">${escapeHtml(event.victimName)}</span>
        </div>
      `).join("");
      killfeed.querySelectorAll(".replay-killfeed-icon img").forEach((image) => image.addEventListener("error", () => {
        const icon = image.closest(".replay-killfeed-icon");
        if (!icon) return;
        image.remove();
        icon.insertAdjacentHTML("beforeend", replayWeaponIcon(icon.dataset.weapon, icon.dataset.weaponCode));
      }, { once: true }));
    }
  }

  const activeEvents = replay.events.filter((event) => time >= event.elapsedSeconds && time - event.elapsedSeconds <= 0.9);
  const shotLines = root.querySelector("[data-replay-shot-lines]");
  if (shotLines) {
    shotLines.innerHTML = activeEvents
      .filter((event) => event.attackerLocation && event.victimLocation)
      .slice(-12)
      .map((event) => {
        const startX = mapXPercent(event.attackerLocation.x);
        const startY = mapYPercent(event.attackerLocation.y);
        const endX = mapXPercent(event.victimLocation.x);
        const endY = mapYPercent(event.victimLocation.y);
        return `<line class="replay-shot-line-shadow" x1="${startX}" y1="${startY}" x2="${endX}" y2="${endY}"/><line class="replay-shot-line" x1="${startX}" y1="${startY}" x2="${endX}" y2="${endY}"/>`;
      })
      .join("");
  }
  const pulseBySlot = new Map();
  for (const event of activeEvents) {
    if (event.type === "friendly") {
      pulseBySlot.set(event.attackerSlot, "friendly");
      if (event.victimSlot) pulseBySlot.set(event.victimSlot, "friendly");
    } else if (event.type === "enemy" && pulseBySlot.get(event.attackerSlot) !== "friendly") {
      pulseBySlot.set(event.attackerSlot, "enemy");
    }
  }

  for (const player of replay.players) {
    const marker = root.querySelector(`[data-player-marker="${player.markerId}"]`);
    if (!marker) continue;
    const lifeState = replayLifeState(player, time);
    const isDead = lifeState?.type === "death";
    const isFocusedKillAttacker = state.focusedKillTime !== undefined
      && state.followPlayerMarker === player.markerId
      && time >= state.focusedKillTime;
    if (isDead && !isFocusedKillAttacker) {
      marker.hidden = true;
      continue;
    }
    const isDowned = lifeState?.type === "downed";
    const isDownedPulse = isDowned && time >= lifeState.elapsedSeconds && time - lifeState.elapsedSeconds <= 0.9;
    const planeExitTime = replayPlayerPlaneExitTime(player, replay);
    if (!replayPlayerHasFreshPositionAfterPlaneExit(player, time, planeExitTime)) {
      marker.hidden = true;
      continue;
    }
    const location = Number.isFinite(planeExitTime) && time < planeExitTime
      ? replayAircraftPosition(replay, time) || interpolateReplayPosition(player.positions, time)
      : interpolateReplayPosition(player.positions, time);
    if (!location) {
      marker.hidden = true;
      continue;
    }
    marker.hidden = false;
    marker.style.left = `${mapXPercent(location.x)}%`;
    marker.style.top = `${mapYPercent(location.y)}%`;
    const exitedPlane = Number.isFinite(planeExitTime) && time >= planeExitTime;
    const movementLocation = exitedPlane && replayMovementKind(location.vehicleId) === "aircraft"
      ? { ...location, vehicleId: null }
      : location;
    const movementType = Number.isFinite(planeExitTime) && time < planeExitTime
      ? "aircraft"
      : replayMovementType(player, time, replay, movementLocation);
    marker.classList.toggle("is-aircraft", movementType === "aircraft");
    marker.classList.toggle("is-glider", movementType === "glider");
    marker.classList.toggle("is-in-vehicle", ["vehicle", "motorcycle", "boat", "armored", "truck", "train", "quad", "snowmobile", "sportscar", "suv", "buggy", "bicycle", "tuk"].includes(movementType));
    marker.classList.toggle("is-generic-vehicle", movementType === "vehicle");
    marker.classList.toggle("is-motorcycle", movementType === "motorcycle");
    marker.classList.toggle("is-boat", movementType === "boat");
    marker.classList.toggle("is-armored", movementType === "armored");
    marker.classList.toggle("is-truck", movementType === "truck");
    marker.classList.toggle("is-train", movementType === "train");
    marker.classList.toggle("is-quad", movementType === "quad");
    marker.classList.toggle("is-snowmobile", movementType === "snowmobile");
    marker.classList.toggle("is-sportscar", movementType === "sportscar");
    marker.classList.toggle("is-suv", movementType === "suv");
    marker.classList.toggle("is-buggy", movementType === "buggy");
    marker.classList.toggle("is-bicycle", movementType === "bicycle");
    marker.classList.toggle("is-tuk", movementType === "tuk");
    marker.classList.toggle("is-parachuting", movementType === "parachute");
    marker.title = movementType === "vehicle" ? location.vehicleName || "이동수단 탑승 중"
      : movementType === "aircraft" ? "비행기 탑승 중"
        : movementType === "glider" ? "모터 글라이더 탑승 중"
          : ["vehicle", "motorcycle", "boat", "armored", "truck", "train", "quad", "snowmobile", "sportscar", "suv", "buggy", "bicycle", "tuk"].includes(movementType) ? location.vehicleName || "이동수단 탑승 중"
        : movementType === "parachute" ? "낙하산 강하 중" : player.name;
    marker.classList.toggle("is-downed", isDowned);
    marker.classList.toggle("downed-hit-pulse", isDownedPulse);
    marker.classList.toggle("pulse-friendly", !isDowned && player.isFriendly && pulseBySlot.get(player.slot) === "friendly");
    marker.classList.toggle("pulse-enemy", !isDowned && player.isFriendly && pulseBySlot.get(player.slot) === "enemy");
  }

}

function replayWeaponIconKind(weapon, weaponCode = "") {
  const code = String(weaponCode || "");
  const value = String(weapon || "");
  if (/Emergency[_-]?Cover|Cover[_-]?Flare/i.test(code) || /emergency cover|긴급\s*엄폐/i.test(value)) return "weapon-throwable throwable-cover-flare";
  if (/Bluezonebomb|BlueZone.*Grenade|Bz.*Grenade/i.test(code) || /bluezone grenade|bz grenade/i.test(value)) return "weapon-throwable throwable-bluezone";
  if (/ProjStickyGrenade|Sticky.*Projectile/i.test(code) || /sticky bomb/i.test(value)) return "weapon-throwable throwable-sticky";
  if (/ProjC4|C4.*Projectile/i.test(code) || /\bc4\b/i.test(value)) return "weapon-throwable throwable-c4";
  if (/Mortar_Projectile|Mortar.*Projectile/i.test(code)) return "weapon-throwable throwable-mortar";
  if (/ProjGrenade|Grenade.*Projectile/i.test(code)) return "weapon-throwable throwable-frag";
  if (/ProjMolotov|MolotovFire|FireEffectController|JerryCanFire|IncendiaryDebuff/i.test(code)) return "weapon-throwable throwable-molotov";
  if (/ProjIncendiary|Incendiary.*Projectile/i.test(code)) return "weapon-throwable throwable-incendiary";
  if (/PanzerFaust.*Projectile/i.test(code)) return "weapon-throwable throwable-panzer";
  if (/Smoke.*Grenade|ProjSmoke|SmokeBomb/i.test(code) || /smoke grenade/i.test(value)) return "weapon-throwable throwable-smoke";
  if (/Stun.*Grenade|Flash.*Grenade|ProjStun/i.test(code) || /stun grenade|flashbang/i.test(value)) return "weapon-throwable throwable-stun";
  if (/Decoy.*Grenade|ProjDecoy/i.test(code) || /decoy grenade/i.test(value)) return "weapon-throwable throwable-decoy";
  if (/Weap(Pan|Machete|Sickle|Cowbar)/i.test(code)) return "weapon-melee";
  if (/Proj|Projectile/i.test(code) && !/^Weap/i.test(code)) return "weapon-special";
  if (/^(none|unknown|알 수 없음)$/i.test(value)) return "weapon-unknown";
  if (/bluezone grenade|bz grenade/i.test(value)) return "weapon-throwable throwable-bluezone";
  if (/smoke grenade/i.test(value)) return "weapon-throwable throwable-smoke";
  if (/stun grenade|flashbang/i.test(value)) return "weapon-throwable throwable-stun";
  if (/decoy grenade/i.test(value)) return "weapon-throwable throwable-decoy";
  if (/frag grenade|fragmentation grenade/i.test(value)) return "weapon-throwable throwable-frag";
  if (/molotov/i.test(value)) return "weapon-throwable throwable-molotov";
  if (/incendiary/i.test(value)) return "weapon-throwable throwable-incendiary";
  if (/sticky bomb/i.test(value)) return "weapon-throwable throwable-sticky";
  if (/c4/i.test(value)) return "weapon-throwable throwable-c4";
  if (/mortar/i.test(value)) return "weapon-throwable throwable-mortar";
  if (/panzerfaust/i.test(value)) return "weapon-throwable throwable-panzer";
  if (/dacia|uaz|mirado|buggy|motorcycle|motorbike|scooter|quad|rony|zima|van|porter|tukshai|coupe|brdm|truck|boat|aquarail|snowmobile|glider|vehicle/i.test(value)) return "weapon-vehicle";
  if (/grenade|molotov|c4|explosive|panzerfaust|bluezone|redzone/i.test(value)) return "weapon-special";
  if (/pan|machete|crowbar|sickle|melee/i.test(value)) return "weapon-melee";
  if (/unknown|알 수 없음/i.test(value)) return "weapon-unknown";
  return "weapon-firearm";
}

function replayWeaponIcon(weapon, weaponCode = "") {
  const code = String(weaponCode || "");
  const kind = replayWeaponIconKind(weapon, code);
  if (/WeapJS9_C/i.test(code)) {
    return '<svg viewBox="0 0 20 16" aria-hidden="true"><path d="M1 7h5l2-3h5l1 2h3l2 2v2h-5l-2-1h-3l-2 3H8l1-3H1zM14 5V2h2v4M4 10h3l-1 4H4z"/></svg>';
  }
  if (kind.includes("weapon-throwable")) {
    const icons = {
      "throwable-frag": '<path d="M8 4h8v2l2 1.5v2.2a6 6 0 0 1 1.4 3.8 7.4 7.4 0 0 1-14.8 0A6 6 0 0 1 6 9.7V7.5L8 6z"/><path d="M7 2h9v2H7zm0 7h10M5.8 12h12.4M6 15h12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><path d="M15 4h3l2 2-1 1h-4z"/>',
      "throwable-molotov": '<path d="M8 19h8v-2.1c0-1.4-1.1-2.3-1.6-3.5V8h-1V5H10v3H9.6v5.4c-.5 1.2-1.6 2.1-1.6 3.5z"/><path d="M10 5V3h4v2zm1-2c-.8-1 1-1.6 1-3 .8 1 1.4 1.8 1 3"/>',
      "throwable-incendiary": '<path d="M8 19h8v-2.1c0-1.4-1.1-2.3-1.6-3.5V8h-1V5H10v3H9.6v5.4c-.5 1.2-1.6 2.1-1.6 3.5z"/><path d="M10 5V3h4v2zm1-2c-.8-1 1-1.6 1-3 .8 1 1.4 1.8 1 3"/><path d="M4 8q-2 2 0 4m16-4q2 2 0 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
      "throwable-c4": '<path d="M5 5h14v12H5zM8 3h8v2H8zM8 17h8v2H8z"/><path d="M8 8h2v2H8zm6 0h2v2h-2zm-6 4h8v2H8z" fill="#171b1f"/>',
      "throwable-sticky": '<path d="M4 6h16v11H4zM7 3h10v3H7zM7 17h10v2H7z"/><path d="M7 9h2v5H7zm4 0h2v5h-2zm4 0h2v5h-2z" fill="#171b1f"/><path d="M18 3l3-2v3l-3 2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
      "throwable-panzer": '<path d="M2 7h12v5H2zM14 8h7v3h-7zM5 12h4v5H5zM3 17h8v2H3z"/><path d="M17 5l2-3 2 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
      "throwable-mortar": '<path d="M6 2h5l3 9 5 2-1 2H9L5 5H3V3h3zM2 16h18v2H2zM5 18v2m12-2v2"/>',
      "throwable-bluezone": '<path d="M12 2a7 7 0 0 1 7 7v2l2 2v3H3v-3l2-2V9a7 7 0 0 1 7-7zM9 16h6v2H9z"/><path d="M8 6q4-3 8 0M7 9q5-4 10 0" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
      "throwable-smoke": '<path d="M7 5h10v12H7zM9 2h6v3H9zM9 17h6v2H9z"/><path d="M10 8h4v6h-4z" fill="#171b1f"/><path d="M5 4q-2-2 0-3m14 3q2-2 0-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
      "throwable-stun": '<path d="M8 3h8v2l2 2v9l-2 2H8l-2-2V7l2-2zM9 1h6v2H9z"/><path d="M8 8h8M8 11h8M8 14h8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
      "throwable-decoy": '<path d="M8 4h8v2l2 1.5v2.2a6 6 0 0 1 1.4 3.8 7.4 7.4 0 0 1-14.8 0A6 6 0 0 1 6 9.7V7.5L8 6zM7 2h9v2H7z"/><path d="M4 6 2 4m18 2 2-2M3 11H1m22 0h-2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
    };
    const key = [...Object.keys(icons)].find((name) => kind.includes(name));
    return `<svg viewBox="0 0 24 20" aria-hidden="true">${icons[key] || icons["throwable-frag"]}</svg>`;
  }
  const paths = {
    "weapon-firearm": "M2 8h8l2-2h3v2l3 1v2h-5l-2-1h-3l-2 3H8l1-3H2zM13 7V4h2v3",
    "weapon-special": "M4 3h12v8H4zM7 1h6v2H7zM8 11h4v2H8zM9 13h2v2H9z",
    "weapon-melee": "M2 12 13 2l4 1-10 10-2 2zM13 2l3-1 2 2-1 3-3-1z",
    "weapon-vehicle": "M2 7h2l2-4h8l2 4h2v5h-2a2 2 0 0 1-4 0H8a2 2 0 0 1-4 0H2zM6 6h8l-1-2H7z",
    "weapon-unknown": "M3 6h14v5H3zM6 11h3v4H6zM14 4h2v2h-2z",
  };
  return `<svg viewBox="0 0 20 16" aria-hidden="true"><path d="${paths[kind]}"/></svg>`;
}

function renderReplayWeaponIcon(event) {
  const weapon = String(event.weapon || "");
  const weaponCode = String(event.weaponCode || "");
  const iconUrl = replayWeaponIconUrl(weapon, weaponCode);
  return `<span class="replay-killfeed-icon ${replayWeaponIconKind(weapon, weaponCode)}" data-weapon="${escapeHtml(weapon)}" data-weapon-code="${escapeHtml(weaponCode)}" title="${escapeHtml(weapon)}" aria-label="${escapeHtml(weapon)}">${iconUrl ? `<img src="${iconUrl}" alt="" loading="lazy" />` : replayWeaponIcon(weapon, weaponCode)}</span>`;
}

function replayWeaponIconUrl(weapon, weaponCode = "") {
  const code = String(weaponCode || "");
  const kind = replayWeaponIconKind(weapon, code);
  const throwableImages = {
    "throwable-frag": "frag",
    "throwable-bluezone": "bluezone",
    "throwable-molotov": "molotov",
    "throwable-incendiary": "molotov",
    "throwable-sticky": "sticky",
    "throwable-c4": "c4",
    "throwable-cover-flare": "cover-flare",
  };
  if (kind.includes("weapon-throwable")) {
    const image = Object.entries(throwableImages).find(([key]) => kind.split(" ").includes(key));
    return image ? `/assets/throwable-silhouettes/${image[1]}.png` : "";
  }
  if (!code || /^(none|unknown)$/i.test(code)) return "/assets/pubg-icons/Killfeed/Death.png";
  if (/WeapTurret_KillTruck_Main_C/i.test(code)) return "/assets/pubg-icons/Killfeed/Kill_Truck_Turret.png";
  const aliases = {
    WeapBerylM762_C: "BerylM762",
    WeapM762_C: "BerylM762",
    WeapDuncansHK416_C: "HK416",
    WeapLunchmeatsAK47_C: "AK47",
    WeapJuliesKar98k_C: "Kar98k",
    WeapMadsQBU88_C: "QBU88",
    WeapMosinNagant_C: "Mosin",
    WeapWin94_C: "Win1894",
    WeapPanProjectile_C: "Pan",
    WeapMacheteProjectile_C: "Machete",
    WeapCowbarProjectile_C: "Cowbar",
    WeapSickleProjectile_C: "Sickle",
    WeapPanzerFaust100M1_C: "PanzerFaust100M",
    WeapCrossbow_1_C: "Crossbow",
  };
  if (/^(beryl|m762)$/i.test(String(weapon || "").trim())) {
    return "/assets/pubg-icons/Weapon/Main/Item_Weapon_BerylM762_C.png";
  }
  if (/^Weap/i.test(code)) {
    if (/WeapJS9_C/i.test(code)) return "";
    const model = aliases[code] || (/Projectile/i.test(code) ? "" : code.replace(/^Weap/i, "").replace(/_C$/, ""));
    if (!model) return "";
    const handguns = new Set(["DesertEagle", "FlareGun", "G18", "M1911", "M9", "NagantM1895", "Rhino", "Sawnoff", "vz61Skorpion"]);
    const melee = new Set(["Cowbar", "Machete", "Pan", "Sickle"]);
    const folder = melee.has(model) ? "Melee" : handguns.has(model) ? "Handgun" : "Main";
    return `/assets/pubg-icons/Weapon/${folder}/Item_Weapon_${model}_C.png`;
  }
  if (/battle royale|battleRoyale|bluezone|bluezonebomb/i.test(code)) return "/assets/pubg-icons/Killfeed/Bluezone.png";
  if (/redzone/i.test(code)) return "/assets/pubg-icons/Killfeed/Redzone.png";
  if (/blackzone/i.test(code)) return "/assets/pubg-icons/Killfeed/Blackzone.png";
  if (/drown|decreasebreath/i.test(code)) return "/assets/pubg-icons/Killfeed/Drown.png";
  if (/fall/i.test(code)) return "/assets/pubg-icons/Killfeed/Fall.png";
  if (/ferry|cargoShip/i.test(code)) return "/assets/pubg-icons/Killfeed/Ferry.png";
  if (/train/i.test(code)) return "/assets/pubg-icons/Killfeed/Train.png";
  if (/killtruck|kill_truck/i.test(code)) return "/assets/pubg-icons/Killfeed/Kill_Truck.png";
  if (/^(BP_ATV|BP_BRDM|BP_Bear|BP_Bicycle|BP_Blanc|BP_Coupe|BP_Dirtbike|BP_M_Rony|BP_Mirado|BP_Motorbike|BP_Motorglider|BP_Niva|BP_PickupTruck|BP_PonyCoupe|BP_Porter|BP_Scooter|BP_Snowbike|BP_Snowmobile|BP_TukTuk|BP_Van|Boat|PG117|AquaRail|Buggy|Dacia|Uaz|AirBoat|BP_LootTruck)/i.test(code)
    || /vehicle|dacia|uaz|mirado|buggy|motorcycle|boat|glider|truck|tukshai/i.test(weapon)) {
    return "/assets/pubg-icons/Killfeed/Vehicle.png";
  }
  if (/player|pawn/i.test(code) || /punch/i.test(weapon)) return "/assets/pubg-icons/Killfeed/Punch.png";
  return "/assets/pubg-icons/Killfeed/Death.png";
}

function replayMovementKind(vehicleId) {
  const value = String(vehicleId || "");
  if (/parachute/i.test(value)) return "parachute";
  if (/motorglider|glider/i.test(value)) return "glider";
  if (/aircraft|airplane|plane|bp_aircraft/i.test(value)) return "aircraft";
  if (/train/i.test(value)) return "train";
  if (/boat|aquarail|pg117|airboat/i.test(value)) return "boat";
  if (/motorbike|motorcycle|scooter|dirtbike/i.test(value)) return "motorcycle";
  if (/snowmobile|snowbike/i.test(value)) return "snowmobile";
  if (/atv|quad/i.test(value)) return "quad";
  if (/brdm|armored/i.test(value)) return "armored";
  if (/pickup|porter|van|truck|loottruck/i.test(value)) return "truck";
  if (/bicycle/i.test(value)) return "bicycle";
  if (/buggy/i.test(value)) return "buggy";
  if (/tuktuk|tukshai/i.test(value)) return "tuk";
  if (/mirado|coupe|pony/i.test(value)) return "sportscar";
  if (/uaz|niva|blanc/i.test(value)) return "suv";
  return value && !/^(none|invalid)$/i.test(value) ? "vehicle" : "none";
}

function replayMovementType(player, time, replay, location) {
  const vehicleId = String(location.vehicleId || "");
  const vehicleKind = replayMovementKind(vehicleId);
  if (vehicleKind !== "none") return vehicleKind;
  const landedAt = (player.phaseEvents || []).find((event) => event.type === "landed")?.elapsedSeconds;
  if (!Number.isFinite(replay.phases?.planeExit) || time < replay.phases.planeExit || (Number.isFinite(landedAt) && time >= landedAt)) return "none";
  if (!Number.isFinite(location.z)) return "none";
  const positions = player.positions || [];
  let before = positions[0];
  let after = null;
  for (const position of positions) {
    if (position.elapsedSeconds <= time) before = position;
    else { after = position; break; }
  }
  if (!before || !after || !Number.isFinite(before.z) || !Number.isFinite(after.z)) return "none";
  const span = after.elapsedSeconds - before.elapsedSeconds;
  if (span <= 0) return "none";
  const verticalSpeed = (before.z - after.z) / span;
  return before.z > after.z && verticalSpeed > 0 && verticalSpeed < 2800 && location.z > 2500 ? "parachute" : "none";
}

function getSelectedShard(targetForm) {
  return new FormData(targetForm).get("shard") || "steam";
}

function setSelectedShard(targetForm, shard) {
  const value = shard || "steam";
  const option = targetForm.querySelector(`input[name="shard"][value="${value}"]`);
  if (option) option.checked = true;
}

function renderSummary(data) {
  summaryBox.innerHTML = `
    <div>
      <strong>${escapeHtml(data.playerName)}</strong>
      <span class="summary-label">검색 플레이어 · ${escapeHtml(data.shard.toUpperCase())}</span>
    </div>
    <div class="total-matches-summary">
      <strong>${data.totalMatches}</strong>
      <span class="summary-label">전체 ${data.totalMatches} 매치 조회</span>
    </div>
    <div>
      <strong>${data.teamKillMatches}</strong>
      <span class="summary-label">아군에게 데미지를 입힌 매치</span>
    </div>
  `;
}

function renderSniperResults(data) {
  const matches = data.matches
    .map((match) => {
      const teamMembers = match.teamMembers?.length ? match.teamMembers : [data.playerName];
      return `
      <article class="sniper-match">
        <button class="sniper-match-toggle" type="button" data-sniper-match-id="${escapeHtml(match.matchId)}" aria-expanded="false">
          <div class="sniper-match-heading">
            <div>
              <strong>${escapeHtml(match.playedAt)} · ${escapeHtml(match.mapName)}</strong>
              <span>${escapeHtml(match.teamRelation)} · ${escapeHtml(match.matchType)} · ${escapeHtml(match.gameMode)}</span>
            </div>
            <code>${escapeHtml(match.matchId)}</code>
            <span class="sniper-match-open-icon" aria-hidden="true">2D 리플레이 보기　＋</span>
          </div>
          <div class="sniper-match-members"><span>팀원 (본인 포함)</span><strong>${teamMembers.map(escapeHtml).join(" · ")}</strong></div>
          <div class="sniper-match-stats">
            <div><span>팀 순위</span><strong>${match.teamRank ? `${match.teamRank}위` : "기록 없음"}</strong></div>
            <div><span>팀 생존시간</span><strong>${formatSurvival(match.teamSurvivalSeconds)}</strong></div>
            <div><span>킬</span><strong>${match.kills ?? 0}</strong></div>
            <div><span>입힌 피해</span><strong>${Number(match.damageDealt || 0).toFixed(1)}</strong></div>
            <div><span>기절</span><strong>${match.dbnos ?? 0}</strong></div>
          </div>
        </button>
        <div class="sniper-match-detail" data-sniper-match-detail="${escapeHtml(match.matchId)}" hidden></div>
      </article>
    `;
    })
    .join("");

  for (const match of currentMatches) stopReplayAnimation(match.matchId);
  currentMatches = data.matches;
  currentSniperPlayerName = data.playerName;
  currentSniperShard = data.shard;
  sniperResultsBox.innerHTML = `
    <p class="detail-note">두 플레이어가 함께 참가한 공통 매치 ${data.commonMatchCount}개입니다. 같은 팀으로 참가한 매치도 포함합니다.${data.failedMatches > 0 ? ` ${data.failedMatches}개 매치는 분석하지 못했습니다.` : ""}</p>
    <div class="sniper-summary">
      <div>
        <strong>${data.commonMatchCount}</strong>
        <span>일치하는 매치</span>
      </div>
      <div>
        <strong>${data.playerScannedMatches} <small>(${escapeHtml(data.playerMatchRange.label)})</small></strong>
        <span>${escapeHtml(data.playerName)} 조회 매치 · ${escapeHtml(data.shard.toUpperCase())}</span>
      </div>
      <div>
        <strong>${data.suspectScannedMatches} <small>(${escapeHtml(data.suspectMatchRange.label)})</small></strong>
        <span>${escapeHtml(data.suspectName)} 조회 매치 · ${escapeHtml(data.shard.toUpperCase())}</span>
      </div>
    </div>
    <div class="sniper-list">
      ${matches || `<div class="empty">${data.failedMatches > 0 ? "일부 매치 분석에 실패했습니다. 함께 참가한 매치 정보를 확인할 수 없습니다." : "두 플레이어가 함께 참가한 공통 매치가 없습니다."}</div>`}
    </div>
  `;
}

function stopReplayAnimation(matchId) {
  const recordButton = [...document.querySelectorAll("[data-replay-id]")].find((root) => root.dataset.replayId === matchId)?.querySelector("[data-replay-record]");
  if (recordButton?._recorder?.state === "recording") recordButton._recorder.stop();
  const state = replayStates.get(matchId);
  if (state?.frameId) cancelAnimationFrame(state.frameId);
  if (state) {
    state.frameId = null;
    state.playing = false;
  }
  replayStates.delete(matchId);
}

async function openSniperReplay(card, match) {
  const detail = card.querySelector(".sniper-match-detail");
  if (!detail || detail.dataset.loaded === "true" || detail.dataset.loading === "true") return;

  const requestToken = `${Date.now()}-${Math.random()}`;
  detail.dataset.requestToken = requestToken;
  detail.dataset.loading = "true";
  detail.innerHTML = '<p class="sniper-replay-loading">2D 리플레이 데이터를 불러오는 중입니다.</p>';
  const params = new URLSearchParams({ playerName: currentSniperPlayerName, shard: currentSniperShard });

  try {
    const response = await fetch(`/api/replays/${encodeURIComponent(match.matchId)}?${params.toString()}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "2D 리플레이를 불러오지 못했습니다.");
    if (!detail.isConnected || detail.hidden || detail.dataset.requestToken !== requestToken) return;
    Object.assign(match, { mapName: data.mapName, mapCode: data.mapCode, replay: data.replay });
    detail.innerHTML = renderMatchReplay(match);
    detail.dataset.loaded = "true";
    initializeReplayMaps(detail, [match]);
  } catch (error) {
    if (detail.isConnected && !detail.hidden && detail.dataset.requestToken === requestToken) {
      detail.innerHTML = `<p class="sniper-replay-loading is-error">${escapeHtml(error.message)}</p>`;
    }
  } finally {
    if (detail.dataset.requestToken === requestToken) {
      delete detail.dataset.requestToken;
      delete detail.dataset.loading;
    }
  }
}

sniperResultsBox.addEventListener("click", async (event) => {
  const toggle = event.target.closest(".sniper-match-toggle");
  if (!toggle) return;

  const card = toggle.closest(".sniper-match");
  const matchId = toggle.dataset.sniperMatchId;
  const isOpen = toggle.getAttribute("aria-expanded") === "true";
  for (const otherCard of sniperResultsBox.querySelectorAll(".sniper-match")) {
    if (otherCard === card) continue;
    const otherToggle = otherCard.querySelector(".sniper-match-toggle");
    const otherDetail = otherCard.querySelector(".sniper-match-detail");
    const otherMatchId = otherToggle?.dataset.sniperMatchId;
    otherToggle?.setAttribute("aria-expanded", "false");
    otherCard.querySelector(".sniper-match-open-icon").textContent = "2D 리플레이 보기　＋";
    otherDetail.hidden = true;
    otherDetail.innerHTML = "";
    delete otherDetail.dataset.loaded;
    delete otherDetail.dataset.loading;
    delete otherDetail.dataset.requestToken;
    stopReplayAnimation(otherMatchId);
  }

  const detail = card.querySelector(".sniper-match-detail");
  if (isOpen) {
    toggle.setAttribute("aria-expanded", "false");
    card.querySelector(".sniper-match-open-icon").textContent = "2D 리플레이 보기　＋";
    detail.hidden = true;
    detail.innerHTML = "";
    delete detail.dataset.loaded;
    delete detail.dataset.loading;
    delete detail.dataset.requestToken;
    stopReplayAnimation(matchId);
    return;
  }

  toggle.setAttribute("aria-expanded", "true");
  card.querySelector(".sniper-match-open-icon").textContent = "접기　−";
  detail.hidden = false;
  const match = currentMatches.find((item) => item.matchId === matchId);
  if (match) await openSniperReplay(card, match);
});

function renderPagination(totalPages) {
  if (totalPages <= 1) {
    paginationBox.innerHTML = "";
    return;
  }

  const buttons = [];
  const pageWindow = 5;
  const windowStart = Math.floor((currentPage - 1) / pageWindow) * pageWindow + 1;
  const windowEnd = Math.min(windowStart + pageWindow - 1, totalPages);

  for (let page = windowStart; page <= windowEnd; page += 1) {
    buttons.push(`
      <button class="page-button ${page === currentPage ? "active" : ""}" type="button" data-page="${page}">
        ${page}
      </button>
    `);
  }

  buttons.push(`
    <button class="page-button" type="button" data-page="${Math.min(currentPage + 1, totalPages)}" ${currentPage === totalPages ? "disabled" : ""}>
      &gt;
    </button>
  `);

  paginationBox.innerHTML = buttons.join("");
}

function renderCurrentPage() {
  const totalPages = Math.max(1, Math.ceil(currentMatches.length / pageSize));
  currentPage = Math.min(Math.max(currentPage, 1), totalPages);
  const start = (currentPage - 1) * pageSize;
  const pageMatches = currentMatches.slice(start, start + pageSize);

  renderMatches(pageMatches);
  renderPagination(currentMatches.length === 0 ? 0 : totalPages);
}

function renderMatches(matches) {
  if (matches.length === 0) {
    if (currentTotalMatches === 0) {
      resultsBox.innerHTML = `<div class="empty">선택한 서버에서 PUBG API가 제공하는 최근 매치 기록이 없습니다. 닉네임과 서버를 확인해주세요. 조회 가능한 매치 목록은 최근 14일 기록으로 제한됩니다.</div>`;
      return;
    }
    resultsBox.innerHTML = `<div class="empty">${currentFailedMatches > 0 ? "일부 매치 분석에 실패했습니다. 분석에 성공한 매치에서는 아군 피해가 발견되지 않았습니다." : "분석한 매치에서 아군 피해가 발견되지 않았습니다."}</div>`;
    return;
  }

  resultsBox.innerHTML = matches
    .map((match) => {
      const teamMembers = match.teamMembers.length > 0 ? match.teamMembers.map(escapeHtml).join(", ") : "없음";
      const teamWeapons = match.teamDamageByWeapon
        .map((item) => `
          <li>
            <span>${escapeHtml(item.weapon)}</span>
            <span>${item.damage.toFixed(1)}</span>
          </li>
        `)
        .join("");
      const teamDamageTimeline = [
        ...match.teamDamageDetails.map((item) => ({
          elapsedSeconds: item.elapsedSeconds,
          attackerName: match.playerName,
          victimName: item.victimName,
          weapon: item.weapon,
          damage: item.damage,
        })),
        ...match.teammateReturnDamageDetails.map((item) => ({
          elapsedSeconds: item.elapsedSeconds,
          attackerName: item.attackerName,
          victimName: match.playerName,
          weapon: item.weapon,
          damage: item.damage,
        })),
      ]
        .sort((a, b) => a.elapsedSeconds - b.elapsedSeconds)
        .map((item) => `
          <div class="team-damage-row" data-replay-time="${item.elapsedSeconds}" role="button" tabindex="0" aria-label="${formatElapsed(item.elapsedSeconds)} 피해 이벤트를 리플레이에서 보기">
            <span>${formatElapsed(item.elapsedSeconds)}</span>
            <span class="timeline-attacker">${escapeHtml(item.attackerName)}</span>
            <span>${escapeHtml(item.victimName)}</span>
            <span>${escapeHtml(item.weapon)}</span>
            <strong>${item.damage.toFixed(1)}</strong>
          </div>
        `)
        .join("");
      const selfWeapons = match.selfDamageByWeapon
        .map((item) => `
          <li>
            <span>${escapeHtml(item.weapon)}</span>
            <span>${item.damage.toFixed(1)}</span>
          </li>
        `)
        .join("");
      const allWeapons = match.damageByWeapon
        .map((item) => `
          <li>
            <span>${escapeHtml(item.weapon)}</span>
            <span>${item.damage.toFixed(1)}</span>
          </li>
        `)
        .join("");
      const damageComparison = `공식 적 피해 + 자기 피해 + 아군 피해: ${match.accountedDamage.toFixed(1)} / telemetry 합계: ${match.totalWeaponDamage.toFixed(1)} / 차이(telemetry − 합산): ${match.damageDifference.toFixed(1)}`;
      const isExpanded = expandedMatchIds.has(match.matchId);
      const damagedTeammates = [...new Set(match.teamDamageDetails.map((item) => item.victimName))].map(escapeHtml).join(", ");
      const attackers = (match.teammateDamageAttackers || []).map(escapeHtml).join(", ") || "없음";
      const receivedDamage = match.teammateDamageReceived;

      return `
        <article class="match-card ${isExpanded ? "expanded" : ""}">
          <header class="match-head match-toggle" data-match-id="${escapeHtml(match.matchId)}" role="button" tabindex="0" aria-expanded="${isExpanded}">
            <div class="match-overview-mode"><strong>${escapeHtml(match.teamType)} (${escapeHtml(match.matchType)})</strong><span>${escapeHtml(match.playedAt)}</span></div>
            <div class="match-overview-map"><strong>${escapeHtml(match.mapName)}</strong><span>맵</span></div>
            <div class="match-overview-numbers"><div><strong>${match.kills ?? "-"}</strong><span>킬</span></div><div><strong>${match.officialDamage.toFixed(1)}</strong><span>딜량</span></div><div><strong>${match.assists ?? "-"}</strong><span>어시스트</span></div></div>
            <div class="match-overview-team"><span>함께한 팀원</span><strong>${[match.playerName, ...match.teamMembers].map(escapeHtml).join(", ")}</strong></div>
            <div class="match-overview-damage"><div><span>피해 입은 아군</span><strong>${damagedTeammates || "없음"}</strong><small>아군에게 입힌 데미지 <b>${match.teamKillDamage.toFixed(1)}</b></small></div><div><span>피해 입힌 아군</span><strong>${attackers}</strong><small>아군에게 입은 데미지 <b>${Number.isFinite(receivedDamage) ? receivedDamage.toFixed(1) : "확인 불가"}</b></small></div></div>
            <span class="match-overview-expand" aria-hidden="true">${isExpanded ? "접기" : "상세"} <span>⌄</span></span>
          </header>
          <div class="match-detail" ${isExpanded ? "" : "hidden"}>
            <div class="match-body">
              <dl class="detail-list">
                <div><dt>매치 ID</dt><dd>${escapeHtml(match.matchId)}</dd></div>
                <div><dt>순위</dt><dd>${match.rank}</dd></div>
                <div><dt>팀 생존시간</dt><dd>${formatSurvival(match.teamSurvivalSeconds)}</dd></div>
                <div><dt>팀원</dt><dd>${teamMembers}</dd></div>
                <div><dt>킬 / 어시 / 기절</dt><dd>${match.kills} / ${match.assists} / ${match.dbnos}</dd></div>
                <div><dt>적에게 입힌 데미지</dt><dd>${match.officialDamage.toFixed(1)}</dd></div>
                <div><dt>본인에게 입힌 데미지</dt><dd>${match.selfDamage.toFixed(1)}</dd></div>
                <div><dt>아군에게 입힌 데미지</dt><dd><span class="danger-value">${match.teamKillDamage.toFixed(1)}</span></dd></div>
                <div><dt>전체 공격수단 합계</dt><dd>${damageComparison}</dd></div>
              </dl>
              <div class="weapon-columns">
                <div>
                  <h3 class="match-title">아군 피해 공격수단</h3>
                  <ul class="weapon-list">${teamWeapons}</ul>
                </div>
                <div>
                  <h3 class="match-title">본인 피해 공격수단</h3>
                  <ul class="weapon-list">${selfWeapons || "<li><span>기록 없음</span><span>0.0</span></li>"}</ul>
                </div>
                <div>
                  <h3 class="match-title">전체 공격수단</h3>
                  <ul class="weapon-list">${allWeapons}</ul>
                </div>
              </div>
            </div>
            ${renderMatchReplay(match)}
            <section class="team-damage-detail">
              <h3 class="match-title">아군 피해 타임라인</h3>
              <p class="detail-note">받은 피해는 해당 팀원에게 처음 피해를 준 시각 이후의 기록만 포함합니다. 고의성이나 보복 여부를 판정하지 않습니다.</p>
              <div class="team-damage-grid">
                <div class="team-damage-header">시간</div>
                <div class="team-damage-header">가해 플레이어</div>
                <div class="team-damage-header">피해 플레이어</div>
                <div class="team-damage-header">공격수단</div>
                <div class="team-damage-header">데미지</div>
                ${teamDamageTimeline}
              </div>
            </section>
          </div>
        </article>
      `;
    })
    .join("");

  initializeReplayMaps(resultsBox, matches);
}

function initializeReplayMaps(container, matches) {
  for (const root of container.querySelectorAll(".match-replay[data-replay-id]")) {
    const match = matches.find((item) => item.matchId === root.dataset.replayId);
    if (!match?.replay) continue;
    if (root.closest(".match-detail")?.hidden) continue;
    const state = replayStates.get(match.matchId) || { time: 0, playing: false, frameId: null, lastFrame: null, zoom: 2, panX: 0, panY: 0, speed: 1 };
    if (!state.initialized) {
      const searchPlayer = match.replay.players.find((player) => player.isSearchPlayer);
      state.followPlayerMarker = searchPlayer?.markerId;
      state.zoom = 2;
      state.time = match.replay.phases?.plane ?? match.replay.phases?.lobby ?? 0;
      const location = searchPlayer && interpolateReplayPosition(searchPlayer.positions, state.time);
      const map = root.querySelector(".replay-map");
      if (location && map.clientWidth && map.clientHeight) {
        state.panX = (50 - location.x / match.replay.mapSizeCm * 100) * state.zoom / 100 * map.clientWidth;
        state.panY = (50 - location.y / match.replay.mapSizeCm * 100) * state.zoom / 100 * map.clientHeight;
        const maxPanX = map.clientWidth * (state.zoom - 1) / 2;
        const maxPanY = map.clientHeight * (state.zoom - 1) / 2;
        state.panX = Math.max(-maxPanX, Math.min(maxPanX, state.panX));
        state.panY = Math.max(-maxPanY, Math.min(maxPanY, state.panY));
      }
      state.initialized = true;
    }
    if (state.frameId) cancelAnimationFrame(state.frameId);
    state.playing = false;
    state.frameId = null;
    state.lastFrame = null;
    state.time = Math.min(state.time, match.replay.durationSeconds || 0);
    replayStates.set(match.matchId, state);
    updateReplay(root, match, state);
  }
}

async function runTeamkillSearch(playerName, shard, options) {
  if (!playerName) return;

  for (const match of currentMatches) stopReplayAnimation(match.matchId);
  options.submitButton.disabled = true;
  if (options.fromHome) {
    introBox.hidden = true;
    sniperPanel.hidden = true;
    clearSniperStatus();
    resultsView.hidden = true;
  }
  resultsBox.innerHTML = "";
  paginationBox.innerHTML = "";
  summaryBox.innerHTML = "";
  options.setStatus("조회 중입니다. 시간이 다소 오래 걸릴 수 있습니다.");

  try {
    const params = new URLSearchParams({ shard });
    const response = await fetch(`/api/teamkills/${encodeURIComponent(playerName)}?${params.toString()}`);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "조회에 실패했습니다.");
    }

    options.clearStatus();
    renderSummary(data);
    resultPlayerInput.value = data.playerName;
    setSelectedShard(resultSearchForm, data.shard);
    currentMatches = data.matches;
    currentFailedMatches = data.failedMatches;
    currentTotalMatches = data.totalMatches;
    currentPage = 1;
    expandedMatchIds.clear();
    if (options.updateUrl !== false) {
      const nextUrl = new URL(window.location.href);
      nextUrl.search = new URLSearchParams({ view: "teamkills", player: data.playerName, shard: data.shard }).toString();
      if (`${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}` !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
        window.history.pushState({ view: "teamkills" }, "", nextUrl);
      }
    }
    document.body.classList.add("results-page");
    homeView.hidden = true;
    sniperView.hidden = true;
    resultsView.hidden = false;
    renderCurrentPage();
  } catch (error) {
    if (options.fromHome) {
      introBox.hidden = false;
      setSearchMode(currentSearchMode);
      resultsView.hidden = true;
    }
    resultsBox.innerHTML = "";
    paginationBox.innerHTML = "";
    options.setStatus(error.message, "error");
  } finally {
    options.submitButton.disabled = false;
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  await runTeamkillSearch(input.value.trim(), getSelectedShard(form), {
    submitButton,
    setStatus,
    clearStatus,
    fromHome: true,
  });
});

resultSearchForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  await runTeamkillSearch(resultPlayerInput.value.trim(), getSelectedShard(resultSearchForm), {
    submitButton: resultSubmitButton,
    setStatus: setResultStatus,
    clearStatus: clearResultStatus,
    fromHome: false,
  });
});

function restoreTeamkillViewFromUrl() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("view") === "teamkills" && params.get("player")) {
    const playerName = params.get("player").trim();
    const shard = params.get("shard") || "steam";
    input.value = playerName;
    resultPlayerInput.value = playerName;
    setSelectedShard(form, shard);
    setSelectedShard(resultSearchForm, shard);
    runTeamkillSearch(playerName, shard, {
      submitButton,
      setStatus,
      clearStatus,
      fromHome: true,
      updateUrl: false,
    });
    return;
  }
  document.body.classList.remove("results-page");
  resultsView.hidden = true;
  homeView.hidden = false;
  sniperView.hidden = true;
}

window.addEventListener("popstate", restoreTeamkillViewFromUrl);
restoreTeamkillViewFromUrl();

async function runSniperSearch(playerName, suspectName, shard, options) {
  if (!playerName || !suspectName) return;

  options.submitButton.disabled = true;
  sniperResultsBox.innerHTML = "";
  if (options.hideSniperView) {
    sniperView.hidden = true;
  }
  options.setStatus("두 플레이어의 공통 매치를 확인 중입니다.");

  try {
    const params = new URLSearchParams({ playerName, suspectName, shard });
    const response = await fetch(`/api/sniper-check?${params.toString()}`);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "저격 의심 조회에 실패했습니다.");
    }

    options.clearStatus();
    clearSniperResultStatus();
    resultMyPlayerInput.value = data.playerName;
    resultSuspectPlayerInput.value = data.suspectName;
    setSelectedShard(sniperResultForm, data.shard);
    document.body.classList.add("results-page");
    homeView.hidden = true;
    resultsView.hidden = true;
    sniperView.hidden = false;
    renderSniperResults(data);
    sniperView.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    sniperResultsBox.innerHTML = "";
    options.setStatus(error.message, "error");
  } finally {
    options.submitButton.disabled = false;
  }
}

sniperForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  await runSniperSearch(myPlayerInput.value.trim(), suspectPlayerInput.value.trim(), getSelectedShard(sniperForm), {
    submitButton: sniperSubmitButton,
    setStatus: setSniperStatus,
    clearStatus: clearSniperStatus,
    hideSniperView: true,
  });
});

sniperResultForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  await runSniperSearch(resultMyPlayerInput.value.trim(), resultSuspectPlayerInput.value.trim(), getSelectedShard(sniperResultForm), {
    submitButton: sniperResultSubmitButton,
    setStatus: setSniperResultStatus,
    clearStatus: clearSniperResultStatus,
    hideSniperView: false,
  });
});

paginationBox.addEventListener("click", (event) => {
  const button = event.target.closest("[data-page]");
  if (!button || button.disabled) return;

  currentPage = Number(button.dataset.page);
  renderCurrentPage();
  resultsView.scrollIntoView({ behavior: "smooth", block: "start" });
});

document.addEventListener("click", (event) => {
  const recordButton = event.target.closest("[data-replay-record]");
  if (recordButton) {
    const root = recordButton.closest(".match-replay");
    const match = currentMatches.find((item) => item.matchId === root?.dataset.replayId);
    if (recordButton._recorder?.state === "recording") recordButton._recorder.stop();
    else if (match?.replay && root) startReplayRecording(root, match, recordButton);
    return;
  }
  const rosterContainer = event.target.closest(".replay-player-roster");
  if (rosterContainer?.dataset.suppressClick === "true") {
    delete rosterContainer.dataset.suppressClick;
    event.preventDefault();
    return;
  }
  const rosterRow = event.target.closest("[data-player-roster]");
  if (rosterRow) {
    const root = rosterRow.closest(".match-replay");
    const match = currentMatches.find((item) => item.matchId === root?.dataset.replayId);
    if (!match?.replay || !root) return;
    const state = replayStates.get(match.matchId) || { time: 0, playing: false, frameId: null, lastFrame: null, zoom: 2, panX: 0, panY: 0, speed: 1 };
    state.followPlayerMarker = Number(rosterRow.dataset.playerRoster);
    state.zoom = Math.max(state.zoom || 1, 2);
    state.focusedKillTime = undefined;
    state.drag = null;
    replayStates.set(match.matchId, state);
    updateReplay(root, match, state);
    return;
  }

  const playerMarker = event.target.closest("[data-player-marker]");
  if (playerMarker) {
    const root = playerMarker.closest(".match-replay");
    const match = currentMatches.find((item) => item.matchId === root?.dataset.replayId);
    if (!match?.replay || !root) return;
    const state = replayStates.get(match.matchId) || { time: 0, playing: false, frameId: null, lastFrame: null, zoom: 2, panX: 0, panY: 0, speed: 1 };
    state.followPlayerMarker = Number(playerMarker.dataset.playerMarker);
    state.focusedKillTime = undefined;
    state.drag = null;
    replayStates.set(match.matchId, state);
    updateReplay(root, match, state);
    return;
  }

  const killfeedRow = event.target.closest("[data-replay-kill-event]");
  if (killfeedRow) {
    const root = killfeedRow.closest(".match-replay");
    const match = currentMatches.find((item) => item.matchId === root?.dataset.replayId);
    if (!match?.replay || !root) return;
    const state = replayStates.get(match.matchId) || { time: 0, playing: false, frameId: null, lastFrame: null, zoom: 2, panX: 0, panY: 0, speed: 1 };
    state.playing = false;
    if (state.frameId) cancelAnimationFrame(state.frameId);
    state.frameId = null;
    state.lastFrame = null;
    state.time = Math.max(0, (Number(killfeedRow.dataset.replayTime) || 0) - 0.15);
    state.followPlayerMarker = Number(killfeedRow.dataset.attackerMarker) || null;
    state.focusedKillTime = Number(killfeedRow.dataset.replayTime) || 0;
    state.zoom = Math.max(2, state.zoom || 1);
    state.drag = null;
    replayStates.set(match.matchId, state);
    const playButton = root.querySelector("[data-replay-play]");
    setReplayPlaybackButton(playButton, false);
    updateReplay(root, match, state);
    root.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }

  const damageEventRow = event.target.closest("[data-replay-time]");
  if (damageEventRow) {
    const card = damageEventRow.closest(".match-card");
    const root = card?.querySelector(".match-replay[data-replay-id]");
    const match = currentMatches.find((item) => item.matchId === root?.dataset.replayId);
    if (!match?.replay || !root) return;
    const state = replayStates.get(match.matchId) || { time: 0, playing: false, frameId: null, lastFrame: null, zoom: 1, panX: 0, panY: 0, speed: 1 };
    state.playing = false;
    if (state.frameId) cancelAnimationFrame(state.frameId);
    state.frameId = null;
    state.lastFrame = null;
    state.time = Number(damageEventRow.dataset.replayTime) || 0;
    replayStates.set(match.matchId, state);
    const playButton = root.querySelector("[data-replay-play]");
    setReplayPlaybackButton(playButton, false);
    updateReplay(root, match, state);
    root.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }

  const phaseButton = event.target.closest("[data-replay-phase]");
  if (phaseButton) {
    const root = phaseButton.closest(".match-replay");
    const match = currentMatches.find((item) => item.matchId === root?.dataset.replayId);
    if (!match?.replay || !root) return;
    const state = replayStates.get(match.matchId) || { time: 0, playing: false, frameId: null, lastFrame: null, zoom: 1, panX: 0, panY: 0 };
    if (state.frameId) cancelAnimationFrame(state.frameId);
    state.time = Number(phaseButton.dataset.phaseTime) || 0;
    state.playing = true;
    state.lastFrame = null;
    replayStates.set(match.matchId, state);
    const playButton = root.querySelector("[data-replay-play]");
    setReplayPlaybackButton(playButton, true);
    updateReplay(root, match, state);
    const tick = (now) => {
      if (!state.playing || !root.isConnected) {
        state.playing = false;
        state.frameId = null;
        return;
      }
      if (state.lastFrame !== null) state.time += (now - state.lastFrame) / 1000 * (state.speed || 1);
      state.lastFrame = now;
      const duration = match.replay.durationSeconds || 0;
      if (state.time >= duration) {
        state.time = duration;
        state.playing = false;
        state.frameId = null;
        state.lastFrame = null;
        setReplayPlaybackButton(playButton, false);
        updateReplay(root, match, state);
        return;
      }
      updateReplay(root, match, state);
      state.frameId = requestAnimationFrame(tick);
    };
    state.frameId = requestAnimationFrame(tick);
    return;
  }

  const zoomButton = event.target.closest("[data-replay-zoom]");
  if (zoomButton) {
    const root = zoomButton.closest(".match-replay");
    const match = currentMatches.find((item) => item.matchId === root?.dataset.replayId);
    if (!match?.replay || !root) return;
    const state = replayStates.get(match.matchId) || { time: 0, playing: false, frameId: null, lastFrame: null, zoom: 1, panX: 0, panY: 0 };
    const oldZoom = state.zoom || 1;
    if (zoomButton.dataset.replayZoom === "in") state.zoom = Math.min(20, oldZoom + 1);
    else if (zoomButton.dataset.replayZoom === "out") state.zoom = Math.max(1, oldZoom - 0.5);
    else { state.zoom = 1; state.panX = 0; state.panY = 0; state.followPlayerMarker = null; }
    if (zoomButton.dataset.replayZoom !== "reset") {
      const ratio = state.zoom / oldZoom;
      state.panX = (state.panX || 0) * ratio;
      state.panY = (state.panY || 0) * ratio;
    }
    const maxPanX = root.querySelector(".replay-map").clientWidth * (state.zoom - 1) / 2;
    const maxPanY = root.querySelector(".replay-map").clientHeight * (state.zoom - 1) / 2;
    state.panX = Math.max(-maxPanX, Math.min(maxPanX, state.panX || 0));
    state.panY = Math.max(-maxPanY, Math.min(maxPanY, state.panY || 0));
    replayStates.set(match.matchId, state);
    updateReplay(root, match, state);
    return;
  }

  const playButton = event.target.closest("[data-replay-play]");
  if (playButton) {
    const root = playButton.closest(".match-replay");
    const match = currentMatches.find((item) => item.matchId === root?.dataset.replayId);
    if (!match?.replay || !root) return;
    const state = replayStates.get(match.matchId) || { time: 0, playing: false, frameId: null, lastFrame: null, zoom: 1, panX: 0, panY: 0 };
    const duration = match.replay.durationSeconds || 0;
    if (state.playing) {
      state.playing = false;
      if (state.frameId) cancelAnimationFrame(state.frameId);
      state.frameId = null;
      state.lastFrame = null;
      setReplayPlaybackButton(playButton, false);
    } else {
      if (state.time >= duration) state.time = 0;
      state.playing = true;
      state.lastFrame = null;
      setReplayPlaybackButton(playButton, true);
      const tick = (now) => {
        if (!state.playing || !root.isConnected) {
          state.playing = false;
          state.frameId = null;
          return;
        }
        if (state.lastFrame !== null) state.time += (now - state.lastFrame) / 1000 * (state.speed || 1);
        state.lastFrame = now;
        if (state.time >= duration) {
          state.time = duration;
          state.playing = false;
          state.frameId = null;
          state.lastFrame = null;
          setReplayPlaybackButton(playButton, false);
          updateReplay(root, match, state);
          return;
        }
        updateReplay(root, match, state);
        state.frameId = requestAnimationFrame(tick);
      };
      state.frameId = requestAnimationFrame(tick);
    }
    replayStates.set(match.matchId, state);
    return;
  }

  const toggle = event.target.closest(".match-toggle");
  if (!toggle) return;

  const matchId = toggle.dataset.matchId;
  let shouldAutoPlay = false;
  if (expandedMatchIds.has(matchId)) {
    expandedMatchIds.delete(matchId);
    stopReplayAnimation(matchId);
  } else {
    for (const expandedMatchId of expandedMatchIds) stopReplayAnimation(expandedMatchId);
    expandedMatchIds.clear();
    expandedMatchIds.add(matchId);
    shouldAutoPlay = true;
  }

  renderCurrentPage();
  if (shouldAutoPlay) {
    requestAnimationFrame(() => {
      const match = currentMatches.find((item) => item.matchId === matchId);
      const root = resultsBox.querySelector(`.match-replay[data-replay-id="${CSS.escape(matchId)}"]`);
      if (!match?.replay || !root) return;
      const state = replayStates.get(matchId);
      if (!state) return;
      state.time = match.replay.phases?.plane ?? match.replay.phases?.lobby ?? 0;
      state.lastFrame = null;
      updateReplay(root, match, state);
      root.querySelector("[data-replay-play]")?.click();
    });
  }
});

document.addEventListener("pointerdown", (event) => {
  const focusedReplayMap = document.querySelector(".replay-map.is-wheel-zoom-active");
  if (!focusedReplayMap || focusedReplayMap.contains(event.target)) return;
  focusedReplayMap.classList.remove("is-wheel-zoom-active");
  focusedReplayMap.setAttribute("aria-label", focusedReplayMap.getAttribute("aria-label").replace(" 휠 확대 모드 활성화됨.", " 좌클릭하면 휠 확대 모드가 활성화됩니다."));
}, true);

document.addEventListener("click", (event) => {
  const map = event.target.closest(".replay-map");
  if (!map || event.target.closest(".replay-controls,.replay-zoom-controls,.replay-killfeed")) return;
  map.classList.add("is-wheel-zoom-active");
  map.setAttribute("aria-label", map.getAttribute("aria-label").replace(" 좌클릭하면 휠 확대 모드가 활성화됩니다.", " 휠 확대 모드 활성화됨."));
});

document.addEventListener("input", (event) => {
  const speedSelect = event.target.closest("[data-replay-speed]");
  if (speedSelect) {
    const root = speedSelect.closest(".match-replay");
    const match = currentMatches.find((item) => item.matchId === root?.dataset.replayId);
    if (!match?.replay || !root) return;
    const state = replayStates.get(match.matchId) || { time: 0, playing: false, frameId: null, lastFrame: null, zoom: 1, panX: 0, panY: 0 };
    state.speed = Number(speedSelect.value) || 1;
    replayStates.set(match.matchId, state);
    return;
  }

  const seek = event.target.closest("[data-replay-seek]");
  if (!seek) return;
  const root = seek.closest(".match-replay");
  const match = currentMatches.find((item) => item.matchId === root?.dataset.replayId);
  if (!match?.replay || !root) return;
  const state = replayStates.get(match.matchId) || { time: 0, playing: false, frameId: null, lastFrame: null, zoom: 1, panX: 0, panY: 0 };
  state.playing = false;
  if (state.frameId) cancelAnimationFrame(state.frameId);
  state.frameId = null;
  state.lastFrame = null;
  state.time = Number(seek.value) || 0;
  replayStates.set(match.matchId, state);
  const playButton = root.querySelector("[data-replay-play]");
  setReplayPlaybackButton(playButton, false);
  updateReplay(root, match, state);
});

document.addEventListener("wheel", (event) => {
  const map = event.target.closest(".replay-map");
  if (!map || !map.classList.contains("is-wheel-zoom-active") || event.target.closest(".replay-zoom-controls,.replay-controls")) return;
  const root = map.closest(".match-replay");
  const match = currentMatches.find((item) => item.matchId === root?.dataset.replayId);
  if (!match?.replay || !root) return;
  event.preventDefault();
  const state = replayStates.get(match.matchId) || { time: 0, playing: false, frameId: null, lastFrame: null, zoom: 1, panX: 0, panY: 0, speed: 1 };
  const oldZoom = state.zoom || 1;
  const newZoom = Math.max(1, Math.min(20, oldZoom * (event.deltaY < 0 ? 1.25 : 1 / 1.25)));
  const rect = map.getBoundingClientRect();
  const pointerX = event.clientX - rect.left - rect.width / 2;
  const pointerY = event.clientY - rect.top - rect.height / 2;
  const ratio = newZoom / oldZoom;
  state.panX = pointerX * (1 - ratio) + (state.panX || 0) * ratio;
  state.panY = pointerY * (1 - ratio) + (state.panY || 0) * ratio;
  state.zoom = newZoom;
  const maxPanX = rect.width * (newZoom - 1) / 2;
  const maxPanY = rect.height * (newZoom - 1) / 2;
  state.panX = Math.max(-maxPanX, Math.min(maxPanX, state.panX));
  state.panY = Math.max(-maxPanY, Math.min(maxPanY, state.panY));
  replayStates.set(match.matchId, state);
  updateReplay(root, match, state);
}, { passive: false });

let activeRosterDrag = null;

document.addEventListener("pointerdown", (event) => {
  const roster = event.target.closest(".replay-player-roster");
  if (roster && event.button === 0) {
    activeRosterDrag = { roster, pointerId: event.pointerId, startY: event.clientY, scrollTop: roster.scrollTop, moved: false };
    return;
  }

  const map = event.target.closest(".replay-map");
  if (!map || event.target.closest(".replay-zoom-controls,.replay-controls,.replay-phase-badge,.replay-killfeed,[data-player-marker]")) return;
  const root = map.closest(".match-replay");
  const match = currentMatches.find((item) => item.matchId === root?.dataset.replayId);
  if (!match?.replay || !root) return;
  const state = replayStates.get(match.matchId);
  if (!state || (state.zoom || 1) <= 1) return;
  event.preventDefault();
  state.drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, panX: state.panX || 0, panY: state.panY || 0 };
  map.setPointerCapture(event.pointerId);
  map.classList.add("is-panning");
});

document.addEventListener("dragstart", (event) => {
  if (event.target.closest(".replay-map")) event.preventDefault();
}, true);

document.addEventListener("pointermove", (event) => {
  if (activeRosterDrag?.pointerId === event.pointerId) {
    const drag = activeRosterDrag;
    const deltaY = event.clientY - drag.startY;
    if (Math.abs(deltaY) > 3) {
      drag.moved = true;
      drag.roster.classList.add("is-dragging");
      drag.roster.scrollTop = drag.scrollTop - deltaY;
      event.preventDefault();
    }
    return;
  }

  const map = event.target.closest(".replay-map");
  if (!map) return;
  const root = map.closest(".match-replay");
  const match = currentMatches.find((item) => item.matchId === root?.dataset.replayId);
  const state = match && replayStates.get(match.matchId);
  if (!state?.drag || state.drag.pointerId !== event.pointerId) return;
  if (Math.abs(event.clientX - state.drag.x) + Math.abs(event.clientY - state.drag.y) > 2) state.followPlayerMarker = null;
  const limitX = map.clientWidth * ((state.zoom || 1) - 1) / 2;
  const limitY = map.clientHeight * ((state.zoom || 1) - 1) / 2;
  state.panX = Math.max(-limitX, Math.min(limitX, state.drag.panX + event.clientX - state.drag.x));
  state.panY = Math.max(-limitY, Math.min(limitY, state.drag.panY + event.clientY - state.drag.y));
  updateReplay(root, match, state);
});

function stopRosterDrag(event) {
  if (activeRosterDrag?.pointerId !== event.pointerId) return;
  const { roster, moved } = activeRosterDrag;
  activeRosterDrag = null;
  roster.classList.remove("is-dragging");
  if (moved) {
    roster.dataset.suppressClick = "true";
    requestAnimationFrame(() => delete roster.dataset.suppressClick);
  }
}

document.addEventListener("pointerup", stopRosterDrag);
document.addEventListener("pointercancel", stopRosterDrag);

function stopReplayMapPan(event) {
  const map = event.target.closest(".replay-map");
  if (!map) return;
  const root = map.closest(".match-replay");
  const match = currentMatches.find((item) => item.matchId === root?.dataset.replayId);
  const state = match && replayStates.get(match.matchId);
  if (!state?.drag || state.drag.pointerId !== event.pointerId) return;
  state.drag = null;
  map.classList.remove("is-panning");
}

document.addEventListener("pointerup", stopReplayMapPan);
document.addEventListener("pointercancel", stopReplayMapPan);

document.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;

  const damageEventRow = event.target.closest("[data-replay-time]");
  const killfeedRow = event.target.closest("[data-replay-kill-event]");
  if (killfeedRow) {
    event.preventDefault();
    killfeedRow.click();
    return;
  }
  if (damageEventRow) {
    event.preventDefault();
    damageEventRow.click();
    return;
  }

  const toggle = event.target.closest(".match-toggle");
  if (!toggle) return;

  event.preventDefault();
  toggle.click();
});
