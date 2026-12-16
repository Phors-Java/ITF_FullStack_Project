if (-not (Test-Path "backend/artisan")) { Write-Error "Run inside MSM"; exit 1 }

function Read-File($path) { [IO.File]::ReadAllText((Join-Path (Get-Location).Path $path)) }
function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}

Push-Location web
npm install exceljs
Pop-Location

Save-File "backend/database/migrations/2030_01_11_000000_create_inventory_items.php" @'
<?php

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('inventory_items', function (Blueprint $t) {
            $t->id();
            $t->string('name', 150);
            $t->string('category', 80)->index();
            $t->string('unit', 30)->nullable();
            $t->decimal('price', 12, 2)->default(0);
            $t->unsignedInteger('quantity')->default(0);
            $t->unsignedInteger('qty_in')->default(0);
            $t->unsignedInteger('qty_out')->default(0);
            $t->unsignedInteger('qty_new')->default(0);
            $t->date('purchase_date')->nullable();
            $t->string('status', 20)->default('available');
            $t->string('note')->nullable();
            $t->longText('image')->nullable();
            $t->timestamps();
        });

        foreach (['view', 'create', 'update'] as $action) {
            $p = Permission::firstOrCreate(['name' => "inventory.$action"]);
            $roles = $action === 'view' ? ['technician', 'viewer'] : ['technician'];
            foreach (Role::whereIn('name', $roles)->get() as $role) {
                $role->permissions()->syncWithoutDetaching($p->id);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('inventory_items');
    }
};
'@

Save-File "backend/app/Modules/Inventory/Controllers/InventoryController.php" @'
<?php

namespace App\Modules\Inventory\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;

class InventoryController extends Controller
{
    private const SELECT = '*, (quantity + qty_in) as total_qty, (quantity + qty_in - qty_out) as remaining, ((quantity + qty_in) * price) as total_value';

    private function can(Request $r, string $action): void
    {
        abort_unless($r->user()->hasPermission("inventory.$action"), 403);
    }

    private function rules(): array
    {
        return [
            'name' => 'required|string|max:150',
            'category' => 'required|string|max:80',
            'unit' => 'nullable|string|max:30',
            'price' => 'required|numeric|min:0|max:1000000000',
            'quantity' => 'required|integer|min:0|max:10000000',
            'qty_in' => 'required|integer|min:0|max:10000000',
            'qty_out' => 'required|integer|min:0|max:10000000',
            'qty_new' => 'required|integer|min:0|max:10000000',
            'purchase_date' => 'nullable|date',
            'status' => 'required|in:available,low,out,damaged',
            'note' => 'nullable|string|max:255',
            'image' => ['nullable', 'string', 'max:700000', 'regex:#^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$#'],
        ];
    }

    private function check(array $d): void
    {
        abort_if($d['qty_out'] > $d['quantity'] + $d['qty_in'], 422, 'Issued quantity is more than the total quantity');
        if (! empty($d['image'])) {
            $binary = base64_decode(substr($d['image'], strpos($d['image'], ',') + 1), true);
            $info = $binary ? @getimagesizefromstring($binary) : false;
            abort_unless($info && in_array($info['mime'], ['image/png', 'image/jpeg', 'image/webp'], true), 422, 'Invalid image');
        }
    }

    private function find(int $id)
    {
        return DB::table('inventory_items')->selectRaw(self::SELECT)->where('id', $id)->first() ?? abort(404);
    }

    public function index(Request $request)
    {
        $this->can($request, 'view');

        return DB::table('inventory_items')->selectRaw(self::SELECT)->orderBy('name')->get();
    }

    public function store(Request $request)
    {
        $this->can($request, 'create');
        $data = $request->validate($this->rules());
        $this->check($data);
        $id = DB::table('inventory_items')->insertGetId($data + ['created_at' => now(), 'updated_at' => now()]);
        AuditLog::record('inventory_item_created', $request->user()->id, null, null, ['id' => $id] + Arr::except($data, ['image']));

        return response()->json($this->find($id), 201);
    }

