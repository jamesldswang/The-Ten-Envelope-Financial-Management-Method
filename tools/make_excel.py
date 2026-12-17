"""產生「信封理財記帳.xlsx」：電腦用 Excel／Google 試算表記帳，一年一個工作表。

用法（存放位置依個人改）：
    python tools/make_excel.py                       # 存到目前資料夾
    python tools/make_excel.py "G:\\我的雲端硬碟\\Family\\Financial"
    python tools/make_excel.py 資料夾 --years 2026 2027

已經存在同名檔案時不會覆蓋（避免蓋掉已經記的帳），要覆蓋請加 --force。
需要 openpyxl：python -m pip install openpyxl
"""
import argparse
import datetime
import os
import sys

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.formatting.rule import CellIsRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

FILENAME = '信封理財記帳.xlsx'
FONT = '微軟正黑體'
LOG_ROWS = 2000  # 記帳表格預留到第幾列

# 和 App 一樣的十個信封：名稱、建議比例、說明；第 10 個是儲蓄（記的是存入）
ENVS = [
    ('食物', .20, '買菜、外食、咖啡飲料'), ('交通', .08, '通勤、油資、停車'), ('水電帳單', .07, '電費、水費、瓦斯、網路'),
    ('居住', .25, '房租或房貸'), ('娛樂社交', .05, '聚餐、電影、休閒'), ('治裝日用', .05, '衣物、保養、日用品'),
    ('教育進修', .05, '課程、書籍、子女教育'), ('醫療保險', .05, '看診、藥品、保費'), ('雜支稅金', .05, '紅包、突發開銷、稅費'),
    ('儲蓄', .15, '每月固定存下的緊急預備金（收入扣掉其他信封後全部放這裡）'),
]
INCOME_ROWS = ['薪水', '獎金', '兼職', '其他', '其他']

# 內建常見品項 → 信封（和 app.js 的 DEFAULT_ITEMS 相同）；品項名稱包含這些字就自動歸類
DEFAULT_ITEMS = [
    '早餐、午餐、晚餐、宵夜、便當、外食、外送、Uber Eats、foodpanda、咖啡、飲料、手搖、買菜、菜市場、超市、全聯、水果、零食、麵包、米、肉、牛奶',
    '捷運、公車、高鐵、台鐵、火車、計程車、Uber、加油、油錢、停車、過路費、eTag、悠遊卡、機車、保養車、洗車',
    '電費、水費、瓦斯、網路、電話費、手機費、月租費、第四台',
    '房租、房貸、管理費、修繕、家具、家電',
    '電影、聚餐、唱歌、KTV、旅遊、旅行、住宿、遊戲、訂閱、Netflix、Spotify、門票',
    '衣服、褲子、鞋、包包、保養品、化妝品、衛生紙、洗髮精、沐浴乳、洗衣精、日用品、剪髮、美髮',
    '書、課程、學費、補習、文具、講座',
    '看診、掛號、診所、醫院、藥、保費、保險、牙醫、健檢、眼鏡',
    '紅包、禮金、禮物、稅、罰單、捐款、奉獻、什一、手續費',
    '存款、定存、儲蓄、存錢、投資、定期定額、ETF、基金、股票、債券、退休金',
]
ITEM_ROWS = 500  # 品項對照表預留列數（設定 E5:F504）
ITEMS = f"'設定'!$E$5:$E${4 + ITEM_ROWS}"
ITEM_TABLE = f"'設定'!$E$5:$F${4 + ITEM_ROWS}"
ITEM_ENVS = f"'設定'!$F$5:$F${4 + ITEM_ROWS}"

