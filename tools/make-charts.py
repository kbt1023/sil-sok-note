#!/usr/bin/env python3
"""실속노트 본문 차트(SVG) 생성.
   공식 수치를 직접 막대로 그린 자체 제작 차트입니다. 외부 이미지를 가져오지 않습니다.
   사용: python3 tools/make-charts.py  →  assets/charts/*.svg
"""
from pathlib import Path
from xml.sax.saxutils import escape

OUT = Path(__file__).resolve().parent.parent / "assets" / "charts"
OUT.mkdir(parents=True, exist_ok=True)

W = 900

CHARTS = [
    {
        "file": "tax-deduction-rates",
        "title": "결제 수단별 소득공제율",
        "sub": "2026년 사용분 · 총급여의 25%를 넘는 금액에 적용",
        "unit": "%",
        "max": 40,
        "note": "문화체육(도서·공연·영화·수영장 등) 30%는 총급여 7,000만원 이하만 적용",
        "rows": [
            ("전통시장", 40, True),
            ("대중교통", 40, True),
            ("체크카드·현금영수증", 30, False),
            ("문화체육", 30, False),
            ("신용카드", 15, False),
        ],
    },
    {
        "file": "pension-tax-credit",
        "title": "연금계좌 납입액별 세액공제",
        "sub": "총급여 5,500만원 이하 기준 · 지방소득세 포함 16.5%",
        "unit": "만원",
        "max": 150,
        "note": "연금저축 단독 600만원, IRP 합산 900만원까지 공제 대상",
        "rows": [
            ("900만원 납입", 148.5, True),
            ("600만원 납입", 99, False),
            ("300만원 납입", 49.5, False),
        ],
    },
    {
        "file": "hidden-money-scale",
        "title": "잊고 있는 돈의 규모",
        "sub": "금융위원회·정부 발표 기준",
        "unit": "조원",
        "max": 11,
        "note": "숨은 보험금은 2026년 7월, 카드포인트는 2026년 11월 발표치",
        "rows": [
            ("숨은 보험금", 10.3, True),
            ("미사용 카드포인트", 2.1, False),
        ],
    },
    {
        "file": "rent-credit-compare",
        "title": "월세 연 960만원, 어느 쪽이 유리한가",
        "sub": "총급여 5,000만원 · 지방소득세 포함 기준",
        "unit": "만원",
        "max": 180,
        "note": "세액공제는 960만원의 17%, 소득공제는 960만원의 30%를 과세표준에서 뺀 뒤 16.5% 적용",
        "rows": [
            ("월세 세액공제", 163.2, True),
            ("현금영수증 소득공제", 47.5, False),
        ],
    },
    {
        "file": "telecom-24m",
        "title": "같은 100GB, 24개월 총액",
        "sub": "2026년 12월 요금 기준 · 부가세 포함",
        "unit": "만원",
        "max": 180,
        "note": "유심비·가입비 제외. 알뜰폰은 KT망 100GB+ 월 40,700원 기준",
        "rows": [
            ("통신 3사 정가", 165.6, False),
            ("3사 + 선택약정 25%", 124.2, False),
            ("알뜰폰", 97.7, True),
        ],
    },
    {
        "file": "energy-voucher",
        "title": "2026년 에너지바우처 지원 금액",
        "sub": "세대원 수 기준 · 하절기·동절기 합산 총액",
        "unit": "만원",
        "max": 80,
        "note": "한국에너지공단 안내. 사용 기간은 2027년 5월 31일까지",
        "rows": [
            ("1인", 29.5, False),
            ("2인", 40.8, False),
            ("3인", 53.3, False),
            ("4인 이상", 70.1, True),
        ],
    },
    {
        "file": "dependent-credit-amounts",
        "title": "부양가족 1명당 공제 금액",
        "sub": "기본공제 150만원 위에 붙는 추가공제 · 2026년 귀속",
        "unit": "만원",
        "max": 250,
        "note": "장애인·경로우대는 기본공제 대상자에게만 추가, 부녀자·한부모는 세대 기준 1회",
        "rows": [
            ("장애인", 200, True),
            ("기본공제", 150, True),
            ("경로우대(70세 이상)", 100, False),
            ("한부모", 100, False),
            ("부녀자", 50, False),
        ],
    },
    {
        "file": "eitc-max-amount",
        "title": "가구 유형별 근로장려금 최대 지급액",
        "sub": "2026년 귀속 기준 · 총소득 요건을 채웠을 때",
        "unit": "만원",
        "max": 400,
        "note": "2027년 소득분부터 단독 180·홑벌이 310·맞벌이 360만원으로 오릅니다",
        "rows": [
            ("단독", 165, False),
            ("홑벌이", 285, False),
            ("맞벌이", 330, True),
        ],
    },
    {
        "file": "points-miles-validity",
        "title": "포인트·마일리지 유효기간",
        "sub": "적립일부터 계산 · 12월 31일 일괄 소멸이 아닙니다",
        "unit": "년",
        "max": 14,
        "note": "아시아나는 등급에 따라 10년 또는 12년, 통신사 포인트는 적립일부터 5년",
        "rows": [
            ("카드사 대표 포인트", 5, False),
            ("SKT T 플러스포인트", 5, False),
            ("대한항공 스카이패스", 10, True),
            ("아시아나 클럽", 12, True),
        ],
    },
    {
        "file": "mileage-discount",
        "title": "주행거리 특약 할인율(공시 상한)",
        "sub": "손해보험협회 공시 범위의 최대값 · 자동차보험",
        "unit": "%",
        "max": 40,
        "note": "2,000km 이하 34~37%, 5,000km 이하 23~29%, 1만km 이하 12~20%, 1만5,000km 이하 1~8%",
        "rows": [
            ("2,000km 이하", 37, True),
            ("5,000km 이하", 29, False),
            ("1만km 이하", 20, False),
            ("1만5,000km 이하", 8, False),
        ],
    },
    {
        "file": "kpass-refund-rates",
        "title": "유형별 K-패스 환급률",
        "sub": "2026년 12월 기준 · 청소년 유형은 12월 1일부터",
        "unit": "%",
        "max": 60,
        "note": "2026년 12월 이용분까지 시차시간대 이용 시 30%p 추가(일반 50%, 저소득 83.3%)",
        "rows": [
            ("일반·청소년", 20, False),
            ("청년·2자녀·어르신", 30, False),
            ("3자녀 이상", 50, True),
            ("저소득", 53.3, True),
        ],
    },
    {
        "file": "pension-account-split",
        "title": "같은 900만원, 계좌 배분별 세액공제",
        "sub": "총급여 5,500만원 이하 · 지방소득세 포함 16.5%",
        "unit": "만원",
        "max": 170,
        "note": "연금저축 단독 한도는 600만원. IRP는 900만원 전액이 공제 대상",
        "rows": [
            ("연금저축 900만원", 99, False),
            ("연금저축 600 + IRP 300", 148.5, True),
            ("IRP 900만원", 148.5, True),
        ],
    },
    {
        "file": "missing-receipts-limits",
        "title": "간소화에 안 뜨는 자료의 공제 한도",
        "sub": "2026년 귀속 · 1명(1건) 기준 연간 금액",
        "unit": "만원",
        "max": 1000,
        "note": "월세는 세액공제 대상 월세 한도, 학원비·교복은 교육비 공제 한도, 안경은 의료비에 넣을 수 있는 1인당 한도",
        "rows": [
            ("월세", 1000, True),
            ("취학 전 학원비", 300, False),
            ("안경·콘택트렌즈", 50, False),
            ("교복", 50, False),
            ("현장체험학습비", 30, False),
        ],
    },
    {
        "file": "education-medical-limits",
        "title": "교육비·의료비 공제 한도",
        "sub": "2026년 귀속 · 1명(1건)당 연간",
        "unit": "만원",
        "max": 900,
        "note": "본인 교육비·장애인 특수교육비·본인 의료비는 한도 없음. 일반 부양가족 의료비만 연 700만원 한도",
        "rows": [
            ("대학생 교육비", 900, True),
            ("일반 부양가족 의료비", 700, False),
            ("취학 전·초중고 교육비", 300, False),
            ("산후조리원(1회당)", 200, False),
            ("안경·콘택트렌즈", 50, False),
        ],
    },
    {
        "file": "youth-benefit-totals",
        "title": "청년 제도별 정부 지원 최대액",
        "sub": "2026년 제도 기준 · 이자·금리 우대 제외",
        "unit": "만원",
        "max": 1200,
        "note": "내일저축계좌는 3년 정부 지원 1,080만원, 미래적금은 3년 기여금, 청년월세는 24개월 합계. 소득·재산 요건 충족 시",
        "rows": [
            ("청년내일저축계좌(3년)", 1080, True),
            ("청년월세(24개월)", 480, True),
            ("청년미래적금 우대형", 216, False),
            ("청년미래적금 일반형", 108, False),
        ],
    },
    {
        "file": "health-premium-by-salary",
        "title": "월 보수별 건강보험료(근로자 부담)",
        "sub": "2026년 보험료율 7.19% · 장기요양보험료 포함",
        "unit": "만원",
        "max": 30,
        "note": "회사가 같은 금액을 부담합니다. 보수 외 소득이 연 2,000만원을 넘으면 별도 보험료가 붙습니다",
        "rows": [
            ("월 700만원", 28.47, True),
            ("월 500만원", 20.34, False),
            ("월 400만원", 16.27, False),
            ("월 300만원", 12.2, False),
            ("월 250만원", 10.17, False),
        ],
    },
    {
        "file": "energy-cashback-amount",
        "title": "전기 300kWh 가구의 캐시백",
        "sub": "2026년 7~12월 검침분 확대 단가 기준",
        "unit": "원",
        "max": 12000,
        "note": "직전 2개년 같은 달 평균 300kWh 대비 절감률. 절감률 30%까지만 인정되고 다음 달 전기요금에서 차감",
        "rows": [
            ("30% 절감", 10800, True),
            ("20% 절감", 7200, True),
            ("10% 절감", 3000, False),
            ("5% 절감", 1200, False),
            ("3% 절감", 540, False),
            ("1% 절감", 90, False),
        ],
    },
    {
        "file": "card-spend-needed",
        "title": "전월실적 30만원을 채우는 실제 결제액",
        "sub": "제외 항목이 섞였을 때 · 계산 예시",
        "unit": "만원",
        "max": 70,
        "note": "세금·상품권·무이자할부의 실적 인정 여부는 카드사·상품별로 다릅니다. 전부 인정되는 카드라면 30만원으로 충분",
        "rows": [
            ("무이자할부 30만 포함", 60, True),
            ("세금·공과금 20만 포함", 50, False),
            ("상품권 10만 포함", 40, False),
            ("전부 실적 인정", 30, True),
        ],
    },
    {
        "file": "housing-deduction-caps",
        "title": "주택 공제 3종의 연간 한도",
        "sub": "2026년 귀속 · 공제액 기준",
        "unit": "만원",
        "max": 2000,
        "note": "청약과 전세대출은 합쳐 400만원, 주담대까지 더한 전체 금액도 주담대 조건별 한도를 넘을 수 없습니다",
        "rows": [
            ("주담대 15년+고정+비거치", 2000, True),
            ("주담대 15년+고정 또는 비거치", 1800, False),
            ("주담대 15년 이상 그 외", 800, False),
            ("주담대 10년+고정 또는 비거치", 600, False),
            ("전세대출 원리금 40%", 400, False),
            ("청약저축 40%", 120, False),
        ],
    },
    {
        "file": "housing-400-box",
        "title": "청약과 전세대출은 400만원을 나눠 씁니다",
        "sub": "두 공제를 합친 인정 금액 · 총급여 5,000만원 예시",
        "unit": "만원",
        "max": 450,
        "note": "전세대출 원리금이 연 1,000만원 이상이면 400만원을 혼자 채워, 청약 납입분 120만원은 공제되지 않습니다",
        "rows": [
            ("전세 1,000만 상환", 400, True),
            ("전세 700만 상환", 400, True),
            ("전세 400만 상환", 280, False),
            ("전세대출 없음", 120, False),
        ],
    },
    {
        "file": "rent-credit-2027",
        "title": "월세 연 1,440만원, 세액공제는 얼마",
        "sub": "2026년과 2027년 지급분 비교 · 지방소득세 제외",
        "unit": "만원",
        "max": 260,
        "note": "2026년은 연 1,000만원 한도, 2027년 지급분부터 1,400만원. 청년 17%는 2027~2029년 지급분에만 적용됩니다",
        "rows": [
            ("2027년 청년 17%", 238, True),
            ("2027년 일반 15%", 210, True),
            ("2026년 청년 17%", 170, False),
            ("2026년 일반 15%", 150, False),
        ],
    },
    {
        "file": "eitc-2027",
        "title": "근로장려금 최대지급액",
        "sub": "2027년 소득분부터 인상 · 2026년 소득분은 현행",
        "unit": "만원",
        "max": 400,
        "note": "2026년 소득분은 2027년 5월 정기신청에서 165·285·330만원 그대로입니다",
        "rows": [
            ("맞벌이 2027년", 360, True),
            ("맞벌이 2026년", 330, False),
            ("홑벌이 2027년", 310, True),
            ("홑벌이 2026년", 285, False),
            ("단독 2027년", 180, True),
            ("단독 2026년", 165, False),
        ],
    },
    {
        "file": "isa-tax-10m",
        "title": "배당소득 1,000만원, 계좌별로 내는 세금",
        "sub": "2026년 12월 기준 · 지방소득세 포함",
        "unit": "만원",
        "max": 170,
        "note": "생산적금융 ISA는 2027년 1월 1일 이후 가입분. 국내 상장주식·국내 주식형 펀드에서 나온 이자·배당에 적용",
        "rows": [
            ("일반 계좌 15.4%", 154, False),
            ("일반형 ISA", 79.2, False),
            ("서민형 ISA", 59.4, False),
            ("생산적금융 ISA", 0, True),
        ],
    },
    {
        "file": "isa-total-limit",
        "title": "ISA 납입한도, 연 2,000만원씩 쌓으면",
        "sub": "일반 ISA 기준 · 미사용 한도는 다음 해로 이월",
        "unit": "만원",
        "max": 11500,
        "note": "총 1억원에서 멈춥니다. 생산적금융 ISA는 총 2억원까지 넣을 수 있습니다",
        "rows": [
            ("5년 (한도 도달)", 10000, True),
            ("3년", 6000, False),
            ("1년", 2000, False),
        ],
    },
    {
        "file": "jeonse-guarantee-fee",
        "title": "같은 집 2년 보증료, 기관별로 얼마",
        "sub": "서울 아파트 시세 4억 · 보증금 3억 · 선순위채권 0 · 2년 계약",
        "unit": "만원",
        "max": 155,
        "note": "HUG 0.154% · HF 0.11% · SGI 0.229% 적용. 요율은 집값 산정과 부채비율에 따라 달라집니다",
        "rows": [
            ("SGI서울보증", 137.4, False),
            ("HUG", 92.4, True),
            ("HF", 66, False),
        ],
    },
    {
        "file": "jeonse-126-rule",
        "title": "공시가격별로 가입되는 전세보증금",
        "sub": "공시가격 140%를 주택가격으로 보고 90% 적용 · 선순위채권 0",
        "unit": "만원",
        "max": 40000,
        "note": "공시가격의 126%가 상한입니다. 근저당이 있으면 그만큼 보증금 여력이 줄어듭니다",
        "rows": [
            ("공시가격 3억", 37800, True),
            ("공시가격 2억", 25200, False),
            ("공시가격 1억", 12600, False),
        ],
    },
    {
        "file": "simplified-data-count",
        "title": "연말정산 간소화 서비스 제공 자료",
        "sub": "2006년 8종에서 2026년 45종으로",
        "unit": "종",
        "max": 50,
        "note": "2026년에는 발달재활서비스 이용증명·장애인활동지원급여 본인부담금·체육시설 이용료 3종이 추가됐습니다",
        "rows": [
            ("2026년", 45, True),
            ("2025년", 42, False),
            ("2023년", 37, False),
            ("2019년", 25, False),
            ("2006년", 8, False),
        ],
    },
    {
        "file": "child-tax-credit-amount",
        "title": "자녀 수에 따른 자녀세액공제",
        "sub": "2026년 귀속 · 산출세액에서 직접 공제",
        "unit": "만원",
        "max": 160,
        "note": "3명 이상은 55만원에 2명을 넘는 1명당 40만원을 더합니다(4명 135만원). 2026년 대상은 9세 이상, 2017년생은 제외",
        "rows": [
            ("자녀 4명", 135, True),
            ("자녀 3명", 95, True),
            ("자녀 2명", 55, False),
            ("자녀 1명", 25, False),
        ],
    },
    {
        "file": "childcare-allowance-limit",
        "title": "보육수당 비과세 한도(연간)",
        "sub": "2026년 지급분 · 자녀 1명당 월 20만원",
        "unit": "만원",
        "max": 800,
        "note": "과세기간 개시일 기준 6세 이하 자녀. 회사가 주는 금액이 한도보다 적으면 받은 금액까지만 비과세",
        "rows": [
            ("자녀 3명", 720, True),
            ("자녀 2명", 480, True),
            ("자녀 1명", 240, False),
        ],
    },
    {
        "file": "jan-2027-pay-deduction",
        "title": "월 보수 300만원, 4대보험 공제 변화",
        "sub": "2027년 1월 급여부터 · 근로자 부담분",
        "unit": "원",
        "max": 180000,
        "note": "월 보수 300만원 기준. 국민연금 15만원, 장기요양 1만 4,991원. 건강보험료율은 동결",
        "rows": [
            ("2027년 합계", 164991, True),
            ("2026년 합계", 156671, False),
        ],
    },
    {
        "file": "median-income-2027",
        "title": "생계급여 선정기준(월)",
        "sub": "기준 중위소득 32% · 2027년 1월 1일부터",
        "unit": "만원",
        "max": 250,
        "note": "2027년 기준 중위소득 6.70% 인상. 생계급여는 기준 중위소득의 32%",
        "rows": [
            ("4인 2027년", 221.8, True),
            ("4인 2026년", 207.8, False),
            ("1인 2027년", 87.6, True),
            ("1인 2026년", 82.1, False),
        ],
    },
    {
        "file": "car-tax-prepay-rate",
        "title": "연납 시기별 공제율",
        "sub": "2027년 · 연세액 대비 실제 깎이는 비율",
        "unit": "%",
        "max": 5,
        "note": "1월은 2월~12월 334일치에만 5% 적용. 6월·9월은 2기분만",
        "rows": [
            ("1월 연납", 4.58, True),
            ("3월 연납", 3.77, False),
            ("6월 연납(2기분)", 2.5, False),
            ("9월 연납(2기분)", 1.25, False),
        ],
    },
    {
        "file": "car-tax-by-engine",
        "title": "차량별 연세액(지방교육세 포함)",
        "sub": "2027년 · 비영업용 승용차 · 감면 제외",
        "unit": "만원",
        "max": 60,
        "note": "비영업용 승용차, 감면 제외. 차령 3년째부터 기분세액의 5%씩 경감",
        "rows": [
            ("2,000cc 1년차", 52, True),
            ("2,000cc 5년차", 44.2, False),
            ("1,600cc 1년차", 29.1, False),
            ("전기차", 13, False),
        ],
    },
    {
        "file": "four-insurance-rates-2026",
        "title": "2026년 4대보험료율",
        "sub": "근로자와 사업주가 나눠 내는 비율 · 소득 대비",
        "unit": "%",
        "max": 10,
        "note": "장기요양 0.9448%는 건강보험료의 13.14%. 산재보험료율은 업종별로 달라 제외",
        "rows": [
            ("국민연금", 9.5, True),
            ("건강보험", 7.19, False),
            ("고용보험 실업급여", 1.8, False),
            ("장기요양", 0.9448, False),
        ],
    },
    {
        "file": "wage-total-settlement",
        "title": "성과급 300만원에 대한 4월 정산",
        "sub": "월 보수 300만원 사업장 · 근로자 부담분",
        "unit": "원",
        "max": 120000,
        "note": "2026년 요율 기준. 국민연금은 정산하지 않고 7월에 기준소득월액으로 다시 정합니다",
        "rows": [
            ("건강보험", 107850, True),
            ("고용보험", 27000, True),
            ("장기요양", 14171, False),
            ("국민연금", 0, False),
        ],
    },
    {
        "file": "hometown-credit-2026",
        "title": "고향사랑기부 기부액별 세액공제",
        "sub": "2026년 기부분 · 지방소득세 포함",
        "unit": "만원",
        "max": 50,
        "note": "10만원까지 전액, 20만원까지 44%, 초과분 16.5%. 공제는 결정세액 한도 안에서만",
        "rows": [
            ("200만원 기부", 44.1, True),
            ("100만원 기부", 27.6, False),
            ("50만원 기부", 19.35, False),
            ("20만원 기부", 14.4, True),
            ("10만원 기부", 10, False),
        ],
    },
    {
        "file": "feb-mar-2027-deadline-cluster",
        "title": "2027년 2~3월, 마감이 몰리는 날",
        "sub": "2026년 귀속 신고·제출 기준 · 날짜별 마감 건수",
        "unit": "건",
        "max": 4,
        "note": "설 연휴는 2월 6~9일, 3월 1일은 삼일절. 3월 31일 4건에는 법인세가 포함됩니다.",
        "rows": [
            ("2월 1일", 1, False),
            ("2월 10일", 2, True),
            ("3월 2일", 2, True),
            ("3월 10일", 2, True),
            ("3월 15일", 1, False),
            ("3월 31일", 4, True),
        ],
    },
    {
        "file": "simplified-report-frequency",
        "title": "근로소득 간이지급명세서, 1년에 몇 번 내나",
        "sub": "상용근로자 급여 기준 · 2027년 1월 지급분부터 매월",
        "unit": "회",
        "max": 14,
        "note": "2027년 1월 지급분은 3월 2일, 2월 지급분은 3월 31일이 마감입니다.",
        "rows": [
            ("2026년(반기)", 2, False),
            ("2027년(매월)", 12, True),
        ],
    },
    {
        "file": "job-seeker-daily-2027",
        "title": "2027년 구직급여 하루 금액, 상한이 하한보다 낮다",
        "sub": "이직일 2027년 1월 1일 이후 · 1일 8시간 기준",
        "unit": "원",
        "max": 75000,
        "note": "상한은 기초일액 113,500원의 60%, 연동 개정안은 아직 공포 전입니다.",
        "rows": [
            ("현행 상한", 68100, False),
            ("하한(최저임금 연동)", 68480, True),
            ("개정안 상한(103%)", 70568, True),
        ],
    },
    {
        "file": "job-seeker-days-2027",
        "title": "피보험기간별 소정급여일수",
        "sub": "고용보험법 별표 1 · 이직일 현재 50세 미만",
        "unit": "일",
        "max": 280,
        "note": "50세 이상·장애인은 같은 기간에서 30일이 더 붙어 최대 270일입니다.",
        "rows": [
            ("10년 이상", 240, True),
            ("5~10년", 210, False),
            ("3~5년", 180, False),
            ("1~3년", 150, False),
            ("1년 미만", 120, False),
        ],
    },
    {
        "file": "hometown-credit-limit",
        "title": "연 2,000만원 기부 시 최대 공제액",
        "sub": "2026년 전국 동일 vs 2027년 우대지역",
        "unit": "만원",
        "max": 600,
        "note": "2027년은 4권역 기부 시 국회 통과안. 권역 명단과 최종 공제율은 시행령으로 정해집니다",
        "rows": [
            ("2027년 우대지역", 560, True),
            ("2026년 공통", 341.1, False),
        ],
    },
    {
        "file": "card-fee-rates",
        "title": "카드 납부 수수료율",
        "sub": "2025년 12월 2일 인하 이후 · 납세자 부담분",
        "unit": "%",
        "max": 1,
        "note": "지방세는 카드 수수료 0원(지자체 부담). 영세 사업자는 국세 신용 0.4%·체크 0.15%",
        "rows": [
            ("지방세", 0, True),
            ("국세 체크카드", 0.4, False),
            ("국세 신용카드", 0.7, False),
            ("4대보험 신용카드", 0.8, False),
            ("관세", 0.8, False),
        ],
    },
    {
        "file": "apr-may-2027-deadline-cluster",
        "title": "2027년 4~5월, 마감이 몰리는 날",
        "sub": "날짜별 마감 건수 · 2026년 12월 13일 법령 기준",
        "unit": "건",
        "max": 6,
        "note": "5월 31일에는 종합소득세·개인지방소득세, 장려금 정기신청, 국민연금 소득총액신고, 4월분 간이지급명세서가 겹칩니다.",
        "rows": [
            ("4월 12일(월)", 1, False),
            ("4월 26일(월)", 2, False),
            ("4월 30일(금)", 3, False),
            ("5월 10일(월)", 1, False),
            ("5월 31일(월)", 5, True),
        ],
    },
    {
        "file": "health-settlement-2027",
        "title": "4월 건보료 정산, 얼마나 더 내나",
        "sub": "2026년 보수월액 300만원 → 330만원 확정 · 건강보험료만",
        "unit": "만원",
        "max": 300,
        "note": "노사 합계 차액 25만 8,840원을 절반씩 부담해 근로자 몫은 12만 9,420원입니다. 2027년 보험료율 7.19% 기준.",
        "rows": [
            ("이미 낸 보험료(12개월)", 258.8, False),
            ("다시 계산한 보험료", 284.7, True),
            ("근로자 추가 부담", 12.9, True),
        ],
    },
    {
        "file": "eitc-income-amount-2026",
        "title": "홑벌이 가구, 총급여별 근로장려금",
        "sub": "2026년 귀속 · 재산 1억 7,000만원 미만, 자녀장려금 제외",
        "unit": "만원",
        "max": 300,
        "note": "700만~1,400만원 구간에서 최대 285만원을 받고, 그 위로는 소득이 늘수록 줄어 3,200만원에서 0원이 됩니다.",
        "rows": [
            ("1,000만원", 285, True),
            ("1,800만원", 222, False),
            ("2,400만원", 127, False),
            ("3,000만원", 32, False),
        ],
    },
    {
        "file": "eitc-half-year-flow",
        "title": "반기 신청은 12월과 6월에 나눠 받습니다",
        "sub": "홑벌이 · 상반기 총급여 900만원(6개월) → 연 1,800만원 환산 예시",
        "unit": "만원",
        "max": 250,
        "note": "연간 산정액 221만 7,000원 기준. 12월에 35%를 먼저 받고, 하반기 실제 소득으로 정산해 6월에 차액을 받습니다.",
        "rows": [
            ("12월 30일 상반기분(35%)", 77.6, True),
            ("6월 30일 하반기 정산", 144.1, False),
        ],
    },
    {
        "file": "jun-jul-2027-deadline-cluster",
        "title": "2027년 6~7월, 한 날에 겹치는 마감",
        "sub": "법정 기한과 기한의 특례(토·일·공휴일 이월)를 반영",
        "unit": "건",
        "max": 5,
        "note": "6월 30일(수)에 다섯 건이 겹치고, 8월 2일(월)에 재산세와 분납이 끝납니다.",
        "rows": [
            ("6월 10일(목)", 2, False),
            ("6월 30일(수)", 5, True),
            ("7월 12일(월)", 2, False),
            ("7월 26일(월)", 2, False),
            ("8월 2일(월)", 2, False),
        ],
    },
    {
        "file": "vat-2026h1-filers",
        "title": "7월 부가세 확정신고 대상",
        "sub": "2026년 1기 확정신고 기준 · 백만 명",
        "unit": "만명",
        "max": 560,
        "note": "2026년 1기 신고 대상은 692만 명이었습니다. 2027년도 구조는 같습니다.",
        "rows": [
            ("개인 일반과세자", 556, True),
            ("법인사업자", 136, False),
        ],
    },
    {
        "file": "freelancer-refund-by-income",
        "title": "프리랜서 수입별 5월 정산 결과",
        "sub": "단순경비율 60% · 기본공제 150만원 · 표준세액공제 7만원 가정",
        "unit": "만원",
        "max": 45,
        "note": "국세와 지방세를 합한 환급액입니다. 수입 6,000만원이면 27만원을 더 냅니다.",
        "rows": [
            ("수입 3,000만원", 37.4, True),
            ("수입 4,000만원", 39.0, False),
            ("수입 5,000만원", 6.0, False),
        ],
    },
    {
        "file": "expense-rate-4000",
        "title": "수입 4,000만원, 경비로 인정되는 금액",
        "sub": "단순경비율 60%와 기준경비율(주요경비 800만원+10%) 비교",
        "unit": "만원",
        "max": 2400,
        "note": "경비가 1,200만원 줄면 소득금액은 1,600만원에서 2,800만원이 됩니다.",
        "rows": [
            ("단순경비율 60%", 2400, True),
            ("기준경비율", 1200, False),
        ],
    },
    {
        "file": "aug-dec-2027-deadline-cluster",
        "title": "2027년 8~12월, 한 날에 겹치는 마감",
        "sub": "법정 기한과 2027년 공휴일·주말 이월을 반영",
        "unit": "건",
        "max": 4,
        "note": "12월 31일(금)에 네 건, 8월 31일(화)에 세 건이 겹칩니다.",
        "rows": [
            ("8월 31일(화)", 3, True),
            ("9월 17일(금)", 1, False),
            ("9월 30일(목)", 2, False),
            ("10월 25일(월)", 2, False),
            ("11월 30일(화)", 2, False),
            ("12월 15일(수)", 2, True),
            ("12월 31일(금)", 4, True),
        ],
    },
    {
        "file": "jongbuse-2026-scale",
        "title": "2026년 종합부동산세 고지 규모",
        "sub": "국세청 2026년 11월 26일 보도참고자료 · 주택분과 토지분",
        "unit": "조원",
        "max": 4,
        "note": "주택분 73만 명 2.3조 원, 토지분 11만 명 3.7조 원.",
        "rows": [
            ("토지분", 3.7, True),
            ("주택분", 2.3, False),
        ],
    },
    {
        "file": "jongbuse-installment-2027",
        "title": "종부세 고지서, 12월과 6월에 나눠 내기",
        "sub": "농어촌특별세 포함 고지세액 기준 · 2026년 안내 사례",
        "unit": "만원",
        "max": 450,
        "note": "400만원은 12월 300만원, 6월 100만원입니다.",
        "rows": [
            ("400만원 · 12월", 300, True),
            ("400만원 · 6월", 100, False),
            ("800만원 · 12월", 400, True),
            ("800만원 · 6월", 400, False),
        ],
    },
    {
        "file": "midyear-prepay-split-2027",
        "title": "종합소득세 중간예납, 11월과 1월로 나누기",
        "sub": "중간예납세액 1,000만원 초과분을 분납할 때",
        "unit": "만원",
        "max": 1600,
        "note": "1,800만원이면 11월 1,000만원, 나머지 800만원은 분납합니다.",
        "rows": [
            ("1,800만원 · 11월 30일", 1000, True),
            ("1,800만원 · 분납", 800, False),
            ("3,000만원 · 11월 30일", 1500, True),
            ("3,000만원 · 분납", 1500, False),
        ],
    },
    {
        "file": "pension-tax-30-40-50",
        "title": "퇴직금 1억·근속 20년, 세금은 얼마",
        "sub": "국세와 지방소득세를 합한 금액 · 일시금과 연금수령 비교",
        "unit": "만원",
        "max": 130,
        "note": "연금은 1~10년차 30%, 11~20년차 40% 덜 냅니다.",
        "rows": [
            ("일시금", 123.2, False),
            ("연금 1~10년차", 86.2, True),
            ("연금 11~20년차", 73.9, False),
            ("연금 21년차 이후", 61.6, False),
        ],
    },
    {
        "file": "pension-limit-rate",
        "title": "평가액 대비 연금수령한도 비율",
        "sub": "연금계좌 평가액 ÷ (11 − 연금수령연차) × 120%",
        "unit": "%",
        "max": 120,
        "note": "11년차부터는 한도 계산식을 적용하지 않습니다.",
        "rows": [
            ("1년차", 12, True),
            ("3년차", 15, False),
            ("5년차", 20, False),
            ("10년차", 120, False),
        ],
    },
    {
        "file": "pension-limit-1eok",
        "title": "평가액 1억원, 해마다 꺼낼 수 있는 금액",
        "sub": "1월 1일 평가액이 1억원으로 유지된다고 가정",
        "unit": "만원",
        "max": 12000,
        "note": "1년차 1,200만원, 5년차 2,000만원으로 늘어납니다.",
        "rows": [
            ("1년차", 1200, True),
            ("3년차", 1500, False),
            ("5년차", 2000, False),
            ("10년차", 12000, False),
        ],
    },
    {
        "file": "private-pension-rates",
        "title": "사적연금소득 원천징수세율",
        "sub": "지방소득세 포함 · 세액공제 받은 납입액과 운용수익",
        "unit": "%",
        "max": 17,
        "note": "1,500만원을 넘으면 16.5% 또는 종합과세입니다.",
        "rows": [
            ("55~69세", 5.5, True),
            ("70~79세", 4.4, False),
            ("80세 이상", 3.3, False),
            ("1,500만원 초과", 16.5, False),
        ],
    },
    {
        "file": "jeonse-2year-cost",
        "title": "전세 2억 vs 월세 70만, 2년 실질비용",
        "sub": "전세대출 40%·금리 4.6%·보증료 0.13%, 예금 3.6% · 세제혜택 차감 후",
        "unit": "만원",
        "max": 1800,
        "note": "전세 1,439만원, 월세 1,516만원. 차이는 2년 77만원(월 3만 2,000원)입니다.",
        "rows": [
            ("월세(보증금 2,000만)", 1516, False),
            ("전세(대출 8,000만)", 1439, True),
        ],
    },
    {
        "file": "rent-credit-limit-2026-2027",
        "title": "월세 세액공제 한도와 최대 공제액",
        "sub": "17% 기준 · 2027년 1월 1일 이후 내는 월세부터 한도 1,400만원",
        "unit": "만원",
        "max": 250,
        "note": "2026년 귀속은 월세 1,000만원까지 170만원, 2027년분은 1,400만원까지 238만원입니다.",
        "rows": [
            ("2027년 한도 1,400만원", 238, True),
            ("2026년 한도 1,000만원", 170, False),
            ("한도 800만원 사용", 136, False),
        ],
    },
    {
        "file": "prepayment-fee-2026",
        "title": "2026년 은행별 주담대 중도상환수수료율",
        "sub": "가계 부동산담보 변동금리 · 은행연합회 공시(2026년 1월 재산정)",
        "unit": "%",
        "max": 1.0,
        "note": "고정금리는 KB 0.75%, 신한 0.59%, 우리 0.71%, 하나 0.65%, NH 0.63%입니다.",
        "rows": [
            ("우리", 0.95, True),
            ("NH농협", 0.93, True),
            ("하나", 0.78, False),
            ("신한", 0.69, False),
            ("KB국민", 0.55, False),
            ("카카오뱅크", 0.0, False),
        ],
    },
    {
        "file": "prepayment-fee-3eok",
        "title": "3억원을 1년 뒤 전액 상환하면",
        "sub": "30년 만기라도 수수료는 대출일부터 3년을 기준으로 계산",
        "unit": "만원",
        "max": 200,
        "note": "3억 × 수수료율 × (남은 2년 ÷ 3년). 카카오뱅크는 2027년 6월 말까지 면제입니다.",
        "rows": [
            ("우리", 190, True),
            ("NH농협", 186, True),
            ("하나", 156, False),
            ("KB국민", 150, False),
            ("신한", 138, False),
            ("카카오뱅크", 0, False),
        ],
    },

    {
        "file": "dual-income-deduction-value",
        "title": "공제 150만원은 누구에게 올릴까",
        "sub": "과세표준 세율별로 줄어드는 세금 · 지방소득세 포함",
        "unit": "만원",
        "max": 60,
        "note": "150만원 × 세율 × 1.1. 같은 공제라도 세율이 높은 쪽에 올릴수록 절세가 큽니다.",
        "rows": [
            ("35% 구간", 57.75, True),
            ("24% 구간", 39.6, True),
            ("15% 구간", 24.75, False),
            ("6% 구간", 9.9, False),
        ],
    },
    {
        "file": "dual-income-combo-tax",
        "title": "자녀를 누구에게 올리느냐로 갈리는 세금",
        "sub": "남편 8,000만·아내 3,000만, 자녀 둘·의료비 400만·카드 2,500만",
        "unit": "만원",
        "max": 1000,
        "note": "부부 결정세액+지방소득세 합계. 가장 유리한 조합과 불리한 조합의 차이는 122만 7,600원입니다.",
        "rows": [
            ("자녀 남편·카드 아내", 784.6, True),
            ("자녀 남편·카드 남편", 795.1, False),
            ("자녀 아내·카드 남편", 887.5, False),
            ("자녀 아내·카드 아내", 907.3, True),
        ],
    },
    {
        "file": "takehome-by-salary-2026",
        "title": "총급여별 월 실수령액 (2026년)",
        "sub": "본인 기본공제·표준세액공제만 반영 · 비과세 식대 없음",
        "unit": "만원",
        "max": 800,
        "note": "총급여 3,000만원 221만 3,000원, 5,000만원 348만 4,000원, 1억원 643만 2,000원입니다.",
        "rows": [
            ("1억원", 643.2, True),
            ("8,000만원", 526.6, False),
            ("7,000만원", 472.5, False),
            ("6,000만원", 411.2, False),
            ("5,000만원", 348.4, False),
            ("4,000만원", 284.9, False),
            ("3,000만원", 221.3, False),
        ],
    },
    {
        "file": "salary-marginal-keep",
        "title": "연봉 100만원 오르면 월 실수령은 얼마 오르나",
        "sub": "4대보험·소득세를 뺀 뒤 손에 남는 비율",
        "unit": "%",
        "max": 90,
        "note": "총급여 7,000만원을 1원이라도 넘기면 근로소득세액공제 한도가 66만→50만원으로 줄어 실수령이 17만 6,000원 줄어듭니다.",
        "rows": [
            ("3,000→3,100만", 78.5, True),
            ("5,000→5,100만", 75.4, False),
            ("7,500→7,600만", 66.5, False),
            ("7,000→7,100만", 48.9, True),
            ("10,000→10,100만", 69.2, False),
        ],
    },
    {
        "file": "one-house-taxable-ratio",
        "title": "매도가별로 과세되는 양도차익 비율",
        "sub": "1세대 1주택 비과세 요건을 갖춘 고가주택 · 12억원 초과분 기준",
        "unit": "%",
        "max": 70,
        "note": "양도가액에서 12억원을 넘는 비율만큼만 양도차익과 장기보유특별공제를 계산합니다.",
        "rows": [
            ("30억원", 60.0, True),
            ("20억원", 40.0, True),
            ("15억원", 20.0, False),
            ("13억원", 7.7, False),
        ],
    },
    {
        "file": "first-home-tax-after-2026",
        "title": "생애최초 감면 후 내는 취득세",
        "sub": "전용 84㎡ 아파트 · 수도권 · 단독명의 · 취득세+지방교육세",
        "unit": "만원",
        "max": 4000,
        "note": "2억원 이하 주택은 산출세액이 200만원 이하라 취득세와 지방교육세가 0원입니다.",
        "rows": [
            ("12억원", 3760, True),
            ("9억원", 2770, False),
            ("5억원", 350, True),
            ("3억원", 130, False),
            ("1억 5,000만원", 0, False),
        ],
    },
    {
        "file": "retirement-tax-burden-rate",
        "title": "퇴직금 대비 퇴직소득세 부담률",
        "sub": "일시금 기준 · 지방소득세 포함 · 근속연수별",
        "unit": "%",
        "max": 4,
        "note": "근속연수공제와 환산급여공제 구간이 달라 금액에 비례하지 않습니다. 5,000만원·근속 10년이 1.50%로 가장 낮습니다.",
        "rows": [
            ("3,000만원·5년", 2.84, True),
            ("1억 5,000만원·25년", 1.52, False),
            ("5,000만원·10년", 1.50, False),
            ("1억원·20년", 1.23, False),
        ],
    },
    {
        "file": "pension-income-reflection",
        "title": "피부양자 소득에 반영되는 비율",
        "sub": "국민건강보험공단 안내·부과 실무 기준 · 소득 종류별",
        "unit": "%",
        "max": 100,
        "note": "사적연금은 현행 실무에서 제외되지만, 법령 문언은 소득세법상 연금소득을 인용해 향후 달라질 수 있습니다.",
        "rows": [
            ("공적연금", 100, True),
            ("이자·배당", 100, False),
            ("근로·사업·기타", 100, False),
            ("사적연금(연금저축·IRP)", 0, True),
        ],
    },
    {
        "file": "acquisition-tax-2026",
        "title": "매매가별 취득세 + 지방교육세",
        "sub": "1주택 · 중과 없음 · 전용 85㎡ 이하 · 감면 없음",
        "unit": "만원",
        "max": 4000,
        "note": "6억원을 1원이라도 넘기면 1%가 아니라 비례세율이 집값 전체에 붙어, 6억원과 7억원의 세금 차이가 623만원까지 벌어집니다.",
        "rows": [
            ("12억원", 3960, True),
            ("9억원", 2970, True),
            ("8억원", 2053, False),
            ("7억원", 1283, False),
            ("6억원", 660, False),
            ("5억원", 550, False),
            ("3억원", 330, False),
        ],
    },
    {
        "file": "buy-vs-rent-2year-5year",
        "title": "같은 6억원 아파트, 2년·5년 순비용",
        "sub": "전세 3.6억 · 월세 90만원 · 현금 2억 · 집값 연 2% · 중개보수 포함",
        "unit": "만원",
        "max": 7000,
        "note": "2년은 월세가, 5년은 월세와 매매가 37만원 차이입니다. 취득세·보유세·기회비용·세제혜택·집값 변동·중개보수를 모두 넣은 값입니다.",
        "rows": [
            ("5년 전세", 6695, False),
            ("5년 매매", 5080, False),
            ("5년 월세", 5043, True),
            ("2년 매매", 2867, False),
            ("2년 전세", 2743, False),
            ("2년 월세", 2039, True),
        ],
    },
    {
        "file": "subscription-deduction-limit",
        "title": "청약통장 납입액별 소득공제",
        "sub": "납입액의 40% · 연 300만원 납입 한도 · 최대 120만원",
        "unit": "만원",
        "max": 140,
        "note": "300만원을 넘겨 넣어도 공제는 120만원에서 멈춥니다. 월 25만원씩 12개월이면 한도를 채웁니다.",
        "rows": [
            ("400만원 납입", 120, False),
            ("300만원 납입", 120, True),
            ("200만원 납입", 80, False),
            ("100만원 납입", 40, False),
        ],
    },
    {
        "file": "youth-dream-loan-rate",
        "title": "청년 주택드림 디딤돌대출 금리(30년)",
        "sub": "2026년 11월 주택도시기금 고시 · 변동금리 기준",
        "unit": "%",
        "max": 5,
        "note": "소득이 낮을수록, 만기가 짧을수록 금리가 낮습니다. 지방 주택은 0.2%포인트 인하됩니다.",
        "rows": [
            ("신혼 8,500만~1억", 4.15, False),
            ("신혼 7,000~8,500만", 3.85, False),
            ("4,000~7,000만", 3.5, True),
            ("2,000~4,000만", 3.1, False),
            ("2,000만 이하", 2.7, False),
        ],
    },
    {
        "file": "hi-region-vs-voluntary",
        "title": "퇴직 후 월 보험료, 지역가입자 vs 임의계속가입",
        "sub": "보수월액 400만원 · 소득 2,400만원 · 재산 과표 3억원 · 2026년",
        "unit": "만원",
        "max": 30,
        "note": "피부양자로 남을 수 있으면 0원입니다. 임의계속가입은 최대 36개월까지만 유지됩니다.",
        "rows": [
            ("지역가입자", 26.2, False),
            ("임의계속가입", 18.3, True),
        ],
    },
    {
        "file": "hi-36month-cumulative",
        "title": "36개월 누적 보험료 — 285만원 차이",
        "sub": "같은 조건(보수월액 400만원·소득 2,400만원·재산 과표 3억원)",
        "unit": "만원",
        "max": 1100,
        "note": "36개월이 지나면 임의계속가입은 끝나고 지역가입자로 돌아갑니다.",
        "rows": [
            ("지역가입자 36개월", 944, False),
            ("임의계속 36개월", 659, True),
        ],
    },
    {
        "file": "sidejob-extra-premium",
        "title": "보수 외 소득별 월 추가 건강보험료",
        "sub": "2026년 요율 · 사업소득 100% 평가 · 연 2,000만원 초과분에만 부과",
        "unit": "만원",
        "max": 60,
        "note": "장기요양보험료를 포함한 금액입니다. 2,000만원 이하는 0원입니다.",
        "rows": [
            ("1억원", 54.2, True),
            ("5,000만원", 20.3, False),
            ("4,000만원", 13.6, False),
            ("3,000만원", 6.8, False),
            ("2,500만원", 3.4, False),
        ],
    },
    {
        "file": "sidejob-tax-vs-premium",
        "title": "부업 2,400만원, 1년에 오가는 돈",
        "sub": "총급여 5,000만원 · 부업 수입 4,000만원·경비 1,600만원",
        "unit": "만원",
        "max": 300,
        "note": "3.3%로 미리 낸 132만원에 5월 추가 납부 264만원과 1년 건보료 32만 5,200원이 더해집니다.",
        "rows": [
            ("5월에 더 내는 소득세", 264, True),
            ("3.3%로 미리 낸 세금", 132, False),
            ("1년 추가 건강보험료", 32.5, False),
        ],
    },
]


