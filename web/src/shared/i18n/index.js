const km = {
  'Welcome': 'សូមស្វាគមន៍', 'Sign out': 'ចាកចេញ',
  'Repairs': 'ការជួសជុល', 'Reports': 'របាយការណ៍', 'Calendar': 'ប្រតិទិន',
  'Equipment': 'ឧបករណ៍', 'Labs': 'បន្ទប់ Lab', 'Speed': 'ល្បឿនអ៊ីនធឺណិត',
  'Users': 'អ្នកប្រើប្រាស់', 'Backups': 'ការបម្រុងទុក', 'Settings': 'ការកំណត់',
  'Repair Tickets': 'បញ្ជីជួសជុល', 'Add ticket': 'បន្ថែមការជួសជុល',
  'Requester': 'ក្រុមអ្នកស្នើ', 'Name': 'ឈ្មោះ', 'Gender': 'ភេទ',
  'Department / Office': 'ផ្នែក / ការិយាល័យ', 'Faculty': 'មហាវិទ្យាល័យ',
  'Academic year': 'ឆ្នាំសិក្សា', 'Room': 'បន្ទប់', 'Item / Computer': 'ឧបករណ៍ / កុំព្យូទ័រ',
  'Issue': 'បញ្ហា', 'Repair date': 'ថ្ងៃជួសជុល', 'Date brought in': 'ថ្ងៃយកមកជួសជុល',
  'Type': 'ប្រភេទ', 'Item': 'ឧបករណ៍', 'Date in': 'ថ្ងៃទទួល', 'Status': 'ស្ថានភាព',
  'Returned': 'បានប្រគល់', 'Complete': 'រួចរាល់',
  'Floor': 'ជាន់', 'Total': 'សរុប', 'Broken': 'ខូច', 'Note': 'កំណត់ចំណាំ', 'Lab': 'Lab',
  'Title': 'ចំណងជើង', 'Event date': 'ថ្ងៃព្រឹត្តិការណ៍', 'Poster deadline': 'ថ្ងៃផុតកំណត់ Poster',
  'Add': 'បន្ថែម', 'Save': 'រក្សាទុក', 'Cancel': 'បោះបង់', 'Edit': 'កែប្រែ',
  'Delete': 'លុប', 'Search': 'ស្វែងរក', 'Export CSV': 'ទាញយក CSV',
}

export const lang = localStorage.getItem('lang') || 'km'
export const tr = text => (lang === 'km' && km[text]) || text

export function switchLang() {
  localStorage.setItem('lang', lang === 'km' ? 'en' : 'km')
  window.location.reload()
}