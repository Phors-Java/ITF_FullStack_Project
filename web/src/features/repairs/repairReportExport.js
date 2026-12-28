
import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  PageBreak,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx'

const FONT = 'Khmer OS Battambang'
const TITLE_FONT = 'Khmer OS Muol Light'

const border = {
  style: BorderStyle.SINGLE,
  size: 1,
  color: '000000',
}

const borders = {
  top: border,
  bottom: border,
  left: border,
  right: border,
  insideHorizontal: border,
  insideVertical: border,
}

const noBorders = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
}

// =====================================================
// DATE
// =====================================================

const dateText = (value) => {
  if (!value) return ''

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value))

  if (match) {
    return `${match[3]}-${match[2]}-${match[1]}`
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return String(value)
  }

  return date.toLocaleDateString('en-GB', {
    timeZone: 'Asia/Phnom_Penh',
  }).replaceAll('/', '-')
}

// =====================================================
// LOGO
// =====================================================

async function getRepairReportLogo(logoDataUrl = null) {
  try {
    if (logoDataUrl?.startsWith('data:image/')) {
      let dataUrl = logoDataUrl

      if (dataUrl.startsWith('data:image/webp')) {
        const image = new Image()
        image.src = dataUrl

        await new Promise((resolve, reject) => {
          image.onload = resolve
          image.onerror = reject
        })

        const canvas = document.createElement('canvas')
        canvas.width = image.naturalWidth
        canvas.height = image.naturalHeight

        const context = canvas.getContext('2d')
        if (!context) return null

        context.drawImage(image, 0, 0)
        dataUrl = canvas.toDataURL('image/png')
      }

      const response = await fetch(dataUrl)
      if (!response.ok) return null

      return new Uint8Array(await response.arrayBuffer())
    }

    const response = await fetch('/repair-report-logo.png')
    if (!response.ok) return null

    const contentType = response.headers.get('content-type') || ''
    if (!contentType.startsWith('image/')) return null

    return new Uint8Array(await response.arrayBuffer())
  } catch (error) {
    console.error('Unable to load repair report logo:', error)
    return null
  }
}

// =====================================================
// PARAGRAPH HELPERS
// =====================================================

function makeText(value, options = {}) {
  return new Paragraph({
    alignment: options.alignment ?? AlignmentType.LEFT,

    spacing: {
      before: options.before ?? 0,
      after: options.after ?? 80,
      line: options.line ?? 320,
    },

    indent: options.indent
      ? { firstLine: options.indent }
      : undefined,

    children: [
      new TextRun({
        text: String(value ?? ''),
        font: options.font ?? FONT,
        size: options.size ?? 22,
        bold: options.bold ?? false,
        color: options.color ?? '000000',
      }),
    ],
  })
}

function centerText(value, options = {}) {
  return makeText(value, {
    ...options,
    alignment: AlignmentType.CENTER,
  })
}

function sectionHeading(value) {
  return makeText(value, {
    size: 23,
    bold: true,
    before: 180,
    after: 100,
  })
}

// =====================================================
// TABLE CELL
// =====================================================

function makeCell(value, options = {}) {
  return new TableCell({
    width: options.width
      ? {
          size: options.width,
          type: WidthType.PERCENTAGE,
        }
      : undefined,

    columnSpan: options.columnSpan,

    verticalAlign: 'center',

    shading: options.fill
      ? {
          fill: options.fill,
          type: 'clear',
        }
      : undefined,

    margins: {
      top: options.padding ?? 100,
      bottom: options.padding ?? 100,
      left: 90,
      right: 90,
    },

    children: [
      makeText(value, {
        alignment: options.alignment ?? AlignmentType.CENTER,
        size: options.size ?? 18,
        bold: options.bold ?? false,
        after: 0,
        line: 260,
      }),
    ],
  })
}

// =====================================================
// REPORT HEADER
// =====================================================