    public function update(Request $request, int $id)
    {
        $this->can($request, 'update');
        $old = $this->find($id);
        $data = $request->validate($this->rules());
        $this->check($data);
        DB::table('inventory_items')->where('id', $id)->update($data + ['updated_at' => now()]);
        AuditLog::record('inventory_item_updated', $request->user()->id, null, Arr::except((array) $old, ['image']), ['id' => $id] + Arr::except($data, ['image']));

        return $this->find($id);
    }

    public function move(Request $request, int $id)
    {
        $this->can($request, 'update');
        $item = $this->find($id);
        $data = $request->validate([
            'type' => 'required|in:in,out',
            'quantity' => 'required|integer|min:1|max:10000000',
            'purchase_date' => 'nullable|date',
            'price' => 'nullable|numeric|min:0|max:1000000000',
        ]);

        if ($data['type'] === 'out') {
            abort_if($data['quantity'] > $item->remaining, 422, 'Not enough stock remaining');
            $changes = ['qty_out' => $item->qty_out + $data['quantity']];
        } else {
            $changes = [
                'qty_in' => $item->qty_in + $data['quantity'],
                'qty_new' => $data['quantity'],
                'purchase_date' => $data['purchase_date'] ?? now('Asia/Phnom_Penh')->toDateString(),
            ];
            if (isset($data['price'])) {
                $changes['price'] = $data['price'];
            }
        }

        DB::table('inventory_items')->where('id', $id)->update($changes + ['updated_at' => now()]);
        AuditLog::record('inventory_stock_' . $data['type'], $request->user()->id, null, ['id' => $id, 'name' => $item->name], $data);

        return $this->find($id);
    }

    public function destroy(Request $request, int $id)
    {
        abort_unless($request->user()->hasRole('admin'), 403);
        $old = $this->find($id);
        DB::table('inventory_items')->where('id', $id)->delete();
        AuditLog::record('inventory_item_deleted', $request->user()->id, null, Arr::except((array) $old, ['image']));

        return ['message' => 'Deleted'];
    }
}
'@

$routes = Read-File "backend/routes/api.php"
if (-not $routes.Contains("v1/inventory")) {
    $routes += @'

Route::prefix('v1/inventory')->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    $c = \App\Modules\Inventory\Controllers\InventoryController::class;
    Route::get('/', [$c, 'index']);
    Route::post('/', [$c, 'store']);
    Route::put('{id}', [$c, 'update'])->whereNumber('id');
    Route::post('{id}/move', [$c, 'move'])->whereNumber('id');
    Route::delete('{id}', [$c, 'destroy'])->whereNumber('id');
});
'@
    Save-File "backend/routes/api.php" $routes
}

Save-File "web/src/features/inventory/InventoryPage.jsx" @'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import { resizeImage } from '../../shared/image'