def label_size(label, max_width=238, base=21):
    """라벨이 길면 글자를 줄여 막대 시작(x=320) 앞 영역을 넘지 않게 한다."""
    def width(size):
        total = 0.0
        for ch in label:
            total += size * (1.0 if ord(ch) > 0x2E80 else 0.56)
        return total
    size = base
    while size > 14 and width(size) > max_width:
        size -= 1
    return size


def render(chart):
    rows = chart["rows"]
    row_h = 64
    top = 132
    bottom = top + row_h * len(rows) + 52
    h = bottom + 46
    bar_x = 320
    bar_max = 395

    parts = []
    parts.append(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {h}" width="{W}" height="{h}" '
        f'role="img" aria-label="{escape(chart["title"])}">'
    )
    parts.append(
        "<style>"
        "text{font-family:'Noto Sans KR','Apple SD Gothic Neo','Malgun Gothic',sans-serif;}"
        ".bg{fill:#fbfaf6}.t{fill:#1b1c18}.s{fill:#6f7068}.v{fill:#1b1c18}"
        ".bar{fill:#dcd7c9}.hi{fill:#14614b}.rule{stroke:#e3ded1}"
        "@media (prefers-color-scheme: dark){"
        ".bg{fill:#191b16}.t{fill:#ece9df}.s{fill:#9d9b8f}.v{fill:#ece9df}"
        ".bar{fill:#3a3d33}.hi{fill:#7ed3ae}.rule{stroke:#2e3128}}"
        "</style>"
    )
    parts.append(f'<rect class="bg" x="0" y="0" width="{W}" height="{h}" rx="14"/>')
    parts.append(f'<text class="t" x="52" y="62" font-size="34" font-weight="700">{escape(chart["title"])}</text>')
    parts.append(f'<text class="s" x="52" y="96" font-size="20">{escape(chart["sub"])}</text>')

    maxv = chart["max"]
    for i, (label, value, hi) in enumerate(rows):
        y = top + i * row_h
        fs = label_size(label)
        parts.append(
            f'<text class="t" x="300" y="{y + 24}" font-size="{fs}" text-anchor="end">{escape(label)}</text>'
        )
        parts.append(
            f'<rect class="bar" x="{bar_x}" y="{y}" width="{bar_max}" height="30" rx="6" opacity="0.35"/>'
        )
        w = max(6, round(bar_max * value / maxv))
        cls = "hi" if hi else "bar"
        parts.append(f'<rect class="{cls}" x="{bar_x}" y="{y}" width="{w}" height="30" rx="6"/>')
        shown = f'{value:,.0f}' if isinstance(value, (int, float)) and value >= 1000 else (f'{value:g}' if isinstance(value, float) else str(value))
        parts.append(
            f'<text class="v" x="{bar_x + w + 14}" y="{y + 24}" font-size="21" font-weight="700">'
            f'{shown}{chart["unit"]}</text>'
        )

    parts.append(f'<line class="rule" x1="52" y1="{bottom}" x2="{W - 52}" y2="{bottom}"/>')
    parts.append(f'<text class="s" x="52" y="{bottom + 30}" font-size="16">{escape(chart["note"])}</text>')
    parts.append("</svg>")
    return "\n".join(parts)