INPUT = PatternFill('solid', fgColor='FFF1D0')   # 蜂蜜黃：自己填
AUTO = PatternFill('solid', fgColor='F6EFE7')    # 奶茶灰：自動
HEAD = PatternFill('solid', fgColor='B9583A')    # 陶土橘：標題列（家庭溫暖風，和 App 同色）
SUB = PatternFill('solid', fgColor='FBE3D6')     # 淺杏：小計
RED = PatternFill('solid', fgColor='FBE0DC')
thin = Side(style='thin', color='EEDFCF')
BOX = Border(left=thin, right=thin, top=thin, bottom=thin)
MONEY = '#,##0;[Red]-#,##0;"-"'
UNCLASSIFIED = '未分類'
def f(**k):
    k.setdefault('color', '4A3B30')  # 暖棕字
    return Font(name=FONT, **k)


def style(c, fill=None, bold=False, color=None, fmt=None, align=None):
    c.font = f(bold=bold, **({'color': color} if color else {}))
    c.border = BOX
    if fill: c.fill = fill
    if fmt: c.number_format = fmt
    if align: c.alignment = Alignment(horizontal=align, vertical='center')


def env_list_validation(ws, ref):
    dv = DataValidation(type='list', formula1="='設定'!$A$5:$A$14", allow_blank=True,
                        showErrorMessage=True, errorTitle='信封', error='請從下拉清單選信封')
    dv.add(ref)
    ws.add_data_validation(dv)


def settings_sheet(wb):
    ws = wb.active
    ws.title = '設定'
    ws['A1'] = '信封理財：設定'
    ws['A1'].font = f(bold=True, size=14)
    ws['A2'] = '黃色格子可以改。改了會套用到每個年度的工作表（包括以前的年度）。'
    ws['A2'].font = f(color='85705F')
    for col, t in zip('ABC', ['信封', '建議比例', '說明']):
        style(ws[f'{col}4'], HEAD, True, 'FFFFFF', align='center')
        ws[f'{col}4'] = t
    for i, (name, pct, note) in enumerate(ENVS):
        r = 5 + i
        ws[f'A{r}'], ws[f'B{r}'], ws[f'C{r}'] = name, pct, note
        style(ws[f'A{r}'], INPUT)
        style(ws[f'B{r}'], INPUT, fmt='0%', align='right')
        style(ws[f'C{r}'])
    ws['A15'], ws['B15'] = '合計', '=SUM(B5:B14)'
    style(ws['A15'], SUB, True)
    style(ws['B15'], SUB, True, fmt='0%', align='right')
    ws['C15'] = '儲蓄的比例只是參考：實際是收入扣掉前 9 個信封後，剩下的全部放儲蓄'
    ws['C15'].font = f(color='85705F')

    # 品項對照表（E:F）：內建常見品項用公式指向信封名稱，改信封名稱也不會對不上
    for col, t in zip('EF', ['品項（關鍵字）', '歸到信封']):
        style(ws[f'{col}4'], HEAD, True, 'FFFFFF', align='center')
        ws[f'{col}4'] = t
    # 由短到長排：品項同時包含好幾個字時，取最後符合的，也就是最長的（例如 Uber Eats 比 Uber 優先）
    pairs = sorted(((w, k) for k, words in enumerate(DEFAULT_ITEMS) for w in words.split('、')), key=lambda x: len(x[0]))
    for r, (w, k) in enumerate(pairs, start=5):
        ws[f'E{r}'] = w
        ws[f'F{r}'] = f'=$A${5 + k}'
    for rr in range(5, 5 + ITEM_ROWS):
        style(ws[f'E{rr}'], INPUT)
        style(ws[f'F{rr}'], INPUT)
    env_list_validation(ws, f'F5:F{4 + ITEM_ROWS}')
    ws['E3'] = f'記帳的品項名稱包含左邊的字，就自動歸到右邊的信封。往下加自己常用的品項（下面加的優先）。'
    ws['E3'].font = f(color='85705F')

    tips = [
        '怎麼用',
        '1. 每個年度一個工作表（例如「2027」）。在左邊的記帳表格往下填：日期、品項、金額。',
        '2. 「信封」欄會依品項自動歸類（看右邊的品項對照表）。認不出來會顯示「未分類」：',
        '   在「自己指定」欄選信封，或把品項加到對照表，以後就會自動歸類。自動歸錯了也是在「自己指定」欄改。',
        '3. 右邊「收入」的黃色格子填每個月的收入，可以分好幾筆（薪水、獎金、兼職…），自動加總。',
        '4. 「預算」會依收入和上面的比例自動分，取整到百元，零頭放儲蓄；想自己定金額就直接把數字打在預算格子裡蓋掉公式。',
        '5. 「花費」自動加總記帳表格；「剩餘」變紅色＝超支，這個月那一類先停手。儲蓄那一列記的是存入，剩餘顯示還差多少達標。',
        '',
        '新的一年',
        '1. 在年度工作表的標籤上按右鍵 →「移動或複製」→ 勾選「建立複本」（Google 試算表：右鍵 →「複製」）。',
        '2. 把新工作表改名成新年度（例如 2028），把 B1 的年度改成 2028。',
        '3. 清掉記帳表格裡去年的日期、品項、金額、自己指定（A、B、C、E 欄；D 欄是公式不要刪），再清掉收入的黃色格子。',
        '',
        '這個檔案可以放在任何資料夾（例如雲端硬碟同步資料夾），公式不綁路徑。',
    ]
    for i, t in enumerate(tips):
        c = ws.cell(row=17 + i, column=1, value=t)
        c.font = f(bold=t in ('怎麼用', '新的一年'))
    for col, w in {'A': 14, 'B': 10, 'C': 50, 'D': 3, 'E': 18, 'F': 14}.items():
        ws.column_dimensions[col].width = w


