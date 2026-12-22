# 글꼴 출처와 라이선스 (2026-12-18 확인)

**2026-12-22 재확인:** google/fonts 저장소 main 의 `ofl/<글꼴>/METADATA.pb` 를 37개 모두 다시 받아 `license: "OFL"` 임을 확인했다. `fonts/<글꼴>/OFL.txt` 는 37개 모두 있고 비어 있지 않다. shell.html·정책 페이지·fonts/*.css 에 외부 글꼴·CDN 주소가 없고, font-family 에는 번들 글꼴과 일반 대체(serif 등)만 있다. about.html 글꼴 표에도 한자 글꼴 이름이 올라 있다.

2026-12-18부터 글꼴을 **사이트에 직접 올려 둔다**(운영자: "글꼴 직접 올려줘"). 방문자 브라우저는 Google 에 글꼴을 요청하지 않는다.
- `node scripts/fetch_fonts.mjs` 가 Google Fonts 에서 woff2 조각(글자 구역별 unicode-range)을 받아 `fonts/<글꼴>/` 에 두고 `fonts/ui.css`·`greek.css`·`latin.css`·`hebrew.css`·`chinese.css` 를 만든다. 각 폴더에 `OFL.txt`(라이선스 전문)를 같이 둔다 — OFL 은 글꼴을 다시 배포할 때 라이선스를 같이 두라고 한다.
- `ui.css` 는 앱·정책 페이지가 바로 읽고, 나머지 넷은 작품 화면에 처음 들어갈 때 `loadFontGroup()` 이 읽는다. 브라우저는 화면에 나온 글자 구역의 조각만 받는다(한자 글꼴도 필요한 조각만).
- 37개 글꼴, 조각 1,229개, 약 48MB. 배포 파일 수가 늘어난다(Cloudflare 무료 한도 20,000 — 빌드가 수를 알려 준다). 글꼴을 더하면 조각 수를 꼭 본다.
- 조각 이름은 내용이 바뀌면 바뀌므로 `_headers` 에서 1년 캐시(immutable).

라이선스는 google/fonts 저장소의 각 글꼴 `METADATA.pb` 로 확인했다(https://github.com/google/fonts, `ofl/<이름>/METADATA.pb`).

- 37개 모두 **SIL Open Font License 1.1**. 웹 삽입·자체 호스팅·재배포 허용, 나라별 제한 없음. 글꼴 이름을 단 채로 따로 팔 수 없고, 고친 판은 예약 이름을 쓰지 말아야 한다(우리는 고치지 않고, 구글이 나눈 조각을 그대로 쓴다).
- Tinos 는 예전에 Apache 2.0 이었으나 지금 Google Fonts 판은 OFL. OFL.txt 는 글꼴 자체 저장소(googlefonts/tinos)에서 받았다.
- 예전엔 Google Fonts CDN 에서 불러와 방문자 IP 가 Google 에 갔다(독일 뮌헨 지방법원 2022, GDPR 위반 판단). 직접 올리면서 이 문제는 없어졌고 privacy.html 도 고쳤다.

| 쓰는 곳 | 글꼴 | 만든 이 |
|---|---|---|
| 화면 | EB Garamond | Georg Duffner, Octavio Pardo |
| 화면 | Noto Serif KR · Noto Sans KR · Noto Serif · Noto Serif TC | Google |
| 그리스어 | Cardo | David Perry |
| 그리스어 | Gentium Book Plus | SIL International |
| 그리스어 | Cormorant Garamond | Christian Thalmann |
| 그리스어 | Old Standard TT | Alexey Kryukov |
| 그리스어 | Alegreya | Juan Pablo del Peral, HT Fonts |
| 그리스어 | GFS Didot · GFS Neohellenic | Greek Font Society |
| 그리스어 | Tinos | Steve Matteson |
| 라틴어 | UnifrakturMaguntia | j. 'mach' wust |
| 라틴어 | MedievalSharp | Wojciech Kalinowski |
| 라틴어 | Cinzel | Natanael Gama |
| 라틴어 | IM Fell English | Igino Marini |
| 라틴어 | Marcellus · Uncial Antiqua | Astigmatic |
| 라틴어 | Playfair Display | Claus Eggers Sørensen |
| 라틴어 | Herr Von Muellerhoff | Sudtipos |
| 히브리어 | Frank Ruhl Libre | Yanek Iontef |
| 히브리어 | Noto Serif Hebrew | Google |
| 히브리어 | David Libre | Monotype Imaging, SIL International, Meir Sadan |
| 히브리어 | Gveret Levin | AlefAlefAlef |
| 히브리어 | Suez One · Miriam Libre | Michal Sahar |
| 히브리어 | Rubik | Hubert and Fischer, Meir Sadan, Cyreal, Daniel Grumer, Omaima Dajani |
| 히브리어 | Heebo | Oded Ezer |
| 히브리어 | Alef | Hagilda, Mushon Zer-Aviv |
| 한문 | Noto Serif SC (思源宋体) | Google |
| 한문 | ZCOOL XiaoWei (站酷小薇LOGO体) | Li Dawei |
| 한문 | Ma Shan Zheng (马善政毛笔楷书) | Ma ShanZheng |
| 한문 | Zhi Mang Xing (志莽行书) | Wei Zhimang |
| 한문 | Long Cang (龙藏体) | Chen Xiaomin |
| 한문 | Liu Jian Mao Cao (刘建毛草) | Liu Zhengjiang, Kimberly Geswein, ZhongQi |
| 한문 | ZCOOL QingKe HuangYou (站酷庆科黄油体) | Zheng Qingke |

글꼴 고르기 칸의 이름은 모든 화면 언어에서 Google Fonts 의 라틴 문자 이름을 그대로 쓴다(나라마다 통용되는 이름). 중국어 화면만 한자 글꼴 앞에 중국어 이름을 붙였다(예: 思源宋体 Noto Serif SC).
글꼴을 새로 넣으면 이 표와 about.html "글꼴" 표를 같이 고친다.
