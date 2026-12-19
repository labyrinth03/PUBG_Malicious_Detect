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
const pageSize = 10;
let currentMatches = [];
let currentPage = 1;
let currentFailedMatches = 0;
let currentTotalMatches = 0;
const expandedMatchIds = new Set();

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
    .map((match) => `
      <article class="sniper-match">
        <div>
          <strong>${escapeHtml(match.playedAt)} · ${escapeHtml(match.mapName)}</strong>
          <span>${escapeHtml(match.matchType)} · ${escapeHtml(match.gameMode)}</span>
        </div>
        <code>${escapeHtml(match.matchId)}</code>
      </article>
    `)
    .join("");

  sniperResultsBox.innerHTML = `
    <p class="detail-note">공통 매치 후보 ${data.commonCandidateMatches}개 중 ${data.analyzedCommonMatches}개 분석 성공 · ${data.failedMatches}개 실패. 같은 팀 경기는 제외합니다.</p>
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
      ${matches || `<div class="empty">${data.failedMatches > 0 ? "일부 매치 분석에 실패했습니다. 분석에 성공한 매치에서는 서로 다른 팀으로 참가한 기록이 없습니다." : "분석한 매치에서 서로 다른 팀으로 참가한 기록이 없습니다."}</div>`}
    </div>
  `;
}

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
          <div class="team-damage-row">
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
      const teammateReturnDamage = match.teammateReturnDamage;
      const teammateReturnBadge = teammateReturnDamage > 0
        ? `<div class="damage-badge received-damage-badge">공격 이후 받은 피해 ${match.teammateReturnDamage.toFixed(1)}</div>`
        : "";

      return `
        <article class="match-card ${isExpanded ? "expanded" : ""}">
          <header class="match-head match-toggle" data-match-id="${escapeHtml(match.matchId)}" role="button" tabindex="0" aria-expanded="${isExpanded}">
            <div>
              <h2 class="match-title">${escapeHtml(match.playedAt)} · ${escapeHtml(match.mapName)}</h2>
              <div class="match-meta">
                ${escapeHtml(match.matchType)} · ${escapeHtml(match.teamType)} · 매치 ID ${escapeHtml(match.matchId)}
              </div>
            </div>
            <div class="match-preview-stats">
              <div class="damaged-teammates"><strong>피해 입은 아군 :</strong> ${damagedTeammates}</div>
              <div class="preview-badges">
                <div class="damage-badge">아군에게 입힌 데미지 : ${match.teamKillDamage.toFixed(1)}</div>
                ${teammateReturnBadge}
              </div>
            </div>
          </header>
          <div class="match-detail" ${isExpanded ? "" : "hidden"}>
            <div class="match-body">
              <dl class="detail-list">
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
}

async function runTeamkillSearch(playerName, shard, options) {
  if (!playerName) return;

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
    document.body.classList.add("results-page");
    homeView.hidden = true;
    sniperView.hidden = true;
    resultsView.hidden = false;
    renderCurrentPage();
  } catch (error) {
    if (options.fromHome) {
      introBox.hidden = false;
      sniperPanel.hidden = false;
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

async function runSniperSearch(playerName, suspectName, shard, options) {
  if (!playerName || !suspectName) return;

  options.submitButton.disabled = true;
  sniperResultsBox.innerHTML = "";
  if (options.hideSniperView) {
    sniperView.hidden = true;
  }
  options.setStatus("두 플레이어의 조회 가능한 매치 ID를 비교 중입니다.");

  try {
    const params = new URLSearchParams({ playerName, suspectName, shard });
    const response = await fetch(`/api/sniper-check?${params.toString()}`);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "저격 의심 조회에 실패했습니다.");
    }

    options.clearStatus();
    clearSniperResultStatus();
    renderSniperResults(data);
    resultMyPlayerInput.value = data.playerName;
    resultSuspectPlayerInput.value = data.suspectName;
    setSelectedShard(sniperResultForm, data.shard);
    document.body.classList.add("results-page");
    homeView.hidden = true;
    resultsView.hidden = true;
    sniperView.hidden = false;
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

resultsBox.addEventListener("click", (event) => {
  const toggle = event.target.closest(".match-toggle");
  if (!toggle) return;

  const matchId = toggle.dataset.matchId;
  if (expandedMatchIds.has(matchId)) {
    expandedMatchIds.delete(matchId);
  } else {
    expandedMatchIds.add(matchId);
  }

  renderCurrentPage();
});

resultsBox.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;

  const toggle = event.target.closest(".match-toggle");
  if (!toggle) return;

  event.preventDefault();
  toggle.click();
});