def year_sheet(wb, year, example):
    ws = wb.create_sheet(str(year))
    ws.sheet_properties.tabColor = 'B9583A'
    last = LOG_ROWS
    A, D, C = f'$A$4:$A${last}', f'$D$4:$D${last}', f'$C$4:$C${last}'

    # 年度與說明
    ws['A1'] = '年度'
    style(ws['A1'], bold=True)
    ws['B1'] = year
    style(ws['B1'], INPUT, True, align='center')
    ws['B1'].comment = Comment('新的一年複製這個工作表後，把這裡改成新年度', 'envelope')
    ws['C1'] = '黃色格子自己填，灰色、白色格子自動算。記帳：往下填日期、品項、金額，信封會自動歸類；歸錯或「未分類」就在「自己指定」選信封。'
    ws['C1'].font = f(color='85705F')

    # 左邊：記帳表格 A 日期、B 品項、C 金額、D 信封（自動）、E 自己指定
    for col, t in zip('ABCDE', ['日期', '品項', '金額', '信封（自動）', '自己指定']):
        ws[f'{col}3'] = t
        style(ws[f'{col}3'], HEAD, True, 'FFFFFF', align='center')
    for r in range(4, last + 1):
        # 信封：自己指定 → 品項完全相同 → 品項包含對照表的字（下面的優先）→ 未分類
        # 只用一般公式（不用陣列公式、IFERROR），OpenOffice、Google 試算表、Excel 都能算：
        # SUMPRODUCT 讓裡面的 SEARCH 逐列比對，MAX 取符合的關鍵字中最下面那列的列號
        pos = f'SUMPRODUCT(MAX(ISNUMBER(SEARCH({ITEMS},B{r}))*({ITEMS}<>"")*ROW({ITEMS})))'
        exact = f'MATCH(B{r},{ITEMS},0)'
        ws[f'D{r}'] = (f'=IF(E{r}<>"",E{r},IF(B{r}="",IF(C{r}="","","{UNCLASSIFIED}"),'
                       f'IF(ISNUMBER({exact}),INDEX({ITEM_ENVS},{exact}),'
                       f'IF({pos}=0,"{UNCLASSIFIED}",INDEX({ITEM_ENVS},{pos}-4)))))')
        if r < 4 + 300:  # 預先上色前 300 列，之後的列一樣能填
            style(ws[f'A{r}'], INPUT, fmt='yyyy/m/d')
            style(ws[f'B{r}'], INPUT)
            style(ws[f'C{r}'], INPUT, fmt=MONEY)
            style(ws[f'D{r}'], AUTO, color='85705F')
            style(ws[f'E{r}'], INPUT)
    if example:
        ws['A4'] = example
        ws['B4'] = '午餐便當（範例，可刪除）'
        ws['C4'] = 120
    env_list_validation(ws, f'E4:E{last}')
    dd = DataValidation(type='date', operator='between', formula1='DATE(2000,1,1)', formula2='DATE(2100,12,31)',
                        allow_blank=True, showErrorMessage=True, errorTitle='日期', error='請輸入日期，例如 2027/1/5')
    dd.add(f'A4:A{last}')
    dm = DataValidation(type='decimal', operator='greaterThan', formula1='0', allow_blank=True,
                        showErrorMessage=True, errorTitle='金額', error='金額要大於 0')
    dm.add(f'C4:C{last}')
    for d in (dd, dm):
        ws.add_data_validation(d)
    ws.conditional_formatting.add(f'D4:D{last}', CellIsRule(operator='equal', formula=[f'"{UNCLASSIFIED}"'], fill=RED, font=Font(name=FONT, color='B3362A', bold=True)))

    # 右邊：月份總表，G 欄標題，H~S 是 1~12 月，T 是全年
    L = 'G'
    months = [get_column_letter(8 + i) for i in range(12)]
    first, lastm, S = months[0], months[-1], 'T'

    def header(row, title):
        ws[f'{L}{row}'] = title
        style(ws[f'{L}{row}'], HEAD, True, 'FFFFFF')
        for i, col in enumerate(months):
            ws[f'{col}{row}'] = f'{i + 1}月'
            style(ws[f'{col}{row}'], HEAD, True, 'FFFFFF', align='center')
        ws[f'{S}{row}'] = '全年'
        style(ws[f'{S}{row}'], HEAD, True, 'FFFFFF', align='center')

    def total_col(row):
        ws[f'{S}{row}'] = f'=SUM({first}{row}:{lastm}{row})'
        style(ws[f'{S}{row}'], SUB, True, fmt=MONEY)

    def label(row, text, fill=None, bold=False):
        ws[f'{L}{row}'] = text
        style(ws[f'{L}{row}'], fill, bold)

    def spent(col, crit):
        return (f'SUMIFS({C},{D},{crit},{A},">="&DATE($B$1,{col}$2,1),'
                f'{A},"<"&DATE($B$1,{col}$2+1,1))')

    # 第 2 列：月份數字（公式用）
    for i, col in enumerate(months):
        ws[f'{col}2'] = i + 1
        ws[f'{col}2'].font = f(color='AAAAAA', size=8)
        ws[f'{col}2'].alignment = Alignment(horizontal='center')

    # 收入 4~8，合計 9
    header(3, '收入')
    for k, name in enumerate(INCOME_ROWS):
        r = 4 + k
        label(r, name, INPUT)
        for col in months:
            style(ws[f'{col}{r}'], INPUT, fmt=MONEY)
        total_col(r)
    label(9, '收入合計', SUB, True)
    for col in months:
        ws[f'{col}9'] = f'=SUM({col}4:{col}8)'
        style(ws[f'{col}9'], SUB, True, fmt=MONEY)
    total_col(9)

    # 預算 12~21，可花預算 22
    header(11, '預算')
    for k in range(10):
        r = 12 + k
        label(r, f"='設定'!$A${5 + k}")
        for col in months:
            ws[f'{col}{r}'] = (f"=ROUNDDOWN({col}$9*'設定'!$B${5 + k},-2)" if k < 9
                               else f'={col}$9-SUM({col}12:{col}20)')
            style(ws[f'{col}{r}'], fmt=MONEY)
        total_col(r)
    label(22, '可花預算（不含儲蓄）', SUB, True)
    for col in months:
        ws[f'{col}22'] = f'=SUM({col}12:{col}20)'
        style(ws[f'{col}22'], SUB, True, fmt=MONEY)
    total_col(22)

    # 花費 25~34，花費合計 35，未分類 36
    header(24, '花費（儲蓄＝已存）')
    for k in range(10):
        r = 25 + k
        label(r, f"='設定'!$A${5 + k}")
        for col in months:
            ws[f'{col}{r}'] = '=' + spent(col, f'${L}{r}')
            style(ws[f'{col}{r}'], fmt=MONEY)
        total_col(r)
    label(35, '花費合計（不含儲蓄）', SUB, True)
    for col in months:
        ws[f'{col}35'] = f'=SUM({col}25:{col}33)'
        style(ws[f'{col}35'], SUB, True, fmt=MONEY)
    total_col(35)
    label(36, '未分類（請在「自己指定」選信封）')
    for col in months:
        ws[f'{col}36'] = '=' + spent(col, f'"{UNCLASSIFIED}"')
        style(ws[f'{col}36'], fmt=MONEY)
    total_col(36)
    ws.conditional_formatting.add(f'{first}36:{S}36', CellIsRule(operator='greaterThan', formula=['0'], fill=RED, font=Font(name=FONT, color='B3362A', bold=True)))

    # 剩餘 39~48，還能花 49
    header(38, '剩餘（紅色＝超支）')
    for k in range(10):
        r = 39 + k
        label(r, f"='設定'!$A${5 + k}" if k < 9 else "='設定'!$A$14&\"（還差）\"")
        for col in months:
            ws[f'{col}{r}'] = f'={col}{12 + k}-{col}{25 + k}'
            style(ws[f'{col}{r}'], fmt=MONEY)
        total_col(r)
    label(49, '本月還能花', SUB, True)
    for col in months:
        ws[f'{col}49'] = f'={col}22-{col}35-{col}36'
        style(ws[f'{col}49'], SUB, True, fmt=MONEY)
    total_col(49)
    ws[f'{L}50'] = '儲蓄那一列：預算是目標，花費是已存，剩餘是還差多少（0 或負數＝達標）。本月還能花也扣掉未分類的花費。'
    ws[f'{L}50'].font = f(color='85705F')
    red = dict(fill=RED, font=Font(name=FONT, color='B3362A', bold=True))
    ws.conditional_formatting.add(f'{first}39:{S}47', CellIsRule(operator='lessThan', formula=['0'], **red))
    ws.conditional_formatting.add(f'{first}49:{S}49', CellIsRule(operator='lessThan', formula=['0'], **red))

    for col, w in {'A': 13, 'B': 22, 'C': 10, 'D': 11, 'E': 11, 'F': 3, 'G': 24}.items():
        ws.column_dimensions[col].width = w
    for col in months + [S]:
        ws.column_dimensions[col].width = 10
    ws.freeze_panes = 'A4'


