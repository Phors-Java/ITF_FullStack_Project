
import MonthlyPage from '../features/monthly/MonthlyPage'
import ExpensesPage from '../features/expenses/ExpensesPage'
import DocumentsPage from '../features/documents/DocumentsPage'
import StaffPage from '../features/staff/StaffPage'
import InventoryPage from '../features/inventory/InventoryPage'
import LabsPage from '../features/labs/LabsPage'
import DashboardPage from '../features/dashboard/DashboardPage'
import RepairsPage from '../features/repairs/RepairsPage'
import InspectionPage from '../features/inspection/InspectionPage'
import ReportsPage from '../features/reports/ReportsPage'
import UserAdmin from '../features/users/UserAdmin'
import AuditPage from '../features/audit/AuditPage'
import BackupPage from '../features/backup/BackupPage'
import SettingsPage from '../features/settings/SettingsPage'
import ProfilePage from '../features/profile/ProfilePage'
//import CrudPage from './components/CrudPage'
import SpeedPage from '../features/network/SpeedPage'

// Dedicated Calendar Module
import CalendarPage from '../features/events/CalendarPage'


// =========================================================
// FIELD HELPERS
// =========================================================

const num = (name, label, step) => ({
  name,
  label,
  type: 'number',
  step,
})

const note = {
  name: 'note',
  label: 'Note',
}


// =========================================================
// EQUIPMENT FIELDS
// =========================================================

const equipmentFields = [
  { name: 'floor', label: 'Floor' },
  { name: 'name', label: 'Equipment' },
  num('qty_total', 'Total'),
  num('qty_repairable', 'Repairable'),
  num('qty_broken', 'Unrepairable'),
  note,
]


// =========================================================
// LAB FIELDS
// =========================================================

const labFields = [
  {
    name: 'lab',
    label: 'Lab',
    options: ['LAB1', 'LAB2'],
  },
  {
    name: 'item',
    label: 'Item',
    options: ['student_pc', 'teacher_pc', 'chair'],
  },
  num('qty_total', 'Total'),
  num('qty_broken', 'Broken'),
  note,
]


// =========================================================
// WIFI / SPEED FIELDS
// =========================================================

const speedFields = [
  { name: 'floor', label: 'Floor' },
  num('download_mbps', 'Download Mbps', '0.01'),
  num('upload_mbps', 'Upload Mbps', '0.01'),
  num('ping_ms', 'Ping ms'),
  {
    name: 'measured_at',
    label: 'Measured at',
    type: 'datetime-local',
  },
  note,
]


// =========================================================
// GENERIC CRUD RENDERER
// =========================================================

const crud = (resource, title, fields) => p => (
  <CrudPage
    resource={resource}
    title={title}
    fields={fields}
    canEdit={p.canEdit}
    canDelete={p.canDelete}
  />
)


// =========================================================
// MSM MODULES
// =========================================================

export const modules = [

  // -------------------------------------------------------
  // MAIN
  // -------------------------------------------------------

  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: 'speedometer2',
    group: 'Main',
    render: p => <DashboardPage {...p} />,
  },


  // -------------------------------------------------------
  // OPERATIONS
  // -------------------------------------------------------

  {
    id: 'repairs',
    label: 'Repairs',
    icon: 'tools',
    group: 'Operations',
    perm: 'repairs.view',
    render: p => <RepairsPage user={p.user} />,
  },

  {
    id: 'equipment',
    label: 'Equipment',
    icon: 'hdd-network',
    group: 'Operations',
    perm: 'assets.view',
    render: crud('equipment', 'Equipment', equipmentFields),
  },

  {
    id: 'inspection',
    label: 'Inspection',
    icon: 'clipboard-check',
    group: 'Operations',
    perm: 'assets.view',
    render: p => <InspectionPage user={p.user} />,
  },

  {
    id: 'labs',
    label: 'Labs',
    icon: 'pc-display',
    group: 'Operations',
    perm: 'labs.view',
    render: p => <LabsPage {...p} />,
  },

  {
    id: 'speed',
    label: 'WiFi Management',
    icon: 'wifi',
    group: 'Operations',
    perm: 'speed_logs.view',
    render: p => <SpeedPage {...p} />,
  },

  // -------------------------------------------------------
  // CALENDAR — DEDICATED MODULE
  // -------------------------------------------------------

  {
    id: 'calendar',
    label: 'Calendar',
    icon: 'calendar-event',
    group: 'Operations',
    perm: 'events.view',
    render: p => <CalendarPage {...p} />,
  },

  {
    id: 'reports',
    label: 'Reports',
    icon: 'bar-chart-line',
    group: 'Operations',
    render: p => <ReportsPage user={p.user} />,
  },

  {
    id: 'inventory',
    label: 'IT Inventory',
    icon: 'boxes',
    group: 'Operations',
    perm: 'inventory.view',
    render: p => <InventoryPage user={p.user} />,
  },

  {
    id: 'staff',
    label: 'Technical Staff',
    icon: 'person-badge',
    group: 'Operations',
    perm: 'staff.view',
    render: p => <StaffPage user={p.user} />,
  },

  {
    id: 'documents',
    label: 'Documents',
    icon: 'folder2-open',
    group: 'Operations',
    perm: 'documents.view',
    render: p => <DocumentsPage user={p.user} />,
  },

  {
    id: 'expenses',
    label: 'Expenses',
    icon: 'wallet2',
    group: 'Operations',
    perm: 'expenses.view',
    render: p => <ExpensesPage user={p.user} />,
  },

  {
    id: 'monthly',
    label: 'Monthly reports',
    icon: 'file-earmark-text',
    group: 'Operations',
    perm: 'monthly.view',
    render: p => <MonthlyPage user={p.user} />,
  },


  // -------------------------------------------------------
  // ADMIN
  // -------------------------------------------------------

  {
    id: 'users',
    label: 'Users',
    icon: 'people',
    group: 'Admin',
    admin: true,
    render: p => <UserAdmin me={p.user} />,
  },

  {
    id: 'audit',
    label: 'Audit',
    icon: 'journal-text',
    group: 'Admin',
    admin: true,
    render: () => <AuditPage />,
  },

  {
    id: 'backups',
    label: 'Backups',
    icon: 'database',
    group: 'Admin',
    admin: true,
    render: () => <BackupPage />,
  },


  // -------------------------------------------------------
  // SYSTEM
  // -------------------------------------------------------

  {
    id: 'settings',
    label: 'Settings',
    icon: 'gear',
    group: 'System',
    render: p => <SettingsPage user={p.user} />,
  },

  {
    id: 'profile',
    label: 'Profile',
    icon: 'person-circle',
    group: 'System',
    hidden: true,
    render: p => (
      <ProfilePage
        user={p.user}
        refresh={p.refresh}
      />
    ),
  },

]