function makeReportHeader({
  logoBytes,
  instituteName,
  officeName,
}) {
  const logoCell = new TableCell({
    width: {
      size: 20,
      type: WidthType.PERCENTAGE,
    },

    verticalAlign: 'center',

    margins: {
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    },

    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: logoBytes
          ? [
              new ImageRun({
                data: logoBytes,
                transformation: {
                  width: 90,
                  height: 90,
                },
              }),
            ]
          : [],
      }),
    ],
  })

  const centerCell = new TableCell({
    width: {
      size: 60,
      type: WidthType.PERCENTAGE,
    },

    verticalAlign: 'center',

    margins: {
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    },

    children: [
      centerText('ព្រះរាជាណាចក្រកម្ពុជា', {
        font: TITLE_FONT,
        size: 24,
        bold: true,
        after: 40,
      }),

      centerText('ជាតិ សាសនា ព្រះមហាក្សត្រ', {
        font: TITLE_FONT,
        size: 22,
        bold: true,
        after: 0,
      }),
    ],
  })

  const emptyCell = new TableCell({
    width: {
      size: 20,
      type: WidthType.PERCENTAGE,
    },
    children: [new Paragraph('')],
  })

  return new Table({
    width: {
      size: 100,
      type: WidthType.PERCENTAGE,
    },

    borders: noBorders,

    rows: [
      new TableRow({
        children: [
          logoCell,
          centerCell,
          emptyCell,
        ],
      }),
    ],
  })
}

// =====================================================
// REPAIR TABLE
// =====================================================

function makeRepairTable(tickets = []) {
  const headers = [
    'ល.រ',
    'ឈ្មោះ',
    'ប្រភេទសេវាថែទាំ និងជួសជុល',
    'ការិយាល័យ',
    'កាលបរិច្ឆេទទទួលបានសេវាកម្ម',
  ]

  const widths = [8, 20, 36, 18, 18]

  const headerRow = new TableRow({
    tableHeader: true,

    children: headers.map((header, index) =>
      makeCell(header, {
        width: widths[index],
        bold: true,
        size: 18,
        fill: '8DB4E2',
        padding: 130,
      })
    ),
  })

  const dataRows = tickets.length
    ? tickets.map((ticket, index) => {
        const service = [
          ticket.item_name,
          ticket.issue,
        ].filter(Boolean).join(' - ')

        return new TableRow({
          children: [
            makeCell(index + 1),
            makeCell(ticket.requester_name || ''),
            makeCell(service, {
              alignment: AlignmentType.LEFT,
            }),
            makeCell(ticket.department || ticket.faculty || ''),
            makeCell(dateText(
              ticket.received_at || ticket.created_at
            )),
          ],
        })
      })
    : [
        new TableRow({
          children: [
            makeCell('មិនមានទិន្នន័យ', {
              columnSpan: 5,
              size: 20,
              padding: 160,
            }),
          ],
        }),
      ]

  return new Table({
    width: {
      size: 100,
      type: WidthType.PERCENTAGE,
    },

    columnWidths: widths,
    borders,

    rows: [
      headerRow,
      ...dataRows,
    ],
  })
}

// =====================================================
// SIGNATURE
// =====================================================

function makeSignatureTable({
  officeName,
  reportPlace,
  reportDate,
  lunarDate,
}) {
  const gregorianLine =
    `${reportPlace} ថ្ងៃទី ${dateText(reportDate)}`

  const lunarLine = lunarDate
    ? `ថ្ងៃ ${lunarDate}`
    : 'ថ្ងៃ ........ ខែ ........ ឆ្នាំ ........ ព.ស ........'

  return new Table({
    width: {
      size: 100,
      type: WidthType.PERCENTAGE,
    },

    borders: noBorders,

    rows: [
      new TableRow({
        children: [
          makeCell('បានពិនិត្យ និងឯកភាព', {
            bold: true,
            size: 21,
          }),

          makeCell('ប្រធានការិយាល័យ', {
            bold: true,
            size: 21,
          }),
        ],
      }),

      new TableRow({
        children: [
          makeCell(gregorianLine, {
            size: 17,
          }),

          makeCell(lunarLine, {
            size: 17,
          }),
        ],
      }),

      new TableRow({
        children: [
          makeCell('នាយកវិទ្យាស្ថាន', {
            size: 20,
          }),

          makeCell(officeName, {
            size: 20,
          }),
        ],
      }),

      new TableRow({
        children: [
          makeCell('\n\n\nហត្ថលេខា និងឈ្មោះ', {
            size: 18,
          }),

          makeCell('\n\n\nហត្ថលេខា និងឈ្មោះ', {
            size: 18,
          }),
        ],
      }),
    ],
  })
}

// =====================================================
// EXPORT WORD
// =====================================================

