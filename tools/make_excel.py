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

INPUT = PatternFill('solid', fgColor='FFF2CC')   # 黃：自己填
HEAD = PatternFill('solid', fgColor='0F766E')    # 綠：標題列
SUB = PatternFill('solid', fgColor='D5F0EC')     # 淺綠：小計
RED = PatternFill('solid', fgColor='FDE4E1')
thin = Side(style='thin', color='E1E8E6')
BOX = Border(left=thin, right=thin, top=thin, bottom=thin)
MONEY = '#,##0;[Red]-#,##0;"-"'
f = lambda **k: Font(name=FONT, **k)


def style(c, fill=None, bold=False, color=None, fmt=None, align=None):
    c.font = f(bold=bold, color=color)
    c.border = BOX
    if fill: c.fill = fill
    if fmt: c.number_format = fmt
    if align: c.alignment = Alignment(horizontal=align, vertical='center')


def settings_sheet(wb):
    ws = wb.active
    ws.title = '設定'
    ws['A1'] = '信封理財：十個信封設定'
    ws['A1'].font = f(bold=True, size=14)
    ws['A2'] = '黃色格子可以改：信封名稱、建議比例。改了會套用到每個年度的工作表（包括以前的年度）。'
    ws['A2'].font = f(color='5B6875')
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
    ws['C15'].font = f(color='5B6875')

    tips = [
        '怎麼用',
        '1. 每個年度一個工作表（例如「2027」）。在左邊的記帳表格往下填：日期、信封（下拉選）、金額、備註。',
        '2. 右邊「收入」的黃色格子填每個月的收入，可以分好幾筆（薪水、獎金、兼職…），自動加總。',
        '3. 「預算」會依收入和上面的比例自動分，取整到百元，零頭放儲蓄；想自己定金額就直接把數字打在預算格子裡蓋掉公式。',
        '4. 「花費」自動加總記帳表格；「剩餘」變紅色＝超支，這個月那一類先停手。儲蓄那一列記的是存入，剩餘顯示還差多少達標。',
        '',
        '新的一年',
        '1. 在年度工作表的標籤上按右鍵 →「移動或複製」→ 勾選「建立複本」（Google 試算表：右鍵 →「複製」）。',
        '2. 把新工作表改名成新年度（例如 2028），把 B1 的年度改成 2028。',
        '3. 刪掉記帳表格裡去年的紀錄（A4 以下），清掉收入的黃色格子。',
        '',
        '這個檔案可以放在任何資料夾（例如雲端硬碟同步資料夾），公式不綁路徑。',
    ]
    for i, t in enumerate(tips):
        c = ws.cell(row=17 + i, column=1, value=t)
        c.font = f(bold=t in ('怎麼用', '新的一年'))
    ws.column_dimensions['A'].width = 14
    ws.column_dimensions['B'].width = 10
    ws.column_dimensions['C'].width = 60


