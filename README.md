# 콩콩 계단

가족끼리 잠깐 즐기는 HTML5 계단 오르기 게임입니다. 빌드 과정 없이 정적 파일만으로 돌아갑니다.

## 규칙

- 다음 계단이 지금 보는 방향에 있으면 **오르기**, 반대쪽에 있으면 **방향 바꾸기**를 누릅니다.
- 잘못 누르면 떨어지고, 위쪽 시간 게이지가 다 닳아도 끝납니다. 높이 오를수록 게이지가 빨리 줄어듭니다.
- 계단 위 코인을 모아 캐릭터를 열 수 있습니다.
- 플레이어(가족 구성원)마다 최고 기록, 코인, 캐릭터를 따로 저장하고 순위표에서 비교합니다.
  기록은 브라우저 localStorage에 저장되므로 **기기(브라우저)마다 따로** 남습니다.

조작: 화면 아래 버튼, 또는 키보드 `←`/`Z` 방향 바꾸기, `→`/`X` 오르기, `Enter` 시작/다시 하기.

## 로컬에서 실행

ES 모듈을 쓰므로 `index.html`을 파일로 바로 열면 안 되고, 정적 서버로 띄워야 합니다.

```sh
python3 -m http.server 8000
# 브라우저에서 http://localhost:8000
```

## GitHub Pages로 배포

1. GitHub에 저장소를 만들고 이 코드를 push 합니다. (무료 계정은 public 저장소만 Pages를 쓸 수 있습니다.)
2. 저장소 **Settings → Pages → Build and deployment**에서 Source를 `Deploy from a branch`로, Branch를 push한 브랜치와 `/ (root)`로 정합니다.
3. 1~2분 뒤 `https://<사용자명>.github.io/<저장소명>/`에서 열립니다.

모든 경로가 상대 경로라서 저장소 이름이 주소에 붙어도 그대로 동작합니다.

## 파일 구성

| 파일 | 역할 |
| --- | --- |
| `js/game.js` | 게임 규칙 (계단 생성, 이동 판정, 시간 게이지, 코인) |
| `js/renderer.js` | Canvas 그리기 (배경, 계단, 캐릭터, 카메라) |
| `js/profiles.js` | 플레이어별 기록, 코인, 캐릭터 저장 (localStorage) |
| `js/characters.js` | 캐릭터 목록과 가격 |
| `js/ui.js` | 메뉴 화면, HUD, 조작 버튼 |
| `js/input.js` | 키보드/터치 입력 |
| `js/audio.js` | 효과음 (Web Audio로 직접 만든 소리) |
| `js/main.js` | 위 모듈을 연결하고 게임 루프를 돌림 |

## 에셋

그래픽은 [Kenney](https://www.kenney.nl)의 [Pixel Platformer](https://kenney.nl/assets/pixel-platformer)를 썼습니다 (CC0, `assets/kenney/License.txt`).
