# 외부 링크 검사 결과

`node scripts/check-links.mjs`로 루트 HTML, `scripts/`, `data/`, `i18n/`, `img/covers/`의 코드·데이터 3,520개 파일에서 고유 외부 URL 311개를 검사했다. 기본 요청은 `HEAD`이며, 서버가 이를 거부하거나 404를 돌려주면 1바이트 범위 `GET`으로 재확인한다. 리다이렉트를 따라가고, 요청 시간이 3초 이상이면 느린 링크로 분류한다. 템플릿·설정용 자리표시자, API 주소, 글꼴 preconnect 주소, XML 네임스페이스는 검사 대상에서 제외했다.

검사 종료 코드는 1이었다(404 한 건과 응답 시간 초과 11건). HTTP 429는 없었다.

## 깨진 링크

| 응답 | 링크 | 위치 | 권장 확인 |
|---|---|---|---|
| 404 | [Don Quijote 1905년 판](https://es.wikisource.org/wiki/El_ingenioso_hidalgo_Don_Quijote_de_la_Mancha_(1905)) | [`about.html:66`](../about.html#L66) | 스페인어 위키문헌에서 해당 판본의 현재 문서 주소를 확인한다. |

확정적인 HTTP 오류는 위 404 한 건이다. Wikimedia Commons 표지 출처 11개는 10초 요청 제한에 걸렸으므로, 깨진 링크로 단정하지 않고 아래 별도 목록에 기록했다.

## 리다이렉트

| 시작 주소 | 응답 및 도착 주소 | 위치 |
|---|---|---|
| [Perseus](https://www.perseus.tufts.edu/) | 301 → `https://www.perseus.tufts.edu/hopper/` (200) | [`about.html:16`](../about.html#L16) 및 같은 주소를 쓰는 출처 행 |
| [중국어 위키문헌](https://zh.wikisource.org/) | 301 → `https://zh.wikisource.org/wiki/Wikisource:%E9%A6%96%E9%A1%B5` (200) | [`about.html:51`](../about.html#L51) 및 같은 주소를 쓰는 출처 행 |
| [스페인어 위키문헌](https://es.wikisource.org/) | 301 → `https://es.wikisource.org/wiki/Portada` (200) | [`about.html:64`](../about.html#L64) |
| [Wikimedia Commons](https://commons.wikimedia.org/) | 301 → `https://commons.wikimedia.org/wiki/Main_Page` (200) | [`about.html:73`](../about.html#L73), 번역 정책 페이지 |
| [Google 광고 설정](https://myadcenter.google.com/) | 302 네 차례 → Google 광고 설정의 쿠키 안내 페이지 (최종 200) | [`privacy.html:20`](../privacy.html#L20), 번역 정책 페이지 |
| [aboutads.info](https://www.aboutads.info/) | 301 → `https://youradchoices.com/` (200) | [`privacy.html:20`](../privacy.html#L20), 번역 정책 페이지 |

확인한 리다이렉트는 모두 최종 응답 200으로 열렸다. Google 광고 설정 주소는 리다이렉트가 여러 단계라 최종 화면까지 약 5.6초 걸렸다.

## 느리거나 응답을 확인하지 못한 링크

| 결과 | 링크 | 위치 |
|---|---|---|
| 약 5.6초, 최종 200 | [Google 광고 설정](https://myadcenter.google.com/) — 위 리다이렉트 항목 참고 | [`privacy.html:20`](../privacy.html#L20) |
| 10초 시간 초과 — 상태 미확정 | [Michelangelo, Jonah](https://commons.wikimedia.org/wiki/File:Michelangelo,_profeti,_Jonah_04.jpg) | [`covers.js:1857`](../img/covers/covers.js#L1857) |
| 10초 시간 초과 — 상태 미확정 | [Haggai icon](https://commons.wikimedia.org/wiki/File:Haggai_Icones_Prophetarum_Veteris_Testamenti_(serietitel),_RP-P-1906-2199.jpg) | [`covers.js:1929`](../img/covers/covers.js#L1929) |
| 10초 시간 초과 — 상태 미확정 | [Michelangelo, Jeremiah](https://commons.wikimedia.org/wiki/File:Michelangelo,_profeti,_Jeremiah_01.jpg) | [`covers.js:2001`](../img/covers/covers.js#L2001) |
| 10초 시간 초과 — 상태 미확정 | [Jeremiah on the ruins of Jerusalem](https://commons.wikimedia.org/wiki/File:SA_160-Jeremia_op_de_puinhopen_van_Jeruzalem.jpg) | [`covers.js:2019`](../img/covers/covers.js#L2019) |
| 10초 시간 초과 — 상태 미확정 | [Vercingetorix surrenders to Caesar](https://commons.wikimedia.org/wiki/File:Lionel_Royer_-_Vercingetorix_Throwing_down_His_Weapons_at_the_feet_of_Julius_Caesar.jpg) | [`covers.js:2361`](../img/covers/covers.js#L2361) |
| 10초 시간 초과 — 상태 미확정 | [The baptism of the eunuch](https://commons.wikimedia.org/wiki/File:Rembrandt,_The_Baptism_of_the_Eunuch,_1626,_Museum_Catharijneconvent,_Utrecht.jpg) | [`covers.js:3351`](../img/covers/covers.js#L3351) |
| 10초 시간 초과 — 상태 미확정 | [The conversion of the Philippian jailer](https://commons.wikimedia.org/wiki/File:Bekering_van_de_gevangenenbewaarder_van_Filippi,_RP-P-OB-5877.jpg) | [`covers.js:3459`](../img/covers/covers.js#L3459) |
| 10초 시간 초과 — 상태 미확정 | [Paul before Felix](https://commons.wikimedia.org/wiki/File:Hogarth_-_Paul_Before_Felix,_1747-1751.jpg) | [`covers.js:3585`](../img/covers/covers.js#L3585) |
| 10초 시간 초과 — 상태 미확정 | [Vasco da Gama departs for India](https://commons.wikimedia.org/wiki/File:A_partida_de_Vasco_da_Gama_para_a_%C3%8Dndia_em_1497.jpg) | [`covers.js:3837`](../img/covers/covers.js#L3837) |
| 10초 시간 초과 — 상태 미확정 | [Machado de Assis portrait](https://commons.wikimedia.org/wiki/File:Machado_de_Assis_by_Marc_Ferrez.jpg) | [`covers.js:3855`](../img/covers/covers.js#L3855) |
| 10초 시간 초과 — 상태 미확정 | [Rua Direita, Rio de Janeiro](https://commons.wikimedia.org/wiki/File:Rua_Direita,_Rio_de_Janeiro_1865.jpg) | [`covers.js:3873`](../img/covers/covers.js#L3873) |

마지막 11개는 모두 Wikimedia Commons 주소다. 검사 요청이 시간 초과된 것이므로 실제 페이지가 삭제됐는지는 확인되지 않았다. 검사 결과는 실행 시점의 외부 서버 응답이며, 네트워크 상태에 따라 달라질 수 있다.

## 반영 (2026-12-17)

- 돈키호테 1905년 판 링크를 위키문헌의 현재 문서 `.../El_ingenioso_hidalgo_Don_Quijote_de_la_Mancha_(1905)/Tomo_I` 로 바꿨다. 리다이렉트는 모두 최종 200 이라 그대로 둔다.
