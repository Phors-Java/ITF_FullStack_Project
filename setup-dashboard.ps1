if (-not (Test-Path "backend/artisan")) { Write-Error "Run inside MSM"; exit 1 }

function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}

Push-Location web
npm install recharts
Pop-Location

Save-File "backend/app/Modules/Reports/Controllers/DashboardController.php" @'
<?php

namespace App\Modules\Reports\Controllers;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class DashboardController extends Controller
{
    public function __invoke(Request $request)
    {
        $tz = 'Asia/Phnom_Penh';

        $e = DB::table('equipment')->selectRaw('COALESCE(SUM(qty_total),0) total, COALESCE(SUM(qty_repairable),0) repairable, COALESCE(SUM(qty_broken),0) unrepairable')->first();
        $equipment = ['total' => (int) $e->total, 'repairable' => (int) $e->repairable, 'unrepairable' => (int) $e->unrepairable];
        $equipment['working'] = $equipment['total'] - $equipment['repairable'] - $equipment['unrepairable'];

        $floors = DB::table('equipment')
            ->selectRaw('floor, SUM(qty_total) as total, SUM(qty_repairable + qty_broken) as broken')
            ->groupBy('floor')->orderByRaw('MIN(id)')->get()
            ->map(fn ($r) => ['floor' => $r->floor, 'total' => (int) $r->total, 'broken' => (int) $r->broken]);

        $speed = DB::table('speed_logs as s')
            ->joinSub(DB::table('speed_logs')->selectRaw('MAX(id) as id')->groupBy('floor'), 'm', 'm.id', '=', 's.id')
            ->select('s.floor', 's.download_mbps', 's.upload_mbps', 's.ping_ms', 's.measured_at')->get();

        $speedTrend = DB::table('speed_logs')->orderByDesc('measured_at')->limit(40)
            ->get(['floor', 'download_mbps', 'upload_mbps', 'ping_ms', 'measured_at'])->reverse()->values();

        $months = collect(range(5, 0))->map(fn ($i) => now($tz)->startOfMonth()->subMonths($i)->format('Y-m'));
        $monthRows = DB::table('repair_tickets')
            ->where('received_at', '>=', now($tz)->startOfMonth()->subMonths(5)->toDateString())
            ->selectRaw("DATE_FORMAT(received_at, '%Y-%m') as month, COUNT(*) as total, SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed")
            ->groupBy('month')->get()->keyBy('month');
        $repairsTrend = $months->map(fn ($m) => [
            'month' => $m,
            'total' => (int) ($monthRows[$m]->total ?? 0),
            'completed' => (int) ($monthRows[$m]->completed ?? 0),
        ])->values();

        $inventory = ['items' => 0, 'low' => 0, 'value' => 0, 'by_category' => []];
        if (Schema::hasTable('inventory_items')) {
            $sum = DB::table('inventory_items')->selectRaw("COUNT(*) as items, COALESCE(SUM((quantity + qty_in) * price), 0) as value, COALESCE(SUM(CASE WHEN status IN ('low', 'out') OR (quantity + qty_in - qty_out) <= 0 THEN 1 ELSE 0 END), 0) as low")->first();
            $inventory = [
                'items' => (int) $sum->items,
                'low' => (int) $sum->low,
                'value' => round((float) $sum->value, 2),
                'by_category' => DB::table('inventory_items')
                    ->selectRaw('category, SUM(quantity + qty_in - qty_out) as remaining, SUM((quantity + qty_in) * price) as value')
                    ->groupBy('category')->orderByDesc('value')->limit(8)->get()
                    ->map(fn ($r) => ['category' => $r->category, 'remaining' => (int) $r->remaining, 'value' => round((float) $r->value, 2)])->values(),
            ];
        }

        return [
            'equipment' => $equipment,
            'floors' => $floors,
            'labs' => DB::table('lab_items')->selectRaw('lab, item, qty_total as total, qty_broken as broken')->orderBy('lab')->orderBy('item')->get(),
            'repairs' => [
                'by_group' => DB::table('repair_tickets')->selectRaw('requester_type, status, COUNT(*) as total')->groupBy('requester_type', 'status')->get(),
                'pending' => DB::table('repair_tickets')->where('status', 'pending')->count(),
                'awaiting_pickup' => DB::table('repair_tickets')->where('requester_type', 'student')->where('status', 'completed')->whereNull('returned_at')->count(),
            ],
            'speed' => $speed,
            'speed_trend' => $speedTrend,
            'repairs_trend' => $repairsTrend,
            'inventory' => $inventory,
            'deadlines' => DB::table('events')->where('status', '!=', 'done')
                ->whereDate('due_date', '<=', now($tz)->addDays(14)->toDateString())
                ->orderBy('due_date')->limit(8)->get(['title', 'due_date', 'status']),
            'activity' => $request->user()->hasRole('admin')
                ? DB::table('audit_logs as a')->leftJoin('users as u', 'u.id', '=', 'a.user_id')->orderByDesc('a.id')->limit(8)
                    ->get(['a.action', 'a.created_at', 'u.name as user'])
                    ->map(function ($a) {
                        $a->created_at = Carbon::parse($a->created_at)->toIso8601String();

                        return $a;
                    })->values()
                : [],
            'today' => now($tz)->toDateString(),
        ];
    }
}
'@

