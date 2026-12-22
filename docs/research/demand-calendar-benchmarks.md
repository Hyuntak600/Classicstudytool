# Unstolen 수요 달력과 벤치마크 — 자세한 판 (2026-12-22 조사)

이 문서는 1차 판(`654a0f71`)을 `docs/research/handoff-demand-research.md` 의 7개 빈칸에 맞춰 다시 쓴 것이다. 문서만 고쳤고 앱 코드·배포·DB 는 건드리지 않았다. BUSINESS.md 1.1(작품 현황)·1.2(타깃)·1.3(언어 라인업)·3.0(구독 구조)·4.4(서버 수용량)와 같이 읽는다.

**표시**
- **[확인]** 출처 문서·공식 페이지에서 직접 본 값. 링크를 단다.
- **[확인·2차]** 공식 문서를 못 열고 언론·블로그·집계 사이트가 옮긴 값. 날짜 판단에는 쓰되 숫자는 반올림해 읽는다.
- **[계산]** 확인된 값에서 계산한 것. 식을 같이 적는다.
- **[추정]** 출처 없이 학사 관행·가정으로 잡은 값. 실제 접속·가입이 생기면 다시 맞춘다.
- **[못 찾음]** 이번 조사에서 근거를 찾지 못한 것. 12장에 모아 두었다.

---

## 0. 1차 판에서 바로잡은 것

