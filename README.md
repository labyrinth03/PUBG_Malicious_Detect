# PUBG Malicious Detect

PUBG: BATTLEGROUNDS 전적 telemetry를 기반으로 아군에게 입힌 데미지와 저격 의심 매치를 조회하는 웹사이트입니다.

## 주요 기능

- Steam / Kakao 서버 선택 조회
- 플레이어의 조회 가능한 최근 매치 분석
- 실제 같은 팀 roster 여부를 확인한 아군 피해량 계산
- 아군 피해 타임라인 표시
- 아군에게 피해를 입힌 뒤, 해당 아군에게 다시 받은 피해 합산 표시
- 두 플레이어가 같은 매치에 들어간 기록 조회
- 저격의심 조회 시 같은 팀으로 플레이한 매치는 제외
- 서버 실행 중 match 상세, telemetry, 분석 결과 메모리 캐시

## 분석 방식

### 아군에게 입힌 데미지 조회

선택한 서버의 PUBG API에서 플레이어의 match ID 목록을 가져온 뒤, 각 match 상세 데이터와 telemetry 로그를 확인합니다.

단순히 공식 총 데미지와 공격수단 합계를 비교해서 추정하지 않고, telemetry의 각 `LogPlayerTakeDamage` 이벤트에서 공격자와 피해자를 확인합니다. 공격자가 검색 플레이어이고 피해자가 같은 roster에 있는 팀원일 때만 아군에게 입힌 데미지로 합산합니다.

### 아군 피해 타임라인

아군에게 입힌 피해 이벤트를 시간순으로 표시합니다. 각 행에는 시간, 가해 플레이어, 피해 플레이어, 공격수단, 데미지가 포함됩니다.

검색 플레이어에게 피해를 받은 아군이 같은 매치에서 다시 검색 플레이어에게 피해를 입힌 기록이 있으면, 해당 기록도 같은 타임라인에 함께 표시합니다.

### 저격의심 플레이어 조회

본인 닉네임과 저격 의심 닉네임의 match ID 목록을 각각 가져와 겹치는 match ID를 찾습니다.

겹치는 매치라도 두 플레이어가 같은 roster에 있으면 정상적인 팀 플레이로 보고 제외합니다. 결과에는 서로 다른 팀으로 같은 매치에 들어간 기록만 표시합니다.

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

Express 서버가 필요한 웹사이트이므로 정적 호스팅만으로는 동작하지 않습니다. Render 같은 Node.js 서버 실행이 가능한 호스팅을 사용하는 것이 좋습니다.

배포 환경에도 `PUBG_API_KEY` 환경변수를 반드시 설정해야 합니다.

## 기술 스택

- Node.js
- Express
- node-fetch
- Vanilla HTML/CSS/JavaScript
- PUBG Official API
