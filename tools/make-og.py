#!/usr/bin/env python3
"""실속노트 OpenGraph 이미지(1200x630) 생성 스크립트.
    사용: python3 tools/make-og.py
    결과: assets/og/default.png, assets/og/<slug>.png
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "og"
OUT.mkdir(parents=True, exist_ok=True)

SERIF = "/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.ttf"
SANS = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"

BG = (251, 250, 246)
INK = (27, 28, 24)
SOFT = (74, 75, 68)
MUTED = (111, 112, 104)
GREEN = (20, 97, 75)
GREEN_SOFT = (230, 241, 235)

W, H = 1200, 630

CARDS = [
    ("default", "생활경제를 숫자로 확인하는 곳", "연말정산·지원금·환급금·고정지출", None),
    (
        "capital-gains-deduction-2028",
        "장기보유특별공제,\n2029년엔 거주만",
        "양도세·장특공",
        "보유 4%+거주 4% → 2029년 거주 8% · 한도 10억",
    ),
    (
        "inheritance-tax-deduction-2026-2027",
        "상속세,\n누가 받느냐가 가릅니다",
        "상속세·공제",
        "일괄 5억+배우자 30억 · 20억 상속 1억 2,887만",
    ),
    (
        "temporary-two-home-capital-gains-2026",
        "일시적 2주택,\n3년이 아니라 2년입니다",
        "양도세·취득세",
        "조정대상지역끼리 2년 · 10억 취득세 3,500만 vs 9,000만",
    ),
    (
        "newborn-jeonse-loan-vs-guarantee-2026",
        "신생아 특례 전세대출,\n2.4억원에서 멈춥니다",
        "전세대출·보증",
        "연 1.3~4.3% · 보증금 5억 · 순자산 3.45억 · 보증 90%",
    ),
    (
        "childbirth-parental-allowance-2026-2027",
        "첫 2년에 2,240만원,\n2027년엔 0~12세 4,840만원",
        "지원금",
        "부모급여 0세 100만·1세 50만 · 아동수당 9세 미만 · 첫만남 200/300만",
    ),
    (
        "gift-tax-family-loan-2026-2027",
        "가족 간 3억 무이자,\n1,380만원이 증여입니다",
        "증여·절세",
        "적정이자율 4.6% · 2억 1,739만원까지 비과세 · 증여공제 배우자 6억",
    ),
    (
        "parental-leave-benefit-2026-2027",
        "육아휴직 첫 3개월 250만원,\n1년이면 2,310만원",
        "지원금",
        "사후지급금 폐지 · 6+6 부모육아휴직제 부부 합산 5,920만원",
    ),
    (
        "mid-year-resignation-tax-refund-2026",
        "중도퇴사 세금,\n5월에 204만원 돌려받기",
        "연말정산·절세",
        "퇴사월 정산 322만 4,650원 → 5월 신고 118만 2,500원",
    ),
    (
        "jeonse-loan-bultimmok-vs-bank-2026",
        "버팀목 vs 시중은행,\n전세대출 2년 이자 차이",
        "전세대출",
        "일반 2.9% · 청년 2.5% vs 시중 4.63% · 1억 2,000만원에 415만원",
    ),
    (
        "didimdol-vs-newborn-special-loan-2026",
        "디딤돌 vs 신생아 특례,\n한도는 2억과 4억",
        "내 집 마련",
        "같은 4억 5,000만원 집 · 소득 6,000만원 · 3억 1,500만 vs 2억원",
    ),
    (
        "yellow-umbrella-vs-irp-tax-2026",
        "노란우산 600만 + 연금 900만,\n둘 다 넣으면 247만원",
        "연말정산·절세",
        "소득공제와 세액공제는 다릅니다 · 사업소득 3,500만원 기준",
    ),
    (
        "credit-score-dsr-loan-rate-2026",
        "신용점수 900점,\n금리가 더 비싸진 이유",
        "대출·금리",
        "스트레스 DSR 3단계 · 주담대 한도 3억 3,679 → 2억 8,405만원",
    ),
    (
        "health-insurance-dependent-voluntary-2026",
        "피부양자 탈락,\n지역가입자 vs 임의계속가입",
        "건강보험",
        "소득 2,000만원 · 재산 과표 5.4억원 · 36개월 285만원 차이",
    ),
    (
        "side-job-freelancer-tax-health-2026",
        "투잡 3.3%,\n5월 환급과 건보료 2,000만원",
        "연말정산·절세",
        "보수 외 소득월액보험료 · 월 2만 7,100원부터",
    ),
    (
        "year-end-tax-2026-december-checklist",
        "연말정산 2026년 귀속,\n12월 31일 전에 결정되는 5가지",
        "연말정산·절세",
        "신용카드 한도 · 연금저축·IRP · 고향사랑기부금",
    ),
    (
        "hidden-money-official-channels",
        "숨은 보험금 조회,\n카드포인트·미환급금까지 공식 창구 6곳",
        "카드·포인트·앱테크",
        "내보험찾아줌 · 어카운트인포 · 카드포인트 통합조회",
    ),
    (
        "monthly-rent-tax-credit-vs-cash-receipt",
        "월세 세액공제,\n현금영수증 소득공제와 중복 불가",
        "연말정산·절세",
        "17% vs 15% · 1,000만원 한도 · 유리한 쪽 계산",
    ),
    (
        "telecom-subscription-cost-checklist",
        "통신비 절약,\n선택약정 25%·알뜰폰·구독료 12월 점검표",
        "고정지출 줄이기",
        "24개월 총액 · 결합할인 · OTT 요금표",
    ),
    (
        "december-2026-benefit-deadlines",
        "12월 31일 마감 6가지,\n에너지바우처부터 혼인신고까지",
        "지원금·환급금",
        "문화누리카드 · 청년패스 · 건강검진 · 혼인세액공제",
    ),
    (
        "dependent-deduction-card-mistakes-2026",
        "부양가족 인적공제 실수 TOP 4,\n100만원·500만원에서 갈립니다",
        "연말정산·절세",
        "기본공제 150만원 · 자녀 수별 카드 한도",
    ),
    (
        "earned-child-tax-credit-2026",
        "근로장려금·자녀장려금 2026,\n가구별 최대 165·285·330만원",
        "지원금·환급금",
        "총소득 기준 · 재산 2억 4,000만원 · 2027년 인상",
    ),
    (
        "expiring-points-miles-december-2026",
        "12월에 진짜 사라지는\n포인트·마일리지",
        "카드·포인트·앱테크",
        "카드포인트 5년 · 마일리지 10년 · 통신사 횟수",
    ),
    (
        "insurance-renewal-checklist-2026",
        "자동차보험·실손보험 갱신,\n같은 조건으로 3곳 비교",
        "고정지출 줄이기",
        "마일리지 특약 · 실손 1~5세대 자기부담률",
    ),
    (
        "kpass-climate-pass-comparison-2026",
        "K-패스·기후동행패스,\n12월 31일 사라지는 30%p",
        "지원금·환급금",
        "환급률 20~53.3% · 손익분기 7만 7,500원",
    ),
    (
        "pension-savings-irp-tax-credit-2026",
        "연금저축·IRP 900만원,\n12월 31일까지 넣으면 148만 5,000원",
        "연말정산·절세",
        "600만원 한도 · 계좌 배분 · 납입연도 전환",
    ),
    (
        "tax-payment-card-fee-2026",
        "세금 카드 납부 수수료,\n0.8%는 옛말입니다",
        "카드·포인트·앱테크",
        "지방세 0원 · 국세 신용 0.7% · 체크 0.4%",
    ),
    (
        "missing-receipts-year-end-tax-2026",
        "연말정산 간소화에 안 뜨는\n서류 6가지",
        "연말정산·절세",
        "안경 50만원 · 교복 50만원 · 월세 1,000만원 한도",
    ),
    (
        "education-medical-tax-credit-2026",
        "교육비·의료비 세액공제,\n한도와 15% 조건",
        "연말정산·절세",
        "취학 전 학원비 300만원 · 실손보험금 차감",
    ),
    (
        "youth-support-2026-2027-comparison",
        "청년 지원금 2026~2027,\n도약계좌는 끝나고 적금은 넓어집니다",
        "지원금·환급금",
        "청년미래적금 · 청년월세 · 내일저축계좌",
    ),
    (
        "health-insurance-premium-cut-2026",
        "건강보험료 연말정산·\n지역가입자 조정 신청",
        "지원금·환급금",
        "4월 보수 정산 · 11월 고지 · 12월 조정",
    ),
    (
        "energy-cashback-2026-winter",
        "전기·가스요금 캐시백,\n한전 120원·가스 200원",
        "고정지출 줄이기",
        "절감률 구간 단가 · 검침일 마감 · 계좌 입금",
    ),
    (
        "card-discount-vs-spending-requirement-2026",
        "생활비 카드 할인,\n전월실적 제외 항목부터 따지기",
        "카드·포인트·앱테크",
        "알뜰교통카드 종료 · 실효 할인율 계산",
    ),
    (
        "housing-deduction-2026-comparison",
        "청약·전세대출·주담대,\n공제 3종은 한도를 나눠 씁니다",
        "연말정산·절세",
        "청약 120만 · 전세 400만 · 주담대 2,000만",
    ),
    (
        "tax-changes-2027-household",
        "2027년 달라지는 연말정산,\n늘어나는 공제와 끝나는 공제",
        "연말정산·절세",
        "부양가족 300만 · 월세 1,400만 · 대중교통 40% 폐지",
    ),
    (
        "isa-tax-free-2026-2027",
        "ISA 2026,\n일반형 200만·서민형 400만 비과세",
        "연말정산·절세",
        "생산적금융 ISA 2027 · 이자·배당 전액 비과세 · 연 2,000만원",
    ),
    (
        "year-end-tax-2026-bulk-service-guide",
        "2026년 귀속 연말정산,\n1월 19일 일괄제공 동의 마감",
        "연말정산·절세",
        "회사 1월 14일 · 근로자 1월 19일 · 자료 제공 1월 20일",
    ),
    (
        "year-end-tax-refund-timing-2027",
        "연말정산 환급금,\n2월 급여에 붙나요?",
        "연말정산·절세",
        "2월분 급여 정산 · 3월 10일 지급명세서 · 홈택스 조회",
    ),
    (
        "donation-tax-credit-2026",
        "기부금 세액공제,\n1,000만원이 기준",
        "연말정산·절세",
        "1,000만원까지 15% · 초과분 30% · 부양가족 기부금 합산 · 10년 이월",
    ),
    (
        "minimum-wage-2027-hourly-monthly",
        "최저임금 10,700원,\n주휴수당·월급 실수령",
        "2027 최저임금·알바",
        "시급 10,700원 · 월 2,236,300원 · 주휴 85,600원 · 실수령 198만 5,610원",
    ),
    (
        "national-pension-premium-10-percent-2027",
        "국민연금 10%,\n2027년 1월부터",
        "4대보험·급여",
        "본인 4.75→5.0% · 300만원이면 월 7,500원 · 2033년 13%",
    ),
    (
        "child-tax-credit-childcare-allowance-2026",
        "자녀 세액공제·보육수당,\n2026~2027 달라지는 기준",
        "연말정산·절세",
        "1명 25만 · 2명 55만 · 3명 95만 · 보육수당 월 20만",
    ),
    (
        "jeonse-guarantee-hug-hf-sgi-2026",
        "전세보증금 반환보증,\nHUG·HF·SGI 보증료 비교",
        "지원금·환급금",
        "보증료 0.04~0.26% · 공시가격 126% 룰 · 보증료 지원 40만원",
    ),
    (
        "january-2027-calendar-benefit-tax",
        "2027년 1월 달력,\n11일 원천세부터 2월 1일 연납까지",
        "지원금·환급금",
        "1월 19일 일괄제공 동의 · 1월 25일 부가세 · 최저임금 1만 700원",
    ),
    (
        "car-tax-prepayment-january-2027",
        "자동차세 1월 연납,\n5%가 아니라 4.58%인 이유",
        "연말정산·절세",
        "1월 16일~2월 1일 · 2,000cc 52만→49만 6,210원",
    ),
    (
        "wage-total-report-2027-four-insurances",
        "4대보험 보수총액 신고,\n2027년 3월 15일이 마지막입니다",
        "지원금·환급금",
        "고용·산재 3월 15일 · 건강보험 3월 31일 · 4월 정산",
    ),
    (
        "hometown-donation-2026-2027-tax-credit",
        "고향사랑기부 12월 31일 마감,\n20만원이 가장 남는 이유",
        "연말정산·절세",
        "10만원 전액 · 20만원 44% · 2027년 지방우대 55%",
    ),
    (
        "february-march-2027-calendar-tax-benefit",
        "2027년 2~3월 달력,\n2월 10일부터 3월 31일까지",
        "지원금·환급금",
        "사업장현황신고 2.10 · 지급명세서 3.10 · 보수총액 3.15 · 3.31 네 건",
    ),
    (
        "unemployment-benefit-2027-limits-guide",
        "실업급여 2027년,\n하한 68,480원이 상한보다 높다",
        "지원금·환급금",
        "최저임금 10,700원 연동 · 상한 68,100원 · 조기재취업수당",
    ),
    (
        "april-may-2027-calendar-tax-benefit",
        "2027년 4~5월,\n4월 26일 부가세·4월 30일 법인지방소득세,\n5월 31일 종합소득세",
        "지원금·환급금",
        "4월 12일 원천세 · 4월 건보 정산 · 5월 장려금 정기신청",
    ),
    (
        "eitc-2027-application-half-year-vs-regular",
        "근로장려금 2027년 신청,\n3월 반기분과 5월 정기분",
        "지원금·환급금",
        "최대 165·285·330만원 · 반기 35% 선지급 · 자녀 1인당 100만원",
    ),
    (
        "june-july-2027-calendar-tax-benefit",
        "2027년 6~7월 달력,\n6월 30일 자동차세·성실신고,\n7월 26일 부가세",
        "지원금·환급금",
        "6.10 원천세 · 6.30 해외금융계좌 · 8.2 재산세(7.31 토요일 이월)",
    ),
    (
        "freelancer-income-tax-2027-refund-expense-rate",
        "프리랜서 3.3% 환급,\n단순경비율과 기준경비율은\n어디서 갈리나",
        "연말정산·절세",
        "직전연도 3,600만원 · 2027년 5월 31일 신고 · 수입별 환급액 계산",
    ),
    (
        "august-december-2027-calendar-tax-benefit",
        "2027년 8~12월 달력,\n8월 31일 주민세부터\n12월 15일 종부세까지",
        "지원금·환급금",
        "9.17 근로장려금(추석) · 9.30 재산세 · 10.25 부가세 · 11.30 중간예납",
    ),
    (
        "retirement-pension-withdrawal-tax-2027",
        "퇴직연금 수령,\n일시금보다 연금이\n유리한 이유",
        "연말정산·절세",
        "퇴직소득세 30·40·50% 감면 · 연금수령한도 · 1,500만원 분리과세",
    ),
    (
        "jeonse-loan-vs-rent-credit-2026",
        "전세대출 이자와\n월세 세액공제,\n2년 총비용으로 비교",
        "연말정산·절세",
        "원리금 40% 소득공제 vs 월세 17% 세액공제 · 보증료·기회비용 포함",
    ),
    (
        "mortgage-refinance-prepayment-fee-2027",
        "주담대 갈아타기,\n중도상환수수료\n몇 개월이면 본전일까",
        "고정지출 줄이기",
        "2026년 수수료율 0.55~0.95% · 3년 룰 · 손익분기 계산",
    ),
    (
        "dual-income-couple-deduction-allocation-2026",
        "맞벌이 연말정산 공제 몰아주기,\n누구에게 올릴까",
        "연말정산·절세",
        "부양가족·자녀세액공제·카드·의료비 · 네 조합 122만원 차이",
    ),
    (
        "salary-take-home-2026-2027",
        "연봉별 실수령액과\n세율 점프 구간 2026~2027",
        "연말정산·절세",
        "국민연금 9.5→10% · 근로소득세액공제 한도 차등 축소 · 비과세 식대",
    ),
    (
        "one-house-capital-gains-first-home-2026",
        "1세대 1주택 양도세,\n12억·2년과 일시적 2주택 2년",
        "연말정산·절세",
        "고가주택 12억 초과분 · 장특공제 80% · 생애최초 취득세 200만원",
    ),
    (
        "severance-vs-retirement-pension-irp-2026",
        "퇴직금 vs 퇴직연금,\n일시금과 연금 실수령 비교",
        "연말정산·절세",
        "퇴직소득세 30·40·50% 감면 · 1,500만원과 건보료 2,000만원",
    ),
    (
        "buy-vs-jeonse-vs-rent-2026",
        "매매 vs 전세 vs 월세,\n2년·5년 총비용으로 비교하기",
        "연말정산·절세",
        "취득세 660만원 · 주담대 이자공제 · 집값 연 1.8%가 손익분기",
    ),
    (
        "housing-subscription-dream-2026-2027",
        "청약통장 소득공제 120만원,\n전환과 대출까지 한 번에",
        "연말정산·절세",
        "연 300만원 40% · 청년주택드림 소득 7,000만원 · 대출 2.4~4.15%",
    ),
    (
        "year-end-tax-schedule-2027",
        "연말정산 기간,\n다섯 날짜로 갈립니다",
        "연말정산·일정",
        "12월 31일 → 1월 15일 간소화 → 1월 19일 동의 → 2월 급여 → 3월 10일 → 5월 31일",
    ),
    (
        "year-end-tax-deduction-limits-2026",
        "연말정산 공제 한도,\n한 표로 정리했습니다",
        "연말정산·공제",
        "카드 300·350·400만 · 월세 1,000만 · 연금계좌 900만 · 표준세액공제 13만",
    ),
    (
        "sme-employment-income-tax-credit-2026",
        "중소기업 취업자\n소득세 감면",
        "소득세 감면",
        "청년 90% · 연 200만원 한도 · 최초 취업일부터 5년",
    ),
    (
        "vat-tax-return-january-2027",
        "부가세 확정신고\n2027년 1월 25일",
        "부가가치세",
        "개인 7~12월 · 간이과세자 1년치 · 4,800만원 미만 납부 면제",
    ),
    (
        "basic-pension-2027-january-amount",
        "기초연금 2027년 1월\n38만원은 4월부터",
        "기초연금",
        "2026년 34만 9,700원 + 물가분 · 부부 합계 55만 9,520원",
    ),
    (
        "livelihood-benefit-2027-criteria",
        "생계급여 2027년 조건\n4인 221만 7,563원",
        "복지급여",
        "기준 중위소득 6.70% 인상 · 부양의무자 요건까지",
    ),
    (
        "small-business-stability-voucher-2026",
        "소상공인 경영안정 바우처\n25만원, 12월 31일 18시까지",
        "지원금",
        "2025년 매출 1억 400만원 미만 · 사용 2027년 2월 26일까지",
    ),
    (
        "food-voucher-2027-application",
        "농식품바우처 2027\n12월 21일부터 신청",
        "지원금",
        "생계급여 수급 가구 중 임산부·영유아·아동·청년 · 1인 월 5만원",
    ),
    (
        "regional-voucher-onnuri-voucher-2027",
        "지역사랑상품권 최대 19%\n온누리상품권 전통시장 15%",
        "상품권·할인",
        "지역사랑 상시 8~14%·명절 5%p 추가 · 온누리 구매 5%+환급 2~5%",
    ),
    (
        "national-scholarship-2027-first-semester",
        "국가장학금 1차 1월 7일 마감\n가~마 5구간 가 600만원",
        "장학금·학자금",
        "Ⅰ유형 가 600·나 440·다 360·라 100만원 · 기초·차상위 전액",
    ),
    (
        "national-pension-first-premium-2027",
        "국민연금 첫 보험료 4만 1,000원\n2009년생부터",
        "국민연금·청년지원",
        "2027년 1월 1일 시행 · 27세 생일 전까지 · 낸 적 있으면 1개월 추가",
    ),
    (
        "2027-changes-summary",
        "2027년 달라지는 것\n월급·세금·복지 15가지",
        "2027년 총정리",
        "최저임금 10,700원 · 국민연금 10% · 기초연금 38만원은 4월 목표",
    ),
    (
        "insurance-premium-tax-credit-2026",
        "보장성보험료 100만원의 12%\n실손·자동차보험도 될까",
        "연말정산·보험료",
        "연 100만원 12% · 장애인전용 15% 별도 · 피보험자 기본공제대상자",
    ),
    (
        "four-insurances-rates-2027",
        "2027년 4대보험 요율표\n월급 300만원은 8,320원 더",
        "4대보험·요율",
        "국민연금 10% · 건강보험 7.19% 동결 · 장기요양 13.90% · 고용보험 2.0%는 공포 전",
    ),
    (
        "one-home-jeonse-loan-2027",
        "1주택자 전세대출,\n보증비율 70%의 진짜 의미",
        "전세대출·규제",
        "수도권·규제 80→70% · 세 놓고 산 집은 막힘 · 12월 31일이 마지막 날",
    ),
]


def wrap(draw, text, font, max_width):
    lines = []
    for paragraph in text.split("\n"):
        if not paragraph:
            lines.append("")
            continue
        line = ""
        for ch in paragraph:
            trial = line + ch
            if draw.textlength(trial, font=font) <= max_width:
                line = trial
            else:
                lines.append(line)
                line = ch
        lines.append(line)
    return lines


def make(slug, title, category, sub):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)

    # 배경 장식
    d.ellipse((880, -220, 1420, 320), fill=GREEN_SOFT)
    d.rectangle((0, 0, 14, H), fill=GREEN)

    brand_font = ImageFont.truetype(SERIF, 32)
    d.text((78, 58), "실속노트", font=brand_font, fill=INK)
    d.rectangle((78, 104, 200, 108), fill=GREEN)

    if sub:
        cat_font = ImageFont.truetype(SANS, 22)
        d.text((78, 140), category, font=cat_font, fill=GREEN)

    if slug == "default":
        title_font = ImageFont.truetype(SERIF, 54)
        max_w = 900
        y = 240
    else:
        max_w = 960
        y = 208
        for size in (52, 48, 44, 40):
            title_font = ImageFont.truetype(SERIF, size)
            lines = wrap(d, title, title_font, max_w)
            if max(d.textlength(line, font=title_font) for line in lines) <= max_w:
                break

    lines = wrap(d, title, title_font, max_w)
    for line in lines:
        d.text((78, y), line, font=title_font, fill=INK, stroke_width=1, stroke_fill=INK)
        y += int(title_font.size * 1.42)

    if sub:
        sub_font = ImageFont.truetype(SANS, 24)
        d.text((78, y + 18), sub, font=sub_font, fill=SOFT)

    d.line((78, 536, 1122, 536), fill=(227, 222, 209), width=1)
    foot = ImageFont.truetype(SANS, 21)
    d.text((78, 556), "공식 자료로 확인한 숫자와 마감일", font=foot, fill=MUTED)
    url = "silsok-note.com"
    d.text((1122 - d.textlength(url, font=foot), 556), url, font=foot, fill=GREEN)

    img.save(OUT / f"{slug}.png", optimize=True)
    print(f"  assets/og/{slug}.png")


if __name__ == "__main__":
    for slug, title, category, sub in CARDS:
        make(slug, title, category, sub)
    print("완료")
