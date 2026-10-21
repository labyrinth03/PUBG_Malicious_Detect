# PUBG 아군 피해·공통 매치 분석

PUBG: BATTLEGROUNDS 전적 telemetry를 기반으로 아군에게 입힌 데미지와 서로 다른 팀으로 참가한 공통 매치를 조회하는 웹사이트입니다.

이 도구는 기록을 제공하며 고의적 공격, 보복 또는 방송 저격 여부를 판정하지 않습니다. 결과는 PUBG API에서 조회 가능한 최근 기록에 한정됩니다.

## 주요 기능

- Steam / Kakao 서버 선택 조회
- 플레이어의 조회 가능한 최근 매치 분석
- 실제 같은 팀 roster 여부를 확인한 아군 피해량 계산
- 아군 피해 타임라인 표시
- 해당 아군에게 처음 피해를 입힌 시각 이후 받은 피해 합산 표시
- 두 플레이어가 같은 매치에 들어간 기록 조회
- 저격 의심 조회 시 같은 팀으로 플레이한 매치는 제외
- 서버 실행 중 match 상세, telemetry, 분석 결과 메모리 캐시

<img width="1189" height="855" alt="image" src="https://github.com/user-attachments/assets/82af87a8-d030-49ae-8f53-7ad531a39f34" />

## 분석 방식

### 아군에게 입힌 데미지 조회

선택한 서버의 PUBG API에서 플레이어의 match ID 목록을 가져온 뒤, 각 match 상세 데이터와 telemetry 로그를 확인합니다.

단순히 공식 총 데미지와 공격수단 합계를 비교해서 추정하지 않고, telemetry의 각 `LogPlayerTakeDamage` 이벤트에서 공격자와 피해자를 확인합니다. 공격자가 검색 플레이어이고 피해자가 같은 roster에 있는 팀원일 때만 아군에게 입힌 데미지로 합산합니다.

### 아군 피해 타임라인

아군에게 입힌 피해 이벤트를 시간순으로 표시합니다. 각 행에는 시간, 가해 플레이어, 피해 플레이어, 공격수단, 데미지가 포함됩니다.

검색 플레이어가 해당 아군에게 처음 피해를 준 시각보다 나중에 받은 피해만 같은 타임라인에 표시합니다. 원본 이벤트 시각을 비교하므로 로그 배열 순서에 의존하지 않으며, 같은 시각의 이벤트는 이후 피해에 포함하지 않습니다. 표시용 시간은 초 단위입니다. 이 시간 순서만으로 보복 의도를 판단하지는 않습니다.

<img width="1200" height="956" alt="teamkill" src="https://github.com/user-attachments/assets/3f6756cc-f1a5-45c6-a33f-aa5641c78923" />

### 저격 의심 조회

본인 닉네임과 저격 의심 닉네임의 match ID 목록을 각각 가져와 겹치는 match ID를 찾습니다.

겹치는 매치라도 두 플레이어가 같은 roster에 있으면 제외합니다. 결과에는 서로 다른 팀으로 같은 매치에 들어간 기록만 표시합니다.

<img width="1176" height="703" alt="sniping" src="https://github.com/user-attachments/assets/34955354-cc82-42fb-91e4-0bb253d22666" />

## 결과 신뢰성과 오류 처리

- 전체 매치 수, 분석 성공 수, 실패 수를 구분합니다. 아군 피해가 없는 정상 분석 결과와 분석 실패를 구분합니다.
- 공통 매치 후보 중 분석 성공·실패 수를 표시합니다. 같은 팀은 제외하고, 참가자 또는 roster가 누락되면 실패로 집계합니다.
- telemetry URL·본문·필수 팀 정보가 없으면 아군 피해 0으로 간주하지 않습니다. 실패한 요청과 분석은 캐시에서 제거하여 재조회할 수 있습니다.
- 모드는 실제 팀원 수가 아닌 `gameMode`를 사용합니다. 인원이 부족한 스쿼드도 스쿼드로 표시합니다.
- 공식 적 피해 + 자기 피해 + 아군 피해의 합산값과 telemetry 합계를 별도로 표시하고, 차이(telemetry − 합산)를 제공합니다. 두 값의 일치를 가정하지 않습니다.
- 서버 인스턴스 전체에서 외부 요청은 최대 6개를 동시에 실행합니다. 응답 본문 수신·JSON 파싱까지 슬롯을 유지하며, 요청 시작 후 15초가 지나면 취소합니다. 대기 요청은 최대 100개입니다.
- 기간은 목록 순서를 가정하지 않고 조회된 매치 시각의 최솟값·최댓값으로 구합니다. 일부 매치의 날짜 조회가 실패하면 일부 기록 기준임을 표시합니다.

