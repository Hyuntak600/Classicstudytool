# 글꼴 출처와 라이선스 (2026-12-18 확인)

모든 글꼴은 Google Fonts CDN(fonts.googleapis.com / fonts.gstatic.com)에서 최신판을 불러온다. 저장소에 글꼴 파일을 넣지 않는다.
라이선스는 google/fonts 저장소의 각 글꼴 `METADATA.pb` 로 확인했다(https://github.com/google/fonts, `ofl/<이름>/METADATA.pb`).

- 37개 모두 **SIL Open Font License 1.1**. 웹 삽입·자체 호스팅·재배포 허용, 나라별 제한 없음. 글꼴 이름을 단 채로 따로 팔 수 없고, 고친 판은 예약 이름을 쓰지 말아야 한다(우리는 고치지 않음).
- Tinos 는 예전에 Apache 2.0 이었으나 지금 Google Fonts 판은 OFL.
- 지역 문제: 독일 뮌헨 지방법원(2022)은 Google Fonts CDN 이 방문자 IP 를 Google 에 보내는 것을 GDPR 위반으로 봤다. privacy.html "글꼴과 외부 요청"에 적어 두었다. EU 방문자가 늘면 자체 호스팅(OFL 이 허용)을 검토한다 — 한자 글꼴은 커서 부분 집합이 필요하다.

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
