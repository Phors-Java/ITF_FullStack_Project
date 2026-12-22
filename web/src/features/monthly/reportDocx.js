
// Builds a monthly report Word file.
// Browser-safe: it only uses the "docx" package.
import {
  AlignmentType,
  Document,
  Packer,
  Paragraph,
  TabStopType,
  TextRun,
  UnderlineType,
} from 'docx'

const BODY = 'Khmer OS Battambang'
const HEAD = 'Khmer OS Muol Light'
const ORNAMENT = 'TACTEINGA'
const HALF_POINTS = 24

const run = (text, o = {}) => new TextRun({
  text: String(text ?? ''),
  font: {
    ascii: o.font || BODY,
    hAnsi: o.font || BODY,
    cs: o.font || BODY,
    eastAsia: o.font || BODY,
  },
  size: o.size || HALF_POINTS,
  sizeComplexScript: o.size || HALF_POINTS,
  bold: o.bold,
  italics: o.italics,
  underline: o.underline ? { type: UnderlineType.SINGLE } : undefined,
})

const line = (text, o = {}) => new Paragraph({
  alignment: o.align,
  spacing: {
    before: o.before || 0,
    after: o.after || 0,
    line: o.line || 276,
  },
  indent: o.indent,
  tabStops: o.tabs,
  keepNext: o.keepNext,
  children: Array.isArray(text) ? text : [run(text, o)],
})

const blank = () => line('')

const clean = list =>
  (list || []).map(s => String(s || '').trim()).filter(Boolean)

function numbered(items, emptyText) {
  const list = clean(items)
  const rows = list.length ? list : [emptyText]

  return rows.map((text, i) =>
    line([run(`${i + 1}. ${text}`)], {
      indent: { left: 420, hanging: 420 },
      align: AlignmentType.LEFT,
    })
  )
}

function heading(text) {
  return line(
    [run(text, { font: HEAD, italics: true, underline: true })],
    { before: 120, after: 60, keepNext: true }
  )
}

// Header from Settings supports multiple lines.
// If no custom header is configured, use the original header.
function reportHeader(report) {
  const custom = String(report.reportHeader || '').trim()

  const rows = custom
    ? custom.split(/\r?\n/).map(t => t.trim()).filter(Boolean)
    : [
        'ព្រះរាជាណាចក្រកម្ពុជា',
        'ជាតិ សាសនា ព្រះមហាក្សត្រ',
      ]

  return rows.map((text, index) =>
    line(text, {
      align: AlignmentType.CENTER,
      font: HEAD,
      size: index === 0 ? 28 : HALF_POINTS,
      after: 0,
    })
  )
}

export function buildReport(report) {
  const kids = []
  const center = { align: AlignmentType.CENTER }

  // Configurable report header
  kids.push(...reportHeader(report))

  // Original Khmer ornament
  kids.push(line([run('3', { font: ORNAMENT, size: 48 })], center))

  kids.push(blank())
  kids.push(line('របាយការណ៍ ស្តីពី', { ...center, font: HEAD }))
  kids.push(
    line(
      `សកម្មភាពការងារ បញ្ហាប្រឈមប្រចាំ${report.monthLabel} និងទិសដៅការងារបន្ត`,
      { ...center, font: HEAD }
    )
  )
  kids.push(
    line(`ប្រចាំ${report.submitLabel}`, {
      ...center,
      font: HEAD,
    })
  )
  kids.push(blank())

  const field = (label, value) =>
    line(
      [
        run(label, { font: HEAD }),
        run('\t'),
        run(`៖ ${value || ''}`, { font: HEAD }),
      ],
      {
        tabs: [{ type: TabStopType.LEFT, position: 2600 }],
      }
    )

  kids.push(field(report.unitLabel, report.unitName))
  kids.push(field('អ្នកគ្រប់គ្រង', report.managerName))
  kids.push(field('លេខទូរស័ព្ទ', report.phone))
  kids.push(blank())

  kids.push(heading('ក. សកម្មភាពការងារសំខាន់ៗ ដែលបានអនុវត្ត៖'))
  kids.push(...numbered(report.activities, 'គ្មាន'))

  kids.push(heading('ខ. បញ្ហាប្រឈម ដែលចម្បង៖'))
  kids.push(...numbered(report.challenges, 'គ្មាន'))

  kids.push(heading('គ. ទិសដៅការងារបន្តសំខាន់ៗ៖'))
  kids.push(...numbered(report.nextPlans, 'គ្មាន'))

  kids.push(heading('ឃ. សំណូមពរចាំបាច់៖'))
  kids.push(...numbered(report.requests, 'គ្មាន'))

  kids.push(blank())

  const sign = {
    align: AlignmentType.CENTER,
    indent: { left: 3300 },
    line: 240,
  }

  if (String(report.lunarDate || '').trim()) {
    kids.push(line(String(report.lunarDate).trim(), sign))
  }

  if (String(report.signDate || '').trim()) {
    kids.push(line(String(report.signDate).trim(), sign))
  }

  String(report.signerTitle || '')
    .split('\n')
    .map(t => t.trim())
    .filter(Boolean)
    .forEach(t => kids.push(line(t, { ...sign, font: HEAD })))

  kids.push(
    line('', sign),
    line('', sign),
    line('', sign),
    line('', sign)
  )

  kids.push(
    line(report.signerName || '', {
      ...sign,
      font: HEAD,
    })
  )

  return new Document({
    creator: 'IT Technical Office',
    title: `Monthly report ${report.monthLabel}`,
    styles: {
      default: {
        document: {
          run: {
            font: BODY,
            size: HALF_POINTS,
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: 11907,
              height: 16839,
            },
            margin: {
              top: 709,
              right: 1134,
              bottom: 1134,
              left: 1134,
              header: 720,
              footer: 720,
            },
          },
        },
        children: kids,
      },
    ],
  })
}

export const toBlob = report => Packer.toBlob(buildReport(report))
export const toBuffer = report => Packer.toBuffer(buildReport(report))