def main():
    p = argparse.ArgumentParser(description='產生信封理財記帳.xlsx')
    p.add_argument('folder', nargs='?', default='.', help='要存的資料夾（預設目前資料夾）')
    p.add_argument('--years', nargs='+', type=int, help='要建立的年度工作表（預設今年和明年）')
    p.add_argument('--name', default=FILENAME, help=f'檔名（預設 {FILENAME}）')
    p.add_argument('--force', action='store_true', help='已有同名檔案時覆蓋')
    a = p.parse_args()

    today = datetime.date.today()
    years = a.years or [today.year, today.year + 1]
    if not os.path.isdir(a.folder):
        sys.exit(f'找不到資料夾：{a.folder}')
    out = os.path.join(a.folder, a.name)
    if os.path.exists(out) and not a.force:
        sys.exit(f'已經有這個檔案，為了不蓋掉記過的帳，沒有覆蓋：{out}\n要覆蓋請加 --force')

    wb = Workbook()
    settings_sheet(wb)
    for i, y in enumerate(years):
        # 範例列只放在第一個年度；日期用今天（若不在那個年度就用 1/1）
        ex = (today if today.year == y else datetime.date(y, 1, 1)) if i == 0 else None
        year_sheet(wb, y, ex)
    wb.active = 1
    wb.save(out)
    print('已產生：' + os.path.abspath(out))


if __name__ == '__main__':
    main()