const CURRENCY = '$'
const STATUSES = ['available', 'low', 'out', 'damaged']
const TONE = { available: 'success', low: 'warning', out: 'secondary', damaged: 'danger' }
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' })
const money = n => `${CURRENCY}${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const blank = () => ({ name: '', category: '', unit: '', price: '', quantity: 0, qty_in: 0, qty_out: 0, qty_new: 0, purchase_date: '', status: 'available', note: '', image: '' })

function Thumb({ src, height = 150 }) {
  if (src) return <img src={src} alt="" style={{ height, width: '100%', objectFit: 'cover' }} />
  return <div className="d-flex align-items-center justify-content-center bg-body-secondary text-muted" style={{ height }}><i className="bi bi-image fs-1" /></div>
}

function StatusBadge({ value }) {
  return <span className={`badge text-bg-${TONE[value] || 'secondary'}`}>{tr(value)}</span>
}

function Stock({ item }) {
  const total = Number(item.total_qty)
  const left = Math.max(0, Number(item.remaining))
  const pct = total ? Math.min(100, (left / total) * 100) : 0
  return (
    <div>
      <div className="d-flex justify-content-between small"><span>{tr('Remaining')}</span><strong>{left} / {total}</strong></div>
      <div className="progress" style={{ height: 6 }}><div className={`progress-bar bg-${left === 0 ? 'danger' : pct < 25 ? 'warning' : 'success'}`} style={{ width: `${pct}%` }} /></div>
    </div>
  )
}

function Modal({ title, onClose, children, large }) {
  return (
    <>
      <div className="modal-backdrop fade show" />
      <div className="modal fade show d-block" tabIndex="-1" role="dialog" onMouseDown={e => e.target === e.currentTarget && onClose()}>
        <div className={`modal-dialog modal-dialog-centered modal-dialog-scrollable ${large ? 'modal-lg' : ''}`}>
          <div className="modal-content">
            <div className="modal-header"><h5 className="modal-title">{title}</h5><button type="button" className="btn-close" onClick={onClose} aria-label={tr('Close')} /></div>
            {children}
          </div>
        </div>
      </div>
    </>
  )
}

function ItemForm({ item, categories, onClose, onSaved }) {
  const [f, setF] = useState(item ? {
    name: item.name, category: item.category, unit: item.unit || '', price: item.price, quantity: item.quantity, qty_in: item.qty_in,
    qty_out: item.qty_out, qty_new: item.qty_new, purchase_date: item.purchase_date || '', status: item.status, note: item.note || '', image: item.image || '',
  } : blank())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }))
  const total = Number(f.quantity || 0) + Number(f.qty_in || 0)
  const left = total - Number(f.qty_out || 0)

  async function pick(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try { set('image', await resizeImage(file, 480)) } catch (err) { setError(err.message) }
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const body = {
      ...f,
      price: Number(f.price || 0), quantity: Number(f.quantity || 0), qty_in: Number(f.qty_in || 0),
      qty_out: Number(f.qty_out || 0), qty_new: Number(f.qty_new || 0),
      unit: f.unit || null, purchase_date: f.purchase_date || null, note: f.note || null, image: f.image || null,
    }
    try {
      await api(item ? `/inventory/${item.id}` : '/inventory', { method: item ? 'PUT' : 'POST', body: JSON.stringify(body) })
      onSaved()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const text = (k, label, type = 'text', extra = {}) => (
    <div className="col-md-6">
      <label className="form-label small mb-0">{tr(label)}</label>
      <input className="form-control" type={type} value={f[k]} onChange={e => set(k, e.target.value)} {...extra} />
    </div>
  )

  return (
    <Modal title={tr(item ? 'Edit item' : 'Add item')} onClose={onClose} large>
      <form onSubmit={submit}>
        <div className="modal-body">
          {error && <div className="alert alert-danger">{error}</div>}
          <div className="row g-2">
            {text('name', 'Item name', 'text', { required: true, maxLength: 150 })}
            <div className="col-md-6">
              <label className="form-label small mb-0">{tr('Category')}</label>
              <input className="form-control" list="inv-categories" required maxLength="80" value={f.category} onChange={e => set('category', e.target.value)} />
              <datalist id="inv-categories">{categories.map(c => <option key={c} value={c} />)}</datalist>
            </div>
            {text('unit', 'Unit', 'text', { maxLength: 30, placeholder: 'pcs, box, roll' })}
            {text('price', `${tr('Price')} (${CURRENCY})`, 'number', { min: 0, step: '0.01', required: true })}
            {text('quantity', 'Quantity', 'number', { min: 0, required: true })}
            {text('qty_in', 'Stock in', 'number', { min: 0, required: true })}
            {text('qty_out', 'Issued', 'number', { min: 0, required: true })}
            {text('qty_new', 'Newly purchased', 'number', { min: 0, required: true })}
            {text('purchase_date', 'Purchase date', 'date')}
            <div className="col-md-6">
              <label className="form-label small mb-0">{tr('Status')}</label>
              <select className="form-select" value={f.status} onChange={e => set('status', e.target.value)}>
                {STATUSES.map(s => <option key={s} value={s}>{tr(s)}</option>)}
              </select>
            </div>
            {text('note', 'Note', 'text', { maxLength: 255 })}
            <div className="col-12">
              <div className="rounded border p-2 d-flex flex-wrap gap-3 small bg-body-tertiary">
                <span>{tr('Total (auto)')}: <strong>{total}</strong></span>
                <span className={left < 0 ? 'text-danger' : ''}>{tr('Remaining (auto)')}: <strong>{left}</strong></span>
                <span>{tr('Total value')}: <strong>{money(total * Number(f.price || 0))}</strong></span>
              </div>
            </div>
            <div className="col-12 d-flex align-items-center gap-3">
              <div style={{ width: 110, borderRadius: 8, overflow: 'hidden' }}><Thumb src={f.image} height={90} /></div>
              <div>
                <label className="btn btn-sm btn-outline-primary mb-1"><i className="bi bi-image" /> {tr('Choose image')}<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pick} /></label>
                {f.image && <div><button type="button" className="btn btn-sm btn-link text-danger p-0" onClick={() => set('image', '')}>{tr('Remove image')}</button></div>}
              </div>
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{tr('Cancel')}</button>
          <button className="btn btn-primary" disabled={busy}>{tr('Save')}</button>
        </div>
      </form>
    </Modal>
  )
}

function MoveForm({ item, mode, onClose, onSaved }) {
  const [quantity, setQuantity] = useState(1)
  const [date, setDate] = useState(today())
  const [price, setPrice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const body = { type: mode, quantity: Number(quantity) }
    if (mode === 'in') {
      body.purchase_date = date
      if (price !== '') body.price = Number(price)
    }
    try {
      await api(`/inventory/${item.id}/move`, { method: 'POST', body: JSON.stringify(body) })
      onSaved()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <Modal title={`${tr(mode === 'in' ? 'Add stock' : 'Take out')}: ${item.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body">
          {error && <div className="alert alert-danger">{error}</div>}
          <div className="small text-muted mb-2">{tr('Remaining')}: {item.remaining}</div>
          <label className="form-label small mb-0">{tr(mode === 'in' ? 'Quantity to add' : 'Quantity to take out')}</label>
          <input className="form-control mb-2" type="number" min="1" max={mode === 'out' ? Math.max(1, item.remaining) : undefined} required value={quantity} onChange={e => setQuantity(e.target.value)} />
          {mode === 'in' && (
            <div className="row g-2">
              <div className="col-6"><label className="form-label small mb-0">{tr('Purchase date')}</label><input className="form-control" type="date" required value={date} onChange={e => setDate(e.target.value)} /></div>
              <div className="col-6"><label className="form-label small mb-0">{`${tr('Price')} (${CURRENCY})`}</label><input className="form-control" type="number" min="0" step="0.01" placeholder={String(item.price)} value={price} onChange={e => setPrice(e.target.value)} /></div>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{tr('Cancel')}</button>
          <button className="btn btn-primary" disabled={busy}>{tr('Confirm')}</button>
        </div>
      </form>
    </Modal>
  )
}

function Details({ item, onClose, onEdit, canEdit }) {
  const rows = [
    ['Category', item.category], ['Unit', item.unit || '-'], ['Quantity', item.quantity], ['Stock in', item.qty_in], ['Issued', item.qty_out],
    ['Total quantity', item.total_qty], ['Remaining', item.remaining], ['Newly purchased', item.qty_new], ['Purchase date', item.purchase_date || '-'],
    ['Price', money(item.price)], ['Total value', money(item.total_value)], ['Note', item.note || '-'],
  ]
  return (
    <Modal title={tr('Item details')} onClose={onClose} large>
      <div className="modal-body">
        <div className="row g-3">
          <div className="col-md-5"><div className="rounded overflow-hidden border"><Thumb src={item.image} height={260} /></div></div>
          <div className="col-md-7">
            <h5 className="mb-1">{item.name}</h5>
            <div className="mb-3"><StatusBadge value={item.status} /></div>
            <Stock item={item} />
            <dl className="row small mt-3 mb-0">
              {rows.map(([k, v]) => <><dt className="col-5" key={`k${k}`}>{tr(k)}</dt><dd className="col-7" key={`v${k}`}>{v}</dd></>)}
            </dl>
          </div>
        </div>
      </div>
      <div className="modal-footer">
        {canEdit && <button className="btn btn-outline-primary" onClick={onEdit}><i className="bi bi-pencil-square" /> {tr('Edit')}</button>}
        <button className="btn btn-secondary" onClick={onClose}>{tr('Close')}</button>
      </div>
    </Modal>
  )
}

async function exportExcel(rows) {
  const mod = await import('exceljs')
  const ExcelJS = mod.default || mod
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('IT Inventory')
  ws.columns = [
    { header: 'Name', key: 'name', width: 30 }, { header: 'Category', key: 'category', width: 18 }, { header: 'Unit', key: 'unit', width: 10 },
    { header: 'Quantity', key: 'quantity', width: 10 }, { header: 'Stock in', key: 'qty_in', width: 10 }, { header: 'Issued', key: 'qty_out', width: 10 },
    { header: 'Total quantity', key: 'total_qty', width: 14 }, { header: 'Remaining', key: 'remaining', width: 12 }, { header: 'Newly purchased', key: 'qty_new', width: 16 },
    { header: 'Purchase date', key: 'purchase_date', width: 14 }, { header: 'Status', key: 'status', width: 12 },
    { header: `Price (${CURRENCY})`, key: 'price', width: 12 }, { header: `Total value (${CURRENCY})`, key: 'total_value', width: 16 }, { header: 'Note', key: 'note', width: 30 },
  ]
  rows.forEach(r => ws.addRow({ ...r, price: Number(r.price), total_value: Number(r.total_value), quantity: Number(r.quantity), qty_in: Number(r.qty_in), qty_out: Number(r.qty_out), total_qty: Number(r.total_qty), remaining: Number(r.remaining), qty_new: Number(r.qty_new) }))
  const total = ws.addRow({ name: 'Total', remaining: rows.reduce((n, r) => n + Number(r.remaining), 0), total_value: rows.reduce((n, r) => n + Number(r.total_value), 0) })
  total.font = { bold: true }
  ws.getRow(1).font = { bold: true }
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E2F3' } }
  ws.getColumn('price').numFmt = '#,##0.00'
  ws.getColumn('total_value').numFmt = '#,##0.00'
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  const buffer = await wb.xlsx.writeBuffer()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  a.download = `it_inventory_${today()}.xlsx`
  a.click()
  URL.revokeObjectURL(a.href)
}

export default function InventoryPage({ user }) {
  const can = p => user.is_admin || user.permissions.includes(p)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [sort, setSort] = useState('name')
  const [view, setView] = useState(localStorage.getItem('inventory_view') || 'cards')
  const [modal, setModal] = useState(null)

  const load = () => api('/inventory').then(setItems).catch(e => setError(e.message)).finally(() => setLoading(false))
  useEffect(() => { load() }, [])
  const changeView = v => { setView(v); localStorage.setItem('inventory_view', v) }
  const saved = () => { setModal(null); load() }

  const categories = useMemo(() => [...new Set(items.map(i => i.category))].sort(), [items])
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = items.filter(i => (!category || i.category === category) && (!status || i.status === status)
      && (!q || [i.name, i.category, i.unit, i.note].join(' ').toLowerCase().includes(q)))
    const order = {
      name: (a, b) => a.name.localeCompare(b.name),
      remaining: (a, b) => Number(a.remaining) - Number(b.remaining),
      value: (a, b) => Number(b.total_value) - Number(a.total_value),
      date: (a, b) => String(b.purchase_date || '').localeCompare(String(a.purchase_date || '')),
    }[sort]
    return [...list].sort(order)
  }, [items, search, category, status, sort])

  async function remove(item) {
    if (!window.confirm(`${tr('Delete this item?')} ${item.name}`)) return
    try {
      await api(`/inventory/${item.id}`, { method: 'DELETE' })
      setModal(null)
      await load()
    } catch (e) {
      setError(e.message)
    }
  }

  const stats = [
    ['Items', shown.length, 'box-seam', 'primary'],
    ['Remaining', shown.reduce((n, i) => n + Number(i.remaining), 0), 'stack', 'success'],
    ['Stock value', money(shown.reduce((n, i) => n + Number(i.total_value), 0)), 'cash-coin', 'info'],
    ['Need restock', shown.filter(i => ['low', 'out'].includes(i.status) || Number(i.remaining) <= 0).length, 'exclamation-triangle', 'warning'],
  ]

  const actions = item => (
    <div className="btn-group btn-group-sm">
      <button className="btn btn-outline-primary" title={tr('View')} onClick={() => setModal({ type: 'view', item })}><i className="bi bi-eye" /></button>
      {can('inventory.update') && <button className="btn btn-outline-secondary" title={tr('Edit')} onClick={() => setModal({ type: 'form', item })}><i className="bi bi-pencil-square" /></button>}
      {can('inventory.update') && <button className="btn btn-outline-success" title={tr('Add stock')} onClick={() => setModal({ type: 'move', item, mode: 'in' })}><i className="bi bi-box-arrow-in-down" /></button>}
      {can('inventory.update') && <button className="btn btn-outline-warning" title={tr('Take out')} onClick={() => setModal({ type: 'move', item, mode: 'out' })}><i className="bi bi-box-arrow-up" /></button>}
      {user.is_admin && <button className="btn btn-outline-danger" title={tr('Delete')} onClick={() => remove(item)}><i className="bi bi-trash" /></button>}
    </div>
  )

  return (
    <div>
      <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
        <h4 className="mb-0 me-auto">{tr('IT Inventory')}</h4>
        <div className="btn-group">
          <button className={`btn btn-outline-secondary ${view === 'cards' ? 'active' : ''}`} onClick={() => changeView('cards')} title={tr('Cards')}><i className="bi bi-grid-3x3-gap" /></button>
          <button className={`btn btn-outline-secondary ${view === 'table' ? 'active' : ''}`} onClick={() => changeView('table')} title={tr('Table')}><i className="bi bi-list-ul" /></button>
        </div>
        <button className="btn btn-outline-success" disabled={!shown.length} onClick={() => exportExcel(shown).catch(e => setError(e.message))}><i className="bi bi-file-earmark-excel" /> {tr('Export Excel')}</button>
        {can('inventory.create') && <button className="btn btn-primary" onClick={() => setModal({ type: 'form', item: null })}><i className="bi bi-plus-lg" /> {tr('Add item')}</button>}
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      <div className="row g-3 mb-3">
        {stats.map(([label, value, icon, tone]) => (
          <div className="col-6 col-xl-3" key={label}>
            <div className="card border-0 shadow-sm h-100"><div className="card-body d-flex align-items-center gap-3">
              <div className={`rounded-3 p-3 bg-${tone}-subtle text-${tone}-emphasis fs-4`}><i className={`bi bi-${icon}`} /></div>
              <div><div className="fs-4 fw-semibold lh-1">{value}</div><div className="text-muted small mt-1">{tr(label)}</div></div>
            </div></div>
          </div>
        ))}
      </div>

      <div className="row g-2 mb-3">
        <div className="col-lg-4"><div className="input-group"><span className="input-group-text"><i className="bi bi-search" /></span><input className="form-control" placeholder={tr('Search')} value={search} onChange={e => setSearch(e.target.value)} /></div></div>
        <div className="col-6 col-lg-3"><select className="form-select" value={category} onChange={e => setCategory(e.target.value)}><option value="">{tr('All categories')}</option>{categories.map(c => <option key={c}>{c}</option>)}</select></div>
        <div className="col-6 col-lg-2"><select className="form-select" value={status} onChange={e => setStatus(e.target.value)}><option value="">{tr('All status')}</option>{STATUSES.map(s => <option key={s} value={s}>{tr(s)}</option>)}</select></div>
        <div className="col-12 col-lg-3">
          <select className="form-select" value={sort} onChange={e => setSort(e.target.value)} aria-label={tr('Sort by')}>
            <option value="name">{tr('Sort by')}: {tr('Name')}</option><option value="remaining">{tr('Sort by')}: {tr('Remaining')}</option>
            <option value="value">{tr('Sort by')}: {tr('Total value')}</option><option value="date">{tr('Sort by')}: {tr('Purchase date')}</option>
          </select>
        </div>
      </div>

      {loading ? <div className="text-center text-muted mt-5"><div className="spinner-border" /></div>
        : shown.length === 0 ? <div className="text-center text-muted py-5"><i className="bi bi-inbox fs-1" /><div>{tr('No data')}</div></div>
        : view === 'cards' ? (
          <div className="row g-3">
            {shown.map(i => (
              <div className="col-sm-6 col-lg-4 col-xxl-3" key={i.id}>
                <div className="card h-100 border-0 shadow-sm overflow-hidden">
                  <div className="position-relative"><Thumb src={i.image} /><span className="position-absolute top-0 end-0 m-2"><StatusBadge value={i.status} /></span></div>
                  <div className="card-body">
                    <div className="fw-semibold text-truncate" title={i.name}>{i.name}</div>
                    <span className="badge text-bg-light border mb-2">{i.category}</span>
                    <Stock item={i} />
                    <div className="d-flex justify-content-between small mt-2"><span className="text-muted">{tr('Price')}</span><span>{money(i.price)}</span></div>
                    <div className="d-flex justify-content-between small"><span className="text-muted">{tr('Total value')}</span><strong>{money(i.total_value)}</strong></div>
                    <div className="d-flex justify-content-between small"><span className="text-muted">{tr('Latest purchase')}</span><span>{i.purchase_date ? `${i.purchase_date} (+${i.qty_new})` : '-'}</span></div>
                  </div>
                  <div className="card-footer bg-transparent border-0 pt-0 pb-3">{actions(i)}</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table table-sm table-hover align-middle">
              <thead><tr><th></th><th>{tr('Name')}</th><th>{tr('Category')}</th><th>{tr('Quantity')}</th><th>{tr('Stock in')}</th><th>{tr('Issued')}</th><th>{tr('Remaining')}</th><th>{tr('Newly purchased')}</th><th>{tr('Purchase date')}</th><th>{tr('Status')}</th><th>{tr('Price')}</th><th>{tr('Total value')}</th><th></th></tr></thead>
              <tbody>
                {shown.map(i => (
                  <tr key={i.id}>
                    <td style={{ width: 54 }}><div style={{ width: 44, height: 44, borderRadius: 6, overflow: 'hidden' }}><Thumb src={i.image} height={44} /></div></td>
                    <td>{i.name}</td><td>{i.category}</td><td>{i.quantity}</td><td>{i.qty_in}</td><td>{i.qty_out}</td><td><strong>{i.remaining}</strong></td>
                    <td>{i.qty_new}</td><td>{i.purchase_date || '-'}</td><td><StatusBadge value={i.status} /></td><td>{money(i.price)}</td><td>{money(i.total_value)}</td>
                    <td className="text-nowrap">{actions(i)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

      {modal?.type === 'form' && <ItemForm item={modal.item} categories={categories} onClose={() => setModal(null)} onSaved={saved} />}
      {modal?.type === 'move' && <MoveForm item={modal.item} mode={modal.mode} onClose={() => setModal(null)} onSaved={saved} />}
      {modal?.type === 'view' && <Details item={modal.item} canEdit={can('inventory.update')} onClose={() => setModal(null)} onEdit={() => setModal({ type: 'form', item: modal.item })} />}
    </div>
  )
}
'@

$p = "web/src/shared/modules.jsx"
$c = Read-File $p
if (-not $c.Contains("InventoryPage")) {
    $old = "{ id: 'users', label: 'Users'"
    if (-not $c.Contains($old)) { Write-Warning "Could not find the Users line in modules.jsx"; exit 1 }
    $entry = "{ id: 'inventory', label: 'IT Inventory', icon: 'boxes', group: 'Operations', perm: 'inventory.view', render: p => <InventoryPage user={p.user} /> },`r`n  "
    $c = $c.Replace($old, $entry + $old)
    Save-File $p "import InventoryPage from '../features/inventory/InventoryPage'`r`n$c"
}

Push-Location backend
php artisan migrate
Pop-Location