export async function downloadRepairReportDocx({
  groups = {},
  logoDataUrl = null,

  schoolYear = '2025-2026',
  reportDate = new Date(),

  reportTitle = 'របាយការណ៍',

  reportSubtitle =
    'ស្តីពី ការថែទាំ និងជួសជុលកុំព្យូទ័រ',

  reportPlace = 'រាជធានីភ្នំពេញ',
  lunarDate = '',

  instituteName = 'វិទ្យាស្ថាន',
  officeName = 'ការិយាល័យបច្ចេកទេសព័ត៌មានវិទ្យា',

  section1Title = '១. សេចក្តីផ្តើម',
  introduction = '',

  section2Title =
    '២. គោលបំណងនៃការថែទាំ និងជួសជុលកុំព្យូទ័រ',
  objectives = '',

  section3Title = '៣. សកម្មភាពជួសជុល',

  staffTitle = 'ក. ផ្នែកបុគ្គលិក៖',
  lecturerTitle = 'ខ. ផ្នែកសាស្ត្រាចារ្យ៖',
  studentTitle = 'គ. ផ្នែកនិស្សិត៖',

  section4Title = '៤. សេចក្តីសន្និដ្ឋាន',
  conclusion = '',
} = {}) {
  const staff = groups.staff || []
  const lecturers = groups.lecturer || []
  const students = groups.student || []

  const logoBytes = await getRepairReportLogo(logoDataUrl)

  const children = [
    // HEADER
    makeReportHeader({
      logoBytes,
      instituteName,
      officeName,
    }),

    centerText(instituteName, {
      font: TITLE_FONT,
      size: 22,
      bold: true,
      after: 30,
    }),

    centerText(officeName, {
      font: FONT,
      size: 21,
      bold: true,
      after: 180,
    }),

    // MAIN TITLE
    centerText(reportTitle, {
      font: TITLE_FONT,
      size: 29,
      bold: true,
      after: 50,
    }),

    centerText('ស្តីពី', {
      font: TITLE_FONT,
      size: 22,
      bold: true,
      after: 50,
    }),

    centerText(reportSubtitle, {
      font: TITLE_FONT,
      size: 22,
      bold: true,
      after: 70,
    }),

    centerText(
      `ក្នុងឆ្នាំសិក្សា ${schoolYear}`,
      {
        font: TITLE_FONT,
        size: 22,
        bold: true,
        after: 220,
      }
    ),

    // SECTION 1
    sectionHeading(section1Title),

    makeText(introduction, {
      size: 21,
      alignment: AlignmentType.JUSTIFIED,
      indent: 450,
      after: 150,
    }),

    // SECTION 2
    sectionHeading(section2Title),

    makeText(objectives, {
      size: 21,
      alignment: AlignmentType.JUSTIFIED,
      indent: 450,
      after: 170,
    }),

    // SECTION 3
    sectionHeading(section3Title),

    makeText(staffTitle, {
      bold: true,
      size: 21,
      before: 100,
      after: 100,
    }),

    makeRepairTable(staff),

    // PAGE 2
    new Paragraph({
      children: [new PageBreak()],
    }),

    makeText(lecturerTitle, {
      bold: true,
      size: 21,
      after: 100,
    }),

    makeRepairTable(lecturers),

    makeText(studentTitle, {
      bold: true,
      size: 21,
      before: 220,
      after: 100,
    }),

    makeRepairTable(students),

    // SECTION 4
    sectionHeading(section4Title),

    makeText(conclusion, {
      size: 21,
      alignment: AlignmentType.JUSTIFIED,
      indent: 450,
      after: 250,
    }),

    // SIGNATURE
    makeSignatureTable({
      officeName,
      reportPlace,
      reportDate,
      lunarDate,
    }),
  ]

  const docxDocument = new Document({
    creator: officeName,
    title: `${reportTitle} ${schoolYear}`,
    description: 'Repair and Maintenance Report',

    styles: {
      default: {
        document: {
          run: {
            font: FONT,
            size: 21,
          },
          paragraph: {
            spacing: {
              line: 320,
            },
          },
        },
      },
    },

    sections: [
      {
        properties: {
          page: {
            size: {
              width: 11906,
              height: 16838,
            },

            margin: {
              top: 700,
              bottom: 700,
              left: 850,
              right: 850,
            },
          },
        },

        children,
      },
    ],
  })

  const blob = await Packer.toBlob(docxDocument)

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = `Repair_Report_${schoolYear}.docx`

  document.body.appendChild(link)
  link.click()
  link.remove()

  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// =====================================================
// EXPORT EXCEL
// =====================================================

export async function downloadRepairReportExcel({
  groups = {},
  schoolYear = '2025-2026',
} = {}) {
  const { default: ExcelJS } = await import('exceljs')

  const workbook = new ExcelJS.Workbook()

  workbook.creator = 'MSM'
  workbook.subject = 'Repair and Maintenance Report'
  workbook.title = `Repair Report ${schoolYear}`

  const sections = [
    {
      key: 'staff',
      title: 'បុគ្គលិក',
    },
    {
      key: 'lecturer',
      title: 'សាស្ត្រាចារ្យ',
    },
    {
      key: 'student',
      title: 'និស្សិត',
    },
  ]

  // SUMMARY SHEET
  const summary = workbook.addWorksheet('Summary')

  summary.mergeCells('A1:B1')

  summary.getCell('A1').value =
    `របាយការណ៍ថែទាំ និងជួសជុលកុំព្យូទ័រ ឆ្នាំសិក្សា ${schoolYear}`

  summary.getCell('A1').font = {
    bold: true,
    size: 16,
    name: FONT,
  }

  summary.getCell('A1').alignment = {
    horizontal: 'center',
    vertical: 'middle',
  }

  summary.addRow([])
  summary.addRow([
    'ប្រភេទអ្នកស្នើសុំ',
    'ចំនួនសរុប',
  ])

  sections.forEach((section) => {
    summary.addRow([
      section.title,
      (groups[section.key] || []).length,
    ])
  })

  summary.addRow([
    'សរុប',
    sections.reduce(
      (total, section) =>
        total + (groups[section.key] || []).length,
      0
    ),
  ])

  summary.getRow(3).font = {
    bold: true,
    name: FONT,
  }

  summary.columns = [
    { width: 35 },
    { width: 18 },
  ]

  // INDIVIDUAL REQUESTER SHEETS
  for (const section of sections) {
    const sheet = workbook.addWorksheet(section.title)

    sheet.mergeCells('A1:J1')

    sheet.getCell('A1').value =
      `ផ្នែក${section.title} - ឆ្នាំសិក្សា ${schoolYear}`

    sheet.getCell('A1').font = {
      name: FONT,
      bold: true,
      size: 15,
    }

    sheet.getCell('A1').alignment = {
      horizontal: 'center',
      vertical: 'middle',
    }

    sheet.addRow([])

    sheet.addRow([
      'ល.រ',
      'ឈ្មោះ',
      'ប្រភេទសេវាថែទាំ និងជួសជុល',
      'ការិយាល័យ',
      'មហាវិទ្យាល័យ',
      'ឆ្នាំសិក្សា',
      'បន្ទប់',
      'កាលបរិច្ឆេទទទួលសេវា',
      'ស្ថានភាព',
      'ភេទ',
    ])

    const header = sheet.getRow(3)

    header.font = {
      name: FONT,
      bold: true,
    }

    header.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
    }

    ;(groups[section.key] || []).forEach((ticket, index) => {
      sheet.addRow([
        index + 1,
        ticket.requester_name || '',

        [ticket.item_name, ticket.issue]
          .filter(Boolean)
          .join(' - '),

        ticket.department || '',
        ticket.faculty || '',
        ticket.academic_year || '',
        ticket.room || '',
        dateText(ticket.received_at || ticket.created_at),

        ticket.returned_at
          ? 'returned'
          : ticket.status || '',

        ticket.gender || '',
      ])
    })

    sheet.columns = [
      { width: 8 },
      { width: 25 },
      { width: 38 },
      { width: 22 },
      { width: 22 },
      { width: 16 },
      { width: 14 },
      { width: 22 },
      { width: 16 },
      { width: 12 },
    ]

    sheet.eachRow((row, rowNumber) => {
      row.eachCell((excelCell) => {
        excelCell.font = {
          name: FONT,
          size: 11,
          ...(rowNumber === 3 ? { bold: true } : {}),
        }

        excelCell.alignment = {
          vertical: 'middle',
          wrapText: true,
        }

        excelCell.border = {
          top: { style: 'thin' },
          bottom: { style: 'thin' },
          left: { style: 'thin' },
          right: { style: 'thin' },
        }
      })
    })

    sheet.views = [
      {
        state: 'frozen',
        ySplit: 3,
      },
    ]

    sheet.autoFilter = {
      from: 'A3',
      to: 'J3',
    }
  }

  // DOWNLOAD EXCEL
  const buffer = await workbook.xlsx.writeBuffer()

  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = `Repair_Report_${schoolYear}.xlsx`

  document.body.appendChild(link)
  link.click()
  link.remove()

  setTimeout(() => URL.revokeObjectURL(url), 1000)
}