# ---------- 모바일(390px)용 차트: 글자를 크게 두고 막대를 짧게 나눠 다시 그린다 ----------
W_M = 380


def text_w(text, size):
    return sum(size * (1.0 if ord(ch) > 0x2E80 else 0.56) for ch in text)


def wrap_lines(text, size, max_width):
    lines, cur = [], ""
    for ch in text:
        if text_w(cur + ch, size) > max_width and cur:
            lines.append(cur)
            cur = ch
        else:
            cur += ch
    if cur:
        lines.append(cur)
    return lines


def render_mobile(chart):
    pad = 18
    maxw = W_M - pad * 2
    title_lines = wrap_lines(chart["title"], 20, maxw)
    sub_lines = wrap_lines(chart["sub"], 13, maxw)
    note_lines = wrap_lines(chart["note"], 13, maxw)
    row_h = 46
    bar_h = 8
    top = pad + len(title_lines) * 25 + len(sub_lines) * 18 + 12
    bottom = top + row_h * len(chart["rows"])
    h = bottom + 6 + len(note_lines) * 17 + pad - 4

    parts = []
    parts.append(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W_M} {h}" width="{W_M}" height="{h}" '
        f'role="img" aria-label="{escape(chart["title"])}">'
    )
    parts.append(
        "<style>"
        "text{font-family:'Noto Sans KR','Apple SD Gothic Neo','Malgun Gothic',sans-serif;}"
        ".bg{fill:#fbfaf6}.t{fill:#1b1c18}.s{fill:#6f7068}.v{fill:#1b1c18}"
        ".bar{fill:#dcd7c9}.hi{fill:#14614b}.track{fill:#eeeade}.rule{stroke:#e3ded1}"
        "@media (prefers-color-scheme: dark){"
        ".bg{fill:#191b16}.t{fill:#ece9df}.s{fill:#9d9b8f}.v{fill:#ece9df}"
        ".bar{fill:#3a3d33}.hi{fill:#7ed3ae}.track{fill:#262a20}.rule{stroke:#2e3128}}"
        "</style>"
    )
    parts.append(f'<rect class="bg" x="0" y="0" width="{W_M}" height="{h}" rx="12"/>')
    y = pad + 18
    for line in title_lines:
        parts.append(f'<text class="t" x="{pad}" y="{y}" font-size="20" font-weight="700">{escape(line)}</text>')
        y += 25
    y += 1
    for line in sub_lines:
        parts.append(f'<text class="s" x="{pad}" y="{y}" font-size="13">{escape(line)}</text>')
        y += 18

    maxv = chart["max"]
    for i, (label, value, hi) in enumerate(chart["rows"]):
        ry = top + i * row_h
        shown = (
            f'{value:,.0f}'
            if isinstance(value, (int, float)) and value >= 1000
            else (f'{value:g}' if isinstance(value, float) else str(value))
        )
        value_text = f'{shown}{chart["unit"]}'
        vw = text_w(value_text, 15)
        fs = 15
        while fs > 11 and text_w(label, fs) > maxw - vw - 12:
            fs -= 1
        parts.append(
            f'<text class="t" x="{pad}" y="{ry + 13}" font-size="{fs}">{escape(label)}</text>'
        )
        parts.append(
            f'<text class="v" x="{W_M - pad}" y="{ry + 13}" font-size="15" font-weight="700" text-anchor="end">{escape(value_text)}</text>'
        )
        parts.append(
            f'<rect class="track" x="{pad}" y="{ry + 21}" width="{maxw}" height="{bar_h}" rx="4"/>'
        )
        w = max(4, round(maxw * value / maxv))
        cls = "hi" if hi else "bar"
        parts.append(f'<rect class="{cls}" x="{pad}" y="{ry + 21}" width="{w}" height="{bar_h}" rx="4"/>')

    parts.append(f'<line class="rule" x1="{pad}" y1="{bottom}" x2="{W_M - pad}" y2="{bottom}"/>')
    ny = bottom + 17
    for line in note_lines:
        parts.append(f'<text class="s" x="{pad}" y="{ny}" font-size="13">{escape(line)}</text>')
        ny += 17
    parts.append("</svg>")
    return "\n".join(parts)


if __name__ == "__main__":
    (OUT / "m").mkdir(exist_ok=True)
    for c in CHARTS:
        svg = render(c)
        (OUT / f'{c["file"]}.svg').write_text(svg, encoding="utf-8")
        mobile = render_mobile(c)
        (OUT / "m" / f'{c["file"]}.svg').write_text(mobile, encoding="utf-8")
        print(f'  assets/charts/{c["file"]}.svg (+m)')
    print("완료")