def year_sheet(wb, year, example):
    ws = wb.create_sheet(str(year))
    ws.sheet_properties.tabColor = '0F766E'
    last = LOG_ROWS
    A, B, C = f'$A$4:$A${last}', f'$B$4:$B${last}', f'$C$4:$C${last}'

    # 年度與說明
    ws['A1'] = '年度'
    style(ws['A1'], bold=True)
    ws['B1'] = year
    style(ws['B1'], INPUT, True, align='center')
    ws['B1'].comment = Comment('新的一年複製這個工作表後，把這裡改成新年度', 'envelope')
    ws['D1'] = '黃色格子自己填，其他格子自動算。記帳：在左邊表格往下填日期、信封、金額、備註。'
    ws['D1'].font = f(color='5B6875')

    # 左邊：記帳表格
    for col, t in zip('ABCD', ['日期', '信封', '金額', '備註']):
        ws[f'{col}3'] = t
        style(ws[f'{col}3'], HEAD, True, 'FFFFFF', align='center')
    for r in range(4, 4 + 300):  # 預先上色前 300 列，之後的列一樣能填
        style(ws[f'A{r}'], INPUT, fmt='yyyy/m/d')
        style(ws[f'B{r}'], INPUT)
        style(ws[f'C{r}'], INPUT, fmt=MONEY)
        style(ws[f'D{r}'], INPUT)
    if example:
        ws['A4'] = example
        ws['B4'] = ENVS[0][0]
        ws['C4'] = 350
        ws['D4'] = '午餐（範例，可刪除）'
    dv = DataValidation(type='list', formula1="='設定'!$A$5:$A$14", allow_blank=True,
                        showErrorMessage=True, errorTitle='信封', error='請從下拉清單選信封')
    dv.add(f'B4:B{last}')
    dd = DataValidation(type='date', operator='between', formula1='DATE(2000,1,1)', formula2='DATE(2100,12,31)',
                        allow_blank=True, showErrorMessage=True, errorTitle='日期', error='請輸入日期，例如 2027/1/5')
    dd.add(f'A4:A{last}')
    dm = DataValidation(type='decimal', operator='greaterThan', formula1='0', allow_blank=True,
                        showErrorMessage=True, errorTitle='金額', error='金額要大於 0')
    dm.add(f'C4:C{last}')
    for d in (dv, dd, dm):
        ws.add_data_validation(d)

    # 右邊：月份總表，F 欄標題，G~R 是 1~12 月，S 是全年
    months = [get_column_letter(7 + i) for i in range(12)]
    S = 'S'

    def header(row, title):
        ws[f'F{row}'] = title
        style(ws[f'F{row}'], HEAD, True, 'FFFFFF')
        for i, col in enumerate(months):
            ws[f'{col}{row}'] = f'{i + 1}月'
            style(ws[f'{col}{row}'], HEAD, True, 'FFFFFF', align='center')
        ws[f'{S}{row}'] = '全年'
        style(ws[f'{S}{row}'], HEAD, True, 'FFFFFF', align='center')

    def total_col(row, fill=None, bold=False):
        ws[f'{S}{row}'] = f'=SUM(G{row}:R{row})'
        style(ws[f'{S}{row}'], fill or SUB, True, fmt=MONEY)

    # 第 2 列：月份數字（公式用）
    for i, col in enumerate(months):
        ws[f'{col}2'] = i + 1
        ws[f'{col}2'].font = f(color='AAAAAA', size=8)
        ws[f'{col}2'].alignment = Alignment(horizontal='center')

    # 收入 4~8，合計 9
    header(3, '收入')
    for k, name in enumerate(INCOME_ROWS):
        r = 4 + k
        ws[f'F{r}'] = name
        style(ws[f'F{r}'], INPUT)
        for col in months:
            style(ws[f'{col}{r}'], INPUT, fmt=MONEY)
        total_col(r)
    ws['F9'] = '收入合計'
    style(ws['F9'], SUB, True)
    for col in months:
        ws[f'{col}9'] = f'=SUM({col}4:{col}8)'
        style(ws[f'{col}9'], SUB, True, fmt=MONEY)
    total_col(9)

    # 預算 12~21，可花預算 22
    header(11, '預算')
    for k in range(10):
        r = 12 + k
        ws[f'F{r}'] = f"='設定'!$A${5 + k}"
        style(ws[f'F{r}'])
        for col in months:
            if k < 9:
                ws[f'{col}{r}'] = f"=ROUNDDOWN({col}$9*'設定'!$B${5 + k},-2)"
            else:
                ws[f'{col}{r}'] = f'={col}$9-SUM({col}12:{col}20)'
            style(ws[f'{col}{r}'], fmt=MONEY)
        total_col(r)
    ws['F22'] = '可花預算（不含儲蓄）'
    style(ws['F22'], SUB, True)
    for col in months:
        ws[f'{col}22'] = f'=SUM({col}12:{col}20)'
        style(ws[f'{col}22'], SUB, True, fmt=MONEY)
    total_col(22)

    # 花費 25~34，花費合計 35
    header(24, '花費（儲蓄＝已存）')
    for k in range(10):
        r = 25 + k
        ws[f'F{r}'] = f"='設定'!$A${5 + k}"
        style(ws[f'F{r}'])
        for col in months:
            ws[f'{col}{r}'] = (f'=SUMIFS({C},{B},$F{r},{A},">="&DATE($B$1,{col}$2,1),'
                               f'{A},"<"&DATE($B$1,{col}$2+1,1))')
            style(ws[f'{col}{r}'], fmt=MONEY)
        total_col(r)
    ws['F35'] = '花費合計（不含儲蓄）'
    style(ws['F35'], SUB, True)
    for col in months:
        ws[f'{col}35'] = f'=SUM({col}25:{col}33)'
        style(ws[f'{col}35'], SUB, True, fmt=MONEY)
    total_col(35)

    # 剩餘 38~47，還能花 48
    header(37, '剩餘（紅色＝超支）')
    for k in range(10):
        r = 38 + k
        ws[f'F{r}'] = f"='設定'!$A${5 + k}" if k < 9 else "='設定'!$A$14&\"（還差）\""
        style(ws[f'F{r}'])
        for col in months:
            ws[f'{col}{r}'] = f'={col}{12 + k}-{col}{25 + k}'
            style(ws[f'{col}{r}'], fmt=MONEY)
        total_col(r)
    ws['F48'] = '本月還能花'
    style(ws['F48'], SUB, True)
    for col in months:
        ws[f'{col}48'] = f'={col}22-{col}35'
        style(ws[f'{col}48'], SUB, True, fmt=MONEY)
    total_col(48)
    ws['F49'] = '儲蓄那一列：預算是目標，花費是已存，剩餘是還差多少（0 或負數＝達標）'
    ws['F49'].font = f(color='5B6875')
    ws.conditional_formatting.add('G38:S46', CellIsRule(operator='lessThan', formula=['0'], fill=RED, font=Font(name=FONT, color='B42318', bold=True)))
    ws.conditional_formatting.add('G48:S48', CellIsRule(operator='lessThan', formula=['0'], fill=RED, font=Font(name=FONT, color='B42318', bold=True)))

    for col, w in {'A': 12, 'B': 12, 'C': 10, 'D': 22, 'E': 3, 'F': 20}.items():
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