$css = "web/src/shared/theme/layout.css"
$fullCss = Join-Path (Get-Location).Path $css
if (-not ([IO.File]::ReadAllText($fullCss)).Contains(".gcard")) {
    $add = @'

/* dashboard cards */
.gcard { display: block; border: 0; border-radius: 1rem; color: #fff; position: relative; overflow: hidden; text-decoration: none; box-shadow: 0 6px 18px rgba(0, 0, 0, .18); transition: transform .2s, box-shadow .2s; }
.gcard:hover { transform: translateY(-3px); box-shadow: 0 14px 30px rgba(0, 0, 0, .3); color: #fff; }
.gcard::after { content: ''; position: absolute; right: -34px; top: -34px; width: 120px; height: 120px; border-radius: 50%; background: rgba(255, 255, 255, .16); }
.gcard::before { content: ''; position: absolute; right: 18px; bottom: -48px; width: 90px; height: 90px; border-radius: 50%; background: rgba(255, 255, 255, .1); }
.gcard .gicon { font-size: 1.5rem; opacity: .9; }
.g1 { background: linear-gradient(135deg, #4f46e5, #7c3aed); }
.g2 { background: linear-gradient(135deg, #059669, #34d399); }
.g3 { background: linear-gradient(135deg, #ea580c, #fbbf24); }
.g4 { background: linear-gradient(135deg, #0891b2, #3b82f6); }
.g5 { background: linear-gradient(135deg, #db2777, #fb7185); }
.g6 { background: linear-gradient(135deg, #7e22ce, #d946ef); }
.panel-card { border: 0; border-radius: 1rem; border-top: 3px solid var(--accent); box-shadow: 0 4px 16px rgba(0, 0, 0, .12);
  background: linear-gradient(160deg, color-mix(in srgb, var(--accent) 16%, var(--bs-body-bg)), var(--bs-body-bg) 58%); }
.p1 { --accent: #6366f1; } .p2 { --accent: #10b981; } .p3 { --accent: #f59e0b; }
.p4 { --accent: #06b6d4; } .p5 { --accent: #ec4899; } .p6 { --accent: #a855f7; }
.live-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: #22c55e; animation: livePulse 1.8s infinite; }
@keyframes livePulse { 0% { box-shadow: 0 0 0 0 rgba(34, 197, 94, .7); } 70% { box-shadow: 0 0 0 10px rgba(34, 197, 94, 0); } 100% { box-shadow: 0 0 0 0 rgba(34, 197, 94, 0); } }
@media (prefers-reduced-motion: reduce) { .live-dot { animation: none; } .gcard { transition: none; } }
'@
    [IO.File]::AppendAllText($fullCss, $add, (New-Object Text.UTF8Encoding $false))
    Write-Host "Appended dashboard CSS"
}

Save-File "web/src/features/dashboard/DashboardPage.jsx" @'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import { when, daysUntil } from '../../shared/format'

const COLOR = { ok: '#22c55e', fix: '#f59e0b', bad: '#ef4444', blue: '#3b82f6', violet: '#8b5cf6', pink: '#ec4899' }
const axis = { tick: { fill: 'var(--bs-secondary-color)', fontSize: 12 }, stroke: 'var(--bs-border-color)' }
const tip = {
  contentStyle: { background: 'var(--bs-body-bg)', border: '1px solid var(--bs-border-color)', borderRadius: 8, color: 'var(--bs-body-color)' },
  labelStyle: { color: 'var(--bs-body-color)' },
}
const legend = v => <span style={{ color: 'var(--bs-body-color)' }}>{v}</span>
const money = n => `$${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
const clock = d => d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Phnom_Penh' })

function Stat({ href, icon, label, value, tone }) {
  return (
    <div className="col-6 col-lg-4 col-xxl-2">
      <a href={href} className={`gcard ${tone} p-3 h-100`}>
        <i className={`bi bi-${icon} gicon`} />
        <div className="fs-3 fw-semibold lh-1 mt-2">{value}</div>
        <div className="small opacity-75 mt-1">{tr(label)}</div>
      </a>
    </div>
  )
}

function Panel({ title, tone, className = 'col-lg-6', right, children }) {
  return (
    <div className={className}>
      <div className={`card panel-card ${tone} h-100`}>
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-center mb-3">
            <h6 className="mb-0">{tr(title)}</h6>
            {right}
          </div>
          {children}
        </div>
      </div>
    </div>
  )
}

function Meter({ total, broken }) {
  const b = total ? (broken / total) * 100 : 0
  return (
    <div className="progress" style={{ height: 8 }}>
      <div className="progress-bar bg-success" style={{ width: `${100 - b}%` }} />
      <div className="progress-bar bg-danger" style={{ width: `${b}%` }} />
    </div>
  )
}

const Empty = () => <div className="text-muted py-4 text-center">{tr('No data')}</div>

export default function DashboardPage({ user }) {
  const [d, setD] = useState(null)
  const [error, setError] = useState('')
  const [at, setAt] = useState(null)
  const [floor, setFloor] = useState('')

  const load = useCallback(() => api('/dashboard')
    .then(r => { setD(r); setAt(new Date()); setError('') })
    .catch(e => setError(e.message)), [])

  useEffect(() => {
    load()
    const timer = setInterval(() => { if (!document.hidden) load() }, 30000)
    const onShow = () => { if (!document.hidden) load() }
    document.addEventListener('visibilitychange', onShow)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onShow) }
  }, [load])

  const floors = useMemo(() => [...new Set((d?.speed_trend || []).map(r => r.floor))], [d])
  const speed = useMemo(() => (d?.speed_trend || [])
    .filter(r => !floor || r.floor === floor)
    .map(r => ({ time: String(r.measured_at).replace('T', ' ').slice(5, 16), download: Number(r.download_mbps), upload: Number(r.upload_mbps) })), [d, floor])

  if (!d) {
    return error ? <div className="alert alert-danger">{error}</div> : <div className="text-center text-muted mt-5"><div className="spinner-border" /></div>
  }

  const e = d.equipment
  const inv = d.inventory
  const group = (type, status) => d.repairs.by_group.filter(r => r.requester_type === type && r.status === status).reduce((n, r) => n + Number(r.total), 0)
  const health = [
    { name: tr('Working'), value: e.working, color: COLOR.ok },
    { name: tr('Repairable'), value: e.repairable, color: COLOR.fix },
    { name: tr('Unrepairable'), value: e.unrepairable, color: COLOR.bad },
  ]
  const months = d.repairs_trend.map(m => ({ ...m, month: m.month }))

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-4">
        <div className="me-auto">
          <h4 className="mb-1">{tr('Welcome back')}, {user.name}</h4>
          <div className="text-muted small">{tr('Last login')}: {user.last_login ? when(user.last_login) : tr('Never')}</div>
        </div>
        <span className="badge rounded-pill border text-body d-flex align-items-center gap-2 px-3 py-2"><span className="live-dot" />{tr('Live')}</span>
        {at && <span className="text-muted small">{tr('Updated')}: {clock(at)}</span>}
        <button className="btn btn-sm btn-outline-secondary" onClick={load} title={tr('Refresh')} aria-label={tr('Refresh')}><i className="bi bi-arrow-clockwise" /></button>
      </div>

      {error && <div className="alert alert-warning py-2">{error}</div>}

      <div className="row g-3 mb-3">
        <Stat href="#/equipment" tone="g1" icon="box-seam" label="Total equipment" value={e.total} />
        <Stat href="#/equipment" tone="g2" icon="check-circle" label="Working" value={e.working} />
        <Stat href="#/repairs" tone="g3" icon="tools" label="Pending repairs" value={d.repairs.pending} />
        <Stat href="#/repairs" tone="g4" icon="hourglass-split" label="Awaiting pickup" value={d.repairs.awaiting_pickup} />
        <Stat href="#/inventory" tone="g5" icon="cash-coin" label="Stock value" value={money(inv.value)} />
        <Stat href="#/inventory" tone="g6" icon="exclamation-triangle" label="Need restock" value={inv.low} />
      </div>

      <div className="row g-3">
        <Panel title="Speed trend" tone="p1" className="col-lg-8" right={
          floors.length > 1 && (
            <select className="form-select form-select-sm w-auto" value={floor} onChange={ev => setFloor(ev.target.value)}>
              <option value="">{tr('All floors')}</option>
              {floors.map(f => <option key={f}>{f}</option>)}
            </select>
          )
        }>
          {speed.length === 0 ? <Empty /> : (
            <ResponsiveContainer width="100%" height={270}>
              <AreaChart data={speed} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="gDown" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={COLOR.blue} stopOpacity={0.55} /><stop offset="95%" stopColor={COLOR.blue} stopOpacity={0} /></linearGradient>
                  <linearGradient id="gUp" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={COLOR.violet} stopOpacity={0.5} /><stop offset="95%" stopColor={COLOR.violet} stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--bs-border-color)" />
                <XAxis dataKey="time" {...axis} />
                <YAxis {...axis} unit=" M" />
                <Tooltip {...tip} />
                <Legend formatter={legend} />
                <Area type="monotone" dataKey="download" name={tr('Download')} stroke={COLOR.blue} strokeWidth={2} fill="url(#gDown)" />
                <Area type="monotone" dataKey="upload" name={tr('Upload')} stroke={COLOR.violet} strokeWidth={2} fill="url(#gUp)" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </Panel>

        <Panel title="Equipment health" tone="p2" className="col-lg-4">
          {e.total === 0 ? <Empty /> : (
            <div className="position-relative">
              <ResponsiveContainer width="100%" height={270}>
                <PieChart>
                  <Pie data={health} dataKey="value" nameKey="name" innerRadius={62} outerRadius={92} paddingAngle={3} stroke="none">
                    {health.map(h => <Cell key={h.name} fill={h.color} />)}
                  </Pie>
                  <Tooltip {...tip} />
                  <Legend formatter={legend} />
                </PieChart>
              </ResponsiveContainer>
              <div className="position-absolute top-50 start-50 translate-middle text-center" style={{ marginTop: -20, pointerEvents: 'none' }}>
                <div className="fs-3 fw-semibold lh-1">{e.total}</div>
                <div className="small text-muted">{tr('Total')}</div>
              </div>
            </div>
          )}
        </Panel>

        <Panel title="Repairs trend" tone="p3">
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={months} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--bs-border-color)" vertical={false} />
              <XAxis dataKey="month" {...axis} />
              <YAxis allowDecimals={false} {...axis} />
              <Tooltip {...tip} cursor={{ fill: 'rgba(128,128,128,.12)' }} />
              <Legend formatter={legend} />
              <Bar dataKey="total" name={tr('Received')} fill={COLOR.blue} radius={[6, 6, 0, 0]} />
              <Bar dataKey="completed" name={tr('Completed')} fill={COLOR.ok} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Panel>

        <Panel title="Inventory by category" tone="p5">
          {inv.by_category.length === 0 ? <Empty /> : (
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={inv.by_category} layout="vertical" margin={{ top: 5, right: 20, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--bs-border-color)" horizontal={false} />
                <XAxis type="number" {...axis} tickFormatter={money} />
                <YAxis type="category" dataKey="category" width={110} {...axis} />
                <Tooltip {...tip} cursor={{ fill: 'rgba(128,128,128,.12)' }} formatter={(v, n) => [n === tr('Stock value') ? money(v) : v, n]} />
                <Bar dataKey="value" name={tr('Stock value')} fill={COLOR.pink} radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Panel>

        <Panel title="Equipment by floor" tone="p4">
          {d.floors.length === 0 ? <Empty /> : d.floors.map(f => (
            <div key={f.floor} className="mb-2">
              <div className="d-flex justify-content-between small"><span>{f.floor}</span><span className="text-muted">{f.total - f.broken}/{f.total}</span></div>
              <Meter total={f.total} broken={f.broken} />
            </div>
          ))}
        </Panel>

        <Panel title="Lab status" tone="p6">
          {d.labs.length === 0 ? <Empty /> : d.labs.map((l, i) => (
            <div key={i} className="mb-2">
              <div className="d-flex justify-content-between small"><span>{l.lab} · {l.item}</span><span className="text-muted">{l.total - l.broken}/{l.total}</span></div>
              <Meter total={Number(l.total)} broken={Number(l.broken)} />
            </div>
          ))}
        </Panel>

        <Panel title="Repairs by group" tone="p1" className="col-lg-4">
          <table className="table table-sm mb-0">
            <thead><tr><th></th><th>{tr('Pending')}</th><th>{tr('Completed')}</th></tr></thead>
            <tbody>
              {['staff', 'lecturer', 'student'].map(g => (
                <tr key={g}><td>{tr(g[0].toUpperCase() + g.slice(1))}</td><td>{group(g, 'pending')}</td><td>{group(g, 'completed')}</td></tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <Panel title="Upcoming deadlines" tone="p3" className="col-lg-4">
          {d.deadlines.length === 0 ? <div className="text-muted">{tr('No upcoming deadlines')}</div> : d.deadlines.map((ev, i) => {
            const days = daysUntil(ev.due_date, d.today)
            const tone = days < 0 ? 'danger' : days <= 3 ? 'warning' : 'secondary'
            return (
              <div key={i} className="d-flex justify-content-between align-items-center mb-2">
                <span className="text-truncate me-2">{ev.title}</span>
                <span className={`badge text-bg-${tone}`}>{days < 0 ? tr('Deadline overdue') : days === 0 ? tr('Today') : `${days} ${tr('days')}`}</span>
              </div>
            )
          })}
        </Panel>

        {user.is_admin && (
          <Panel title="Recent activity" tone="p2" className="col-lg-4">
            {d.activity.length === 0 ? <Empty /> : d.activity.map((a, i) => (
              <div key={i} className="d-flex justify-content-between small mb-1">
                <span className="text-truncate me-2">{a.action} <span className="text-muted">· {a.user || '-'}</span></span>
                <span className="text-muted text-nowrap">{when(a.created_at)}</span>
              </div>
            ))}
          </Panel>
        )}
      </div>
    </div>
  )
}
'@