| 1차 판 | 이번 조사 결과 |
|---|---|
| 수능은 "2027년 11월 중순"[추정] | **2027학년도 수능은 2026-11-19 에 이미 끝났다**(응시 488,134명). 다음은 **2028학년도, 2027-11-18(목)** [확인: [KDI](https://eiec.kdi.re.kr/policy/materialView.do?num=267335), [정책뉴스](https://www.korea.kr/news/policyNewsView.do?newsId=148943916)] |
| 수능 제2외국어·한문 "지원자 121,209명(+18.3%)" | 121,209 는 당일 **지원자**다. **응시자는 65,062명(전년 50,144 → +29.8%)**, **한문Ⅰ 응시자는 17,923명(+35.2%)**이다 [확인: [더리포트](https://www.thereport.co.kr/news/articleView.html?idxno=94248), [강사뉴스](https://www.lecturernews.com/news/articleView.html?idxno=215211), [베이비뉴스](https://www.ibabynews.com/news/articleView.html?idxno=157057)] |
| 한문 시험은 "『논어』『맹자』『사기』 같은 문언문" | 나라마다 다르다. 한국은 **논어·맹자·한시가 중심**, 일본·중국은 **출전이 해마다 크게 바뀐다**(2024~26 일본 공통테스트에 『사기』 없음). 4장 |
| 부하 모델: 동기화 인원만 센 단순식 | 첫 올리기 쓰기를 더한 식으로 바꿨다. 10장 |
| 이탈리아 마투리타 2차는 "라틴어·그리스어 번갈아" [추정] | 최근 5년 중 4번이 라틴어(2022·23·25·26), 그리스어는 2024 한 번 [확인·2차]. 5장 |
| 가오카오 6/7~8 "매년 고정" | 교육부는 2027년 날짜를 아직 발표하지 않았다. 관례로 6/7~8 이 예상일이다 [확인·2차: [高考100](https://www.gk100.com/read_63613.htm)] |

---

## 1. 한눈에 보는 결론

1. **영어권 인터넷 수요는 계절 변동이 작다(±10%).** Wikipedia 월별 조회수 4년 평균으로 보면 그리스어·라틴어·성경 원어는 1월이 가장 높고(지수 110) 6~8월이 가장 낮다(약 91~92). 달력 효과가 뚜렷한 곳은 **학교가 작품을 정해 주는 나라**(스페인 『엘 시드』, 이탈리아 『아이네이스』, 포르투갈 『우스 루지아다스』)로, 3·5월에 135 안팎으로 오르고 7~8월에 71~72로 떨어진다. 2장.
2. **가장 큰 사건은 달력이 아니라 이벤트다.** 영어판 『아이네이스』 조회수는 2026년 7월에 평소의 약 6배(231,967)로 뛰었다 [확인: [Wikimedia](https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/reference/page-views.html) 데이터]. 원인은 대형 영화·방송 같은 외부 이벤트로 보이나 [추정]. 큰 이벤트가 있으면 방문자를 서버가 감당할 준비를 해야 한다.
3. **시험 지정 작품에서 『아이네이스』가 가장 많이 겹친다.** AP(3자 자료)·HSC·VCE·OCR GCSE·OCR A레벨이 모두 『아이네이스』를 지정하고, 시험마다 쓰는 권이 다르다. 코퍼스에는 12권 원문이 이미 있지만 **분석된 행이 0** 이다. 먼저 1·2·4·6·10·12권(5,026행, 배치 단가 기준 약 A$4.3)을 채우는 것이 가장 효과가 크다. 5장.
4. **한국 수능 한문Ⅰ 응시자가 한 해에 35% 늘었다(13,255 → 17,923명).** 출제는 논어·맹자와 한시가 비슷한 비중이라고 알려져 있다 [확인·2차: [나무위키](https://namu.wiki/w/%EB%8C%80%ED%95%99%EC%88%98%ED%95%99%EB%8A%A5%EB%A0%A5%EC%8B%9C%ED%97%98/%EC%A0%9C2%EC%99%B8%EA%B5%AD%EC%96%B4%C2%B7%ED%95%9C%EB%AC%B8%20%EC%98%81%EC%97%AD/%ED%95%9C%EB%AC%B8%E2%85%A0)]. 코퍼스에는 논어·맹자가 있고 **한시가 없다.**
5. **무료 서버 한도는 방문자 약 460명/일(가입률 2%)에서 60% 경고선, 약 770명/일에서 100%** 에 닿는다 [계산, 10장]. 6단계의 "일 방문자 1,000명"보다 먼저다. **1월 신학기 홍보 전에 Workers Paid($5)를 켜 둔다.**
6. 앱 안에서 가장 두터운 첫 번째 수요층은 시험생이 아니라 **성경 원어 독자**다. 성경 사이트는 BibleHub 월 약 1,500만 방문, Blue Letter Bible 월 260만~500만 방문으로 Perseus(약 72만)의 약 4~20배다(9장). 시험은 학기 흐름을 만드는 보조 층이다.

---

## 2. 월별 수요 (언어 × 월)

### 2.1 Wikipedia 월별 조회수로 본 계절 지수 [확인: 데이터, 해석은 추정]

방법: 아래 문서들의 2022~2025 월별 조회수(사람 접속, 전체 기기)를 받아, 해마다 월 값 ÷ 그해 월평균을 구하고 4년을 평균했다. 100 = 그 문서의 연평균. 자료: [Wikimedia 페이지뷰 API](https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/reference/page-views.html). Wikipedia 조회수는 검색·학습 관심의 **대리 지표**일 뿐 Unstolen 방문자가 아니다 [추정].

| 묶음 (문서) | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 그리스·라틴 고전 (Aeneid, Iliad, Latin, Ancient Greek, Herodotus, Metamorphoses) | 110 | 99 | 103 | 99 | 103 | 90 | 91 | 95 | 102 | 104 | 101 | 103 |
| 성경 원어 (Koine Greek, Biblical Hebrew, Septuagint, Vulgate, Genesis, Romans) | 111 | 96 | 103 | 105 | 100 | 92 | 94 | 98 | 99 | 107 | 98 | 98 |
| 한문 (영어판 Analects, Classical Chinese, Shiji, Three Kingdoms) | 114 | 104 | 111 | 101 | 105 | 98 | 91 | 93 | 97 | 100 | 95 | 92 |
| **학교 연동** (es Cantar de mio Cid, it Eneide, pt Os Lusíadas, fr Latin, it Lingua latina) | 108 | 106 | **135** | 110 | **131** | 90 | **71** | **72** | 81 | 98 | 107 | 90 |
| 전체 6군(고전+성경) | 110 | 98 | 103 | 102 | 101 | 91 | 92 | 97 | 100 | 106 | 99 | 100 |

개별 문서에서 읽히는 것 [확인: 데이터]
- **교회력이 보이는 문서:** Lent는 2월 304·3월 410, Advent는 11월 340·12월 518. Gospel of John 은 4월 140(부활절 주간). → 성경 쪽 수요는 **절기 낭독 직전**에 짧게 솟는다.
- **학교 달력이 보이는 문서:** 스페인어판 『엘 시드』 3월 153·4월 125·5월 137, 7월 58·8월 62. 이탈리아어판 『아이네이드』 5월 142, 7월 66. 포르투갈어판 『루지아다스』 3월 135, 5월 142, 11월 125, 8~9월 64~68. → **학기 중 3~5월이 정점, 7~8월 바닥**.
- **큰 추세:** 2022→2025 영어판 Latin −35%, Koine Greek −14%, Records of the Grand Historian −62%, 학교 연동 es『엘 시드』−42%. 반대로 Odyssey +152%, Iliad +15%, Aeneid +15%. 검색 흐름이 AI 답변·영화·드라마 쪽으로 옮겨 가는 신호일 수 있으나 원인은 [추정].
- **이벤트 스파이크:** Odyssey 2025년 12월 지수 189(영화 홍보 무렵), Aeneid 2026년 7월 231,967·8월 126,524(평소 약 4만).

### 2.2 달력에 겹치는 사건으로 본 2027년 월별 수요 [추정, 근거 열 참조]

강도: ●●● 최고 · ●● 높음 · ● 보통 · ○ 낮음. 지수 110 이상이거나 큰 시험·절기가 겹치면 ●●●.

| 월 | 그·라 고전 | 성경 원어 | 한문 | 스·포 고전 | 근거 |
|---|---|---|---|---|---|
| 1 | ●●● | ●●● | ●● | ●● | 위키 지수 110·111·114. 새해 성경 읽기: YouVersion 은 2025-01-05 에 하루 79.8만 설치 기록 [확인: [ChurchLeaders](https://churchleaders.com/news/503794-youversion-bible-app-breaks-download-record.html)]. 일본 공통테스트 2027-01-16~17 [확인·2차: [リセマム](https://resemom.jp/article/2026/05/20/86119.html)]. 호주 빅토리아·퀸즐랜드 1학기 1/27 시작 [확인: [vic.gov.au](https://www.vic.gov.au/school-term-dates-and-holidays-victoria)] |
| 2 | ●● | ●●● | ○ | ●● | **재의 수요일 2/10**(Lent 지수 2월 304) [확인: [Wikipedia](https://en.wikipedia.org/wiki/Ash_Wednesday)]. NSW 동부 1학기 2/3, 브라질 대부분 2월 3~15일 개학 [확인: [Quero Bolsa](https://querobolsa.com.br/revista/inicio-aulas-2027)] |
| 3 | ●●● | ●●● | ● | ●●● | **한국 개학 3/2**·신대원 신입(헬라어·히브리어)[추정], 성주간 3/21~27·**부활절 3/28** [확인: [Bible Online](https://only.bible/en/study/calendar/resurrection/)], 학교 연동 지수 135 |
| 4 | ●● | ●● | ○ | ● | **독일 Abitur 라틴어 4/12~5/7**(주마다 다름, 6장) [확인·2차], 유월절 4/21 저녁~4/29 [확인: [Hebcal](https://www.hebcal.com/holidays/2027)], 호주 2학기 4/12 |
| 5 | ●●● | ●● | ● | ●●● | **AP 5/3~14, 라틴어 5/14** [확인: [College Board](https://apcentral.collegeboard.org/courses/ap-latin/exam)], 영국 GCSE·A레벨 5/10~6월 하순 [확인·2차: [Third Space](https://thirdspacelearning.com/blog/gcse-exam-dates-2027/)], 정교회 부활절 5/2·오순절 5/16 [계산] |
| 6 | ●● | ● | ●● | ●● | **프랑스 bac 철학 6/14, 전문과목 6/16~18(LLCA 6/18)**, **이탈리아 마투리타 6/16~17**, 스페인 PAU 6/1~3, 가오카오 6/7~8 [예상]. 이후 방학 |
| 7 | ○ | ● | ○ | ○ | 북반구 방학, 위키 지수 91 안팎. 학교 연동 71 |
| 8 | ● | ● | ○ | ○ | 독일 개학(8/10~9/15 주마다), 영국 GCSE 결과 8/19, 수능 원서 8~9월 [확인·2차] |
| 9 | ●●● | ●● | ● | ●● | **북반구 새 학년**(이탈리아 9/7~17, 스페인 9/3~10, 영국·미국 9월 초), 한국 2학기 9/1 [추정] |
| 10 | ●●● | ●●● | ●● | ● | 위키 지수 104·107. **HSC 필기 10/13~11/5** [확인·2차: [Eagleteach](https://www.eagleteach.com/guides/hsc-exam-timetable)], **VCE 시험기 10/26~11/17** [확인: [VCAA](https://www.vcaa.vic.edu.au/administration/key-dates/future-examination-periods)], **시므하트 토라 10/23~24**(토라 낭독이 창세기로 돌아옴) [확인: [Hebcal](https://www.hebcal.com/holidays/2027-2028)] |
| 11 | ●● | ●● | ●●● | ● | **수능 11/18** [확인], 신대원 입시(예: 삼육대 2026/11/19) [확인: [삼육대](https://www.syu.ac.kr/gtheology/)], **대림절 11/28** [계산], 브라질 ENEM(2026은 11/8·11/15, 2027 미정) [확인: [Band](https://www.band.com.br/educacao/noticias/calendario-dos-principais-vestibulares-2027-confira-datas-e-previsoes-202603311044)] |
| 12 | ○ | ●● | ○ | ○ | Advent 지수 518, 성탄(누가·마태 탄생 기사·이사야), 수능 성적 12/10, HSC 결과 12/15 [확인·2차] |

**주간·하루 흐름 [추정]:** 설교 준비자는 목~토, 학생은 일~목 저녁. D1 쓰기·읽기 한도는 00:00 UTC(멜버른 오전 10~11시, 서울 오전 9시)에 초기화된다. 미국 저녁(00~04 UTC)이 바로 그 뒤라 미국 사용자가 늘면 한도를 일찍 쓴다.

---

## 3. 작품별 성수기

### 3.1 그리스어
| 작품 | 몰리는 때 | 누가 | 메모 |
|---|---|---|---|
| 『일리아스』『오뒷세이아』 | 9~10월, 1월, 이벤트 때 | 대학 강독, 애호가 | 2025~26년 영화 홍보 무렵 급등 [확인: 데이터]. OCR A레벨 그리스어 2027~29 지정에 『오뒷세이아』가 있다는 정보는 3자 사이트 [확인·2차: [Lexicon Project](https://the-lexicon-project.com/library.html)] |
| 헤로도토스·플라톤·투키디데스·소포클레스 | 학기 중 | 고전학·역사·철학 | 이탈리아 마투리타 그리스어는 해마다 저자가 다르다(5장). 2024년은 플라톤 『미노스』 |
| 신약 27권 | 1월, 2~3월(사순절·성주간), 9월·3월(신학교 학기) | 신학생·목회자 | **RCL 공동 성서일과 2026-27 은 B해(마가), 2027-28 은 C해(누가), 2028-29 는 A해(마태)** [확인: [Vanderbilt RCL](https://lectionary.library.vanderbilt.edu/calendar/2026-27/?season=all)]. 복음서마다 그해 주일 설교 수요가 달라진다 [추정] |
| 70인역 38권 | 사순절, 정교회 성주간(2027 4/25~5/2) [계산] | 신학 연구자, 정교회 | 위키 지수 4월 102. 경쟁 도구가 적다 |

### 3.2 라틴어
| 작품 | 몰리는 때 | 누가 | 메모 |
|---|---|---|---|
| 『아이네이스』 | 9~5월, 막판 4~5월(AP)·10월(HSC·VCE) | AP·HSC·VCE·OCR | 시험마다 쓰는 권이 다르다(5장 표) |
| 소 플리니우스 『서간집』 | 4~5월(AP·GCSE) | AP Latin, OCR GCSE | **코퍼스에 없다**. 5장 |
| 키케로 | 학기 중 | HSC(『카일리우스 변호』), OCR A레벨(『로스키우스 변호』) | 『카일리우스』는 있고 『로스키우스』는 없음 |
| 오비디우스 『변신 이야기』 | 학기 중 | OCR GCSE 2027~28(4권 55~166행) | 코퍼스 15권 원문 있음, 분석 343/11,927행 |
| 교부·불가타 | 사순절·부활절, 대림·성탄 | 신학 연구자, 가톨릭 독자 | 불가타 73권 원문 있음 |
| 이탈리아 마투리타 | 1월 말 과목 발표 후 ~6월 | 리체오 클라시코 5학년 | 5장 |

### 3.3 성경 히브리어
- **1월** 새해 성경 읽기 계획이 창세기부터. **3월** 한국 신대원 히브리어 문법 시작 [추정].
- **사순절~부활절** 시편·이사야 53장. **유월절**(2027 4/21~29) 출애굽기 12장.
- **10월 하순** 토라 낭독이 창세기로 되돌아온다: 2027-10-23(일몰)~24, 2028-10-12~13 [확인: [Hebcal 5788](https://www.hebcal.com/holidays/2027-2028), 2028은 2차 자료].
- **대림절** 이사야 7·9·40장.

### 3.4 한문
- **한국 수능 한문Ⅰ:** 응시자 17,923명(2027학년도). 2028학년도 수능 2027-11-18, 6·9월 모의평가 날짜는 2027년 3월 시행계획 공고 때 정해진다 [확인: KDI]. 교육과정은 한문Ⅰ(교과서 13종) 중심, 한문 교육용 기초 한자 1,800자 [확인·2차]. 4장.
- **일본 공통테스트:** 2027-01-16~17. 국어 200점 안에서 한문은 45점 한 대문이다 [확인·2차: 1차 판 출처 리세맘]. 출전은 해마다 크게 다르다(4장).
- **중국 가오카오:** 2026년 응시 등록 1,290만 명(2025년 1,335만 → 45만 감소) [확인: [교육부](http://www.moe.gov.cn/jyb_xwfb/xw_zt/moe_357/2026/2026_zt08/mtbd/202606/t20260604_1438763.html)]. 2027년 날짜는 미발표, 관례 6/7~8.
- **『삼국지연의』(백화)**: 시험 수요는 거의 없고 방학(7~8월, 12~2월) 애호가 독서가 중심이다 [추정]. 위키 영어판 『Romance of the Three Kingdoms』 지수는 1월 120·3월 112로 평탄한 편이다.

### 3.5 스페인어·포르투갈어
- 『엘 시드의 노래』: 스페인 고교 문학 수업(학교 연동 위키 지수 3~5월 정점). 정확한 교과 편성은 CCAA별이라 [추정]. **코퍼스는 3칸타르 3,729행, 분석 9행.**
- 『우스 루지아다스』: 포르투갈 9학년 국어 학습 자료·10학년 필수 목록에 수록 [확인: [DGE 9학년](https://www.dge.mec.pt/sites/default/files/9_portugues.pdf), [10학년](https://www.dge.mec.pt/sites/default/files/es_10_portugues.pdf)]. 6/10 카몽이스의 날 [상식, 이번에 출처 미확인]. **코퍼스 10칸토 8,816행, 분석 8행.**
- 이 둘은 시험보다 **수업 진도**가 수요를 만든다. 학기 시작(2~3월·9월)에 맞춰 분석 행을 늘려 두는 것이 효과적이다.

---

## 4. 한문: 시험 출전 조사와 대표작 고르기

### 4.1 한국 — 수능 한문Ⅰ
- 응시자: 2026학년도 13,255명 → **2027학년도 17,923명(+35.2%)**. 제2외국어/한문 영역 전체는 50,144 → 65,062명(+29.8%)이고, 일본어Ⅰ(19,821명) 다음이 한문Ⅰ이다 [확인: [더리포트](https://www.thereport.co.kr/news/articleView.html?idxno=94248); 2026학년도 13,255명은 [나무위키](https://namu.wiki/w/2026%ED%95%99%EB%85%84%EB%8F%84%20%EB%8C%80%ED%95%99%EC%88%98%ED%95%99%EB%8A%A5%EB%A0%A5%EC%8B%9C%ED%97%98)·[고시위크](https://www.gosiweek.com/article/1065592718366390) 2차, 증가율 35.2%로 역산하면 일치].
- 범위: 한문Ⅰ 교과서 13종 중심, **한문 교육용 기초 한자 1,800자**, 이 밖의 한자는 주석 [확인·2차]. 실제로는 EBS 수능특강·수능완성 연계가 표준 [확인·2차: [나무위키 한문Ⅰ](https://namu.wiki/w/%EB%8C%80%ED%95%99%EC%88%98%ED%95%99%EB%8A%A5%EB%A0%A5%EC%8B%9C%ED%97%98/%EC%A0%9C2%EC%99%B8%EA%B5%AD%EC%96%B4%C2%B7%ED%95%9C%EB%AC%B8%20%EC%98%81%EC%97%AD/%ED%95%9C%EB%AC%B8%E2%85%A0)].
- 유형: 단문·산문, **논어·맹자**, **한시**. 논어·맹자와 한시의 비중이 거의 1:1 이라는 설명이 있다 [확인·2차].
- 『사기』『한비자』가 수능 한문 출전이라는 공식 자료는 **찾지 못했다** [못 찾음]. 1차 판의 "사기" 언급은 근거가 없어 지웠다.
- 연결: 코퍼스의 『논어』(20편 1,443행)·『맹자』(14편 2,535행)가 직접 해당. **한시(『당시삼백수』·『고문진보』)는 코퍼스에 없다.**

### 4.2 일본 — 공통테스트 국어(한문) 출전 [확인: [FiveSchools 출제 이력](https://fiveschools.com/3182/)]
| 연도 | 본시험 | 추시험 |
|---|---|---|
| 2021 | 欧陽脩『欧陽文忠公集』+『韓非子』 | 曾鞏「墨池記」+『晋書』王羲之伝 |
| 2022 | 阮元『揅経室集』 | 蘇軾の文章+『旧唐書』 |
| 2023 | 白居易『白氏文集』 | 安積艮斎+范祖禹 |
| 2024 | 杜牧「華清宮」+蔡正孫『詩林広記』+程大昌『考古編』 | 賀貽孫『激書』 |
| 2025 | 『論語』+皆川淇園『論語繹解』+田中履堂『学資談』 | 『淮南子』+『呂氏春秋』 |
| 2026 | 長野豊山『松陰快談』(2025·2026 연속 일본 한문) | 朱熹『論語或問』所収の蘇軾の説+王夫之『船山遺書』 |

- 센터시험 시절(1990~2020) 추시험에는 『三国志』(1997)·『後漢書』(2001)·『宋史』(2011) 같은 **정사류**도 나왔고, 본시험은 송~청 산문·시화가 대부분이다 [확인].
- 결론: **출전이 해마다 다르고 한 작품에 걸 수 없다.** 일본 시장은 작품 단위가 아니라 **구법·훈독 연습 도구**로 접근하는 것이 맞다 [추정]. 『사기』는 2021년 이후 본·추시험에 없다 [확인].

### 4.3 중국 — 고교 필수 암송 문언문과 가오카오
- 교육부 "고시문 암송 권장 72편" 중 문언문 32편(필수 10편 포함). 확인되는 편: 『논어』12장·「侍坐」·「季氏將伐顓臾」, 『荀子』「勸學」, 『사기』「屈原列傳」, 「諫太宗十思疏」, 「師說」, 「阿房宮賦」, 「六國論」, 「答司馬諫議書」, 「赤壁賦」, 「項脊軒志」, 「報任安書」(『한서』 수록), 『老子』, 『大學』·『中庸』(『禮記』), 『孟子』, 『莊子』「逍遙遊」, 「諫逐客書」, 「蘭亭集序」, 「滕王閣序」 [확인·2차: [中国教育在线](https://www.eol.cn/e_html/gsw72/index.html)].
- 가오카오 2025 전국Ⅰ권: 『左傳·昭公24年』·劉向『列女傳』·韓嬰『韓詩外傳』·崔述『考信錄』 4편 묶음 [확인: [教育在线 해설](https://gaokao.eol.cn/shiti/yw/202506/t20250607_2673255.shtml)]. 2024 신교과서Ⅰ권: 『資治通鑑·漢紀』+『讀通鑑論』(李陵 사건) [확인·2차]. 한 문제 안에 여러 출전을 비교하는 방식이 되었다.

### 4.4 출전 × 나라 × 코퍼스

| 출전 | 한국 수능 | 일본 공통테스트 | 중국 교과·가오카오 | 코퍼스 |
|---|---|---|---|---|
| 論語 | **중심** [확인·2차] | 2025 본시험, 2026 추시 | 12장+2편 | ✓ 20편 |
| 孟子 | **중심** [확인·2차] | — | 1편 | ✓ 14편 |
| 史記 | [못 찾음] | 2021~26 없음 | 「屈原列傳」 | ✓ 130권 |
| 老子·道德經 | — | — | 선택 | ✓ 81장 |
| 荀子·莊子 | [못 찾음] | — | 「勸學」「逍遙遊」 | ✗ |
| 禮記(大學·中庸) | [못 찾음] | — | 선택 | ✗ |
| 左傳·列女傳·韓詩外傳 | [못 찾음] | 『淮南子』『呂氏春秋』(2025 추시) | 2025 전국Ⅰ권 | ✗ |
| 漢書(報任安書) | [못 찾음] | — | 선택 | ✗ (『後漢書』만 ✓ 120권) |
| 資治通鑑 | [못 찾음] | 『続資治通鑑長編』(2018) | 2024 신교과서Ⅰ권 | ✗ |
| 三國志(정사) | — | 1997 추시 | — | ✓ 65권 |
| 한시(唐詩·古文眞寶) | **중심** [확인·2차] | 2023·2024 본시험에 시 포함 | 40편 시·사·곡 | ✗ |
| 古文觀止·唐宋八大家 | [못 찾음] | 송·청 산문 다수 | 「師說」「赤壁賦」등 | ✗ |
| 삼국지연의(백화) | 없음 | 없음 | 없음 | ✓ 120회 |

**문언문 대표작 선택(『삼국지연의』 외):**
1. **한시 선집**(『당시삼백수』 또는 『고문진보』) — 수능 한문Ⅰ의 한 축이고 코퍼스가 비어 있는 곳. 시 전용 칸(운자·평측) 설계가 필요하다.
2. **『資治通鑑』 선별본** — 2024 가오카오 출전이고 이미 있는 『사기』·『후한서』·『삼국지』와 시대가 이어져 독자층이 겹친다. 전체는 크므로 漢紀·魏紀부터.
3. **『荀子』·『莊子』·『禮記』(大學·中庸) 선별** — 중국 필수 篇目과 겹치고, 『논어』·『맹자』를 마친 한국 학습자가 다음에 찾는 자리 [추정].
4. **『古文觀止』** — 중국 필수 산문 篇目과 다수 겹칠 것으로 [추정]. 구체 편 대조는 추가 확인이 필요하다.
5. **『左傳』** — 2025 전국Ⅰ권 출전, 『춘추』 서사의 원류.

---

## 5. 코퍼스 대조: 시험 지정 작품 vs 지금 코퍼스

코퍼스 현재 상태: `data/catalog.json` 기준 **241개 작품, 등록 장 5,063개** (BUSINESS.md 1.1 의 197개·3,610개는 이전 수치). 분석 행 수는 `data/coverage.js` [확인: 로컬 파일]. 아래 "분석"은 (분석된 행/전체 행)이다.

### 5.1 라틴어·그리스어
| 시험·시기 | 지정 작품 (권·행) | 코퍼스 | 분석 | 우선 |
|---|---|---|---|---|
| **AP Latin** 2027-05-14 | 베르길리우스 『아이네이스』와 플리니우스 서한 (3자 자료) [확인·2차: [EduAvenues](https://www.eduavenues.com/blog/ap-latin-guide)]. 공식 시험 페이지는 지정 작가를 적지 않는다 [확인: College Board] | 아이네이스 12권 ✓ / 플리니우스 ✗ | 0 / 9,896 | **높음** |
| **HSC Latin Continuers** 2026·2027 | 키케로 『카일리우스 변호』 30–39, 42–45, 48–53, 61–65장 / 『아이네이스』 6권 268–316, 388–702, 756–797행 [확인: [NESA](https://www.nsw.gov.au/education-and-training/nesa/curriculum/languages/continuers/latin-stage-6-2014/course-prescriptions-2025-2027)] | 카일리우스 변호 ✓(1편 80행) / 아이네이스 6권 ✓ | 0 / 0 | **높음** (HSC 필기 10/13~11/5) |
| **VCE Latin** Unit 4 | 『아이네이스』 한 권의 지정 행을 VCAA 사이트에 공지 [확인: [VCAA](https://www.vcaa.vic.edu.au/curriculum/vce-curriculum/vce-study-designs/latin/advice-teachers/advice-teachers-latin-6)]. 연습 사이트는 2026 = 10권, 2027 = 12권 1–160·793–952행(CoastEd 원문은 열지 못하고 검색 요약만 봄) [확인·2차, 비공식: [VCE Latin Mastery](https://vcelatinmastery.com.au/)·CoastEd] | 10권 ✓(908행)·12권 ✓(952행) | 0 | **높음** — VCAA 공식 2027~29 목록 확인 필요 |
| **OCR GCSE Latin** 2027·2028 | 『아이네이스』 2.1–56, 195–253 / 오비디우스 『변신』 4.55–166 / 겔리우스 5.14 / 플리니우스 『서간』 9.33 / 아풀레이우스 『변신』 5.21–27 [확인: [OCR 선집](https://www.barnesandnoble.com/w/ocr-anthology-for-latin-gcse-2027-2028-tim-chambers/1146297468?ean=9781350424487), [OCR 공지](https://www.ocr.org.uk/administration/support-and-tools/subject-updates/latin-classical-greek-spec-updates-760211/)] | 아이네이스 2 ✓ / 변신 4권 ✓ / 겔리우스 ✗ / 플리니우스 ✗ / 아풀레이우스 ✗ | 변신 분석은 1·14권 위주 | 중간 (플리니우스는 AP와 겹침) |
| **OCR A레벨 Latin** 2027·28·29 (5주기 3년) | 『아이네이스』 4권 발췌, 키케로 『로스키우스 변호』 발췌 [확인·2차: Bloomsbury 카탈로그, 글자 깨짐 → 행 범위는 OCR H443 명세서 확인 필요]. 미리 안 보여 주는 글: 리비우스·오비디우스 [확인: OCR 공지] | 아이네이스 4권 ✓ / 로스키우스 ✗ / 리비우스 ✗ / 오비디우스 ✓ | 0 | 중간 |
| **OCR A레벨 Greek** 2027~29 | 리시아스(에라토스테네스 살해), 호메로스 『오뒷세이아』, 에우리피데스 『트로이의 여인들』 (3자 사이트, 어느 것이 GCSE·A레벨인지 불명) [확인·2차: [Lexicon Project](https://the-lexicon-project.com/library.html)]. 미리 안 보여 주는 글: 크세노폰·에우리피데스 [확인: OCR] | 오뒷세이아 ✓ / 리시아스 ✗ / 에우리피데스 ✗ | 오뒷세이아 진행 중 | 낮음 (GCSE 그리스어 933명·A레벨 206명, 8장) |
| **이탈리아 마투리타** 리체오 클라시코 | 해마다 저자가 바뀜. 2023 세네카 『서간』, 2024 플라톤 『미노스』, 2025 키케로(『우정론』 26–27로 보도), **2026 퀸틸리아누스 『웅변교육』 1권** (2013년 이후 처음) [확인: [Fanpage](https://www.fanpage.it/attualita/quintiliano-alla-maturita-2026-con-brano-dallinstitutio-oratoria-per-latino-al-classico-la-traccia/), [Skuola.net](https://www.skuola.net/news/maturita/maturita-seconda-prova-classico-autori-26-anni.html)]. 그리스어: 2018 아리스토텔레스, 2016 이소크라테스, 2010 플라톤 『소크라테스의 변론』 [확인·2차: [Studenti.it](https://www.studenti.it/Seconda-prova-maturita-autori-versione-greco-traduzione.html)] | 플라톤(변론·향연·국가) ✓, 키케로(카틸리나·카일리우스) ✓ | 0 | 작품을 겨냥할 수 없음 — 학습 도구로 접근 |
| **프랑스 bac LLCA** 2027-06-18 | 한정 목록(programme limitatif) 작품 [못 찾음] | — | — | 목록 확인 후 |
| **독일 Latinum·Graecum** | 주(州)별 요건. 2005 KMK 결의에 근거 [확인·2차: [BASS NRW](https://bass.schule.nrw/888.htm)]. 지정 작품 목록 [못 찾음] | — | — | 확인 후 |

### 5.2 비시험 작품에서 눈에 띄는 것
- 『변신 이야기』 15권(11,927행): 분석 343행 — 오비디우스가 OCR GCSE·A레벨에 나오므로 시험 수요와 겹치는 4권을 먼저 분석하면 효과가 있다 [추정].
- 『엘 시드의 노래』 3칸타르(3,729행) 분석 9행, 『루지아다스』 10칸토(8,816행) 분석 8행 — **학교 연동 수요(2장 지수 135)가 있는데 분석이 비어 있다.**
- 『삼국지연의』 120회(31,060행) 분석 12행.
- 일리아스는 CLAUDE.md §9 기준 전권 완료.

---

## 6. 국가별 학사력 (월 단위, 2026-27 학년도·2027 시험)

| 나라 | 학년·학기 시작 | 시험·시기 | 비고 |
|---|---|---|---|
| **한국** | 3/2 개학, 9/1 2학기 [추정] | **수능 2027-11-18**, 성적 12/10. 원서 8~9월. 6·9월 모의평가는 2027년 3월 시행계획 공고 때 확정 [확인: [KDI](https://eiec.kdi.re.kr/policy/materialView.do?num=267335)] | 신대원 입시는 가을(예: 삼육대 2026/11/19) |
| **일본** | 4월 신학년 [추정] | 공통테스트 2027-01-16~17 [확인·2차] | 출전 예측 불가(4.2) |
| **중국** | 9월·2월 학기 [추정] | 가오카오 6/7~8 [예상, 교육부 미발표]. 2026 응시 1,290만 [확인] | |
| **호주** | **빅토리아·퀸즐랜드 1/27**, NSW 동부 2/3·서부 2/10. 빅토리아 2학기 4/12~6/25, 3학기 7/12~9/17, 4학기 10/4~12/17 [확인: [vic.gov.au](https://www.vic.gov.au/school-term-dates-and-holidays-victoria), [TeachBuySell](https://teachbuysell.com.au/teacher-guides/school-term-dates-2027)] | **HSC 필기 10/13~11/5**, 시간표 4/30 공개, 결과 12/15 [확인·2차]. **VCE 10/26~11/17** [확인: VCAA] | 대학 1학기는 2월 말~3월 초 [추정]. 운영자 거주지 |
| **미국** | 봄학기 1월 중순, 가을학기 8월 하순 [추정] | **AP 5/3~14, 라틴어 5/14 2교시**, 늦은 시험 5/17~21 [확인: [College Board](https://apstudents.collegeboard.org/exam-dates)] | |
| **영국** | 9월 초 가을학기 [추정] | GCSE·A레벨 **5/10~6/18**, 예비일 6/23, GCSE 결과 8/19 [확인·2차: [Third Space](https://thirdspacelearning.com/blog/gcse-exam-dates-2027/)] | OCR A레벨 라틴·그리스어 5주기를 2027·28·29 3년으로 연장 [확인: OCR] |
| **독일** | 2026/27 개학 8/10(헤센)~9/15(바이에른), 주마다 다름 [확인·2차: [Kalenderpedia](https://www.kalenderpedia.de/ferien/ferien-schuljahr-2026-27.html)] | **Abitur 라틴어 2027:** 니더작센 4/12, 헤센 GK 4/15·LK 4/28, 베를린 4/19(재시 6/1), 바이에른 4/21(심화)·5/7(기초), 노르트라인-베스트팔렌 4/26, 메클렌부르크 4/29(PDF 분류 불명확), 브레멘 5/4(오래된 자료). 서면 기간: 바덴-뷔르템베르크 4/16~5/5, 함부르크 4/13~5/5 [확인·2차: [StudyHelp](https://shop.studyhelp.de/blogs/lernwelt/abitur-termine-2027-nach-bundesland), [베를린 시험표](https://www.berlin.de/sen/bildung/schule/pruefungen-und-abschluesse/pruefungsplan-2027.pdf)] | 4~5월 한 달 사이 라틴어 Abitur가 몰린다 |
| **프랑스** | 9월 초 [추정] | bac **철학 6/14, 전문과목 6/16~18**(LLCA 6/18), 선택 Grand Oral 6/21~7/2, 결과 7/6 [확인: [education.gouv.fr](https://www.education.gouv.fr/reussir-au-lycee/baccalaureat-brevet-cap-parcoursup-le-calendrier-2027-341384)]. 2026 LLCA 시험은 6/18 4시간 [확인: [L'Etudiant](https://www.letudiant.fr/bac/corriges-du-bac/article/bac-llca-2026-sujets-de-l-epreuve.html)] | |
| **이탈리아** | 9/7(볼차노)~9/17(풀리아), 대부분 9/14~15. 종강 6월 초~중순 [확인·2차: [AdnKronos](https://www.adnkronos.com/cronaca/calendario-scolastico-2026-2027-date-regioni-e-ponti_hOGIa3zu5ZyWnbpz06IRv)] | **마투리타 1차 2027-06-16 08:30, 2차 6/17**, 보충 7/1 [확인·2차: 같은 검색 요약, 원문 미열람] | 2차 시험은 라틴어 또는 그리스어: 2022·2023·2025·2026 라틴어, 2024 그리스어 [확인·2차] → 최근 5년 중 4번이 라틴어 |
| **스페인** | 개학 9/3(바스크)~9/10(안달루시아·발레아레스), 종강 6/18~24 [확인·2차: [MiCole](https://www.micole.net/articulos/admisiones-becas-y-ayudas/plazos-y-fechas-de-matriculacion/calendario-escolar-espana-2026-2027-fechas-clave)] | **PAU 6/1~3**(카나리아 6/1~4) [확인·2차: [uTalento](https://www.utalento.io/es/guide/calendario-de-orientacion)] | |
| **브라질** | 개학 2/3(미나스)~2/15(리우그란데두술) [확인·2차: [Quero Bolsa](https://querobolsa.com.br/revista/inicio-aulas-2027)] | ENEM 2026은 11/8·11/15, 2027 미정. 주요 입시 1차 10~11월 [확인·2차: Band] | 『루지아다스』가 입시 필독인지는 [못 찾음] |
| **포르투갈** | 9월 중순 [추정] | 국가시험 6~7월 [추정] | 카몽이스의 날 6/10 [상식] |

---

## 7. 교회력 2027~2029

| 해 | 재의 수요일 | 종려주일 | 부활절(서) | 부활절(동방) | 오순절(서) | 대림 1주 | 성서일과(RCL) |
|---|---|---|---|---|---|---|---|
| 2027 | **2/10** | 3/21 [계산] | **3/28** | **5/2** | 5/16 [계산] | 11/28 [계산] | 2026-11-29~2027-11-27 **B해(마가)** |
| 2028 | **3/1** | 4/9 [계산] | **4/16** | **4/16** | 6/4 [계산] | 12/3 [계산] | 2027-11-28~ **C해(누가)** |
| 2029 | 2/14 [계산] | 3/25 [계산] | **4/1** | **4/8** | 5/20 [계산] | 12/2 [계산] | 2028-12-03~ **A해(마태)** |

출처: 부활절·재의 수요일 [확인: [Bible Online](https://only.bible/en/study/calendar/resurrection/), [Wikipedia](https://en.wikipedia.org/wiki/Ash_Wednesday)], 성서일과 해 구분 [확인: [Vanderbilt RCL](https://lectionary.library.vanderbilt.edu/calendar/2026-27/?season=all), [Wikipedia](https://en.wikipedia.org/wiki/Revised_Common_Lectionary)]. 오순절은 부활절 + 49일, 대림 1주는 성탄 앞 네 번째 주일, 종려주일은 부활절 − 7일로 계산했다.

유대력 [확인: [Hebcal](https://www.hebcal.com/holidays/2027), [Hebcal 5788](https://www.hebcal.com/holidays/2027-2028)]: 유월절 2027 4/21 저녁~4/29. 로쉬 하샤나 2027 10/1 저녁~10/3, 시므하트 토라(디아스포라) 10/23 저녁~10/24. 2028은 로쉬 하샤나 9/20 저녁, 시므하트 토라 10/12~13, 유월절 4/10 저녁부터(둘 다 2차 자료).

**수요에 주는 영향 [추정]**
- **1월 성경 통독 시작**: 통독 계획은 흔히 1월 1일 창세기·마태복음(또는 시편)에서 시작한다. YouVersion 은 2025-01-05 에 하루 79.8만 건 설치로 기록을 세웠고 창업자는 해마다 연초에 이용이 계절적으로 늘어난다고 말했다 [확인: [ChurchLeaders](https://churchleaders.com/news/503794-youversion-bible-app-breaks-download-record.html)]. → 신약·히브리어 수요는 **1월 첫 2주**가 가장 높다. 코퍼스는 신약 27권·구약 39권 원문이 있고 CLAUDE.md §3 기준 분석은 창세기 1장 중심이므로, 1월 전에 **창세기·마태·시편 앞부분의 분석 행**을 늘려 두는 것이 가장 효과적이다.
- **사순절~부활절**: 2027은 2/10~3/28, 2028은 3/1~4/16으로 **2028년은 한 달 늦다**. 복음서 수난 기사와 시편·이사야 53장이 오른다(위키 Lent 지수 3월 410).
- **성서일과**: 2026-27 마가, 2027-28 누가, 2028-29 마태. 설교 준비자는 그해 복음서를 원어로 읽는다 [추정]. 2027 하반기에는 누가 1~2장이 대림 직전(11/28)부터 늘 수 있다.
- **토라 낭독 재시작(10월 하순)**: 창세기·히브리어 독자의 2차 정점. 위키 『Biblical Hebrew』 지수 10월 116.
- **70인역·정교회**: 부활절이 2027은 5/2, 2028은 서방과 같은 날(4/16)이다.

---

## 8. 시장 크기 (시험·학습자 수)

| 대상 | 숫자 | 표시 |
|---|---|---|
| AP Latin 응시자 (2025) | 4,336~4,339명 (2024: 4,264) | [확인: [College Board](https://apcentral.collegeboard.org/media/pdf/ap25-latin-score-distributions.pdf)] |
| National Latin Exam (2023, 14개국) | 10만 7천 명 이상 | [확인: [Wikipedia](https://en.wikipedia.org/wiki/National_Latin_Exam)] |
| 영국 GCSE 라틴어 / 그리스어 (2025) | 8,403 / 933명 | [확인: [CUCD](https://cucd.blogs.sas.ac.uk/files/2025/09/CUCD-Bulletin-2025.08-Statistics-2024-25.pdf)] |
| 영국 A레벨 라틴어 / 그리스어 (2025) | 989 / 206명 | [확인: CUCD] |
| 영국 대학 고전학 단일 전공 (2024-25, 전일제 환산) | 1,283명 | [확인: CUCD] |
| 독일 라틴어 학습자 | 약 54만 명(2024/25), 2021/22 539,000명(6.4%), 2010/11 807,800명(9.2%) | [확인·2차: [Die Lateinseite](https://die-lateinseite.de/wie-viele-schueler-lernen-heute-noch-latein-2026/), Destatis 인용] |
| 독일 고대 그리스어 학습자 | 약 1만 명(2024/25) | [확인·2차: 같은 페이지] |
| 프랑스 LLCA 전문과목 1학년 | 1,171명(2020) → 744명(2024) | [확인·2차: [교육부 보고서](https://www.education.gouv.fr/sites/default/files/document/les-parcours-de-lettres-langues-et-sciences-humaines-au-lyc-e-quel-paysage-quels-d-bouch-s-quels-enjeux--525204.pdf), 연도 귀속 일부 불확실] |
| 프랑스 2학년 라틴어 선택 | 24,874명(2019) → 21,320명(2020) | [확인·2차: 같은 보고서] |
| **한국 수능 한문Ⅰ** (2027학년도) | **17,923명**, 수능 전체 응시 488,134명 | [확인] |
| 중국 가오카오 (2026) | 1,290만 명 | [확인: 교육부] |
| Duolingo 라틴어 학습자 | 약 178만(코스 페이지 스냅샷)~233만(2025-09 블로그), 출처마다 다름 | [확인·2차: [DuoPlanet](https://duoplanet.com/duolingo-languages-list/), [Duolingo](https://www.duolingo.com/courses)] |
| Reddit r/latin / r/AncientGreek | 139,036 / 50,094명 | [확인·2차: [reddapi](https://reddapi.dev/subreddits/latin/insights), [reddapi](https://reddapi.dev/subreddits/ancientgreek/insights), 집계 날짜 불명] |

읽는 법 [추정]: 영어권 시험생은 연 수천~수만 명이라 시험만 겨냥하면 연간 Pro 수십~수백 명 규모다. **한국 수능 한문(1.8만)·독일 라틴어 학습자(54만)·성경 원어 독자**가 더 큰 풀이고, Duolingo 라틴어 학습자 수백만 명은 "입문 이후 원전 직독"으로 올라올 후보군이다. 독일은 국가 단위 Latinum 응시자 통계가 없어 [못 찾음] 시험생 수가 아니라 학습자 수로만 가늠할 수 있다.

---

## 9. 벤치마크: 트래픽·가격·사용자

### 9.1 트래픽·규모 (모두 3자 추정치, 폭이 크다)
| 서비스 | 지표 | 값 | 표시 |
|---|---|---|---|
| **BibleHub** | 월 방문 | 약 1,540만(2025-11, Semrush), 1,653만(2025-05), 1,612만(Similarweb, HypeStat 인용) | [확인·2차: [Semrush](https://cw.semrush.com/website/biblehub.com/overview), [HypeStat](https://hypestat.com/info/biblehub.com)] |
| **Blue Letter Bible** | 월 방문 | 263만(2025-12 Semrush), 500만(Similarweb 인용), 410만(MRR Track) | [확인·2차: [HypeStat](https://hypestat.com/info/blueletterbible.org), [MRR Track](https://mrrtrack.com/saas/blueletterbible.org)] |
| **Perseus (tufts)** | 월 방문 | 71.7만(2026-04, Similarweb, 전월 −10.4%) | [확인·2차: [Similarweb](https://www.similarweb.com/website/perseus.tufts.edu/)] |
| Perseus 4 | 월 고유 사용자 | 30만 이상(2022/23학년도) | [확인: [PDLD 저널](https://pdldatajournal.pubpub.org/pub/el65xygp)] |
| Scaife Viewer | 방문 수 | [못 찾음] (작품 2,699개·판본 3,860개) | [확인: [Scaife](https://scaife.perseus.org/)] |
| YouVersion | 하루 설치 최고 | 79.8만(2025-01-05) | [확인: ChurchLeaders] |
| Similarweb 세계 순위 (2026-10) | | BibleGateway #541 · Bible.com #1,724 · BibleHub #3,262 · GotQuestions #7,076 · Blue Letter Bible #9,707 · StudyLight #86,369 | [확인: [Similarweb](https://www.similarweb.com/website/biblehub.com/competitors)] |

- **Perseus 는 봇·LLM 크롤러 때문에 2026-04-07 에 서비스가 멈춘 적이 있다**(4/8 복구) [확인: [Perseus 공지](https://sites.tufts.edu/perseusupdates/2026/04/07/perseus-4-0-outage/)]. 트래픽 수치에 봇이 섞일 수 있고, Unstolen 도 정적 파일 대량 크롤링에 대비해야 한다는 신호다.
- 성경 원어 도구(BibleHub·BLB)는 고전 도구(Perseus)보다 방문이 **4~20배** 크다 [계산: 263~1,540만 ÷ 71.7만]. 1.2의 타깃 중 신학생·목회자를 먼저 겨냥하는 근거다.

### 9.2 가격
| 제품 | 가격 | 표시 |
|---|---|---|
| Logos | 월 구독 Premium $9.99(연 $99.99), Pro $14.99(연 $149.99), Max $19.99(연 $199.99). 일시불 패키지 $259.99~$294.99부터 | [확인·2차: [Scribe](https://scribe-bible.app/blog/logos-bible-software-pricing), [ScriptureVerse](https://www.scriptureverse.app/blog/bible-software-pricing-compared-2026-logos-vs-accordance-vs-free-tools)] — 원어 문법 검색은 Max 에 해당 |
| Accordance | Basic Starter $49 일시불, 연구용 라이브러리 약 $400부터, 원어 묶음 $500~1,500(추정치) | [확인·2차: 같은 비교 글] |
| Perseus·Scaife·BibleHub·Blue Letter Bible | 무료 | [확인·2차] |
| Duolingo 라틴어 | 무료 코스(Super 구독은 별도) | [확인·2차] |
| **Unstolen (계획)** | 전체 서재 월 $5.99 / 연 $55, 코어 고전 단일 언어 월 $3.99 / 연 $39 | BUSINESS.md 3.0 |

→ Unstolen 전체 서재 연 $55 는 Logos Max 연 $199.99 의 약 28%, Premium 연 $99.99 의 약 55% 다 [계산]. 무료 경쟁이 많은 시장이므로 가격이 아니라 **내 번역·단어장·동기화가 한 화면**이라는 점이 결제 이유다(BUSINESS.md 3.0 '한 큐 학습').

### 9.3 전환·가격 중앙값 (RevenueCat 2026 교육 앱 보고서) [확인: [RevenueCat](https://www.revenuecat.com/state-of-subscription-apps-2026-education)]
| 항목 | 교육 앱 중앙값 | Unstolen |
|---|---|---|
| 다운로드 → 체험 시작 (30일) | 6.5% | 웹이라 직접 비교 어려움 |
| 체험 시작이 첫날인 비율 | 78.5% (모든 범주 중 가장 낮음) | 써 보고 나중에 결정하는 유형 |
| 결제가 첫날 일어나는 비율 | 28.5% | 14일 체험 끝 무렵 안내가 중요 |
| 체험 기간 | 절반(50.3%)이 5~9일 | 14일(길다 → 학기·시험 일정에 맞추기 좋음) |
| 연간 요금제 비중 | 교육 등 3개 범주가 59~66% | 연간 기본 추천과 맞음 |
| 연간 가격 | $44.99 | $55 (중앙값보다 약 22% 높음) |
| 월간 가격 | $9.99 | $5.99 (중앙값보다 약 40% 낮음) |
| 1년 뒤 연간 결제자 1인 실현 가치 | $22.82 | — |

무료→Pro 3~5% 목표(BUSINESS.md)는 상시 무료 웹서비스에서는 높은 편이라 처음엔 1~2% 로 계획하는 편이 안전하다 [추정].

---

## 10. 서버 부하 예측 (BUSINESS.md 4.4 의 하루 쓰기 계산 사용)

### 10.1 모델 [계산, 가정은 4.4 와 같음]
- 하루 쓰기 한도 100,000행(00:00 UTC 초기화). 올리기 N행이면 2N+1행이 쓰기로 센다.
- 동기화하는 사람 S = 최근 14일 체험 가입자 + 유료. 하루 새 가입 X = 방문자 V × 월 지수 × **가입률 2% [추정]**. 체험 14일 내내 쓴다고 가정(보수적).
- 보통 사용 하루 쓰기 420행(4.4), 1단계 간격 손보기 후 300행(4.4 계획의 추정값).
- 새 가입자의 첫 올리기: 보통 N=300행 → 601 쓰기, 무거운 사용자(운영자급 4,646행) → 9,293 쓰기.
- **하루 쓰기 W = 420 × 14X + 601 × X = 6,481 × X** (1단계 후 4,801 × X).

### 10.2 방문자별 한도 점유율
| 평균 방문자/일 | 1월(지수 110) 새 가입 X | 동기화 S | 쓰기 점유 | 6월(지수 91) | 1단계 후 1월 |
|---|---|---|---|---|---|
| 300 | 6.6 | 92 | 43% | 35% | 32% |
| 500 | 11.0 | 154 | **71%** | 59% | 53% |
| 800 | 17.6 | 246 | **114%** | 94% | 84% |
| 1,200 | 26.4 | 370 | 171% | 142% | 127% |
| 2,000 | 44.0 | 616 | 285% | 236% | 211% |

- **60%선(경고) = 방문자 약 460명/일**, **100% = 약 770명/일**(월 지수 100 = 연평균, 가입률 2%, 1단계 전). 가입률 1%면 각각 약 930·1,540, 3%면 약 310·510 [계산]. 1단계 후에는 625·1,040.
- 월 지수는 ±10% 라 **방문자 규모가 같다면 계절 차이는 작다.** 큰 위험은 아래 두 가지다.

### 10.3 위험 두 가지
1. **신학기 가입 몰림**: 2월 셋째 주~3월 둘째 주(한국·호주·브라질 개학 + 사순절), 9월 첫 주~셋째 주에 가입이 평소의 2~3배로 늘 수 있다 [추정]. 방문자 500명/일에서 2배가 되면 점유율은 약 140%다. **그 전에 Workers Paid 로 옮긴다.**
2. **무거운 첫 올리기**: 운영자급 사용자(4,646행 → 쓰기 9,293)는 한 명이 하루 한도의 9.3%다. **하루 10명이면 93%.** 학기 초 몰림 때 가장 먼저 터지는 곳이다. 4.4 의 "하루 올리기 6,000행" 상한이 한 사람의 폭주를 막고, 첫 올리기를 이틀에 나눠 올리게 하는 방법도 있다 [추정].

### 10.4 정적 읽기는 D1 을 쓰지 않는다
원문·정적 페이지는 Cloudflare 정적 파일이라 요청 수 한도가 없다(4.4). 『아이네이스』 조회수가 6배로 뛴 것 같은 **이벤트 스파이크는 가입으로 이어지는 만큼만** D1 에 닿는다. 읽기만 늘면 서버 걱정은 없고, **IP당 요청 한도(학교 와이파이)** 와 **봇 크롤링**이 따로 관리 대상이다.

### 10.5 Paid 이후 비용
Workers Paid $5/월에 쓰기 5천만행/월이 포함된다. 동기화 1,000명 × 하루 420행 × 30일 = 1,260만행/월, 3,000명이면 3,780만행/월 → **3,000명까지 $5 [계산]**. 5,000명이면 약 6,300만행으로 약 $13 초과(4.4 표와 같음).

---

## 11. 홍보·준비 달력 (권장)

| 언제 | 할 일 | 근거 |
|---|---|---|
| **지금~2027-01-05** | **Workers Paid($5) 켜기**, 마이그레이션 0008 은 Worker 보다 먼저(docs/sync-rules.md), IP·로그인 요청 한도 올리기 확인 | 1월 지수 110, 방문자 460명/일이 경고선(10장). 첫 구독자 전에 Paid 로 (4.4) |
| 1월 첫 주 | "새해 읽기" 진입(창세기·마태·시편) 화면, r/AncientGreek·r/latin 소개(각 커뮤니티의 자기홍보 규칙 먼저 읽기) | YouVersion 1/5 기록, 위키 지수 1월 110~114 |
| 2월 3~15일 | 호주·브라질 개학 — 학교 와이파이 IP 한도 재확인 | 6장 |
| **2/10** | 사순절 시작: 복음서 수난 기사·시편·이사야 53장 묶음 안내 | Lent 지수 3월 410 |
| **2월 말~3/2** | 한국 신학기: 신대원·교회 모임 홍보, 논어·맹자 분석 행 보강 | 한국 3/2 개학, 수능 한문Ⅰ +35% |
| 3/21~3/28 | 성주간·부활절 — 마가 수난 기사(RCL B해) | 7장 |
| 3~4월 | **AP·HSC·VCE·OCR 대비 『아이네이스』 지정 권 표시**(공식 목록 확인 후), 독일 Abitur 4월 | 5/14 AP, 4/12~5/7 Abitur |
| 4/30 | NESA HSC 시간표 공개 → 라틴어 시험일 확인 | 6장 |
| 5/3~14 | AP(라틴어 5/14), 영국 GCSE·A레벨 | 6장 |
| 6/1~18 | 스페인 PAU, 프랑스 bac(LLCA 6/18), 이탈리아 마투리타 | 6장 |
| **7~8월** | 큰 작업: DB 분할 설계, 한시 칸·신규 작품 등록, 서버 점검 | 지수 91~92로 가장 한가 |
| **8월 말까지** | 동기화 한도·요청 한도 재점검, 9월 홍보 2차 | 9월 신학기 파도 |
| 10/13~11/17 | HSC·VCE 대비(『아이네이스』 6권·지정 권, 『카일리우스 변호』) | 6장 |
| 10/23 | 시므하트 토라 — 창세기 독자 안내 | 7장 |
| 11/18 | 수능 한문Ⅰ 대비(논어·맹자·한시) | 4.1 |
| 11/28 | 대림절(누가 1~2·이사야) | 7장 |

**2028년은 달력이 달라진다:** 재의 수요일 3/1, 부활절 4/16(정교회와 같은 날), 대림 12/3. 사순절 홍보를 한 달 늦춘다.

---

## 12. 못 찾은 것·확인이 더 필요한 것
1. **독일 Latinum·Graecum 응시자 수:** 전국 통계 없음(주(州)가 시험을 운영). 라틴어·그리스어 학습자 수(8장)만 확보. 지정 작품도 주별 [못 찾음].
2. **프랑스 bac LLCA 응시자(2026·2027)와 한정 목록:** 2024년 전문과목 1학년 744명(2차)만. 2026 시험 지문 저자는 페이지에 없음 [못 찾음].
3. **VCE Latin 2027~29 지정 행:** VCAA 공식 목록을 못 열었다. 2027 = 12권 1–160·793–952행은 CoastEd 검색 요약이고 원문은 열지 못함 → **공식 확인 필요.**
4. **수능 한문Ⅰ 출전 목록:** 응시자 수는 확보(17,923명). EBS 연계 교재 출전·교과서 13종 수록 목록은 [못 찾음].
5. **AP Latin 지정 작가·행:** College Board 시험 페이지에 없고 CED PDF 를 못 열었다. 『아이네이스』+플리니우스는 3자 자료.
6. **OCR A레벨 라틴어·그리스어 행 범위, GCSE 그리스어 지정 작품:** OCR H443·H444 명세서(v2.0) 확인 필요.
7. **이탈리아 마투리타 2027 과목:** 1월 말 발표 예정. 2022 라틴어 저자도 확인 못 함.
8. **가오카오 2027 날짜(공식)**, 포르투갈 학사력·국가시험, 카몽이스의 날 출처.
9. **일본 공통테스트 한문 배점**은 1차 판 출처(리세맘) 값을 유지하나 직접 재확인하지 않았다.
10. **Google Trends 직접 자료:** 열람 불가. Wikipedia 조회수로 대신했고 한계는 2.1 에 적었다.
11. **Scaife Viewer 트래픽, Accordance 원어 묶음 정가:** 공개 자료 없음/3자 추정.
12. **가입률 2%, 신학기 가입 2~3배:** 가정. 실제 가입이 생기면 10장을 다시 계산.
13. **한국 신대원·미국 대학 학기 시작일, 영국 개학일 세부:** [추정].

---

## 13. 코퍼스 추가 우선순위

### 먼저: 이미 원문이 있는 것의 분석 채우기
**『아이네이스』 1·2·4·6·10·12권(5,026행; 1권은 AP 선집에 흔히 포함된다는 [추정])** — AP·HSC(6권)·VCE(10·12권)·OCR GCSE(2권)·OCR A레벨(4권)에 동시에 지정된다. 배치 단가 A$0.00086/행(CLAUDE.md §9)으로 약 A$4.3, `/fill` 직접 채우기는 A$0. 그다음 『카일리우스 변호』(HSC), 『변신 이야기』 4권(OCR GCSE), 『엘 시드』·『루지아다스』(학교 연동 수요), 창세기·마태·시편 앞부분(1월).

### 새로 넣을 작품 10개
| # | 작품 | 근거 | 비고 |
|---|---|---|---|
| 1 | **소 플리니우스 『서간집』** (시험 지정 편 위주) | AP Latin 지정(3자) [확인·2차], OCR GCSE 2027~28 9.33 [확인] | 라틴 산문. 가장 큰 구멍 |
| 2 | **한시 선집** (『당시삼백수』 또는 『고문진보』) | 수능 한문Ⅰ 논어·맹자와 한시 약 1:1 [확인·2차], 한문Ⅰ 응시자 +35% | 시 전용 칸(운·평측) 설계 필요 |
| 3 | **키케로 『로스키우스 변호』** (발췌) | OCR A레벨 2027~29 [확인·2차, 행 범위 확인 필요] | 이미 카일리우스·카틸리나가 있어 같은 저자 확장 |
| 4 | **리비우스 『로마 건국사』** (선별) | OCR A레벨 미리 안 보여 주는 글 저자 [확인: OCR] | 오비디우스는 이미 있음 |
| 5 | **『資治通鑑』** (漢紀·魏紀 선별) | 2024 가오카오 출전 [확인·2차], 사기·후한서·삼국지와 이어짐 | 전체는 방대 |
| 6 | **아풀레이우스 『변신』 5권 + 겔리우스 『아티카의 밤』 5.14** | OCR GCSE 2027~28 [확인] | 분량 작음 |
| 7 | **『荀子』·『莊子』 선별** (勸學·逍遙遊) | 중국 필수 暗誦 [확인·2차], 韓非子는 2021 공통테스트 [확인] | 한문 대표작 후보 |
| 8 | **『禮記』 大學·中庸** | 중국 필수 篇目 [확인·2차], 사서(四書) 구성상 논어·맹자 다음 [추정] | 분량 작음 |
| 9 | **『左傳』 선별** | 2025 가오카오 전국Ⅰ권 [확인] | |
| 10 | **리시아스 『에라토스테네스 살해』 + 에우리피데스 『트로이의 여인들』** | OCR A레벨 그리스어 2027~29 (3자) [확인·2차] | 시장이 작아(GCSE 933·A레벨 206) 마지막 |

**보류한 것:** 『古文觀止』(중국 필수 篇目과 겹침은 추정이라 대조 후), 키케로 『우정론』(이탈리아 2025, 해마다 바뀌어 겨냥 불가), 세네카·타키투스·퀸틸리아누스(마투리타, 같은 이유).

**추가 전에 할 일:** 각 작품의 판본 라이선스를 확인해 `about.html` 출처 표에 적는다(CLAUDE.md 2단계 원칙). 지정 행 범위는 각 시험위원회의 최신 문서로 다시 확인한다.

---

## 출처

**시험·학사력**
- AP Latin 시험 페이지: https://apcentral.collegeboard.org/courses/ap-latin/exam · 2027 AP 일정: https://apstudents.collegeboard.org/exam-dates · 2025 응시자: https://apcentral.collegeboard.org/media/pdf/ap25-latin-score-distributions.pdf · 지정 작품 3자: https://www.eduavenues.com/blog/ap-latin-guide
- NESA HSC Latin Continuers 2026–2030: https://www.nsw.gov.au/education-and-training/nesa/curriculum/languages/continuers/latin-stage-6-2014/course-prescriptions-2025-2027 · HSC 일정: https://www.nsw.gov.au/education-and-training/nesa/key-dates/hsc · https://www.eagleteach.com/guides/hsc-exam-timetable
- VCAA Latin 교사 안내: https://www.vcaa.vic.edu.au/curriculum/vce-curriculum/vce-study-designs/latin/advice-teachers/advice-teachers-latin-6 · 2027 시험 기간: https://www.vcaa.vic.edu.au/administration/key-dates/future-examination-periods · 비공식: https://vcelatinmastery.com.au/ , https://coasted.org/
- OCR 라틴·그리스어 명세 갱신 공지: https://www.ocr.org.uk/administration/support-and-tools/subject-updates/latin-classical-greek-spec-updates-760211/ · GCSE 선집 2027–28: https://www.barnesandnoble.com/w/ocr-anthology-for-latin-gcse-2027-2028-tim-chambers/1146297468?ean=9781350424487 · https://the-lexicon-project.com/library.html · GCSE 2027 일정: https://thirdspacelearning.com/blog/gcse-exam-dates-2027/
- 호주 학기: https://www.vic.gov.au/school-term-dates-and-holidays-victoria , https://teachbuysell.com.au/teacher-guides/school-term-dates-2027
- 독일: https://die-lateinseite.de/wie-viele-schueler-lernen-heute-noch-latein-2026/ , https://bass.schule.nrw/888.htm , https://shop.studyhelp.de/blogs/lernwelt/abitur-termine-2027-nach-bundesland , https://www.berlin.de/sen/bildung/schule/pruefungen-und-abschluesse/pruefungsplan-2027.pdf , https://www.kalenderpedia.de/ferien/ferien-schuljahr-2026-27.html
- 프랑스: https://www.education.gouv.fr/reussir-au-lycee/baccalaureat-brevet-cap-parcoursup-le-calendrier-2027-341384 , https://www.letudiant.fr/bac/corriges-du-bac/article/bac-llca-2026-sujets-de-l-epreuve.html , https://www.education.gouv.fr/sites/default/files/document/les-parcours-de-lettres-langues-et-sciences-humaines-au-lyc-e-quel-paysage-quels-d-bouch-s-quels-enjeux--525204.pdf
- 이탈리아: https://www.skuola.net/news/maturita/maturita-seconda-prova-classico-autori-26-anni.html , https://www.fanpage.it/attualita/quintiliano-alla-maturita-2026-con-brano-dallinstitutio-oratoria-per-latino-al-classico-la-traccia/ , https://www.studenti.it/Seconda-prova-maturita-autori-versione-greco-traduzione.html , https://www.adnkronos.com/cronaca/calendario-scolastico-2026-2027-date-regioni-e-ponti_hOGIa3zu5ZyWnbpz06IRv
- 스페인: https://www.micole.net/articulos/admisiones-becas-y-ayudas/plazos-y-fechas-de-matriculacion/calendario-escolar-espana-2026-2027-fechas-clave , https://www.utalento.io/es/guide/calendario-de-orientacion · 포르투갈 9·10학년: https://www.dge.mec.pt/sites/default/files/9_portugues.pdf , https://www.dge.mec.pt/sites/default/files/es_10_portugues.pdf
- 브라질: https://querobolsa.com.br/revista/inicio-aulas-2027 , https://www.band.com.br/educacao/noticias/calendario-dos-principais-vestibulares-2027-confira-datas-e-previsoes-202603311044
- 한국: https://eiec.kdi.re.kr/policy/materialView.do?num=267335 , https://www.korea.kr/news/policyNewsView.do?newsId=148943916 , https://www.thereport.co.kr/news/articleView.html?idxno=94248 , https://www.lecturernews.com/news/articleView.html?idxno=215211 , https://www.ibabynews.com/news/articleView.html?idxno=157057 , https://www.gosiweek.com/article/1065592718366390 , https://namu.wiki/w/%EB%8C%80%ED%95%99%EC%88%98%ED%95%99%EB%8A%A5%EB%A0%A5%EC%8B%9C%ED%97%98/%EC%A0%9C2%EC%99%B8%EA%B5%AD%EC%96%B4%C2%B7%ED%95%9C%EB%AC%B8%20%EC%98%81%EC%97%AD/%ED%95%9C%EB%AC%B8%E2%85%A0 , https://www.syu.ac.kr/gtheology/
- 일본: https://fiveschools.com/3182/ , https://resemom.jp/article/2026/05/20/86119.html
- 중국: https://www.eol.cn/e_html/gsw72/index.html , https://gaokao.eol.cn/shiti/yw/202506/t20250607_2673255.shtml , http://www.moe.gov.cn/jyb_xwfb/xw_zt/moe_357/2026/2026_zt08/mtbd/202606/t20260604_1438763.html , https://www.gk100.com/read_63613.htm
- 영국 통계: https://cucd.blogs.sas.ac.uk/files/2025/09/CUCD-Bulletin-2025.08-Statistics-2024-25.pdf · National Latin Exam: https://en.wikipedia.org/wiki/National_Latin_Exam

**교회력**
- 부활절·재의 수요일: https://only.bible/en/study/calendar/resurrection/ , https://en.wikipedia.org/wiki/Ash_Wednesday , https://www.calendardate.com/easter_2027.htm
- 성서일과: https://lectionary.library.vanderbilt.edu/calendar/2026-27/?season=all , https://en.wikipedia.org/wiki/Revised_Common_Lectionary
- 유대력: https://www.hebcal.com/holidays/2027 , https://www.hebcal.com/holidays/2027-2028
- YouVersion 1월 기록: https://churchleaders.com/news/503794-youversion-bible-app-breaks-download-record.html

**검색 수요·벤치마크**
- Wikimedia 페이지뷰 API(2022~2025 월별, 로컬 계산): https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/reference/page-views.html
- BibleHub·Blue Letter Bible: https://cw.semrush.com/website/biblehub.com/overview , https://hypestat.com/info/biblehub.com , https://hypestat.com/info/blueletterbible.org , https://mrrtrack.com/saas/blueletterbible.org , https://www.similarweb.com/website/biblehub.com/competitors
- Perseus: https://www.similarweb.com/website/perseus.tufts.edu/ , https://pdldatajournal.pubpub.org/pub/el65xygp , https://sites.tufts.edu/perseusupdates/2026/04/07/perseus-4-0-outage/ , https://scaife.perseus.org/
- Duolingo 라틴어: https://duoplanet.com/duolingo-languages-list/ , https://www.duolingo.com/courses
- Logos·Accordance 가격: https://scribe-bible.app/blog/logos-bible-software-pricing , https://www.scriptureverse.app/blog/bible-software-pricing-compared-2026-logos-vs-accordance-vs-free-tools
- Reddit: https://reddapi.dev/subreddits/latin/insights , https://reddapi.dev/subreddits/ancientgreek/insights
- RevenueCat 2026 교육 앱: https://www.revenuecat.com/state-of-subscription-apps-2026-education

**로컬 자료:** `data/catalog.json`, `data/coverage.js`, BUSINESS.md 1.1·1.2·1.3·3.0·4.4, CLAUDE.md §3·§9.