## 코드 구성

- `server.js`: API 라우트, 요청 결과 집계, 항목 수 제한 메모리 캐시
- `analysis.js`: 매치·telemetry 기반 피해 분석 (데이터 공급 함수를 주입하여 독립 검증)
- `request-pool.js`: 서버 전체 외부 요청 동시성 제한과 시간 제한
- `public/`: 검색 및 결과 화면
- `test/`: 분석 단위 테스트와 모의 PUBG 응답을 사용하는 로컬 API 통합 테스트

캐시는 메모리에 저장되어 재시작 시 사라집니다. 항목 수 제한은 실제 메모리 바이트 제한이 아니며, 동시성 제한은 서버 인스턴스 단위입니다. 실제 서비스 규모의 부하 검증은 별도로 필요합니다.

## 검증

Node.js 20 이상에서 다음 명령으로 테스트합니다. 외부 PUBG API 호출이나 API 키 없이 실행할 수 있으며, API 통합 테스트는 로컬 포트를 사용합니다.

```bash
npm test
```

적·아군·자기 피해 분리, 시간 순서 및 같은 시각 처리, 누락 데이터, 데미지 합계 불일치, 부분·전체 실패, 같은 팀 제외, 실패 후 재시도, 동시 요청 제한과 시간 초과 후 복구를 검증합니다.

## 설치

```bash
npm install
```

## 환경변수

프로젝트 루트에 `.env` 파일을 만들고 PUBG API 키를 설정합니다.

```env
PUBG_API_KEY=your_pubg_api_key_here
PORT=3000
```

`.env` 파일은 git에 커밋하지 않습니다.

## 실행

```bash
npm start
```

기본 주소:

```text
http://localhost:3000
```

## 배포 참고

### Vercel

`server.js`가 Express 앱을 기본 내보내기로 제공하므로 Vercel의 Express 자동 감지를 사용할 수 있습니다. 별도의 빌드 과정이나 `vercel.json`은 필요하지 않습니다. 로컬에서는 기존처럼 `npm start`로 실행합니다.

1. Vercel에 GitHub 계정으로 로그인하고 **Add New → Project**를 선택합니다.
2. `labyrinth03/PUBG_Malicious_Detect` 저장소를 Import합니다.
3. Framework Preset이 **Express**인지 확인합니다. Root Directory는 저장소 루트로 두고 Build Command와 Output Directory는 기본값을 유지합니다.
4. Environment Variables에 `PUBG_API_KEY`를 추가합니다. 배포할 환경(Production, 필요하면 Preview)에도 적용합니다. `PORT`는 등록하지 않아도 됩니다.
5. Deploy 후 발급된 주소에서 홈 화면과 실제 플레이어 검색을 확인합니다.

환경변수를 나중에 추가하거나 변경했다면 Redeploy해야 적용됩니다. 저장소를 연결한 뒤에는 기본적으로 `main` 푸시 시 자동으로 재배포됩니다.

화면·CSS·JavaScript는 `public/`에서 제공하고, `/api/` 요청은 Express 앱에서 처리합니다. `.env` 파일이나 API 키를 GitHub에 올리지 않습니다.

Vercel에서는 서버 인스턴스가 여러 개 생성되거나 종료될 수 있으므로 메모리 캐시는 영구 보관되거나 모든 인스턴스에 공유되지 않습니다. 동시 요청 제한 역시 인스턴스 단위입니다. 많은 매치를 분석하면 실행 시간·메모리 한도에 영향을 받을 수 있으므로 배포 후 실제 조회를 확인해야 합니다.

[Vercel 공식 Express 배포 안내](https://vercel.com/docs/frameworks/backend/express)

## 기술 스택

- Node.js
- Express
- node-fetch
- Vanilla HTML/CSS/JavaScript
- PUBG Official API
