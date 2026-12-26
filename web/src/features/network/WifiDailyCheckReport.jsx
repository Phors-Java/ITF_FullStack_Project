
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  AlignmentType,
  BorderStyle,
} from 'docx'

import { tr } from '../../shared/i18n'

const t = tr

const shiftLabel = shift => {
  const labels = {
    morning: 'ព្រឹក (Morning)',
    afternoon: 'រសៀល (Afternoon)',
    evening: 'ល្ងាច (Evening)',
  }

  return labels[shift] || shift || '-'
}

function displayValue(item) {
  if (item.value !== null && item.value !== undefined && item.value !== '') {
    return `${item.value}${item.unit ? ` ${item.unit}` : ''}`
  }

  if (item.status === 'good') return 'ល្អ (Good)'
  if (item.status === 'bad') return 'មិនល្អ (Not Good)'

  return '-'
}

function ReportCell(text, bold = false, width = 20) {
  return new TableCell({
    width: {
      size: width,
      type: WidthType.PERCENTAGE,
    },
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            text: String(text ?? '-'),
            bold,
            font: 'Kantumruy Pro',
            size: 18,
          }),
        ],
      }),
    ],
  })
}

export default function WifiDailyCheckReport({ log, onClose }) {
  if (!log) return null

  const checks = Array.isArray(log.checks) ? log.checks : []

  const goodCount = checks.filter(item => item.status === 'good').length
  const badCount = checks.filter(item => item.status === 'bad').length

  const exportWord = async () => {
    try {
      const border = {
        style: BorderStyle.SINGLE,
        size: 1,
        color: '777777',
      }

      const header = new TableRow({
        tableHeader: true,
        children: [
          ReportCell('ល.រ', true, 8),
          ReportCell('បញ្ជីត្រួតពិនិត្យ', true, 27),
          ReportCell('ប្រភេទ', true, 13),
          ReportCell('លទ្ធផល', true, 20),
          ReportCell('ស្ថានភាព', true, 15),
          ReportCell('កំណត់សម្គាល់', true, 17),
        ],
      })

      const rows = checks.map((item, index) =>
        new TableRow({
          children: [
            ReportCell(index + 1),
            ReportCell(item.item_name || '-'),
            ReportCell(item.input_type || 'status'),
            ReportCell(displayValue(item)),
            ReportCell(
              item.status === 'good'
                ? 'ល្អ'
                : item.status === 'bad'
                  ? 'មិនល្អ'
                  : '-'
            ),
            ReportCell(item.note || '-'),
          ],
        })
      )

      const docxDocument = new Document({
        styles: {
          default: {
            document: {
              run: {
                font: 'Kantumruy Pro',
                size: 20,
              },
              paragraph: {
                spacing: {
                  after: 100,
                },
              },
            },
          },
        },
        sections: [
          {
            properties: {
              page: {
                margin: {
                  top: 700,
                  bottom: 700,
                  left: 700,
                  right: 700,
                },
              },
            },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: 'ព្រះរាជាណាចក្រកម្ពុជា',
                    bold: true,
                    font: 'Kantumruy Pro',
                    size: 24,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: 'ជាតិ សាសនា ព្រះមហាក្សត្រ',
                    bold: true,
                    font: 'Kantumruy Pro',
                    size: 22,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: 'ការិយាល័យបច្ចេកទេសព័ត៌មានវិទ្យា',
                    bold: true,
                    font: 'Kantumruy Pro',
                    size: 22,
                  }),
                ],
              }),
              new Paragraph({ text: '' }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: 'របាយការណ៍ត្រួតពិនិត្យប្រព័ន្ធ WiFi ប្រចាំថ្ងៃ',
                    bold: true,
                    font: 'Kantumruy Pro',
                    size: 26,
                  }),
                ],
              }),
              new Paragraph({ text: '' }),
              new Paragraph({
                children: [
                  new TextRun(`ជាន់៖ ${log.floor_name || '-'}`),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun(`កាលបរិច្ឆេទ៖ ${log.check_date || '-'}`),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun(`វេន៖ ${shiftLabel(log.shift)}`),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun(`អ្នកត្រួតពិនិត្យ៖ ${log.inspector_name || '-'}`),
                ],
              }),
              new Paragraph({ text: '' }),
              new Table({
                width: {
                  size: 100,
                  type: WidthType.PERCENTAGE,
                },
                borders: {
                  top: border,
                  bottom: border,
                  left: border,
                  right: border,
                  insideHorizontal: border,
                  insideVertical: border,
                },
                rows: [header, ...rows],
              }),
              new Paragraph({ text: '' }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: `សរុប៖ ល្អ ${goodCount} | មិនល្អ ${badCount} | សរុប ${checks.length}`,
                    bold: true,
                  }),
                ],
              }),
              new Paragraph({ text: '' }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: 'អ្នកត្រួតពិនិត្យ',
                    bold: true,
                  }),
                  new TextRun('                         '),
                  new TextRun({
                    text: 'ប្រធានផ្នែក',
                    bold: true,
                  }),
                ],
              }),
              new Paragraph({ text: '' }),
              new Paragraph({ text: '' }),
              new Paragraph({
                children: [
                  new TextRun(log.inspector_name || '................................'),
                  new TextRun('                         '),
                  new TextRun('................................'),
                ],
              }),
            ],
          },
        ],
      })

      const blob = await Packer.toBlob(docxDocument)
      const url = URL.createObjectURL(blob)
      const link = window.document.createElement('a')

      link.href = url
      link.download = `wifi-daily-check-${log.check_date || 'report'}-${log.shift || ''}.docx`

      window.document.body.appendChild(link)
      link.click()
      link.remove()

      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      console.error('WiFi Word export error:', error)
      window.alert(error.message || 'Cannot export Word file.')
    }
  }

  return (
    <div className="wifi-report-modal">
      <div className="wifi-report-dialog">
        <div className="wifi-report-toolbar wifi-report-no-print">
          <strong>{t('Daily WiFi Checklist Report')}</strong>

          <div className="d-flex gap-2">
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              onClick={() => window.print()}
            >
              Print
            </button>

            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={exportWord}
            >
              Export Word
            </button>

            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>

        <div id="wifi-daily-report-print-area" className="wifi-daily-report">
          <div className="wifi-report-heading">
            <div>ព្រះរាជាណាចក្រកម្ពុជា</div>
            <div>ជាតិ សាសនា ព្រះមហាក្សត្រ</div>

            <div className="wifi-report-organization">
              ការិយាល័យបច្ចេកទេសព័ត៌មានវិទ្យា
            </div>

            <h3>របាយការណ៍ត្រួតពិនិត្យប្រព័ន្ធ WiFi ប្រចាំថ្ងៃ</h3>

            <div className="wifi-report-english">
              DAILY WIFI CHECK REPORT
            </div>
          </div>

          <div className="wifi-report-info">
            <div><strong>ជាន់៖</strong> {log.floor_name || '-'}</div>
            <div><strong>កាលបរិច្ឆេទ៖</strong> {log.check_date || '-'}</div>
            <div><strong>វេន៖</strong> {shiftLabel(log.shift)}</div>
            <div><strong>អ្នកត្រួតពិនិត្យ៖</strong> {log.inspector_name || '-'}</div>
          </div>

          <table className="wifi-report-table">
            <thead>
              <tr>
                <th>ល.រ</th>
                <th>បញ្ជីត្រួតពិនិត្យ</th>
                <th>ប្រភេទ</th>
                <th>លទ្ធផល</th>
                <th>ស្ថានភាព</th>
                <th>កំណត់សម្គាល់</th>
              </tr>
            </thead>

            <tbody>
              {checks.map((item, index) => (
                <tr key={item.id || index}>
                  <td>{index + 1}</td>
                  <td>{item.item_name || '-'}</td>
                  <td>{item.input_type || 'status'}</td>
                  <td>{displayValue(item)}</td>
                  <td>
                    {item.status === 'good'
                      ? 'ល្អ'
                      : item.status === 'bad'
                        ? 'មិនល្អ'
                        : '-'}
                  </td>
                  <td>{item.note || '-'}</td>
                </tr>
              ))}

              {!checks.length && (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center' }}>
                    មិនមានទិន្នន័យត្រួតពិនិត្យ
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <div className="wifi-report-note">
            <strong>សរុប៖</strong>
            <span> ល្អ៖ {goodCount}</span>
            <span> | មិនល្អ៖ {badCount}</span>
            <span> | សរុប៖ {checks.length}</span>
          </div>

          <div className="wifi-report-signatures">
            <div>
              <strong>អ្នកត្រួតពិនិត្យ</strong>
              <div className="wifi-sign-space" />
              <div className="wifi-sign-line">
                {log.inspector_name || '................................'}
              </div>
            </div>

            <div>
              <strong>ប្រធានផ្នែក</strong>
              <div className="wifi-sign-space" />
              <div className="wifi-sign-line">
                ................................
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
